import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { AlbumGroup, HomeShelves, Title } from "./types";
import { ArtistLine, Thumb } from "./ui";

export function Home({
  titles,
  shelves,
  loading,
  query,
  name,
  favoriteIds,
  onFavorite,
}: {
  titles: Title[];
  shelves: HomeShelves | null;
  loading: boolean;
  query: string;
  name?: string;
  favoriteIds: string[];
  onFavorite: (title: Title) => void | Promise<void>;
}) {
  const genres = [...new Set(titles.map((title) => title.genre).filter(Boolean))];
  const albums = [...new Set(titles.map((title) => title.album).filter((album): album is string => Boolean(album)))];
  const [genre, setGenre] = useState("Tous");
  const [album, setAlbum] = useState("Tous");
  const visible = titles.filter((title) => (genre === "Tous" || title.genre === genre) && (album === "Tous" || title.album === album));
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
        {albums.length > 0 && (
          <div className="yt-chips" role="tablist" aria-label="Albums">
            {["Tous", ...albums].map((item) => (
              <button key={item} className={item === album ? "yt-chip is-on" : "yt-chip"} type="button" onClick={() => setAlbum(item)}>
                {item}
              </button>
            ))}
          </div>
        )}
        {loading && <CardSkeletons />}
        {!loading && visible.length === 0 && <p className="empty">{titles.length === 0 ? "Aucun titre pour cette recherche." : "Aucun titre pour ce filtre."}</p>}
        {!loading && visible.length > 0 && (
          <div className="yt-grid">
            {visible.map((title) => <TitleCard key={title.id} title={title} favorite={favoriteIds.includes(title.id)} onFavorite={onFavorite} />)}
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
              <em><ArtistLine url={featured.artistAvatarUrl}>{`${featured.artistName} · ${featured.genre}`}</ArtistLine></em>
            </div>
          </a>
          <Shelf
            title="Écoutés récemment"
            lede="Les titres que vous avez lancés."
            titles={shelves?.recent || []}
            empty="Lancez un titre, il reviendra ici."
            favoriteIds={favoriteIds}
            onFavorite={onFavorite}
          />
          <Shelf
            title="Les plus écoutés"
            lede="Ce que le catalogue joue le plus."
            titles={shelves?.popular || []}
            empty="Les écoutes du catalogue apparaîtront ici."
            favoriteIds={favoriteIds}
            onFavorite={onFavorite}
          />
          <Shelf
            title="Intérêts possibles"
            lede={shelves?.recent.length ? "Proche des genres et des artistes que vous écoutez." : "Une sélection à découvrir dans le catalogue."}
            titles={shelves?.interests || []}
            empty="Le catalogue n'a pas encore d'autre piste à proposer."
            favoriteIds={favoriteIds}
            onFavorite={onFavorite}
          />
          <Albums albums={shelves?.albums || []} favoriteIds={favoriteIds} onFavorite={onFavorite} />
        </>
      )}
    </section>
  );
}

function Shelf({
  title,
  lede,
  titles,
  empty,
  favoriteIds,
  onFavorite,
}: {
  title: string;
  lede: string;
  titles: Title[];
  empty: string;
  favoriteIds: string[];
  onFavorite: (title: Title) => void | Promise<void>;
}) {
  return (
    <section className="home-shelf">
      <header>
        <h2>{title}</h2>
        <p>{lede}</p>
      </header>
      {titles.length === 0 ? <p className="empty">{empty}</p> : (
        <Rail>
          {titles.map((item) => <TitleCard key={item.id} title={item} favorite={favoriteIds.includes(item.id)} onFavorite={onFavorite} />)}
        </Rail>
      )}
    </section>
  );
}

function Albums({
  albums,
  favoriteIds,
  onFavorite,
}: {
  albums: AlbumGroup[];
  favoriteIds: string[];
  onFavorite: (title: Title) => void | Promise<void>;
}) {
  return (
    <section className="home-albums">
      <header className="home-shelf">
        <h2>Albums</h2>
        <p>Les titres d'un même album, réunis.</p>
      </header>
      {albums.length === 0 ? <p className="empty">Aucun album dans le catalogue.</p> : albums.map((album) => (
        <section className="home-shelf home-album" key={`${album.artistName}-${album.name}`}>
          <header>
            <h3>{album.name}</h3>
            <ArtistLine url={album.artistAvatarUrl}>{album.artistName}</ArtistLine>
          </header>
          <Rail>
            {album.titles.map((title) => <TitleCard key={title.id} title={title} favorite={favoriteIds.includes(title.id)} onFavorite={onFavorite} />)}
          </Rail>
        </section>
      ))}
    </section>
  );
}

function Rail({ children }: { children: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ previous: false, next: false });

  useLayoutEffect(() => {
    const node = scroller.current;
    if (!node) return;
    const read = () => {
      const previous = node.scrollLeft > 4;
      const next = node.scrollLeft + node.clientWidth < node.scrollWidth - 4;
      setEdges((current) => current.previous === previous && current.next === next ? current : { previous, next });
    };
    read();
    node.addEventListener("scroll", read, { passive: true });
    window.addEventListener("resize", read);
    const observer = new ResizeObserver(read);
    observer.observe(node);
    return () => {
      node.removeEventListener("scroll", read);
      window.removeEventListener("resize", read);
      observer.disconnect();
    };
  }, [children]);

  function move(direction: -1 | 1) {
    const node = scroller.current;
    if (!node) return;
    const distance = Math.max(180, node.clientWidth - 48);
    node.scrollBy({ left: direction * distance, behavior: "smooth" });
  }

  return (
    <div className="home-carousel">
      {edges.previous && (
        <button className="home-carousel-prev" type="button" aria-label="Titres précédents" onClick={() => move(-1)}>
          <Chevron direction="left" />
        </button>
      )}
      <div className="home-rail" ref={scroller}>{children}</div>
      {edges.next && (
        <button className="home-carousel-next" type="button" aria-label="Titres suivants" onClick={() => move(1)}>
          <Chevron direction="right" />
        </button>
      )}
    </div>
  );
}

function Chevron({ direction }: { direction: "left" | "right" }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path fill="currentColor" d={direction === "left" ? "M14.5 6.5 9 12l5.5 5.5 1.4-1.4L11.8 12l4.1-4.1z" : "M9.5 6.5 15 12l-5.5 5.5-1.4-1.4 4.1-4.1-4.1-4.1z"} />
    </svg>
  );
}

function TitleCard({ title, favorite, onFavorite }: { title: Title; favorite: boolean; onFavorite: (title: Title) => void | Promise<void> }) {
  const plays = title.stats?.plays;
  return (
    <div className="yt-card">
      <a href={`/titre/${encodeURIComponent(title.id)}`}>
        <Thumb title={title} />
        <div>
          <h3>{title.name}</h3>
          <p><ArtistLine url={title.artistAvatarUrl}>{title.artistName}</ArtistLine></p>
          <p>{[title.genre, title.album, title.country].filter(Boolean).join(" · ")}{plays ? ` · ${plays} lecture${plays > 1 ? "s" : ""}` : ""}</p>
        </div>
      </a>
      <button
        className={favorite ? "star is-on" : "star"}
        type="button"
        aria-pressed={favorite}
        aria-label={favorite ? "Retirer des favoris" : "Ajouter aux favoris"}
        onClick={() => onFavorite(title)}
      >
        {favorite ? "★" : "☆"}
      </button>
    </div>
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
