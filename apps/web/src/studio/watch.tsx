import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api";
import type { Library, NowPlaying, Playback, PlaylistSummary, Title } from "./types";
import { ArtistLine, ShareLinks, Spinner, Thumb, accessLabel } from "./ui";

export function Watch({
  id,
  catalog,
  session,
  onSession,
  onFavorite,
}: {
  id: string;
  catalog: Title[];
  session: NowPlaying | null;
  onSession: (session: NowPlaying) => void;
  onFavorite: () => void;
}) {
  const [title, setTitle] = useState<Title | null>(catalog.find((item) => item.id === id) || null);
  const [favorite, setFavorite] = useState<boolean | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const [listsOpen, setListsOpen] = useState(false);
  const [lists, setLists] = useState<PlaylistSummary[] | null>(null);
  const [listName, setListName] = useState("");
  const related = catalog.filter((item) => item.id !== id).slice(0, 8);
  const playingHere = session?.title.id === id;
  const videoHere = playingHere && session?.playback.audio !== true;
  const starred = favorite ?? Boolean(title?.favorite);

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

  async function play(kind: "trailer" | "full") {
    if (pending) return;
    setPending(kind);
    setMessage("");
    try {
      const next = await api<Playback>(`/api/titles/${encodeURIComponent(id)}/playback?kind=${kind}`);
      if (!next.hlsUrl) {
        setMessage(kind === "trailer" ? "Bande-annonce pas encore disponible." : "Le fichier n'est pas encore disponible.");
        return;
      }
      const current = title || catalog.find((item) => item.id === id) || await api<Title>(`/api/titles/${encodeURIComponent(id)}`);
      setTitle(current);
      onSession({ title: current, kind, playback: next });
      if (kind === "full") {
        api(`/api/titles/${encodeURIComponent(id)}/plays`, { method: "POST", body: JSON.stringify({ secondsHeard: 0 }) }).catch(() => undefined);
      }
    } catch (error) {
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

  return (
    <div className="yt-watch">
      <section>
        <div className="yt-stage" {...(videoHere ? { "data-player-slot": "" } : {})}>
          {videoHere || !title ? null : <Thumb title={title} />}
        </div>
        {title ? (
          <>
            <h1>{title.name}</h1>
            <p className="yt-byline">
              <ArtistLine url={title.artistAvatarUrl}>{[
                title.artistName,
                title.genre,
                title.album,
                title.country,
                typeof title.stats?.plays === "number" ? `${title.stats.plays} lecture${title.stats.plays > 1 ? "s" : ""}` : "",
                accessLabel(title.access),
              ].filter(Boolean).join(" · ")}</ArtistLine>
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
          <button className={starred ? "ghost star-button is-on" : "ghost star-button"} type="button" disabled={pending !== null || !title} aria-pressed={starred} onClick={toggleFavorite}>
            {pending === "favorite" && <Spinner />}
            {starred ? "★ Favori" : "☆ Favori"}
          </button>
          <button className="ghost" type="button" disabled={pending !== null || !title} onClick={openLists}>Ajouter à une liste</button>
          <button className="ghost" type="button" disabled={pending !== null || !title} onClick={share}>Partager</button>
        </div>
        {listsOpen && (
          <div className="yt-lists">
            <form onSubmit={createList}>
              <input value={listName} onChange={(event) => setListName(event.target.value)} maxLength={60} placeholder="Nouvelle liste" disabled={pending !== null} />
              <button className="primary" type="submit" disabled={pending !== null || !listName.trim()}>Créer et ajouter</button>
            </form>
            {lists && lists.length === 0 && <p className="empty">Aucune liste pour le moment.</p>}
            {lists?.map((list) => (
              <button key={list.id} className="ghost" type="button" disabled={pending !== null} onClick={() => addTo(list)}>{list.name}</button>
            ))}
          </div>
        )}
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
              <ArtistLine url={item.artistAvatarUrl}>{item.artistName}</ArtistLine>
            </div>
          </a>
        ))}
      </aside>
    </div>
  );
}
