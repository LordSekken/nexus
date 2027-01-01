"use client";

import { useEffect, useRef } from "react";
import { Headphones, Mic, MicOff, PhoneOff, ScreenShare, Video, Volume2 } from "@/components/icons";
import Avatar, { presenceOf } from "@/components/Avatar";
import { useApp } from "@/components/AppContext";
import type { Channel } from "@/lib/types";

function VideoTile({ stream, muted, label }: { stream: MediaStream; muted?: boolean; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    void el.play().catch(() => {});
  }, [stream]);
  return <video ref={ref} autoPlay playsInline muted={muted} aria-label={label} className="h-full w-full object-cover" />;
}

/** Voice channel room: join/leave, participants, mute, deafen, push to talk, screen share. */
export default function VoiceRoom({ channel }: { channel: Channel }) {
  const { boot, voice } = useApp();
  const joined = voice.channelId === channel.id;
  const participants = voice.rooms[channel.id] ?? [];
  const memberOf = (id: string) => boot.members.find((m) => m.id === id);
  const me = memberOf(boot.me);

  if (!joined) {
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center" data-testid="chat-area">
        <Volume2 size={48} className="text-muted" />
        <h2 className="text-xl font-semibold text-header">{channel.name}</h2>
        {channel.topic && <p className="max-w-sm text-sm text-muted">{channel.topic}</p>}
        {participants.length > 0 ? (
          <div className="flex flex-col items-center gap-1.5" data-testid="voice-waiting-list">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              {participants.length} in voice
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              {participants.map((p) => {
                const m = memberOf(p.userId);
                if (!m) return null;
                return (
                  <div key={p.userId} className="flex flex-col items-center gap-1">
                    <Avatar name={m.name} color={m.color} size={40} />
                    <span className="flex items-center gap-1 text-xs text-primary">
                      {m.name}
                      {p.muted && <MicOff size={11} className="text-[var(--c-dnd)]" />}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="max-w-sm text-sm text-muted">Nobody is in voice right now. Join to start a call with the server.</p>
        )}
        <button
          type="button"
          onClick={() => void voice.join(channel.id)}
          disabled={voice.connecting}
          data-testid="voice-join"
          className="mt-2 rounded-lg bg-[var(--c-online)] px-4 py-2 text-sm font-semibold text-[#0b1f14] ring-accent disabled:opacity-60"
        >
          {voice.connecting ? "Connecting…" : "Join Voice"}
        </button>
        {voice.error && (
          <p className="max-w-sm rounded bg-danger-soft px-2 py-1 text-xs" role="alert">
            {voice.error}
          </p>
        )}
        <p className="max-w-sm text-[11px] text-muted">
          Voice, camera video, screen share and video tiles use WebRTC peer-to-peer. Works on this machine and same-network calls; internet
          calls need a TURN server.
        </p>
      </div>
    );
  }

  const tileIds = [boot.me, ...participants.map((p) => p.userId).filter((id) => id !== boot.me)];

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-testid="chat-area">
      <div className="min-h-0 flex-1 overflow-y-auto p-4 scroll-thin">
        <div className="mb-3 flex items-center gap-2">
          <span className="flex items-center gap-1.5 rounded-full bg-[var(--c-online-soft)] px-2.5 py-1 text-[12px] font-semibold text-[var(--c-online)]">
            <Volume2 size={13} /> Voice connected
          </span>
          <span className="truncate text-sm text-muted">{channel.name}</span>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="voice-room">
          {tileIds.map((id) => {
            const m = memberOf(id);
            if (!m) return null;
            const p = id === boot.me ? null : participants.find((x) => x.userId === id);
            const stream = voice.streams[id];
            const showRemoteScreen = !!p?.screen && !!stream && stream.getVideoTracks().length > 0;
            const showRemoteCamera = !showRemoteScreen && !!p?.camera && !!stream && stream.getVideoTracks().length > 0;
            const isMe = id === boot.me;
            const showLocalScreen = isMe && voice.screenSharing && !!voice.localScreen;
            const showLocalCamera = isMe && !showLocalScreen && voice.cameraOn && !!voice.localCamera;
            const isMuted = isMe ? voice.muted || voice.deafened : !!p?.muted || !!p?.deafened;
            return (
              <div
                key={id}
                data-testid={`voice-tile-${id}`}
                className={`relative flex aspect-video min-h-[120px] items-center justify-center overflow-hidden rounded-xl border bg-[var(--c-rail)] ${
                  isMe && voice.pttHeld ? "border-[var(--c-online)]" : "border-[var(--c-divider)]"
                }`}
              >
                {showLocalScreen && voice.localScreen ? (
                  <VideoTile stream={voice.localScreen} muted label={`${m.name} screen share`} />
                ) : showLocalCamera && voice.localCamera ? (
                  <VideoTile stream={voice.localCamera} muted label={`${m.name} camera`} />
                ) : showRemoteScreen && stream ? (
                  <VideoTile stream={stream} muted label={`${m.name} screen share`} />
                ) : showRemoteCamera && stream ? (
                  <VideoTile stream={stream} muted label={`${m.name} camera`} />
                ) : (
                  <Avatar name={m.name} color={m.color} size={64} presence={presenceOf(m)} bot={m.bot} />
                )}
                <span className="absolute bottom-1.5 left-2 flex max-w-[85%] items-center gap-1.5 rounded bg-black/60 px-2 py-0.5 text-xs font-medium text-white">
                  <span className="truncate">
                    {m.name}
                    {isMe ? " (you)" : ""}
                  </span>
                  {isMuted && <MicOff size={12} className="text-[var(--c-dnd)]" />}
                  {(p?.screen || showLocalScreen) && <ScreenShare size={12} className="text-[var(--c-online)]" />}
                  {(showLocalCamera || showRemoteCamera) && <Video size={12} className="text-[var(--c-online)]" />}
                </span>
              </div>
            );
          })}
        </div>
        {voice.error && (
          <p className="mt-3 max-w-md rounded bg-danger-soft px-2 py-1 text-xs" role="alert">
            {voice.error}
          </p>
        )}
        <div className="mt-4 max-w-md" data-testid="voice-mix">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">Per-person volume</p>
          {participants.filter((p) => p.userId !== boot.me).length === 0 && (
            <p className="text-xs text-muted">No one else is here yet. Volumes appear when others join.</p>
          )}
          {participants
            .filter((p) => p.userId !== boot.me)
            .map((p) => {
              const m = memberOf(p.userId);
              if (!m) return null;
              const vol = voice.volumes[p.userId] ?? 100;
              return (
                <div key={p.userId} className="flex items-center gap-2 py-1 text-sm" data-testid={`voice-volume-row-${p.userId}`}>
                  <span className="w-24 truncate text-primary">{m.name}</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={vol}
                    aria-label={`Volume for ${m.name}`}
                    data-testid={`voice-volume-${p.userId}`}
                    onChange={(e) => voice.setVolume(p.userId, Number(e.target.value))}
                    className="flex-1"
                  />
                  <span className="w-10 text-right text-xs tabular-nums text-muted">{vol}%</span>
                </div>
              );
            })}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2 border-t border-[var(--c-divider)] bg-[var(--c-side)] px-4 py-3 pb-safe" data-testid="voice-controls">
        <button
          type="button"
          onClick={voice.toggleMute}
          aria-pressed={voice.muted}
          aria-label={voice.muted ? "Unmute microphone" : "Mute microphone"}
          data-testid="voice-mute"
          className={`rounded-full p-2.5 ring-accent ${voice.muted ? "bg-[var(--c-dnd)] text-white" : "bg-input text-muted hover:text-primary"}`}
        >
          {voice.muted ? <MicOff size={18} /> : <Mic size={18} />}
        </button>
        <button
          type="button"
          onClick={voice.toggleDeafen}
          aria-pressed={voice.deafened}
          aria-label={voice.deafened ? "Undeafen" : "Deafen"}
          data-testid="voice-deafen"
          className={`rounded-full p-2.5 ring-accent ${voice.deafened ? "bg-[var(--c-dnd)] text-white" : "bg-input text-muted hover:text-primary"}`}
        >
          <Headphones size={18} />
        </button>
        <button
          type="button"
          onClick={() => void voice.toggleCamera()}
          aria-pressed={voice.cameraOn}
          aria-label={voice.cameraOn ? "Turn camera off" : "Turn camera on"}
          title={voice.canCamera ? "Toggle camera" : "Camera is not available in this browser"}
          data-testid="voice-camera"
          disabled={!voice.canCamera}
          className={`rounded-full p-2.5 ring-accent disabled:opacity-40 ${
            voice.cameraOn ? "bg-[var(--c-accent)] text-white" : "bg-input text-muted hover:text-primary"
          }`}
        >
          <Video size={18} />
        </button>
        <button
          type="button"
          onClick={() => void voice.toggleScreen()}
          aria-pressed={voice.screenSharing}
          aria-label={voice.screenSharing ? "Stop screen share" : "Share screen"}
          title={voice.canShareScreen ? "Share your screen" : "Screen share needs a desktop browser"}
          data-testid="voice-screen"
          disabled={!voice.canShareScreen}
          className={`rounded-full p-2.5 ring-accent disabled:opacity-40 ${
            voice.screenSharing ? "bg-[var(--c-accent)] text-white" : "bg-input text-muted hover:text-primary"
          }`}
        >
          <ScreenShare size={18} />
        </button>
        {voice.pttMode && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              voice.setPttHeld(true);
            }}
            onPointerUp={() => voice.setPttHeld(false)}
            onPointerCancel={() => voice.setPttHeld(false)}
            onPointerLeave={() => voice.setPttHeld(false)}
            aria-pressed={voice.pttHeld}
            data-testid="voice-ptt"
            className={`rounded-full px-4 py-2 text-xs font-semibold ring-accent ${
              voice.pttHeld ? "bg-[var(--c-online)] text-[#0b1f14]" : "bg-input text-primary"
            }`}
          >
            Hold to talk (Space)
          </button>
        )}
        <button
          type="button"
          onClick={() => void voice.leave()}
          aria-label="Leave voice channel"
          data-testid="voice-leave"
          className="rounded-full bg-[var(--c-dnd)] p-2.5 text-white ring-accent"
        >
          <PhoneOff size={18} />
        </button>
        <span className="hidden text-xs text-muted sm:inline" data-testid="voice-status">
          {voice.deafened ? "Deafened" : voice.muted ? "Muted" : voice.pttMode ? (voice.pttHeld ? "Talking…" : "Push to talk") : "Mic on"}
        </span>
      </div>
      {me && (
        <span className="sr-only" data-testid="voice-self">
          {me.name}
        </span>
      )}
    </div>
  );
}
