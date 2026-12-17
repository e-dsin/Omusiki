import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { api } from "../api";
import { Account } from "./account";
import { Concerts } from "./concerts";
import { Dock } from "./dock";
import { Home } from "./home";
import { LibraryPage } from "./library";
import { Plans } from "./plans";
import { navigate, usePath } from "./route";
import type { Concert, HomeShelves, Library, NowPlaying, Plan, Subscription, Title, Viewer } from "./types";
import { Watch } from "./watch";

const nav = [
  ["/", "Accueil", "home"],
  ["/listes", "Listes", "list"],
  ["/abonnements", "Abonnements", "plans"],
  ["/concerts", "Concerts", "live"],
  ["/compte", "Compte", "user"],
] as const;

export function Studio({ onSignOut, sessionReady }: { onSignOut: () => void; sessionReady: boolean }) {
  const route = usePath();
  const url = new URL(route, window.location.origin);
  const path = url.pathname;
  const params = url.searchParams;
  const query = params.get("q")?.trim() || "";
  const shared = params.get("titre");
  const watchId = path.startsWith("/titre/") ? decodeURIComponent(path.slice("/titre/".length).split("/")[0] || "") : "";
  const playlistId = path.startsWith("/listes/") ? decodeURIComponent(path.slice("/listes/".length).split("/")[0] || "") : "";
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [titles, setTitles] = useState<Title[] | null>(null);
  const [shelves, setShelves] = useState<HomeShelves | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [concerts, setConcerts] = useState<Concert[]>([]);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [session, setSession] = useState<NowPlaying | null>(null);
  const [draft, setDraft] = useState(query);
  const [suggestions, setSuggestions] = useState<Title[]>([]);
  const [suggestQuery, setSuggestQuery] = useState("");
  const [suggestFocus, setSuggestFocus] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const searchBox = useRef<HTMLFormElement>(null);
  const signOut = useRef(onSignOut);
  signOut.current = onSignOut;

  useEffect(() => {
    setDraft(query);
  }, [query]);

  useEffect(() => {
    const q = draft.trim();
    if (!q) {
      setSuggestions([]);
      setSuggestQuery("");
      setActiveIndex(-1);
      return;
    }
    let cancel = false;
    const timer = window.setTimeout(() => {
      api<Title[]>(`/api/search?q=${encodeURIComponent(q)}&suggest=1`).then((rows) => {
        if (cancel) return;
        setSuggestions(rows);
        setSuggestQuery(q);
        setActiveIndex(-1);
      }).catch(() => {
        if (cancel) return;
        setSuggestions([]);
        setSuggestQuery(q);
      });
    }, 180);
    return () => {
      cancel = true;
      window.clearTimeout(timer);
    };
  }, [draft]);

  useEffect(() => {
    if (shared) window.location.replace(`/titre/${encodeURIComponent(shared)}?lecture=bande-annonce`);
  }, [shared]);

  function refreshFavorites() {
    api<Library>("/api/library").then((library) => {
      setFavoriteIds(library.favorites.map((title) => title.id));
    }).catch(() => undefined);
  }

  useEffect(() => {
    if (!sessionReady) return;
    refreshFavorites();
  }, [sessionReady]);

  useEffect(() => {
    if (shared || !sessionReady) return;
    let cancel = false;
    api<Viewer & { subscription?: Subscription | null }>("/api/me").then((me) => {
      if (cancel) return;
      setViewer(me);
      setSubscription(me.subscription ?? null);
    }).catch((error: unknown) => {
      if (cancel || error instanceof TypeError) return;
      signOut.current();
    });
    if (path === "/recherche" && query) setTitles(null);
    const request = path === "/recherche" && query
      ? api<Title[]>(`/api/search?q=${encodeURIComponent(query)}`)
      : api<Title[]>("/api/titles");
    request.then((rows) => {
      if (!cancel) setTitles(rows);
    }).catch(() => {
      if (!cancel) setTitles([]);
    });
    api<Plan[]>("/api/plans").then((rows) => {
      if (!cancel) setPlans(rows);
    }).catch(() => undefined);
    api<Concert[]>("/api/concerts").then((rows) => {
      if (!cancel) setConcerts(rows);
    }).catch(() => undefined);
    if (path === "/" && !query) {
      api<HomeShelves>("/api/home").then((rows) => {
        if (!cancel) setShelves(rows);
      }).catch(() => {
        if (!cancel) setShelves({ recent: [], popular: [], interests: [], albums: [] });
      });
    }
    return () => {
      cancel = true;
    };
  }, [path, query, shared, sessionReady]);

  function search(event: FormEvent) {
    event.preventDefault();
    const next = draft.trim();
    setSuggestFocus(false);
    navigate(next ? `/recherche?q=${encodeURIComponent(next)}` : "/");
  }

  const suggestionQuery = draft.trim();
  const suggestionsReady = suggestQuery === suggestionQuery;
  const shownSuggestions = (suggestionsReady ? suggestions : suggestions.filter((title) => matchesSuggestion(title, suggestionQuery)))
    .slice()
    .sort((a, b) => suggestionRank(a, suggestionQuery) - suggestionRank(b, suggestionQuery))
    .slice(0, 8);
  const suggestionsOpen = suggestFocus && suggestionQuery.length > 0;
  const highlighted = activeIndex >= 0 && activeIndex < shownSuggestions.length ? activeIndex : -1;

  function onSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setSuggestFocus(false);
      setActiveIndex(-1);
      return;
    }
    if (!suggestionsOpen) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => Math.min(index + 1, shownSuggestions.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, -1));
    } else if (event.key === "Enter" && highlighted >= 0) {
      event.preventDefault();
      openSuggestion(shownSuggestions[highlighted]);
    }
  }

  function openSuggestion(title: Title) {
    setSuggestFocus(false);
    setActiveIndex(-1);
    navigate(`/titre/${encodeURIComponent(title.id)}`);
  }

  const initial = (viewer?.name || viewer?.email || "?").trim().charAt(0).toUpperCase();
  const searching = path === "/recherche" && Boolean(query);
  let page = (
    <Home
      titles={titles || []}
      shelves={shelves}
      loading={searching ? titles === null : shelves === null}
      query={searching ? query : ""}
      name={viewer?.name}
      favoriteIds={favoriteIds}
      onFavorite={toggleFavorite}
    />
  );
  if (watchId) page = <Watch id={watchId} catalog={titles || []} session={session} onSession={setSession} onFavorite={refreshFavorites} onClose={() => setSession(null)} />;
  else if (path === "/abonnements") page = <Plans plans={plans} subscription={subscription} onSubscription={setSubscription} />;
  else if (path === "/concerts") page = <Concerts concerts={concerts} onChange={setConcerts} />;
  else if (path === "/compte") page = <Account viewer={viewer} onSaved={setViewer} onSignOut={onSignOut} />;
  else if (path === "/listes" || playlistId) page = <LibraryPage playlistId={playlistId} onChanged={refreshFavorites} />;
  else if (path !== "/" && path !== "/recherche") {
    page = (
      <section className="yt-page">
        <h1>Page introuvable</h1>
        <p className="lede">Cette adresse ne correspond à aucune page.</p>
        <a className="primary" href="/">Retour à l'accueil</a>
      </section>
    );
  }

  const here = Boolean(session && watchId && session.title.id === watchId && session.playback.audio !== true);

  async function toggleFavorite(title: Title) {
    const on = favoriteIds.includes(title.id);
    try {
      if (on) {
        await api(`/api/favorites/${encodeURIComponent(title.id)}`, { method: "DELETE" });
        setFavoriteIds((ids) => ids.filter((id) => id !== title.id));
      } else {
        await api(`/api/favorites/${encodeURIComponent(title.id)}`, { method: "POST", body: "{}" });
        setFavoriteIds((ids) => ids.includes(title.id) ? ids : [title.id, ...ids]);
      }
    } catch {
      refreshFavorites();
    }
  }

  return (
    <div className={`studio${session ? " has-dock" : ""}${here ? " is-watching" : ""}${watchId ? " is-player" : ""}`}>
      <header className="studio-top">
        <a className="yt-logo" href="/">
          <span className="mark" aria-hidden="true">Ô</span>
          <strong>Ô musiki</strong>
        </a>
        <form
          className="yt-search"
          onSubmit={search}
          role="search"
          ref={searchBox}
          onBlur={(event) => {
            if (event.relatedTarget instanceof Node && searchBox.current?.contains(event.relatedTarget)) return;
            setSuggestFocus(false);
          }}
        >
          <input
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setSuggestFocus(true);
              setActiveIndex(-1);
            }}
            onFocus={() => setSuggestFocus(true)}
            onMouseDown={() => setSuggestFocus(true)}
            onKeyDown={onSearchKey}
            placeholder="Rechercher"
            aria-label="Recherche"
            aria-autocomplete="list"
            aria-expanded={suggestionsOpen}
            aria-controls="search-suggest"
            aria-activedescendant={highlighted >= 0 ? `suggest-${shownSuggestions[highlighted].id}` : undefined}
            autoComplete="off"
          />
          <button type="submit" aria-label="Rechercher">
            <Icon name="search" />
          </button>
          {suggestionsOpen && (
            <ul id="search-suggest" className="suggest" role="listbox" aria-label="Suggestions" onMouseDown={(event) => event.preventDefault()}>
              {!suggestionsReady && shownSuggestions.length === 0 && <li className="suggest-status">Recherche…</li>}
              {suggestionsReady && shownSuggestions.length === 0 && <li className="suggest-status">Aucun titre correspondant.</li>}
              {shownSuggestions.map((title, index) => (
                <li key={title.id} role="presentation">
                  <a
                    id={`suggest-${title.id}`}
                    role="option"
                    aria-selected={index === highlighted}
                    className={index === highlighted ? "is-active" : undefined}
                    href={`/titre/${encodeURIComponent(title.id)}`}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => {
                      setSuggestFocus(false);
                      setActiveIndex(-1);
                    }}
                  >
                    <span className="suggest-cover">
                      {title.coverUrl ? <img src={title.coverUrl} alt="" /> : <span aria-hidden="true">Ô</span>}
                    </span>
                    <span className="suggest-copy">
                      <strong>{title.name}</strong>
                      <small>{suggestionMeta(title)}</small>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </form>
        <a className="yt-avatar" href="/compte" aria-label="Compte">{initial}</a>
      </header>
      <div className="studio-frame">
        <nav className="studio-side" aria-label="Principal">
          {nav.map(([href, label, icon]) => (
            <a key={href} href={href} aria-current={current(href, path) ? "page" : undefined}>
              <Icon name={icon} />
              {label}
            </a>
          ))}
        </nav>
        <main className="studio-main">{page}</main>
      </div>
      {session && <Dock session={session} queue={titles || []} here={here} expanded={Boolean(watchId)} onSession={setSession} />}
      <nav className="studio-tabs" aria-label="Principal">
        {nav.map(([href, label, icon]) => (
          <a key={href} href={href} aria-current={current(href, path) ? "page" : undefined}>
            <Icon name={icon} />
            {label}
          </a>
        ))}
      </nav>
    </div>
  );
}

function matchesSuggestion(title: Title, query: string) {
  const needle = query.toLocaleLowerCase("fr-FR");
  if (!needle) return false;
  return [title.name, title.artistName, title.genre, title.album || ""].some((value) => value.toLocaleLowerCase("fr-FR").includes(needle));
}

function suggestionRank(title: Title, query: string) {
  const needle = query.toLocaleLowerCase("fr-FR");
  const name = title.name.toLocaleLowerCase("fr-FR");
  if (name.startsWith(needle)) return 0;
  if (name.includes(needle)) return 1;
  if (title.artistName.toLocaleLowerCase("fr-FR").startsWith(needle)) return 2;
  if ((title.album || "").toLocaleLowerCase("fr-FR").includes(needle)) return 3;
  return 4;
}

function suggestionMeta(title: Title) {
  return [title.artistName, title.album || title.genre].filter(Boolean).join(" · ");
}

function current(href: string, path: string) {
  if (href === "/") return path === "/" || path === "/recherche" || path.startsWith("/titre/");
  if (href === "/listes") return path === "/listes" || path.startsWith("/listes/");
  return path === href;
}

function Icon({ name }: { name: "home" | "plans" | "live" | "user" | "search" | "list" }) {
  const paths = {
    home: "M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z",
    list: "M4 6h16v2H4zm0 5h16v2H4zm0 5h10v2H4z",
    plans: "M4 5h16v3H4zm0 5h16v9H4zm3 3v3h4v-3z",
    live: "M12 7a5 5 0 0 1 5 5 5 5 0 0 1-5 5 5 5 0 0 1-5-5 5 5 0 0 1 5-5zm0-3a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zm7.1 2.2 1.2 1.2a9 9 0 0 1 0 12.2l-1.2 1.2a7.2 7.2 0 0 0 0-14.6zM4.9 6.2a7.2 7.2 0 0 0 0 14.6L3.7 19.6a9 9 0 0 1 0-12.2z",
    user: "M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4zm0 2c-4 0-7 2-7 4.5V20h14v-1.5C19 16 16 14 12 14z",
    search: "M10.5 4a6.5 6.5 0 1 1-4.1 11.5L3 18.9 4.1 20l3.4-3.4A6.5 6.5 0 0 1 10.5 4zm0 2a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z",
  };
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <path fill="currentColor" d={paths[name]} />
    </svg>
  );
}
