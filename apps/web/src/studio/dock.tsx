import { useEffect, useState } from "react";
import MuxPlayer from "@mux/mux-player-react";
import type { NowPlaying, Playback } from "./types";
import { Thumb } from "./ui";

export function Dock({ session, here, onClose }: { session: NowPlaying; here: boolean; onClose: () => void }) {
  const audio = session.playback.audio === true;
  const box = useStageBox(here && !audio);
  const placed = here && !audio && box;
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    setPaused(false);
  }, [session.title.id, session.kind]);

  return (
    <div
      className={placed ? "dock is-here" : audio ? "dock is-away is-audio" : "dock is-away"}
      style={placed ? { top: box.top, left: box.left, width: box.width, height: box.height } : here && !audio ? { opacity: 0, pointerEvents: "none" } : undefined}
    >
      {audio ? <div className="dock-cover"><Thumb title={session.title} /></div> : null}
      <div className="dock-media">
        <Media key={`${session.title.id}:${session.kind}`} playback={session.playback} title={session.title.name} audio={audio} />
      </div>
      {!placed && (
        <>
          <a className="dock-title" href={`/titre/${encodeURIComponent(session.title.id)}`}>
            {session.title.name}
            <small>{session.title.artistName}</small>
          </a>
          {audio ? null : <button className="ghost" type="button" onClick={() => setPaused(toggleMedia())}>{paused ? "Lecture" : "Pause"}</button>}
          <button className="ghost" type="button" onClick={onClose}>Fermer</button>
        </>
      )}
    </div>
  );
}

function toggleMedia() {
  const root = document.querySelector(".dock-media");
  const media = root?.querySelector("video, audio");
  if (media instanceof HTMLMediaElement) {
    if (media.paused) {
      void media.play();
      return false;
    }
    media.pause();
    return true;
  }
  const mux = root?.querySelector("mux-player") as (HTMLElement & { paused?: boolean; play?: () => Promise<void>; pause?: () => void }) | null;
  if (!mux?.play || !mux.pause) return false;
  if (mux.paused) {
    void mux.play();
    return false;
  }
  mux.pause();
  return true;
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
