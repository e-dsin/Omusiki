import { useState } from "react";
import type { HomeShelves, Title } from "./types";
import { Thumb } from "./ui";

export function Home({
  titles,
  shelves,
  loading,
  query,
  name,
}: {
  titles: Title[];
  shelves: HomeShelves | null;
  loading: boolean;
  query: string;
  name?: string;
}) {
  const genres = [...new Set(titles.map((title) => title.genre).filter(Boolean))];
  const [genre, setGenre] = useState("Tous");
  const visible = genre === "Tous" ? titles : titles.filter((title) => title.genre === genre);
  const featured = shelves?.popular[0] || shelves?.interests[0] || shelves?.recent[0] || null;

  if (query) {
    return (
      <section className="yt-feed">
        <h1>{`Résultats pour « ${query} »`}</h1>
        {genres.length > 0 && (
          <div className="yt-chips" role="tablist" aria-label="Genres">
            {["Tous", ...genres].map((item) => (
              <button key={item} className={item === genre ? "yt-chip is-on" : "yt-chip"} type="button" onClick={() => setGenre(item)}>
                {item}
              </button>
            ))}
          </div>
        )}
        {loading && <CardSkeletons />}
        {!loading && visible.length === 0 && <p className="empty">Aucun titre pour cette recherche.</p>}
        {!loading && visible.length > 0 && (
          <div className="yt-grid">
            {visible.map((title) => <TitleCard key={title.id} title={title} />)}
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="yt-feed home-dash">
      <header className="home-hello">
        <p>{greeting()}</p>
        <h1>{name ? name : "Votre écoute"}</h1>
      </header>
      {loading && (
        <>
          <div className="home-hero yt-skeleton" aria-busy="true" />
          <CardSkeletons />
        </>
      )}
      {!loading && !featured && <p className="empty">Aucun titre dans le catalogue.</p>}
      {!loading && featured && (
        <>
          <a className="home-hero" href={`/titre/${encodeURIComponent(featured.id)}`}>
            <Thumb title={featured} />
            <div className="home-hero-copy">
              <span>À écouter</span>
              <strong>{featured.name}</strong>
              <em>{featured.artistName} · {featured.genre}</em>
            </div>
          </a>
          <Shelf
            title="Écoutés récemment"
            lede="Les titres que vous avez lancés."
            titles={shelves?.recent || []}
            empty="Lancez un titre, il reviendra ici."
          />
          <Shelf
            title="Les plus écoutés"
            lede="Ce que le catalogue joue le plus."
            titles={shelves?.popular || []}
            empty="Les écoutes du catalogue apparaîtront ici."
          />
          <Shelf
            title="Intérêts possibles"
            lede={shelves?.recent.length ? "Proche des genres et des artistes que vous écoutez." : "Une sélection à découvrir dans le catalogue."}
            titles={shelves?.interests || []}
            empty="Le catalogue n'a pas encore d'autre piste à proposer."
          />
        </>
      )}
    </section>
  );
}

function Shelf({ title, lede, titles, empty }: { title: string; lede: string; titles: Title[]; empty: string }) {
  return (
    <section className="home-shelf">
      <header>
        <h2>{title}</h2>
        <p>{lede}</p>
      </header>
      {titles.length === 0 ? <p className="empty">{empty}</p> : (
        <div className="home-rail">
          {titles.map((title) => <TitleCard key={title.id} title={title} />)}
        </div>
      )}
    </section>
  );
}

function TitleCard({ title }: { title: Title }) {
  const plays = title.stats?.plays;
  return (
    <a className="yt-card" href={`/titre/${encodeURIComponent(title.id)}`}>
      <Thumb title={title} />
      <div>
        <h3>{title.name}</h3>
        <p>{title.artistName}</p>
        <p>{title.genre}{title.country ? ` · ${title.country}` : ""}{plays ? ` · ${plays} lecture${plays > 1 ? "s" : ""}` : ""}</p>
      </div>
    </a>
  );
}

function CardSkeletons() {
  return (
    <div className="yt-grid" aria-busy="true">
      {["a", "b", "c", "d", "e", "f"].map((key) => <div className="yt-skeleton" key={key} />)}
    </div>
  );
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Bonjour";
  if (hour < 18) return "Bon après-midi";
  return "Bonsoir";
}
