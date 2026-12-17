import { useEffect, useState } from "react";
import MuxPlayer from "@mux/mux-player-react";
import { api } from "../api";
import type { NowPlaying, Playback, Title } from "./types";

export function Dock({
  session,
  queue,
  here,
  expanded,
  onSession,
}: {
  session: NowPlaying;
  queue: Title[];
  here: boolean;
  expanded: boolean;
  onSession: (session: NowPlaying) => void;
}) {
  const audio = session.playback.audio === true;
  const box = useStageBox(here && !audio);
  const placed = here && !audio && box;
  const play = useTransport(`${session.title.id}:${session.kind}`);
  const [skipping, setSkipping] = useState(false);
  const played = play.duration > 0 ? `${Math.min(100, (play.current / play.duration) * 100)}%` : "0%";
  const href = `/titre/${encodeURIComponent(session.title.id)}`;

  async function skip(direction: -1 | 1) {
    if (skipping || queue.length < 2) return;
    const index = queue.findIndex((item) => item.id === session.title.id);
    const start = index < 0 ? (direction > 0 ? -1 : 0) : index;
    const title = queue[(start + direction + queue.length) % queue.length];
    if (!title || title.id === session.title.id) return;
    setSkipping(true);
    try {
      const playback = await api<Playback>(`/api/titles/${encodeURIComponent(title.id)}/playback?kind=${session.kind}`);
      if (!playback.hlsUrl) return;
      onSession({ title, kind: session.kind, playback });
      if (session.kind === "full") {
        api(`/api/titles/${encodeURIComponent(title.id)}/plays`, { method: "POST", body: JSON.stringify({ secondsHeard: 0 }) }).catch(() => undefined);
      }
    } catch {
      return;
    } finally {
      setSkipping(false);
    }
  }

  return (
    <div
      className={placed ? "dock is-here" : "dock is-away"}
      style={placed ? { top: box.top, left: box.left, width: box.width, height: box.height } : here && !audio ? { opacity: 0, pointerEvents: "none" } : undefined}
    >
      <div className="dock-media" aria-hidden={placed ? undefined : true}>
        <Media key={`${session.title.id}:${session.kind}`} playback={session.playback} title={session.title.name} audio={audio} />
      </div>
      {!placed && !expanded && (
        <>
          <a className="dock-id" href={href}>
            <span className="dock-art">
              {session.title.coverUrl ? <img src={session.title.coverUrl} alt="" /> : <span aria-hidden="true">Ô</span>}
            </span>
            <span className="dock-name">
              <strong>{session.title.name}</strong>
              <small>{session.title.artistName}</small>
            </span>
          </a>
          <div className="dock-progress">
            <span>{clock(play.current)}</span>
            <input
              type="range"
              min={0}
              max={play.duration || 0}
              step={0.1}
              value={Math.min(play.current, play.duration || 0)}
              style={{ ["--played" as string]: played }}
              aria-label="Position de lecture"
              onChange={(event) => play.seek(Number(event.target.value))}
            />
            <span>{clock(play.duration)}</span>
          </div>
          <div className="dock-controls">
            <button type="button" aria-label="Titre précédent" disabled={queue.length < 2 || skipping} onClick={() => void skip(-1)}>
              <Icon name="previous" />
            </button>
            <button className="dock-play" type="button" aria-label={play.paused ? "Lecture" : "Pause"} onClick={play.toggle}>
              <Icon name={play.paused ? "play" : "pause"} />
            </button>
            <button type="button" aria-label="Titre suivant" disabled={queue.length < 2 || skipping} onClick={() => void skip(1)}>
              <Icon name="next" />
            </button>
            <button className="dock-volume" type="button" aria-label={play.muted ? "Activer le son" : "Couper le son"} aria-pressed={play.muted} onClick={play.mute}>
              <Icon name={play.muted ? "muted" : "volume"} />
            </button>
            <a className="dock-expand" href={href} aria-label="Ouvrir le titre">
              <Icon name="expand" />
            </a>
          </div>
        </>
      )}
    </div>
  );
}

export function useTransport(key: string) {
  const [play, setPlay] = useState({ current: 0, duration: 0, paused: false, muted: false });

  useEffect(() => {
    let frame = 0;
    const read = () => {
      const media = findMedia();
      if (media) {
        const duration = Number.isFinite(media.duration) ? media.duration : 0;
        const current = Number.isFinite(media.currentTime) ? media.currentTime : 0;
        setPlay((prev) => (
          Math.abs(prev.current - current) < 0.2 && Math.abs(prev.duration - duration) < 0.2 && prev.paused === media.paused && prev.muted === media.muted
            ? prev
            : { current, duration, paused: media.paused, muted: media.muted }
        ));
      }
      frame = window.requestAnimationFrame(read);
    };
    frame = window.requestAnimationFrame(read);
    return () => window.cancelAnimationFrame(frame);
  }, [key]);

  return {
    ...play,
    toggle() {
      const media = findMedia();
      if (!media) return;
      if (media.paused) void media.play();
      else media.pause();
    },
    seek(value: number) {
      const media = findMedia();
      if (!media) return;
      media.currentTime = value;
      setPlay((prev) => ({ ...prev, current: value }));
    },
    mute() {
      const media = findMedia();
      if (!media) return;
      media.muted = !media.muted;
      setPlay((prev) => ({ ...prev, muted: media.muted }));
    },
  };
}

