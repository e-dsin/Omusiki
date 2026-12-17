import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api";
import { useTransport } from "./dock";
import { navigate } from "./route";
import type { Library, NowPlaying, Playback, PlaylistSummary, Title } from "./types";
import { ShareLinks, Spinner } from "./ui";

export function Watch({
  id,
  catalog,
  session,
  onSession,
  onFavorite,
  onClose,
}: {
  id: string;
  catalog: Title[];
  session: NowPlaying | null;
  onSession: (session: NowPlaying) => void;
  onFavorite: () => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState<Title | null>(catalog.find((item) => item.id === id) || null);
  const [favorite, setFavorite] = useState<boolean | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const [listsOpen, setListsOpen] = useState(false);
  const [lists, setLists] = useState<PlaylistSummary[] | null>(null);
  const [listName, setListName] = useState("");
  const queue = catalog;
  const suggestions = catalog.filter((item) => item.id !== id).slice(0, 8);
  const playingHere = session?.title.id === id;
  const videoHere = playingHere && session?.playback.audio !== true;
  const starred = favorite ?? Boolean(title?.favorite);
  const live = useTransport(session ? `${session.title.id}:${session.kind}` : "idle");
  const current = playingHere ? live.current : 0;
  const duration = playingHere ? live.duration : 0;
  const played = duration > 0 ? `${Math.min(100, (current / duration) * 100)}%` : "0%";

  useEffect(() => {
    let cancel = false;
    setFavorite(null);
    setLists(null);
    setListsOpen(false);
    setShareOpen(false);
    setMessage("");
    api<Title>(`/api/titles/${encodeURIComponent(id)}`).then((next) => {
      if (cancel) return;
      setTitle(next);
      setFavorite(Boolean(next.favorite));
    }).catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, [id]);

  useEffect(() => {
    const lecture = new URLSearchParams(window.location.search).get("lecture");
    if (lecture === "bande-annonce") void play("trailer");
  }, [id]);

  async function playAt(target: Title, kind: "trailer" | "full") {
    if (pending) return;
    setPending(kind);
    setMessage("");
    try {
      const next = await api<Playback>(`/api/titles/${encodeURIComponent(target.id)}/playback?kind=${kind}`);
      if (!next.hlsUrl) {
        setMessage(kind === "trailer" ? "Bande-annonce pas encore disponible." : "Le fichier n'est pas encore disponible.");
        return;
      }
      onSession({ title: target, kind, playback: next });
      if (kind === "full") {
        api(`/api/titles/${encodeURIComponent(target.id)}/plays`, { method: "POST", body: JSON.stringify({ secondsHeard: 0 }) }).catch(() => undefined);
      }
      if (target.id !== id) navigate(`/titre/${encodeURIComponent(target.id)}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Lecture impossible");
    } finally {
      setPending(null);
    }
  }

  function play(kind: "trailer" | "full") {
    const currentTitle = title || catalog.find((item) => item.id === id);
    if (!currentTitle) return;
    void playAt(currentTitle, kind);
  }

  function step(direction: -1 | 1) {
    if (queue.length < 2) return;
    const index = queue.findIndex((item) => item.id === id);
    const start = index < 0 ? (direction > 0 ? -1 : 0) : index;
    const next = queue[(start + direction + queue.length) % queue.length];
    if (!next || next.id === id) return;
    void playAt(next, session?.kind || "full");
  }

  async function copyLink() {
    if (!title) return;
    const url = `${window.location.origin}/titre/${encodeURIComponent(title.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Lien copié.");
    } catch {
      setShareOpen(true);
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

  async function toggleFavorite() {
    if (!title || pending) return;
    setPending("favorite");
    setMessage("");
    try {
      if (starred) {
        await api(`/api/favorites/${encodeURIComponent(title.id)}`, { method: "DELETE" });
        setFavorite(false);
      } else {
        await api(`/api/favorites/${encodeURIComponent(title.id)}`, { method: "POST", body: "{}" });
        setFavorite(true);
      }
      onFavorite();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Favori impossible");
    } finally {
      setPending(null);
    }
  }

  async function openLists() {
    setListsOpen((open) => !open);
    if (lists) return;
    try {
      const library = await api<Library>("/api/library");
      setLists(library.playlists);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Listes indisponibles");
    }
  }

  async function addTo(list: PlaylistSummary) {
    if (!title || pending) return;
    setPending("list");
    setMessage("");
    try {
      await api(`/api/playlists/${encodeURIComponent(list.id)}/items`, {
        method: "POST",
        body: JSON.stringify({ titleId: title.id }),
      });
      setMessage(`Ajouté à « ${list.name} ».`);
      setListsOpen(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Ajout impossible");
    } finally {
      setPending(null);
    }
  }

  async function createList(event: FormEvent) {
    event.preventDefault();
    const next = listName.trim();
    if (!title || !next || pending) return;
    setPending("list");
    setMessage("");
    try {
      const created = await api<PlaylistSummary>("/api/playlists", { method: "POST", body: JSON.stringify({ name: next }) });
      await api(`/api/playlists/${encodeURIComponent(created.id)}/items`, {
        method: "POST",
        body: JSON.stringify({ titleId: title.id }),
      });
      setListName("");
      setLists((current) => [{ ...created, count: 1 }, ...(current || [])]);
      setMessage(`Ajouté à « ${created.name} ».`);
      setListsOpen(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Création impossible");
    } finally {
      setPending(null);
    }
  }

  const plays = typeof title?.stats?.plays === "number" ? title.stats.plays : null;

  return (
    <div className="player">
      <header className="player-top">
        <a className="player-brand" href="/">
          <span className="mark" aria-hidden="true">Ô</span>
          <strong>Ô musiki</strong>
          <span>Player</span>
        </a>
        <div className="player-window">
          <button type="button" aria-label="Réduire le lecteur" onClick={() => navigate("/")}>
            <Glyph name="down" />
          </button>
          <button type="button" aria-label="Fermer le lecteur" onClick={() => { onClose(); navigate("/"); }}>
            <Glyph name="close" />
          </button>
        </div>
      </header>
      <div className="player-body">
        <section className="player-stage" aria-label="Lecture">
          <div className="player-art" {...(videoHere ? { "data-player-slot": "" } : {})}>
            {videoHere || !title ? null : <Cover title={title} />}
          </div>
          {title ? (
            <>
              <h1>{title.name}</h1>
              <p className="player-artist">{title.artistName}</p>
              <p className="player-meta">
                {[title.genre, title.album, title.country].filter(Boolean).join(" · ")}
                {plays !== null && <span> · {plays.toLocaleString("fr-FR")} écoute{plays > 1 ? "s" : ""}</span>}
              </p>
            </>
          ) : <h1>Chargement…</h1>}
          <div className="player-progress">
            <span>{clock(current)}</span>
            <input
              type="range"
              min={0}
              max={duration || 0}
              step={0.1}
              value={Math.min(current, duration || 0)}
              style={{ ["--played" as string]: played }}
              aria-label="Position de lecture"
              disabled={!playingHere}
              onChange={(event) => live.seek(Number(event.target.value))}
            />
            <span>{clock(duration)}</span>
          </div>
          <div className="player-transport">
            <button type="button" aria-label="Titre précédent" disabled={queue.length < 2 || pending !== null} onClick={() => step(-1)}>
              <Glyph name="previous" />
            </button>
            <button
              className="player-play"
              type="button"
              aria-label={playingHere && !live.paused ? "Pause" : "Lecture"}
              disabled={pending !== null || !title}
              onClick={() => (playingHere ? live.toggle() : play("full"))}
            >
              {pending === "full" ? <Spinner /> : <Glyph name={playingHere && !live.paused ? "pause" : "play"} />}
            </button>
            <button type="button" aria-label="Titre suivant" disabled={queue.length < 2 || pending !== null} onClick={() => step(1)}>
              <Glyph name="next" />
            </button>
          </div>
          <div className="player-tools">
            <button type="button" aria-label={starred ? "Retirer des favoris" : "Ajouter aux favoris"} aria-pressed={starred} disabled={pending !== null || !title} onClick={toggleFavorite}>
              {pending === "favorite" ? <Spinner /> : <Glyph name={starred ? "heart-on" : "heart"} />}
            </button>
            <button type="button" aria-label="Partager" disabled={!title} onClick={() => void share()}><Glyph name="share" /></button>
            <button type="button" aria-label="Copier le lien" disabled={!title} onClick={() => void copyLink()}><Glyph name="link" /></button>
            <button type="button" aria-label="Ajouter à une liste" aria-expanded={listsOpen} disabled={!title} onClick={() => void openLists()}><Glyph name="list" /></button>
            <button type="button" aria-label="Bande-annonce" disabled={pending !== null || !title} onClick={() => play("trailer")}><Glyph name="clip" /></button>
            <button className="player-volume" type="button" aria-label={live.muted ? "Activer le son" : "Couper le son"} aria-pressed={playingHere && live.muted} disabled={!playingHere} onClick={live.mute}>
              <Glyph name={playingHere && live.muted ? "muted" : "volume"} />
              <span style={{ ["--level" as string]: playingHere && live.muted ? "0%" : "70%" }} />
            </button>
          </div>
          {message && <p className="banner">{message}</p>}
          {listsOpen && (
            <div className="player-lists">
              <form onSubmit={createList}>
                <input value={listName} onChange={(event) => setListName(event.target.value)} maxLength={60} placeholder="Nouvelle liste" disabled={pending !== null} />
                <button className="primary" type="submit" disabled={pending !== null || !listName.trim()}>Créer et ajouter</button>
              </form>
              {lists && lists.length === 0 && <p className="empty">Aucune liste pour le moment.</p>}
              {lists?.map((list) => (
                <button key={list.id} type="button" disabled={pending !== null} onClick={() => addTo(list)}>{list.name}</button>
              ))}
            </div>
          )}
          {shareOpen && title && <ShareLinks title={title} />}
        </section>
        <aside className="player-queue" aria-label="File d'attente">
          <h2><Glyph name="list" /> File d'attente ({queue.length})</h2>
          {queue.length === 0 && <p className="empty">La file est vide.</p>}
          {queue.map((item) => (
            <button key={item.id} className={item.id === id ? "player-row is-current" : "player-row"} type="button" onClick={() => { if (!(item.id === id && playingHere)) void playAt(item, session?.kind || "full"); }}>
              <Cover title={item} />
              <span>
                <strong>{item.name}</strong>
                <small>{item.artistName}</small>
              </span>
              {item.id === id && playingHere && <i aria-hidden="true" />}
            </button>
          ))}
        </aside>
        <aside className="player-suggest" aria-label="Suggestions">
          <h2><Glyph name="flame" /> Suggestions</h2>
          {suggestions.length === 0 && <p className="empty">Aucune suggestion.</p>}
          {suggestions.map((item) => (
            <button key={item.id} className="player-row" type="button" onClick={() => void playAt(item, session?.kind || "full")}>
              <Cover title={item} />
              <span>
                <strong>{item.name}</strong>
                <small>
                  {item.artistName}
                  {typeof item.stats?.plays === "number" ? ` · ${item.stats.plays.toLocaleString("fr-FR")} écoutes` : ""}
                </small>
              </span>
            </button>
          ))}
        </aside>
      </div>
    </div>
  );
}

function Cover({ title }: { title: Title }) {
  if (title.coverUrl) return <img src={title.coverUrl} alt="" />;
  return <span className="player-mark" aria-hidden="true">Ô</span>;
}

function clock(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const minutes = Math.floor(seconds / 60);
  const rest = Math.floor(seconds % 60);
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

function Glyph({ name }: { name: "down" | "close" | "previous" | "next" | "play" | "pause" | "heart" | "heart-on" | "share" | "link" | "list" | "clip" | "volume" | "muted" | "flame" }) {
  const paths = {
    down: "M7.4 9.4 12 14l4.6-4.6 1.4 1.4-6 6-6-6z",
    close: "M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z",
    previous: "M6 6h2v12H6zm3.5 6 8.5 6V6z",
    next: "M16 6h2v12h-2zM6 6v12l8.5-6z",
    play: "M8 5v14l12-7z",
    pause: "M6 5h4v14H6zm8 0h4v14h-4z",
    heart: "M12 19s-7-4.4-7-9a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 4.6-7 9-7 9z",
    "heart-on": "M12 19s-7-4.4-7-9a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 4.6-7 9-7 9z",
    share: "M18 16a3 3 0 0 0-2.4 1.2L8.9 13.6a3 3 0 0 0 0-3.2l6.7-3.6A3 3 0 1 0 15 5a3 3 0 0 0 .1.8L8.4 9.4a3 3 0 1 0 0 5.2l6.7 3.6A3 3 0 1 0 18 16z",
    link: "M10 13a5 5 0 0 0 7.1.1l2-2a5 5 0 0 0-7.1-7.1l-1.2 1.2 1.4 1.4 1.2-1.2a3 3 0 1 1 4.2 4.2l-2 2a3 3 0 0 1-4.2-.1zM14 11a5 5 0 0 0-7.1-.1l-2 2a5 5 0 0 0 7.1 7.1l1.2-1.2-1.4-1.4-1.2 1.2a3 3 0 1 1-4.2-4.2l2-2a3 3 0 0 1 4.2.1z",
    list: "M4 6h2v2H4zm4 0h12v2H8zM4 11h2v2H4zm4 0h12v2H8zM4 16h2v2H4zm4 0h12v2H8z",
    clip: "M4 7h10v10H4zm12 2 4-2v10l-4-2z",
    volume: "M4 9v6h4l5 4V5L8 9zm11.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4z",
    muted: "M4 9v6h4l5 4V5L8 9zm12.2-2.2-1.4 1.4L17.2 10.6 14.8 13l1.4 1.4 2.4-2.4 2.4 2.4 1.4-1.4-2.4-2.4 2.4-2.4-1.4-1.4-2.4 2.4z",
    flame: "M12 3s1 3 1 5c2-1 3-3 3-3s2 3 2 6a6 6 0 1 1-12 0c0-2 1-4 2-5 0 2 1 3 2 3 0-2 2-6 2-6z",
  };
  const filled = name === "heart-on" || name === "play" || name === "pause" || name === "previous" || name === "next" || name === "flame";
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path fill={filled ? "currentColor" : "none"} stroke={filled ? "none" : "currentColor"} strokeWidth={filled ? 0 : 1.6} d={paths[name]} />
    </svg>
  );
}
