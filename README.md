# CHECK Share

A small browser-based live screen-sharing app. One person starts a room, then sends the generated code or invite link to viewers.

## Features

- Two simple entry actions: **Share screen** and **View a screen**.
- Browser-native screen/window/tab selection using the Screen Capture API.
- Human-readable room code and shareable URL.
- Live video delivery with WebRTC via PeerJS.
- Responsive layout, animated interactions, keyboard focus styles, and reduced-motion support.
- No account or install required for viewers.

## Run / deploy

This is a static site. Enable **GitHub Pages** in repository Settings → Pages → Deploy from a branch → `main` / `(root)`. Then open the published HTTPS URL.

## How it works

PeerJS's hosted signaling service is used to exchange WebRTC connection information. Screen video is sent peer-to-peer from the host browser to each viewer browser. Google public STUN servers are configured for ICE discovery.

**Important:** this repository does not include a self-hosted signaling or TURN relay. Some restrictive corporate, school, mobile, or carrier networks block direct peer-to-peer traffic; those viewers may fail to connect. For production-grade reliability, configure a dedicated PeerServer and TURN service (for example, coturn or a managed TURN provider). The PeerJS cloud signaling service is a shared third-party dependency, not a guaranteed uptime service.

## Privacy and safety

- Screen sharing begins only after the host explicitly chooses a source in the browser permission picker.
- Anyone who knows the active room code or has the link can attempt to watch. Do not publish the invite publicly if the screen contains private information.
- Stop sharing in the app or with the browser's native sharing indicator to end the session.
- This app does not record or store screen video.

## Browser requirements

Use a modern browser on HTTPS (or localhost). Screen capture is not generally available on insecure HTTP origins. The host should use a current desktop browser; viewer support is broader, but mobile browser media behavior varies.
