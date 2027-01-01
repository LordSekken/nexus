# Nexus on your Samsung phone (installable PWA)

Nexus is a PWA (Progressive Web App). That is the "phone app": it installs from the browser with no
store account, opens full screen with its own icon, keeps you signed in (httpOnly session cookie,
30 days), and receives push notifications while it is closed.

## What is in the app package

- `public/manifest.webmanifest`: name, standalone display, portrait, theme colour, icons 192 / 512
  and a maskable 512 icon, start URL `/`.
- `public/sw.js`: caches the app shell (`/`, manifest, icons) so the app opens fast and shows the
  shell when offline; never caches `/api/`; handles `push` and `notificationclick`.
- `components/PwaRegister.tsx`: registers the service worker and keeps Chrome's install prompt
  (`beforeinstallprompt`) so settings can show an **Install app** button.
- User Settings -> Notifications -> **Phone app (install Nexus)**: Install button when the browser
  offers it, the Samsung steps, and a status line when Nexus already runs as an installed app.

## Install on a Samsung phone (exact steps)

Get a free https address with `npm run tunnel` (Cloudflare quick tunnel, no account) - see `docs/tunnel.md`.

You need an **https://** address for the phone (or `http://127.0.0.1:3002` only works on the PC
itself). On plain `http://192.168.x.x` Chrome will not register the service worker, so install,
offline shell and push do not work. Use a tunnel or host for the phone (see below).

1. On the phone, open the Nexus https address in **Chrome** (or Samsung Internet).
2. Sign in to your Nexus account.
3. Tap the browser menu: **⋮** (Chrome) or **☰** (Samsung Internet).
4. Tap **Add to Home screen** (Chrome may show **Install app**) -> **Install** / **Add**.
5. Go to the home screen and tap the **Nexus** icon. Nexus opens full screen, with no address bar.
6. In Nexus: **User Settings -> Notifications -> Push on this device -> Turn on push** and allow
   notifications. The status must read "On for this device".
7. Close the app (recents -> swipe away). Send a DM or an @mention from another account. The
   notification arrives; tap it and Nexus opens at that channel or DM.
8. Optional: on the phone long-press the Nexus icon -> App info -> Battery -> set **Unrestricted**
   so Samsung does not delay notifications in deep sleep.

To update: phone settings -> Apps -> Nexus (or Chrome -> Apps) -> clear storage? No - updates come
automatically when the app is opened with a network; the service worker fetches a new shell on
each load.

## What still needs hosting (or a TURN server)

- **HTTPS address**: needed for install, service worker and push on the phone. Options: a free
  tunnel (for example Cloudflare Tunnel / ngrok free) from the PC to `127.0.0.1:3002`, or hosting
  the app on a server with HTTPS (for example a VPS + reverse proxy). The PC must be on while the
  tunnel or server runs.
- **TURN server**: needed for voice and video calls between networks (mobile data to home Wi-Fi)
  when a direct connection fails. Nexus works without one on the same network; add TURN
  credentials to the voice config (`docs/voice.md`) when calls do not connect on mobile data.
- **Push service**: no account or payment is needed. Each browser talks to its own free push
  endpoint (Chrome -> Google FCM) and Nexus signs with its own VAPID keys in
  `data/push-keys.json` (`docs/push.md`).
- **Running 24/7**: for push while the PC is off, run the server on a small always-on host. On the
  PC, `npm run check` or the start command keeps it on port 3002.
