# Free https address for your phone (`npm run tunnel`)

Nexus on your PC listens on `http://127.0.0.1:3002`. A phone cannot install the app, register the
service worker or turn on push from that address. `npm run tunnel` starts a **Cloudflare quick
tunnel**: a free, temporary `https://...trycloudflare.com` address that forwards to your PC.
No Cloudflare account, no credit card, no hosting bill.

## Run it (exact steps)

1. On the PC, open a terminal in `D:\Dev\nexus`.
2. Run:

   ```
   npm run tunnel
   ```

3. Keep the window open. In about 5-20 seconds it prints:

   ```
   ============================================================
     Nexus https address:  https://<random-words>.trycloudflare.com
   ============================================================
   ```

4. Open that address in **Chrome** on your Samsung phone (same Wi-Fi, or anywhere while the PC
   and tunnel are on).
5. Install it: Chrome menu **⋮ -> Add to Home screen / Install app** (see `docs/phone-app.md`).
6. Push: inside Nexus -> **User Settings -> Notifications -> Push on this device -> Turn on push**.
7. Calls use the same https address, so the microphone and camera permissions work, and the
   site is a secure context for WebRTC.

Notes:
- The address is **temporary**: it changes each time you run `npm run tunnel`, and it stops when
  you close the window (or press Ctrl+C). Install again from the new address if the old one dies.
- Only you should use the link while it is open. Anyone with the link can open your Nexus, so
  keep your account password to yourself.
- If `cloudflared` is on the PC (for example `C:\Program Files (x86)\cloudflared\cloudflared.exe`
  or on `PATH`), the script uses it. If it is not there, the script downloads it once into
  `D:\Dev\nexus\.tools\cloudflared.exe` (GitHub release, no installer, no admin rights).
- If Nexus is not running on port 3002, the script starts `next start -p 3002 -H 127.0.0.1` first.
  Run `npm run build` once before, if `.next` is missing.
- Other devices on the LAN cannot use `http://192.168.x.x:3002` for install or push; use the
  tunnel address instead. LAN http still works for plain browsing and same-network calls.

## Test it without a phone

```
npm run tunnel:check
```

This starts a quick tunnel, checks the https page answers from the public internet, then opens it
in headless Edge and checks: HTTP 200, secure context, Nexus app loads, service worker
registers (`sw.js` active on the trycloudflare origin), web manifest is `standalone` with icons.
It then stops the tunnel. The last run passed all of these (used for `docs/tunnel.md`).

## What needs a paid service or your phone

- Paid service: **nothing** for the tunnel, push or install. Cloudflare quick tunnels are free
  and accountless.
- The tunnel forwards to **your PC**, so the PC must be on and the tunnel window open. For an
  address that stays up while the PC is off you would need a hosted server (paid or a free tier)
  or a named Cloudflare tunnel with your own domain (free, needs a Cloudflare account and a domain).
- The final phone steps (install prompt, push, a real call) need your phone. `npm run tunnel:check`
  covers the https page, service worker and manifest only.
