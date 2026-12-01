import { useState } from "react";
import type { Title } from "./types";
import { Thumb } from "./ui";

export function Home({ titles, loading, query }: { titles: Title[]; loading: boolean; query: string }) {
  const genres = [...new Set(titles.map((title) => title.genre).filter(Boolean))];
  const [genre, setGenre] = useState("Tous");
  const visible = genre === "Tous" ? titles : titles.filter((title) => title.genre === genre);

  return (
    <section className="yt-feed">
      <h1>{query ? `Résultats pour « ${query} »` : "Accueil"}</h1>
      {!query && genres.length > 0 && (
        <div className="yt-chips" role="tablist" aria-label="Genres">
          {["Tous", ...genres].map((item) => (
            <button key={item} className={item === genre ? "yt-chip is-on" : "yt-chip"} type="button" onClick={() => setGenre(item)}>
              {item}
            </button>
          ))}
        </div>
      )}
      {loading && (
        <div className="yt-grid" aria-busy="true">
          {["a", "b", "c", "d", "e", "f"].map((key) => <div className="yt-skeleton" key={key} />)}
        </div>
      )}
      {!loading && visible.length === 0 && (
        <p className="empty">{query ? "Aucun titre pour cette recherche." : "Aucun titre dans le catalogue."}</p>
      )}
      {!loading && visible.length > 0 && (
        <div className="yt-grid">
          {visible.map((title) => (
            <a className="yt-card" key={title.id} href={`/titre/${encodeURIComponent(title.id)}`}>
              <Thumb title={title} />
              <div>
                <h3>{title.name}</h3>
                <p>{title.artistName}</p>
                <p>{title.genre}{title.country ? ` · ${title.country}` : ""}</p>
              </div>
            </a>
          ))}
        </div>
      )}
    </section>
  );
}
