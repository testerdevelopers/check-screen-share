(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const home = $('homeView'), sharePanel = $('sharePanel'), viewPanel = $('viewPanel');
  const shareButton = $('shareButton'), viewButton = $('viewButton');
  let peer = null, localStream = null, hostRoomId = '', viewerCall = null, viewerConn = null, dataConnections = new Map();
  let highlightsAllowed = false, viewerHighlightAllowed = false, pointerThrottle = 0;
  const peerColors = new Map();
  let toastTimer = null;

  function status(id, message) { $(id).textContent = message; }
  function toast(message) {
    const el = $('toast'); el.textContent = message; el.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }
  function show(which) {
    home.classList.toggle('hidden', which !== 'home');
    sharePanel.classList.toggle('hidden', which !== 'share');
    viewPanel.classList.toggle('hidden', which !== 'view');
    window.scrollTo({top:0,behavior:'smooth'});
  }
  function makeRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = new Uint8Array(6); crypto.getRandomValues(bytes);
    return 'CHECK-' + Array.from(bytes, b => chars[b % chars.length]).join('');
  }
  function roomUrl(code) {
    const url = new URL(location.href); url.search = ''; url.hash = '';
    url.searchParams.set('room', code); return url.toString();
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Copied to clipboard'); }
    catch { const input = document.createElement('textarea'); input.value=text; document.body.append(input); input.select(); document.execCommand('copy'); input.remove(); toast('Copied'); }
  }
  function resetPeer() {
    if (viewerCall) { try { viewerCall.close(); } catch {} viewerCall = null; }
    for (const conn of dataConnections.values()) { try { conn.close(); } catch {} }
    dataConnections.clear(); peerColors.clear(); viewerConn=null;
    if (peer && !peer.destroyed) peer.destroy();
    peer = null;
  }
  function peerOptions() {
    return {debug: 1, config: {iceServers: [
      {urls:'stun:stun.l.google.com:19302'},
      {urls:'stun:stun1.l.google.com:19302'}
    ]}};
  }
  function setHighlightPermission(allowed) {
    highlightsAllowed = allowed;
    $('toggleHighlights').textContent = allowed ? 'Revoke permission' : 'Grant permission';
    $('toggleHighlights').setAttribute('aria-pressed', String(allowed));
    $('highlightPermissionText').textContent = allowed ? 'On — connected viewers can point and click-highlight.' : 'Off — viewers cannot point or click-highlight.';
    for (const conn of dataConnections.values()) if (conn.open) conn.send({type:'highlight-permission',allowed});
    if (!allowed) $('hostHighlightLayer').replaceChildren();
  }
  function videoContentRect(stage, video) {
    const r=stage.getBoundingClientRect(), vw=video.videoWidth||16, vh=video.videoHeight||9;
    const scale=Math.min(r.width/vw,r.height/vh), w=vw*scale, h=vh*scale;
    return {left:(r.width-w)/2,top:(r.height-h)/2,width:w,height:h};
  }
  function drawHostHighlight(peerId,msg) {
    if (!highlightsAllowed || !msg || !Number.isFinite(msg.x) || !Number.isFinite(msg.y)) return;
    if (!peerColors.has(peerId)) peerColors.set(peerId,['#75efc2','#a99aff','#ffbd69','#ff7e9d'][peerColors.size%4]);
    const color=peerColors.get(peerId), layer=$('hostHighlightLayer');
    let pointer=layer.querySelector('[data-peer="'+peerId+'"]');
    if (!pointer) { pointer=document.createElement('div');pointer.className='viewer-pointer';pointer.dataset.peer=peerId;pointer.style.setProperty('--pointer-color',color);layer.append(pointer); }
    const preview=$('hostPreview'), video=$('hostPreviewVideo'), content=videoContentRect(preview,video), bounds=preview.getBoundingClientRect();
    const px=(content.left+msg.x*content.width)/bounds.width, py=(content.top+msg.y*content.height)/bounds.height;
    pointer.style.left=(px*100)+'%';pointer.style.top=(py*100)+'%';
    if (msg.type==='highlight-click') { const pulse=document.createElement('div');pulse.className='viewer-click';pulse.style.setProperty('--pointer-color',color);pulse.style.left=(px*100)+'%';pulse.style.top=(py*100)+'%';layer.append(pulse);pulse.addEventListener('animationend',()=>pulse.remove(),{once:true}); }
  }
  function updateViewerCount() {
    const count = dataConnections.size;
    $('viewerCount').textContent = count + (count === 1 ? ' viewer' : ' viewers');
  }

  async function startSharing() {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      status('hostStatus','Screen sharing is not supported here. Use a current desktop browser over HTTPS.'); return;
    }
    if (!window.Peer) { status('hostStatus','Connection library did not load. Check your internet connection and refresh.'); return; }
    $('startShare').disabled = true; status('hostStatus','Waiting for you to choose a screen…');
    try {
      localStream = await navigator.mediaDevices.getDisplayMedia({video:{frameRate:{ideal:15,max:30}},audio:true});
      $('hostPreviewVideo').srcObject=localStream; $('hostPreviewVideo').play().catch(()=>{}); $('hostHighlightLayer').replaceChildren(); setHighlightPermission(false);
      hostRoomId = makeRoomCode();
      status('hostStatus','Connecting to the sharing service…');
      peer = new Peer(hostRoomId, peerOptions());
      peer.on('open', id => {
        hostRoomId = id;
        $('roomCode').textContent = id;
        $('shareLink').value = roomUrl(id);
        $('roomBox').classList.remove('hidden');
        status('hostStatus','You are live. Share your code or link with viewers.');
      });
      peer.on('connection', conn => {
        dataConnections.set(conn.peer, conn); updateViewerCount();
        conn.on('open', () => {
          conn.send({type:'ready'}); conn.send({type:'highlight-permission',allowed:highlightsAllowed});
          if (localStream) {
            const call = peer.call(conn.peer, localStream, {metadata:{room:hostRoomId}});
            call.on('error', err => console.warn('Viewer call failed',err));
          }
        });
        conn.on('data', msg => { if (msg?.type==='highlight-pointer' || msg?.type==='highlight-click') drawHostHighlight(conn.peer,msg); });
        conn.on('close', () => { dataConnections.delete(conn.peer); peerColors.delete(conn.peer); $('hostHighlightLayer').querySelector('[data-peer=\"'+conn.peer+'\"]')?.remove(); updateViewerCount(); });
        conn.on('error', () => { dataConnections.delete(conn.peer); updateViewerCount(); });
      });
      peer.on('error', err => {
        console.error(err);
        status('hostStatus', err.type === 'unavailable-id' ? 'Room code collision. Please stop and start a new share.' : 'Connection issue: ' + err.type);
      });
      localStream.getVideoTracks()[0]?.addEventListener('ended', stopSharing, {once:true});
    } catch (err) {
      console.error(err); status('hostStatus', err.name === 'NotAllowedError' ? 'Screen sharing was cancelled.' : 'Could not start screen sharing: ' + err.message);
      if (localStream) { localStream.getTracks().forEach(t=>t.stop()); localStream=null; }
    } finally { $('startShare').disabled = false; }
  }
  function stopSharing() {
    if (localStream) { localStream.getTracks().forEach(track => track.stop()); localStream=null; }
    $('hostPreviewVideo').srcObject=null; setHighlightPermission(false);
    resetPeer(); hostRoomId='';
    $('roomBox').classList.add('hidden');
    status('hostStatus','Sharing stopped. Start again whenever you are ready.');
    $('startShare').disabled = false;
  }
  async function joinRoom(rawCode) {
    const code = rawCode.trim().toUpperCase();
    if (!/^CHECK-[A-HJ-NP-Z2-9]{6}$/.test(code)) { status('viewerStatus','That code does not look right. Check it and try again.'); return; }
    if (!window.Peer) { status('viewerStatus','Connection library did not load. Refresh and try again.'); return; }
    resetPeer(); $('joinButton').disabled=true; status('viewerStatus','Connecting to room ' + code + '…');
    peer = new Peer(undefined, peerOptions());
    peer.on('open', () => {
      const conn = peer.connect(code, {reliable:true}); viewerConn=conn;
      conn.on('open', () => status('viewerStatus','Connected to host. Waiting for highlight permission and video…'));
      conn.on('data', msg => { if (msg?.type==='ready') status('viewerStatus','Host is online. Connecting video…'); if (msg?.type==='highlight-permission') { viewerHighlightAllowed=!!msg.allowed; $('viewerStage').classList.toggle('highlight-enabled',viewerHighlightAllowed); $('viewerHighlightHint').classList.toggle('hidden',!viewerHighlightAllowed); status('viewerStatus',viewerHighlightAllowed?'Highlighting enabled by presenter. Move or click on the video.':'Connected. Presenter has not granted highlighting.'); } });
      conn.on('error', () => status('viewerStatus','Could not reach this room. Check the code and try again.'));
      conn.on('close', () => status('viewerStatus','Host connection closed.'));
    });
    peer.on('call', call => {
      viewerCall = call; call.answer();
      call.on('stream', stream => {
        const stage = $('viewerStage'); stage.replaceChildren();
        const video = document.createElement('video'); video.autoplay=true; video.playsInline=true; video.controls=false; video.srcObject=stream;
        stage.append(video); video.play().catch(()=>{});
        status('viewerStatus','You are watching live.');
        $('leaveRoom').classList.remove('hidden');
        $('fullscreenButton').classList.remove('hidden');
        stream.getTracks().forEach(track=>track.addEventListener('ended',()=>status('viewerStatus','The host stopped sharing.'),{once:true}));
      });
      call.on('close',()=>status('viewerStatus','The host ended the share.'));
      call.on('error',err=>{console.error(err);status('viewerStatus','Video connection failed. Try joining again.');});
    });
    peer.on('error', err => {
      console.error(err);
      const message = err.type==='peer-unavailable' ? 'Room not found. The host may have stopped sharing.' : 'Connection issue: ' + err.type;
      status('viewerStatus',message); $('joinButton').disabled=false;
    });
  }
  function sendViewerHighlight(type,event) {
    if (!viewerHighlightAllowed || !viewerConn?.open) return;
    const video=$('viewerStage').querySelector('video'); if (!video) return;
    const rect=videoContentRect($('viewerStage'),video), box=$('viewerStage').getBoundingClientRect();
    const x=(event.clientX-box.left-rect.left)/rect.width, y=(event.clientY-box.top-rect.top)/rect.height;
    if (x<0||x>1||y<0||y>1) return;
    const now=Date.now(); if(type==='highlight-pointer' && now-pointerThrottle<40) return; pointerThrottle=now;
    try { viewerConn.send({type,x,y}); } catch(err) { console.warn('Highlight message could not be sent',err); status('viewerStatus','Highlight connection interrupted. Rejoin the room.'); }
  }
  function leaveRoom() {
    viewerHighlightAllowed=false; $('viewerHighlightHint').classList.add('hidden'); $('viewerStage').classList.remove('highlight-enabled');
    resetPeer(); $('viewerStage').innerHTML='<div class="empty-screen"><div class="screen-symbol">▣</div><strong>Your shared screen appears here</strong><span>Enter a room code to connect.</span></div>';
    $('leaveRoom').classList.add('hidden'); $('fullscreenButton').classList.add('hidden'); $('joinButton').disabled=false; status('viewerStatus','You left the room.');
  }

  shareButton.addEventListener('click',()=>show('share'));
  viewButton.addEventListener('click',()=>show('view'));
  document.querySelectorAll('[data-home]').forEach(button=>button.addEventListener('click',()=>show('home')));
  $('startShare').addEventListener('click',startSharing);
  $('stopShare').addEventListener('click',stopSharing);
  $('toggleHighlights').addEventListener('click',()=>setHighlightPermission(!highlightsAllowed));
  $('viewerStage').addEventListener('pointermove',event=>sendViewerHighlight('highlight-pointer',event));
  $('viewerStage').addEventListener('click',event=>{if(event.target.closest('video'))sendViewerHighlight('highlight-click',event);});
  $('copyCode').addEventListener('click',() => copy($('roomCode').textContent));
  $('copyLink').addEventListener('click',() => copy($('shareLink').value));
  $('joinForm').addEventListener('submit',event=>{event.preventDefault();joinRoom($('roomInput').value);});
  $('leaveRoom').addEventListener('click',leaveRoom);
  $('fullscreenButton').addEventListener('click', async () => {
    const stage = $('viewerStage');
    try {
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      } else if (stage.requestFullscreen) {
        await stage.requestFullscreen();
      } else if (stage.webkitRequestFullscreen) {
        stage.webkitRequestFullscreen();
      } else {
        const video = stage.querySelector('video');
        if (video?.webkitEnterFullscreen) video.webkitEnterFullscreen();
        else status('viewerStatus','Full screen is not supported by this browser.');
      }
    } catch (err) {
      console.warn('Full-screen request failed', err);
      status('viewerStatus','Could not enter full screen. Try the browser full-screen controls.');
    }
  });
  window.addEventListener('beforeunload',()=>{if(localStream)localStream.getTracks().forEach(t=>t.stop());resetPeer();});

  const params = new URLSearchParams(location.search);
  const invited = params.get('room');
  if (invited) { $('roomInput').value=invited.toUpperCase(); show('view'); }
})();