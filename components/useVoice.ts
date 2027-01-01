"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export type VoiceParticipant = {
  userId: string;
  channelId: string;
  muted: boolean;
  deafened: boolean;
  screen: boolean;
  camera: boolean;
  joinedAt: string;
  role?: "speaker" | "audience";
  handRaised?: boolean;
  requestedAt?: string;
};

export type VoiceApi = {
  /** Channel I am connected to, or null. */
  channelId: string | null;
  connecting: boolean;
  error: string | null;
  muted: boolean;
  deafened: boolean;
  screenSharing: boolean;
  cameraOn: boolean;
  pttMode: boolean;
  pttHeld: boolean;
  /** Participants per voice channel (all visible rooms). */
  rooms: Record<string, VoiceParticipant[]>;
  /** Remote audio/video streams by member id. */
  streams: Record<string, MediaStream>;
  localStream: MediaStream | null;
  localScreen: MediaStream | null;
  localCamera: MediaStream | null;
  canShareScreen: boolean;
  canCamera: boolean;
  /** Per-person output volume in percent (0-100, default 100). */
  volumes: Record<string, number>;
  setVolume: (userId: string, volume: number) => void;
  join: (channelId: string) => Promise<void>;
  leave: () => Promise<void>;
  toggleMute: () => void;
  toggleDeafen: () => void;
  toggleScreen: () => Promise<void>;
  toggleCamera: () => Promise<void>;
  setPttHeld: (held: boolean) => void;
};

type Peer = {
  pc: RTCPeerConnection;
  stream: MediaStream;
  audio: HTMLAudioElement | null;
  queue: RTCIceCandidateInit[];
};

type Signal = { type: "offer" | "answer"; sdp: string } | { type: "ice"; candidate: RTCIceCandidateInit | null };

type Options = {
  meId: string;
  pttMode: boolean;
  voiceSettings: { echoCancel: boolean; noiseSuppress: boolean; inputVolume: number; outputVolume: number };
  onError?: (msg: string) => void;
};

/**
 * WebRTC voice engine. Calls are a full mesh between the people in one voice
 * channel, signalled over the same SSE stream (/api/events). No STUN/TURN is
 * configured, so it works on the same machine or LAN; internet calls need TURN.
 */
