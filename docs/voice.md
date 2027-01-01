# Nexus voice and screen share

Nexus voice channels use WebRTC. Signalling (offers, answers and ICE candidates) rides on
the same Server-Sent Events stream as everything else (`/api/events`), so there is no second
gateway to run. Audio and screen video go peer-to-peer between the people in the voice channel.

## How it works

- `POST /api/voice` with `{ action: "join", channelId }`, `{ action: "leave" }` or
  `{ action: "state", muted?, deafened?, screen? }`. Joining needs View Channel on the voice
  channel. Room state is kept in memory while calls are live.
- `GET /api/voice` returns the rooms the caller can see plus their own participant record.
- `POST /api/voice/signal` with `{ channelId, to, signal }` relays `offer`, `answer` or `ice`
  to one other member in the same room. Signals are pushed to that member as `voice.signal`
  events; size is capped at 64 KB.
- `voice.state` events carry the full participant list for a channel (join, leave, mute,
  deafen, screen share on/off).
- In the browser (`components/useVoice.ts`) each pair of participants shares one
  `RTCPeerConnection`: the newcomer sends offers, existing members answer. Mute disables the
  local audio track; deafen mutes every remote audio element; push to talk keeps the mic
  disabled until Space (or the Hold to talk button) is held; screen share adds a video track
  to every peer connection and renegotiates.
- `GET /api/voice` and the signal relay are also available to bots with a bearer token.

## What works without extra servers

- Calls between tabs, browsers and devices on the same machine or the same LAN/Wi-Fi, since
  the browsers exchange host ICE candidates directly.
- Screen share from desktop Chrome or Edge (`getDisplayMedia`). Phones cannot capture their
  screen from the browser.

## What needs a TURN server (internet use)

`RTCPeerConnection` is created with `iceServers: []`. That is enough on a LAN, but it is not
enough when two people are behind different routers/NATs on the internet: the direct path
fails and the call stays silent. A production/internet deployment needs:

1. A **TURN server** (for example coturn) with credentials. STUN alone only helps some NATs.
2. Those servers added to the `iceServers` list in `components/useVoice.ts`:

   ```ts
   const pc = new RTCPeerConnection({
     iceServers: [
       { urls: "stun:stun.example.org:3478" },
       { urls: "turn:turn.example.org:3478", username: "nexus", credential: "secret" },
     ],
   });
   ```

3. A TURN server is either self-hosted (coturn on a VPS you pay for) or rented from a hosted
   provider; either way it is the one thing in Nexus that costs money or a public server.

## Limits to know

- Camera video: the camera button turns on `getUserMedia({ video })`. The video track is added to every peer connection and each member's tile shows their camera; screen share takes the tile first when both are on. Remote camera tiles are muted in the page because the voice audio plays through the hidden audio element.
- Camera across the internet needs the same TURN relay as voice and screen share (see the TURN section). On the local network and on one PC it works without TURN. Mobile Chrome cannot screen share, but it can use the camera on HTTPS or localhost.
- The mesh means every participant sends audio to every other participant; fine for a small
  friend group (up to about 5–6 people per call), heavier beyond that.
- Room membership is in memory. A server restart ends active calls; the store itself is on disk.
- Phone screen share would need the Nexus Screen APK to send frames to the same signalling.
