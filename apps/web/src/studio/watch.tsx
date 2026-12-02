import { useEffect, useState } from "react";
import MuxPlayer from "@mux/mux-player-react";
import { api } from "../api";
import type { Playback, Title } from "./types";
import { ShareLinks, Spinner, Thumb, accessLabel } from "./ui";

function muxPlaybackId(playback: Playback) {
  const explicit = playback.playbackId?.trim();
  if (explicit && !explicit.startsWith("http")) return explicit;
  const fromUrl = playback.hlsUrl?.match(/stream\.mux\.com\/([^./?]+)/);
  return fromUrl?.[1] ?? null;
}

export function Watch({ id, catalog }: { id: string; catalog: Title[] }) {
  const [title, setTitle] = useState<Title | null>(catalog.find((item) => item.id === id) || null);
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const related = catalog.filter((item) => item.id !== id).slice(0, 8);
  const playbackId = playback ? muxPlaybackId(playback) : null;
  const [publicStream, setPublicStream] = useState<boolean | null>(null);

  useEffect(() => {
    if (!playbackId || !playback?.token) {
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
  }, [playbackId, playback?.token]);

  useEffect(() => {
    let cancel = false;
    api<Title>(`/api/titles/${encodeURIComponent(id)}`).then((next) => {
      if (!cancel) setTitle(next);
    }).catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, [id]);

  useEffect(() => {
    const lecture = new URLSearchParams(window.location.search).get("lecture");
    if (lecture === "bande-annonce") play("trailer");
  }, [id]);

  async function play(kind: "trailer" | "full") {
    if (pending) return;
    setPending(kind);
    setMessage("");
    try {
      const next = await api<Playback>(`/api/titles/${encodeURIComponent(id)}/playback?kind=${kind}`);
      setPlayback(next);
      if (!next.hlsUrl) setMessage(kind === "trailer" ? "Bande-annonce pas encore disponible." : "Le fichier n'est pas encore disponible.");
      if (kind === "full" && next.hlsUrl) {
        api(`/api/titles/${encodeURIComponent(id)}/plays`, { method: "POST", body: JSON.stringify({ secondsHeard: 0 }) }).catch(() => undefined);
      }
    } catch (error) {
      setPlayback(null);
      setMessage(error instanceof Error ? error.message : "Lecture impossible");
    } finally {
      setPending(null);
    }
  }

  async function share() {
    if (!title) return;
    const url = `${window.location.origin}/titre/${encodeURIComponent(title.id)}`;
    const text = `${title.name} — ${title.artistName} sur Ô musiki`;
    if (navigator.share) {
      try {
        await navigator.share({ title: title.name, text, url });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    setShareOpen((open) => !open);
  }

  return (
    <div className="yt-watch">
      <section>
        <div className="yt-stage">
          {playbackId && publicStream !== null ? (
            <MuxPlayer
              playbackId={playbackId}
              tokens={playback?.token && publicStream === false ? { playback: playback.token } : undefined}
              streamType="on-demand"
              autoPlay
              accentColor="#e254d4"
              metadataVideoId={title?.id}
              metadataVideoTitle={title?.name}
              title={title?.name}
            />
          ) : playback?.hlsUrl?.includes(".m3u8") ? (
            <video src={playback.hlsUrl} controls autoPlay />
          ) : playback?.hlsUrl ? (
            <audio src={playback.hlsUrl} controls autoPlay />
          ) : title ? (
            <Thumb title={title} />
          ) : null}
        </div>
        {title ? (
          <>
            <h1>{title.name}</h1>
            <p className="yt-byline">
              {title.artistName}
              {title.genre ? ` · ${title.genre}` : ""}
              {title.country ? ` · ${title.country}` : ""}
              {typeof title.stats?.plays === "number" ? ` · ${title.stats.plays} lecture${title.stats.plays > 1 ? "s" : ""}` : ""}
              {` · ${accessLabel(title.access)}`}
            </p>
            {title.description && <p className="yt-description">{title.description}</p>}
          </>
        ) : (
          <h1>Chargement…</h1>
        )}
        {message && <p className="banner">{message}</p>}
        <div className="yt-actions">
          <button className={pending === "trailer" ? "ghost is-busy" : "ghost"} type="button" disabled={pending !== null} onClick={() => play("trailer")}>
            {pending === "trailer" && <Spinner />}
            {pending === "trailer" ? "Bande-annonce…" : "Bande-annonce"}
          </button>
          <button className={pending === "full" ? "primary is-busy" : "primary"} type="button" disabled={pending !== null} onClick={() => play("full")}>
            {pending === "full" && <Spinner />}
            {pending === "full" ? "Lecture…" : "Écouter"}
          </button>
          <button className="ghost" type="button" disabled={pending !== null || !title} onClick={share}>Partager</button>
        </div>
        {shareOpen && title && <ShareLinks title={title} />}
      </section>
      <aside className="yt-related" aria-label="À suivre">
        <h2>À suivre</h2>
        {related.length === 0 && <p className="empty">Aucun autre titre.</p>}
        {related.map((item) => (
          <a className="yt-related-card" key={item.id} href={`/titre/${encodeURIComponent(item.id)}`}>
            <Thumb title={item} />
            <div>
              <strong>{item.name}</strong>
              <span>{item.artistName}</span>
            </div>
          </a>
        ))}
      </aside>
    </div>
  );
}
