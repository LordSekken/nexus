# Web push while Nexus is closed

Nexus sends a push notification for **@mentions, replies and DMs** when you have no open Nexus
page or installed app (no live event stream for your account). No paid service is used.

## How it works

- The server makes its own **VAPID key pair** the first time it needs it and saves it in
  `<data folder>/push-keys.json` (default `data/push-keys.json`). Keep that file private; delete
  it to get a new key pair (devices then need to turn push on again).
- The browser gives the server a push subscription (`POST /api/push/subscribe`); subscriptions
  are stored per user in the store (`pushSubscriptions`), up to 10 devices each.
  `DELETE /api/push/subscribe { endpoint }` removes one.
- `GET /api/push/key` returns the public key the browser needs for `pushManager.subscribe()`.
- When a notification is created and the user has no open event stream, the server encrypts a
  small JSON payload (aes128gcm, RFC 8291) and posts it to the browser's push service with a
  signed VAPID header (RFC 8292). The service worker (`public/sw.js`) shows the notification
  and opens or focuses Nexus on click, at the channel or DM link.
- Push services that answer `404` or `410` mean the subscription is dead; the server removes it.
- Messages in muted channels and channels set to "Only @mentions" do not create notifications,
  so they do not push either.

## Turn it on (browser)

1. Open Nexus in a **secure context**: `http://127.0.0.1:3002` on the PC, or an `https://`
   address for other devices. Plain `http://192.168.x.x` cannot use push.
2. **User Settings -> Notifications -> Push on this device (app closed) -> Turn on push**.
3. Allow notifications in the browser prompt. The status changes to "On for this device".
4. Close every Nexus tab/window (or the installed app). Send yourself a DM or mention from
   another account. The notification appears; clicking it opens Nexus.

On Android, Chrome delivers push to an installed PWA (Add to Home screen) too. Without an
HTTPS address on your local network, use a tunnel or host (for example a free tunnel service
or your own HTTPS reverse proxy) - that part is hosting, not a paid push service.

## Test coverage

`tests/webpush.test.ts` (5 tests): key file creation and stable key, subscription storage,
encrypted push for a mention with VAPID signature check and decryption, no push while the
event stream is open, DM push, dead subscription removal on 410, validation and unsubscribe.
