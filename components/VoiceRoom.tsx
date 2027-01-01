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

/** Voice channel room: join/leave, participants, mute, deafen, push to talk, screen share. Stage channels: speakers and a listening audience with raise hand. */
export default function VoiceRoom({ channel }: { channel: Channel }) {
  const { boot, voice, toast, canChannel } = useApp();
  const joined = voice.channelId === channel.id;
  const participants = voice.rooms[channel.id] ?? [];
  const memberOf = (id: string) => boot.members.find((m) => m.id === id);
  const me = memberOf(boot.me);
  const isStage = channel.type === "stage";
  const myP = participants.find((p) => p.userId === boot.me);
  const myRole: "speaker" | "audience" = isStage ? myP?.role ?? "audience" : "speaker";
  const speakers = isStage ? participants.filter((p) => (p.role ?? "speaker") === "speaker") : participants;
  const audience = isStage
    ? participants
        .filter((p) => (p.role ?? "speaker") === "audience")
        .slice()
        .sort((a, b) => Number(!!b.handRaised) - Number(!!a.handRaised))
    : [];
  const canModerate = isStage && !!channel.guildId && canChannel(channel.id, "MOVE_MEMBERS");
  const speakerOnly = isStage && myRole !== "speaker";

  // If the server mutes us (moved to the audience, or joined as a listener), turn the local microphone off.
  useEffect(() => {
    if (joined && isStage && myP?.muted && !voice.muted) voice.toggleMute();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joined, isStage, myP?.muted, voice.muted]);

  async function stageAction(payload: Record<string, unknown>, okMsg?: string) {
    const res = await fetch("/api/voice", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) toast(data.error ?? "Stage action failed");
    else if (okMsg) toast(okMsg);
  }

  if (!joined) {
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center" data-testid="chat-area">
        <Volume2 size={48} className="text-muted" />
        <h2 className="text-xl font-semibold text-header">
          {isStage ? "Stage · " : ""}
          {channel.name}
        </h2>
        {channel.topic && <p className="max-w-sm text-sm text-muted">{channel.topic}</p>}
        {participants.length > 0 ? (
          <div className="flex flex-col items-center gap-1.5" data-testid="voice-waiting-list">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">
              {isStage ? `${speakers.length} on stage · ${audience.length} listening` : `${participants.length} in voice`}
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
          <p className="max-w-sm text-sm text-muted">
            {isStage ? "The stage is empty. Join to open the stage and speak." : "Nobody is in voice right now. Join to start a call with the server."}
          </p>
        )}
        <button
          type="button"
          onClick={() => void voice.join(channel.id)}
          disabled={voice.connecting}
          data-testid="voice-join"
          className="mt-2 rounded-lg bg-[var(--c-online)] px-4 py-2 text-sm font-semibold text-[#0b1f14] ring-accent disabled:opacity-60"
        >
          {voice.connecting ? "Connecting…" : isStage ? "Join Stage" : "Join Voice"}
        </button>
        {isStage && (
          <p className="max-w-sm text-[11px] text-muted">
            The first person on the stage speaks. Everyone else joins the audience and can raise a hand to speak.
          </p>
        )}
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

  const tileIds = isStage ? speakers.map((p) => p.userId) : [boot.me, ...participants.map((p) => p.userId).filter((id) => id !== boot.me)];

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col" data-testid="chat-area">
      <div className="min-h-0 flex-1 overflow-y-auto p-4 scroll-thin">
        <div className="mb-3 flex items-center gap-2">
          <span className="flex items-center gap-1.5 rounded-full bg-[var(--c-online-soft)] px-2.5 py-1 text-[12px] font-semibold text-[var(--c-online)]">
            <Volume2 size={13} /> {isStage ? "Stage connected" : "Voice connected"}
          </span>
          {isStage && (
            <span className="rounded-full bg-input px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-primary" data-testid="stage-role">
              {myRole === "speaker" ? "Speaker" : "Audience"}
            </span>
          )}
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
          {isStage && tileIds.length === 0 && (
            <p className="text-sm text-muted" data-testid="stage-no-speakers">
              No speakers on stage yet.
            </p>
          )}
        </div>
        {isStage && (
          <div className="mt-4 rounded-xl border border-[var(--c-divider)] bg-[var(--c-side)] p-3" data-testid="stage-panel">
            {myRole === "audience" ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-primary">You are in the audience.</span>
                <button
                  type="button"
                  data-testid="stage-raise-hand"
                  onClick={() => void stageAction({ action: "raiseHand", raised: !myP?.handRaised }, myP?.handRaised ? "Hand lowered" : "Hand raised. A speaker can invite you up.")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ring-accent ${
                    myP?.handRaised ? "bg-[var(--c-idle)] text-[#1f1500]" : "bg-input text-primary"
                  }`}
                >
                  {myP?.handRaised ? "Lower Hand" : "Raise Hand"}
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-primary">You are on stage as a speaker.</span>
                <button
                  type="button"
                  data-testid="stage-step-down"
                  onClick={() => void stageAction({ action: "moveToAudience", channelId: channel.id, userId: boot.me }, "You moved to the audience")}
                  className="rounded-lg bg-input px-3 py-1.5 text-xs font-semibold text-primary ring-accent"
                >
                  Step Down
                </button>
              </div>
            )}
            {canModerate && speakers.some((p) => p.userId !== boot.me) && (
              <div className="mt-2 flex flex-wrap items-center gap-2" data-testid="stage-speaker-moderate">
                {speakers
                  .filter((p) => p.userId !== boot.me)
                  .map((p) => {
                    const m = memberOf(p.userId);
                    if (!m) return null;
                    return (
                      <button
                        key={p.userId}
                        type="button"
                        data-testid={`stage-demote-${p.userId}`}
                        onClick={() => void stageAction({ action: "moveToAudience", channelId: channel.id, userId: p.userId }, `${m.name} moved to the audience`)}
                        className="rounded-lg bg-input px-2.5 py-1 text-xs text-primary ring-accent"
                      >
                        Move {m.name} to audience
                      </button>
                    );
                  })}
              </div>
            )}
            <p className="mb-1 mt-3 text-[11px] font-semibold uppercase tracking-wide text-muted">Speakers · {speakers.length}</p>
            <div className="mb-2 flex flex-wrap gap-1.5" data-testid="stage-speakers">
              {speakers.length === 0 && <span className="text-xs text-muted">No speakers on stage.</span>}
              {speakers.map((p) => {
                const m = memberOf(p.userId);
                if (!m) return null;
                return (
                  <span
                    key={p.userId}
                    data-testid={`stage-speaker-${p.userId}`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-input px-2.5 py-1 text-xs text-primary"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--c-online)]" />
                    {m.name}
                    {p.userId === boot.me ? " (you)" : ""}
                  </span>
                );
              })}
            </div>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
              Audience · {audience.length}
            </p>
            {audience.length === 0 && <p className="text-xs text-muted">No one is in the audience.</p>}
            {audience.map((p) => {
              const m = memberOf(p.userId);
              if (!m) return null;
              return (
                <div key={p.userId} className="flex items-center gap-2 py-1 text-sm" data-testid={`stage-audience-${p.userId}`}>
                  <Avatar name={m.name} color={m.color} size={22} presence={presenceOf(m)} bot={m.bot} />
                  <span className="min-w-0 flex-1 truncate text-primary">
                    {m.name}
                    {p.userId === boot.me ? " (you)" : ""}
                  </span>
                  {p.handRaised && (
                    <span className="text-xs text-[var(--c-idle)]" data-testid={`stage-hand-${p.userId}`}>
                      ✋ Hand raised
                    </span>
                  )}
                  {p.handRaised && (myRole === "speaker" || canModerate) && (
                    <>
                      <button
                        type="button"
                        data-testid={`stage-approve-${p.userId}`}
                        onClick={() => void stageAction({ action: "approveSpeaker", channelId: channel.id, userId: p.userId }, `${m.name} is now a speaker`)}
                        className="rounded-lg bg-[var(--c-accent)] px-2.5 py-1 text-xs font-semibold text-white ring-accent"
                      >
                        Invite to speak
                      </button>
                      <button
                        type="button"
                        data-testid={`stage-deny-${p.userId}`}
                        onClick={() => void stageAction({ action: "denySpeaker", channelId: channel.id, userId: p.userId }, `Denied ${m.name}'s request to speak`)}
                        className="rounded-lg bg-input px-2.5 py-1 text-xs font-semibold text-primary ring-accent"
                      >
                        Deny
                      </button>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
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
          disabled={speakerOnly}
          title={speakerOnly ? "Only speakers can use the microphone. Raise your hand to speak." : undefined}
          className={`rounded-full p-2.5 ring-accent disabled:opacity-40 ${voice.muted ? "bg-[var(--c-dnd)] text-white" : "bg-input text-muted hover:text-primary"}`}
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
          disabled={!voice.canCamera || speakerOnly}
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
          disabled={!voice.canShareScreen || speakerOnly}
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
        {isStage && myRole === "audience" && (
          <button
            type="button"
            data-testid="stage-hand-control"
            onClick={() => void stageAction({ action: "raiseHand", raised: !myP?.handRaised }, myP?.handRaised ? "Hand lowered" : "Hand raised. A speaker can invite you up.")}
            aria-pressed={!!myP?.handRaised}
            className={`rounded-full px-4 py-2 text-xs font-semibold ring-accent ${
              myP?.handRaised ? "bg-[var(--c-idle)] text-[#1f1500]" : "bg-input text-primary"
            }`}
          >
            {myP?.handRaised ? "Lower Hand" : "Raise Hand"}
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