export function useVoice({ meId, pttMode, voiceSettings, onError }: Options): VoiceApi {
  const [channelId, setChannelId] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [localCamera, setLocalCamera] = useState<MediaStream | null>(null);
  const [pttHeld, setPttHeldState] = useState(false);
  const [rooms, setRooms] = useState<Record<string, VoiceParticipant[]>>({});
  const [streams, setStreams] = useState<Record<string, MediaStream>>({});
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [localScreen, setLocalScreen] = useState<MediaStream | null>(null);
  const [volumes, setVolumes] = useState<Record<string, number>>({});
  const volumesRef = useRef<Record<string, number>>({});

  const meRef = useRef(meId);
  meRef.current = meId;
  const channelRef = useRef<string | null>(null);
  const mutedRef = useRef(false);
  const deafenedRef = useRef(false);
  const pttModeRef = useRef(pttMode);
  pttModeRef.current = pttMode;
  const pttHeldRef = useRef(false);
  const voiceRef = useRef(voiceSettings);
  voiceRef.current = voiceSettings;
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, Peer>>(new Map());
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const fail = useCallback((msg: string) => {
    setError(msg);
    onErrorRef.current?.(msg);
  }, []);

  const applyTrack = useCallback(() => {
    const track = localStreamRef.current?.getAudioTracks()[0];
    if (!track) return;
    const ptt = pttModeRef.current;
    const shouldTalk = !mutedRef.current && !deafenedRef.current && (!ptt || pttHeldRef.current);
    track.enabled = shouldTalk;
  }, []);

  const postState = useCallback((patch: { muted?: boolean; deafened?: boolean; screen?: boolean; camera?: boolean }) => {
    if (!channelRef.current) return;
    void fetch("/api/voice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "state", ...patch }),
    }).catch(() => {});
  }, []);

  const sendSignal = useCallback((to: string, signal: Signal) => {
    const ch = channelRef.current;
    if (!ch) return;
    void fetch("/api/voice/signal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channelId: ch, to, signal }),
    }).catch(() => {});
  }, []);

  const closePeer = useCallback((userId: string) => {
    const peer = peersRef.current.get(userId);
    if (!peer) return;
    peersRef.current.delete(userId);
    try {
      peer.pc.onicecandidate = null;
      peer.pc.ontrack = null;
      peer.pc.onnegotiationneeded = null;
      peer.pc.close();
    } catch {
      /* already closed */
    }
    if (peer.audio) {
      peer.audio.srcObject = null;
      peer.audio.remove();
    }
    setStreams((prev) => {
      if (!(userId in prev)) return prev;
      const next = { ...prev };
      delete next[userId];
      return next;
    });
  }, []);

  const makePeer = useCallback(
    (userId: string): Peer => {
      const existing = peersRef.current.get(userId);
      if (existing) return existing;
      const pc = new RTCPeerConnection({ iceServers: [] });
      const stream = new MediaStream();
      const audio = document.createElement("audio");
      audio.autoplay = true;
      audio.muted = deafenedRef.current;
      audio.volume = Math.max(
        0,
        Math.min(1, ((voiceRef.current.outputVolume ?? 100) / 100) * ((volumesRef.current[userId] ?? 100) / 100)),
      );
      audio.setAttribute("data-voice-peer", userId);
      audio.srcObject = stream;
      audio.style.display = "none";
      document.body.appendChild(audio);
      const peer: Peer = { pc, stream, audio, queue: [] };
      peersRef.current.set(userId, peer);

      const local = localStreamRef.current;
      if (local) for (const track of local.getAudioTracks()) pc.addTrack(track, local);
      const screen = screenStreamRef.current;
      if (screen) for (const track of screen.getVideoTracks()) if (track.readyState === "live") pc.addTrack(track, screen);
      const cam = cameraStreamRef.current;
      if (cam) for (const track of cam.getVideoTracks()) if (track.readyState === "live") pc.addTrack(track, cam);

      pc.onicecandidate = (e) => {
        if (e.candidate) sendSignal(userId, { type: "ice", candidate: e.candidate.toJSON() });
      };
      pc.ontrack = (e) => {
        if (!stream.getTracks().includes(e.track)) stream.addTrack(e.track);
        setStreams((prev) => ({ ...prev, [userId]: stream }));
      };
      pc.onnegotiationneeded = async () => {
        try {
          if (pc.signalingState !== "stable") return;
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          if (pc.localDescription) sendSignal(userId, { type: "offer", sdp: pc.localDescription.sdp });
        } catch {
          /* negotiation can be retried on the next change */
        }
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed" || pc.connectionState === "closed") closePeer(userId);
      };
      void audio.play().catch(() => {});
      return peer;
    },
    [closePeer, sendSignal],
  );

  const handleSignal = useCallback(
    async (from: string, signal: Signal) => {
      if (!channelRef.current || from === meRef.current) return;
      try {
        if (signal.type === "offer") {
          const peer = makePeer(from);
          const pc = peer.pc;
          if (pc.signalingState !== "stable") {
            await pc.setLocalDescription({ type: "rollback" }).catch(() => {});
          }
          await pc.setRemoteDescription({ type: "offer", sdp: signal.sdp });
          for (const c of peer.queue.splice(0)) await pc.addIceCandidate(c).catch(() => {});
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          if (pc.localDescription) sendSignal(from, { type: "answer", sdp: pc.localDescription.sdp });
        } else if (signal.type === "answer") {
          const peer = peersRef.current.get(from);
          if (!peer) return;
          if (peer.pc.signalingState === "have-local-offer") {
            await peer.pc.setRemoteDescription({ type: "answer", sdp: signal.sdp });
            for (const c of peer.queue.splice(0)) await peer.pc.addIceCandidate(c).catch(() => {});
          }
        } else if (signal.type === "ice") {
          if (!signal.candidate) return;
          const peer = peersRef.current.get(from);
          if (!peer) return;
          if (peer.pc.remoteDescription) await peer.pc.addIceCandidate(signal.candidate).catch(() => {});
          else peer.queue.push(signal.candidate);
        }
      } catch {
        /* a failed renegotiation resolves on the next offer */
      }
    },
    [makePeer, sendSignal],
  );

  // Load current rooms and follow voice.state / voice.signal over SSE.
  useEffect(() => {
    let es: EventSource | null = null;
    void fetch("/api/voice")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { voice?: Record<string, VoiceParticipant[]> } | null) => {
        if (data?.voice) setRooms(data.voice);
      })
      .catch(() => {});
    try {
      es = new EventSource("/api/events");
    } catch {
      return;
    }
    es.addEventListener("nexus", (e) => {
      let ev: { type?: string; data?: Record<string, unknown> };
      try {
        ev = JSON.parse((e as MessageEvent).data);
      } catch {
        return;
      }
      if (ev.type === "voice.state") {
        const d = ev.data as { channelId?: string; participants?: VoiceParticipant[] };
        if (!d?.channelId) return;
        const list = Array.isArray(d.participants) ? d.participants : [];
        setRooms((prev) => {
          const next = { ...prev };
          if (list.length === 0) delete next[d.channelId!];
          else next[d.channelId!] = list;
          return next;
        });
        if (d.channelId === channelRef.current) {
          const alive = new Set(list.map((p) => p.userId));
          for (const uid of [...peersRef.current.keys()]) {
            if (!alive.has(uid)) closePeer(uid);
          }
          if (!alive.has(meRef.current)) {
            for (const uid of [...peersRef.current.keys()]) closePeer(uid);
            channelRef.current = null;
            setChannelId(null);
          }
        }
      } else if (ev.type === "voice.signal") {
        const d = ev.data as { from?: string; channelId?: string; signal?: Signal };
        if (!d?.from || !d.signal || d.channelId !== channelRef.current) return;
        void handleSignal(d.from, d.signal);
      }
    });
    return () => es?.close();
  }, [closePeer, handleSignal, meId]);

  const stopLocal = useCallback(() => {
    for (const uid of [...peersRef.current.keys()]) closePeer(uid);
    if (screenStreamRef.current) {
      for (const t of screenStreamRef.current.getTracks()) t.stop();
      screenStreamRef.current = null;
    }
    if (cameraStreamRef.current) {
      for (const t of cameraStreamRef.current.getTracks()) t.stop();
      cameraStreamRef.current = null;
    }
    setLocalCamera(null);
    setCameraOn(false);
    if (localStreamRef.current) {
      for (const t of localStreamRef.current.getTracks()) t.stop();
      localStreamRef.current = null;
    }
    setLocalStream(null);
    setLocalScreen(null);
    setScreenSharing(false);
    setStreams({});
  }, [closePeer]);

  const join = useCallback(
    async (targetChannelId: string) => {
      if (channelRef.current === targetChannelId) return;
      setConnecting(true);
      setError(null);
      try {
        if (channelRef.current) await leaveRef.current();
        // Get the mic first so offers carry our audio from the start.
        let stream: MediaStream | null = null;
        if (typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              audio: {
                echoCancellation: voiceRef.current.echoCancel,
                noiseSuppression: voiceRef.current.noiseSuppress,
              },
              video: false,
            });
            const track = stream.getAudioTracks()[0];
            if (track) {
              try {
                track.contentHint = "speech";
              } catch {
                /* optional */
              }
            }
          } catch (e) {
            const msg = e instanceof Error ? e.message : "microphone unavailable";
            fail(`Microphone unavailable (${msg}). You joined in listen-only mode.`);
          }
        }
        localStreamRef.current = stream;
        setLocalStream(stream);
        const res = await fetch("/api/voice", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "join", channelId: targetChannelId }),
        });
        const data = (await res.json().catch(() => ({}))) as { participants?: VoiceParticipant[]; voice?: Record<string, VoiceParticipant[]>; error?: string };
        if (!res.ok) {
          for (const t of stream?.getTracks() ?? []) t.stop();
          localStreamRef.current = null;
          setLocalStream(null);
          fail(data.error ?? "Could not join the voice channel");
          return;
        }
        channelRef.current = targetChannelId;
        setChannelId(targetChannelId);
        if (data.voice) setRooms(data.voice);
        // Stage listener: the server joins us muted; keep the microphone track off.
        const mine = (data.participants ?? []).find((p) => p.userId === meRef.current);
        if (mine?.muted) {
          mutedRef.current = true;
          setMuted(true);
        }
        applyTrack();
        // The newcomers send offers; existing peers answer.
        for (const p of data.participants ?? []) {
          if (p.userId !== meRef.current) makePeer(p.userId);
        }
      } catch (e) {
        fail(e instanceof Error ? e.message : "Could not join the voice channel");
      } finally {
        setConnecting(false);
      }
    },
    [applyTrack, fail, makePeer],
  );

  const leave = useCallback(async () => {
    if (!channelRef.current) {
      stopLocal();
      return;
    }
    channelRef.current = null;
    setChannelId(null);
    stopLocal();
    setMuted(false);
    setDeafened(false);
    mutedRef.current = false;
    deafenedRef.current = false;
    await fetch("/api/voice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "leave" }),
    }).catch(() => {});
  }, [stopLocal]);

  const leaveRef = useRef(leave);
  leaveRef.current = leave;

  // Leave cleanly when the page is closed.
  useEffect(() => {
    const onPageHide = () => {
      if (!channelRef.current) return;
      try {
        navigator.sendBeacon?.("/api/voice", new Blob([JSON.stringify({ action: "leave" })], { type: "application/json" }));
      } catch {
        /* best effort */
      }
    };
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, []);

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    applyTrack();
    postState({ muted: next });
  }, [applyTrack, postState]);

  const toggleDeafen = useCallback(() => {
    const next = !deafenedRef.current;
    deafenedRef.current = next;
    setDeafened(next);
    for (const peer of peersRef.current.values()) if (peer.audio) peer.audio.muted = next;
    applyTrack();
    postState({ deafened: next });
  }, [applyTrack, postState]);

  const setVolume = useCallback((userId: string, volume: number) => {
    const v = Math.max(0, Math.min(100, Math.round(volume)));
    volumesRef.current = { ...volumesRef.current, [userId]: v };
    setVolumes(volumesRef.current);
    const peer = peersRef.current.get(userId);
    if (peer?.audio) {
      peer.audio.volume = Math.max(0, Math.min(1, ((voiceRef.current.outputVolume ?? 100) / 100) * (v / 100)));
    }
  }, []);

  const setPttHeld = useCallback(
    (held: boolean) => {
      if (pttHeldRef.current === held) return;
      pttHeldRef.current = held;
      setPttHeldState(held);
      applyTrack();
    },
    [applyTrack],
  );

  // Push to talk on the Space bar while connected in push-to-talk mode.
  useEffect(() => {
    if (!pttMode || !channelId) return;
    const isTyping = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      if (!el) return false;
      const tag = el.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
    };
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat || isTyping(e.target)) return;
      e.preventDefault();
      setPttHeld(true);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      setPttHeld(false);
    };
    const blur = () => setPttHeld(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      setPttHeld(false);
    };
  }, [pttMode, channelId, setPttHeld]);

  const stopScreen = useCallback(() => {
    const screen = screenStreamRef.current;
    if (!screen) return;
    const track = screen.getVideoTracks()[0];
    for (const peer of peersRef.current.values()) {
      const sender = peer.pc.getSenders().find((s) => s.track === track);
      if (sender) {
        try {
          peer.pc.removeTrack(sender);
        } catch {
          /* already gone */
        }
      }
    }
    for (const t of screen.getTracks()) t.stop();
    screenStreamRef.current = null;
    setLocalScreen(null);
    setScreenSharing(false);
    postState({ screen: false });
  }, [postState]);

  const toggleScreen = useCallback(async () => {
    if (screenStreamRef.current) {
      stopScreen();
      return;
    }
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getDisplayMedia || !channelRef.current) {
      fail("Screen share needs a desktop browser (Chrome or Edge).");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const track = stream.getVideoTracks()[0];
      if (!track) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      track.onended = () => stopScreen();
      screenStreamRef.current = stream;
      setLocalScreen(stream);
      setScreenSharing(true);
      for (const peer of peersRef.current.values()) {
        try {
          peer.pc.addTrack(track, stream);
        } catch {
          /* peer is closing */
        }
      }
      postState({ screen: true });
    } catch (e) {
      const name = e instanceof DOMException ? e.name : "";
      if (name === "NotAllowedError") return;
      fail("Could not start screen share.");
    }
  }, [fail, postState, stopScreen]);

  const stopCamera = useCallback(() => {
    const cam = cameraStreamRef.current;
    if (!cam) return;
    const track = cam.getVideoTracks()[0];
    for (const peer of peersRef.current.values()) {
      const sender = peer.pc.getSenders().find((s) => s.track === track);
      if (sender) {
        try {
          peer.pc.removeTrack(sender);
        } catch {
          /* already gone */
        }
      }
    }
    for (const t of cam.getTracks()) t.stop();
    cameraStreamRef.current = null;
    setLocalCamera(null);
    setCameraOn(false);
    postState({ camera: false });
  }, [postState]);

  const toggleCamera = useCallback(async () => {
    if (cameraStreamRef.current) {
      stopCamera();
      return;
    }
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia || !channelRef.current) {
      fail("Camera needs a browser with camera access.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 360 } }, audio: false });
      const track = stream.getVideoTracks()[0];
      if (!track) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      track.onended = () => stopCamera();
      cameraStreamRef.current = stream;
      setLocalCamera(stream);
      setCameraOn(true);
      for (const peer of peersRef.current.values()) {
        try {
          peer.pc.addTrack(track, stream);
        } catch {
          /* peer is closing */
        }
      }
      postState({ camera: true });
    } catch (e) {
      const name = e instanceof DOMException ? e.name : "";
      if (name === "NotAllowedError") {
        fail("Camera permission was denied.");
        return;
      }
      if (name === "NotFoundError") {
        fail("No camera was found on this device.");
        return;
      }
      fail("Could not start the camera.");
    }
  }, [fail, postState, stopCamera]);

  const canShareScreen = useMemo(() => {
    if (typeof navigator === "undefined") return false;
    return typeof navigator.mediaDevices?.getDisplayMedia === "function";
  }, []);

  const canCamera = useMemo(() => {
    if (typeof navigator === "undefined") return false;
    return typeof navigator.mediaDevices?.getUserMedia === "function";
  }, []);

  return {
    channelId,
    connecting,
    error,
    muted,
    deafened,
    screenSharing,
    cameraOn,
    pttMode,
    pttHeld,
    rooms,
    streams,
    localStream,
    localScreen,
    localCamera,
    canShareScreen,
    canCamera,
    volumes,
    setVolume,
    join,
    leave,
    toggleMute,
    toggleDeafen,
    toggleScreen,
    toggleCamera,
    setPttHeld,
  };
}
