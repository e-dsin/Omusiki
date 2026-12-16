import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api";
import { navigate } from "./route";
import type { Library, Title } from "./types";
import { ArtistLine, Spinner, Thumb } from "./ui";

export function LibraryPage({
  playlistId,
  onChanged,
}: {
  playlistId: string;
  onChanged: () => void;
}) {
  if (playlistId) return <PlaylistView id={playlistId} onChanged={onChanged} />;
  return <LibraryIndex onChanged={onChanged} />;
}

function LibraryIndex({ onChanged }: { onChanged: () => void }) {
  const [library, setLibrary] = useState<Library | null>(null);
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  function load() {
    return api<Library>("/api/library").then(setLibrary);
  }

  useEffect(() => {
    let cancel = false;
    api<Library>("/api/library").then((next) => {
      if (!cancel) setLibrary(next);
    }).catch((error) => {
      if (!cancel) setMessage(error instanceof Error ? error.message : "Listes indisponibles");
    });
    return () => {
      cancel = true;
    };
  }, []);

  async function create(event: FormEvent) {
    event.preventDefault();
    const next = name.trim();
    if (!next || pending) return;
    setPending(true);
    setMessage("");
    try {
      await api("/api/playlists", { method: "POST", body: JSON.stringify({ name: next }) });
      setName("");
      await load();
      onChanged();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Création impossible");
    } finally {
      setPending(false);
    }
  }

  async function unfavorite(title: Title) {
    setMessage("");
    try {
      await api(`/api/favorites/${encodeURIComponent(title.id)}`, { method: "DELETE" });
      await load();
      onChanged();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Retrait impossible");
    }
  }

  return (
    <section className="yt-page">
      <h1>Listes</h1>
      <p className="lede">Vos favoris et les listes que vous composez.</p>
      {message && <p className="banner">{message}</p>}
      <form className="yt-list-create" onSubmit={create}>
        <label>
          Nouvelle liste
          <input value={name} onChange={(event) => setName(event.target.value)} maxLength={60} placeholder="Nom de la liste" disabled={pending} />
        </label>
        <button className={pending ? "primary is-busy" : "primary"} type="submit" disabled={pending || !name.trim()}>
          {pending && <Spinner />}
          {pending ? "Création…" : "Créer"}
        </button>
      </form>
      <h2>Vos listes</h2>
      {library && library.playlists.length === 0 && <p className="empty">Aucune liste pour le moment.</p>}
      <div className="yt-list-index">
        {library?.playlists.map((playlist) => (
          <a key={playlist.id} href={`/listes/${encodeURIComponent(playlist.id)}`}>
            <strong>{playlist.name}</strong>
            <span>{playlist.count} titre{playlist.count > 1 ? "s" : ""}</span>
          </a>
        ))}
      </div>
      <h2>Favoris</h2>
      {library && library.favorites.length === 0 && <p className="empty">Aucun favori pour le moment. Une étoile sur un titre l'ajoute ici.</p>}
      <div className="yt-list-rows">
        {library?.favorites.map((title) => (
          <article key={title.id}>
            <a href={`/titre/${encodeURIComponent(title.id)}`}>
              <Thumb title={title} />
              <span>
                <strong>{title.name}</strong>
                <ArtistLine url={title.artistAvatarUrl}>{title.artistName}</ArtistLine>
              </span>
            </a>
            <button className="ghost" type="button" onClick={() => unfavorite(title)}>Retirer</button>
          </article>
        ))}
      </div>
    </section>
  );
}

function PlaylistView({ id, onChanged }: { id: string; onChanged: () => void }) {
  const [playlist, setPlaylist] = useState<{ id: string; name: string; titles: Title[] } | null>(null);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  function load() {
    return api<{ id: string; name: string; titles: Title[] }>(`/api/playlists/${encodeURIComponent(id)}`).then(setPlaylist);
  }

  useEffect(() => {
    let cancel = false;
    api<{ id: string; name: string; titles: Title[] }>(`/api/playlists/${encodeURIComponent(id)}`).then((next) => {
      if (!cancel) setPlaylist(next);
    }).catch((error) => {
      if (!cancel) setMessage(error instanceof Error ? error.message : "Liste introuvable");
    });
    return () => {
      cancel = true;
    };
  }, [id]);

  async function remove(title: Title) {
    setMessage("");
    try {
      await api(`/api/playlists/${encodeURIComponent(id)}/items/${encodeURIComponent(title.id)}`, { method: "DELETE" });
      await load();
      onChanged();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Retrait impossible");
    }
  }

  async function destroy() {
    if (pending) return;
    setPending(true);
    setMessage("");
    try {
      await api(`/api/playlists/${encodeURIComponent(id)}`, { method: "DELETE" });
      onChanged();
      navigate("/listes");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Suppression impossible");
      setPending(false);
    }
  }

  return (
    <section className="yt-page">
      <a href="/listes">← Listes</a>
      <h1>{playlist?.name || "Liste"}</h1>
      {message && <p className="banner">{message}</p>}
      {playlist && playlist.titles.length === 0 && <p className="empty">Cette liste est vide.</p>}
      <div className="yt-list-rows">
        {playlist?.titles.map((title) => (
          <article key={title.id}>
            <a href={`/titre/${encodeURIComponent(title.id)}`}>
              <Thumb title={title} />
              <span>
                <strong>{title.name}</strong>
                <ArtistLine url={title.artistAvatarUrl}>{[title.artistName, title.album].filter(Boolean).join(" · ")}</ArtistLine>
              </span>
            </a>
            <button className="ghost" type="button" onClick={() => remove(title)}>Retirer</button>
          </article>
        ))}
      </div>
      {playlist && (
        <button className={pending ? "ghost is-busy" : "ghost"} type="button" disabled={pending} onClick={destroy}>
          {pending && <Spinner />}
          {pending ? "Suppression…" : "Supprimer la liste"}
        </button>
      )}
    </section>
  );
}