function findMedia() {
  const root = document.querySelector(".dock-media");
  const native = root?.querySelector("video, audio");
  if (native instanceof HTMLMediaElement) return native;
  const mux = root?.querySelector("mux-player");
  if (mux && "paused" in mux && "play" in mux) return mux as HTMLMediaElement;
  return null;
}

function clock(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const minutes = Math.floor(seconds / 60);
  const rest = Math.floor(seconds % 60);
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

function Icon({ name }: { name: "previous" | "next" | "play" | "pause" | "volume" | "muted" | "expand" }) {
  const paths = {
    previous: "M6 6h2v12H6zm3.5 6 8.5 6V6z",
    next: "M16 6h2v12h-2zM6 6v12l8.5-6z",
    play: "M8 5v14l12-7z",
    pause: "M6 5h4v14H6zm8 0h4v14h-4z",
    volume: "M4 9v6h4l5 4V5L8 9zm11.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4z",
    muted: "M4 9v6h4l5 4V5L8 9zm12.2-2.2-1.4 1.4L17.2 10.6 14.8 13l1.4 1.4 2.4-2.4 2.4 2.4 1.4-1.4-2.4-2.4 2.4-2.4-1.4-1.4-2.4 2.4z",
    expand: "M7.4 14.6 12 10l4.6 4.6 1.4-1.4L12 7.2l-6 6z",
  };
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path fill="currentColor" d={paths[name]} />
    </svg>
  );
}

function useStageBox(here: boolean) {
  const [box, setBox] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  useEffect(() => {
    if (!here) {
      setBox(null);
      return;
    }
    const node = document.querySelector("[data-player-slot]");
    if (!(node instanceof HTMLElement)) return;
    const read = () => {
      const rect = node.getBoundingClientRect();
      const next = { top: rect.top, left: rect.left, width: rect.width, height: rect.height };
      setBox((prev) => (
        prev
        && Math.abs(prev.top - next.top) < 0.5
        && Math.abs(prev.left - next.left) < 0.5
        && Math.abs(prev.width - next.width) < 0.5
        && Math.abs(prev.height - next.height) < 0.5
          ? prev
          : next
      ));
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(node);
    window.addEventListener("scroll", read, true);
    window.addEventListener("resize", read);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", read, true);
      window.removeEventListener("resize", read);
    };
  }, [here]);
  return box;
}

function muxPlaybackId(playback: Playback) {
  const explicit = playback.playbackId?.trim();
  if (explicit && !explicit.startsWith("http")) return explicit;
  const fromUrl = playback.hlsUrl?.match(/stream\.mux\.com\/([^./?]+)/);
  return fromUrl?.[1] ?? null;
}

function Media({ playback, title, audio }: { playback: Playback; title: string; audio: boolean }) {
  const playbackId = muxPlaybackId(playback);
  const [publicStream, setPublicStream] = useState<boolean | null>(playbackId && !playback.token ? true : null);

  useEffect(() => {
    if (!playbackId || !playback.token) {
      setPublicStream(playbackId ? true : null);
      return;
    }
    let cancel = false;
    setPublicStream(null);
    fetch(`https://stream.mux.com/${playbackId}.m3u8`)
      .then((response) => {
        if (!cancel) setPublicStream(response.ok);
      })
      .catch(() => {
        if (!cancel) setPublicStream(false);
      });
    return () => {
      cancel = true;
    };
  }, [playbackId, playback.token]);

  if (playbackId && publicStream !== null) {
    return (
      <MuxPlayer
        audio={audio}
        playbackId={playbackId}
        tokens={playback.token && publicStream === false ? { playback: playback.token } : undefined}
        streamType="on-demand"
        autoPlay
        accentColor="#e254d4"
        metadataVideoTitle={title}
        title={title}
      />
    );
  }
  if (audio && playback.hlsUrl) return <audio src={playback.hlsUrl} controls autoPlay />;
  if (playback.hlsUrl?.includes(".m3u8")) return <video src={playback.hlsUrl} controls autoPlay playsInline />;
  if (playback.hlsUrl) return <audio src={playback.hlsUrl} controls autoPlay />;
  return null;
}
