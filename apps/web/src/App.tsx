import { useEffect, useState, type FormEvent } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { api } from "./api";
import { Landing } from "./landing";
import { LegalLinks, legalPage } from "./legal";
import {
  firebaseAuth,
  firebaseReady,
  remember,
  signInWithApple,
  signInWithEmail,
  signInWithGoogle,
  signOutFirebase,
  signUpWithEmail,
} from "./firebase";

interface Title {
  id: string;
  name: string;
  artistName: string;
  genre: string;
  country: string | null;
  access: string;
  hasTrailer: boolean;
  description?: string;
}
interface Viewer {
  id: string;
  name: string;
  email: string;
  role: string;
}
interface Plan {
  id: string;
  name: string;
  amountCents: number;
  currency: string;
  interval: string;
}
interface Concert {
  id: string;
  name: string;
  artistName: string;
  description: string | null;
  startsAt: string;
  ticketPriceCents: number;
  currency: string;
  streamUrl: string | null;
}
interface Playback {
  hlsUrl: string | null;
  token: string | null;
}

export function App() {
  const [token, setToken] = useState(firebaseReady ? null : localStorage.getItem("omusiki_token"));
  const path = window.location.pathname;
  const creating = path === "/inscription";
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [titles, setTitles] = useState<Title[]>([]);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Title | null>(null);
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [concerts, setConcerts] = useState<Concert[]>([]);
  const [shareId, setShareId] = useState<string | null>(null);
  const [subscription, setSubscription] = useState<{ name: string; interval: string; expiresAt: string | null } | null>(null);
  const [message, setMessage] = useState("");
  const [name, setName] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [pending, setPending] = useState<string | null>(null);

  useEffect(() => {
    if (!firebaseReady) return;
    return onAuthStateChanged(firebaseAuth(), async (user) => {
      setToken(user ? await remember(user) : null);
    });
  }, []);

  useEffect(() => {
    if (!token) return;
    if (path === "/connexion" || path === "/inscription") {
      window.history.replaceState(null, "", "/");
    }
  }, [token, path]);

  useEffect(() => {
    if (!token) return;
    api<Viewer & { subscription?: { name: string; interval: string; expiresAt: string | null } | null }>("/api/me").then((me) => {
      setViewer(me);
      setName(me.name);
      setSubscription(me.subscription ?? null);
    }).catch(() => setToken(null));
    api<Title[]>("/api/titles").then(setTitles).catch((error) => setMessage(error.message));
    api<Plan[]>("/api/plans").then(setPlans).catch(() => undefined);
    api<Concert[]>("/api/concerts").then(setConcerts).catch(() => undefined);
    const sharedId = new URLSearchParams(window.location.search).get("titre");
    if (sharedId) {
      api<Title>(`/api/titles/${sharedId}`).then((title) => openTitle(title, "trailer")).catch(() => undefined);
    }
  }, [token]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") || "");
    const password = String(form.get("password") || "");
    const displayName = String(form.get("name") || "");
    if (firebaseReady && creating && !accepted) {
      setMessage("Acceptez les conditions et la politique de confidentialité pour créer un compte.");
      return;
    }
    setMessage("");
    setPending("email");
    try {
      if (firebaseReady) {
        setToken(
          creating
            ? await signUpWithEmail(email, password, displayName)
            : await signInWithEmail(email, password)
        );
        return;
      }
      const session = await api<{ token: string }>("/api/auth/dev-session", {
        method: "POST",
        body: JSON.stringify({ email, name: displayName || email, role: "SUBSCRIBER" }),
      });
      localStorage.setItem("omusiki_token", session.token);
      setToken(session.token);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Connexion impossible");
    } finally {
      setPending(null);
    }
  }

  async function social(kind: "google" | "apple") {
    if (pending) return;
    if (!accepted) {
      setMessage("Acceptez les conditions et la politique de confidentialité pour créer un compte.");
      return;
    }
    setMessage("");
    setPending(kind);
    try {
      setToken(kind === "google" ? await signInWithGoogle() : await signInWithApple());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Connexion impossible");
    } finally {
      setPending(null);
    }
  }

  async function search(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending("search");
    setMessage("");
    try {
      setTitles(await api<Title[]>(`/api/search?q=${encodeURIComponent(query)}`));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Recherche impossible");
    } finally {
      setPending(null);
    }
  }

  async function openTitle(title: Title, kind: "trailer" | "full") {
    if (pending) return;
    setPending(`${kind}:${title.id}`);
    setSelected(title);
    setMessage("");
    try {
      setPlayback(await api<Playback>(`/api/titles/${title.id}/playback?kind=${kind}`));
      if (kind === "full") {
        api(`/api/titles/${title.id}/plays`, { method: "POST", body: JSON.stringify({ secondsHeard: 0 }) }).catch(() => undefined);
      }
    } catch (error) {
      setPlayback(null);
      setMessage(error instanceof Error ? error.message : "Lecture impossible");
    } finally {
      setPending(null);
    }
  }

  async function checkout(body: { planId?: string; concertId?: string }) {
    const key = body.concertId ? `concert:${body.concertId}` : `plan:${body.planId}`;
    if (pending) return;
    setPending(key);
    setMessage("");
    let redirecting = false;
    try {
      const session = await api<{ url: string | null; message?: string }>("/api/checkout/stripe", {
        method: "POST",
        body: JSON.stringify(body),
      });
      if (session.url) {
        redirecting = true;
        window.location.href = session.url;
        return;
      }
      setMessage(session.message || "Stripe n'est pas configuré");
      if (body.planId) {
        const me = await api<Viewer & { subscription?: { name: string; interval: string; expiresAt: string | null } | null }>("/api/me");
        setSubscription(me.subscription ?? null);
      }
      if (body.concertId) setConcerts(await api<Concert[]>("/api/concerts"));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Paiement impossible");
    } finally {
      if (!redirecting) setPending(null);
    }
  }

  async function shareTitle(title: Title) {
    const url = `${window.location.origin}/?titre=${title.id}`;
    const text = `${title.name} — ${title.artistName} sur Ô musiki`;
    if (navigator.share) {
      try {
        await navigator.share({ title: title.name, text, url });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    setShareId((current) => (current === title.id ? null : title.id));
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending("profile");
    setMessage("");
    try {
      const updated = await api<Viewer>("/api/me", { method: "PATCH", body: JSON.stringify({ name }) });
      setViewer(updated);
      setMessage("Compte mis à jour");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Enregistrement impossible");
    } finally {
      setPending(null);
    }
  }

  const page = legalPage(path);
  if (page) return page;

  const signingIn = path === "/connexion" || path === "/inscription";
  if (!token && !signingIn) return <Landing />;

  if (!token) {
    return (
      <main className="gate">
        <section className="gate-card">
          <a className="legal-back" href="/">← Accueil</a>
          <span className="mark" aria-hidden="true">Ô</span>
          <div>
            <p className="eyebrow">Streaming africain</p>
            <h1>Ô musiki</h1>
          </div>
          <p className="lede">Makossa, Afrobeat, Rumba et les sons du continent. Entrez pour écouter.</p>
          {message && <p className="banner">{message}</p>}
          <form onSubmit={signIn} aria-busy={pending !== null}>
            {creating && (
              <label>
                Nom
                <input name="name" placeholder="Votre nom" required={creating} disabled={pending !== null} />
              </label>
            )}
            <label>
              Email
              <input name="email" type="email" placeholder="vous@exemple.com" required disabled={pending !== null} />
            </label>
            {firebaseReady && (
              <label>
                Mot de passe
                <input name="password" type="password" placeholder="6 caractères minimum" required minLength={6} disabled={pending !== null} />
              </label>
            )}
            {creating && <AcceptTerms accepted={accepted} onChange={setAccepted} required disabled={pending !== null} />}
            <button className={pending === "email" ? "primary is-busy" : "primary"} type="submit" disabled={pending !== null}>
              {pending === "email" && <Spinner />}
              {pending === "email" ? (creating ? "Création du compte…" : "Connexion…") : (creating ? "Créer un compte" : "Entrer")}
            </button>
            {firebaseReady && (
              <a className="ghost" href={creating ? "/connexion" : "/inscription"} aria-disabled={pending !== null}>
                {creating ? "J'ai déjà un compte" : "Créer un compte"}
              </a>
            )}
          </form>
          {firebaseReady && (
            <div className="social">
              {!creating && <AcceptTerms accepted={accepted} onChange={setAccepted} disabled={pending !== null} />}
              <button className={pending === "google" ? "ghost is-busy" : "ghost"} type="button" disabled={!accepted || pending !== null} onClick={() => social("google")}>
                {pending === "google" && <Spinner />}
                {pending === "google" ? "Connexion avec Google…" : "Continuer avec Google"}
              </button>
              <button className={pending === "apple" ? "ghost is-busy" : "ghost"} type="button" disabled={!accepted || pending !== null} onClick={() => social("apple")}>
                {pending === "apple" && <Spinner />}
                {pending === "apple" ? "Connexion avec Apple…" : "Continuer avec Apple"}
              </button>
            </div>
          )}
          <LegalLinks />
        </section>
      </main>
    );
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="mark" aria-hidden="true">Ô</span>
          <div>
            <strong>Ô musiki</strong>
            <span>Catalogue</span>
          </div>
        </div>
        <form className="search" onSubmit={search} aria-busy={pending === "search"}>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Titre, artiste, genre" aria-label="Recherche" disabled={pending !== null} />
          <button className={pending === "search" ? "primary is-busy" : "primary"} type="submit" disabled={pending !== null}>
            {pending === "search" && <Spinner />}
            {pending === "search" ? "Recherche…" : "Rechercher"}
          </button>
        </form>
        <div className="account-chip">
          <span>{viewer?.name || viewer?.email}</span>
          <button
            className="ghost"
            type="button"
            onClick={() => {
              signOutFirebase().finally(() => setToken(null));
            }}
          >
            Sortir
          </button>
        </div>
      </header>
      <main className="page">
        {message && <p className="banner">{message}</p>}
        <section className="hero">
          <p className="eyebrow">À écouter</p>
          <h1>Les titres du continent</h1>
          <p className="lede">Les bandes-annonces sont ouvertes. Le contenu complet suit votre accès.</p>
        </section>
        <section className="grid">
          {titles.length === 0 && <p className="empty">Aucun titre pour cette recherche.</p>}
          {titles.map((title) => (
            <article className="card" key={title.id}>
              <span className="pill">{accessLabel(title.access)}</span>
              <h3>{title.name}</h3>
              <p className="muted">{title.artistName} · {title.genre}</p>
              <div className="actions">
                <button className={pending === `trailer:${title.id}` ? "ghost is-busy" : "ghost"} type="button" disabled={pending !== null} onClick={() => openTitle(title, "trailer")}>
                  {pending === `trailer:${title.id}` && <Spinner />}
                  {pending === `trailer:${title.id}` ? "Bande-annonce…" : "Bande-annonce"}
                </button>
                <button className={pending === `full:${title.id}` ? "primary is-busy" : "primary"} type="button" disabled={pending !== null} onClick={() => openTitle(title, "full")}>
                  {pending === `full:${title.id}` && <Spinner />}
                  {pending === `full:${title.id}` ? "Lecture…" : "Écouter"}
                </button>
                <button className="ghost" type="button" disabled={pending !== null} onClick={() => shareTitle(title)}>Partager</button>
              </div>
              {shareId === title.id && <ShareLinks title={title} />}
            </article>
          ))}
        </section>
        {selected && playback?.hlsUrl && (
          <section className="player">
            <p className="eyebrow">Lecture</p>
            <h2>{selected.name}</h2>
            <p className="muted">{selected.artistName}</p>
            {playback.hlsUrl.includes(".m3u8") ? (
              <video src={playback.hlsUrl} controls />
            ) : (
              <audio src={playback.hlsUrl} controls />
            )}
          </section>
        )}
        <section className="plans">
          <h2>Accès</h2>
          <p className="lede">
            {subscription
              ? `${subscription.name} actif${subscription.expiresAt ? ` jusqu'au ${new Date(subscription.expiresAt).toLocaleDateString("fr-FR")}` : ""}. Les titres du catalogue sont ouverts pendant cette période.`
              : "Sans abonnement, seuls les titres gratuits sont ouverts. Un mois ou une année ouvre le catalogue."}
          </p>
          <div className="plan-grid">
            <article className="plan">
              <span>Gratuit</span>
              <strong>0 {plans[0]?.currency.toUpperCase() || "EUR"}</strong>
              <small>Titres gratuits seulement</small>
            </article>
            {plans.map((plan) => (
              <button className={pending === `plan:${plan.id}` ? "plan is-busy" : "plan"} key={plan.id} type="button" disabled={pending !== null} onClick={() => checkout({ planId: plan.id })}>
                {pending === `plan:${plan.id}` ? (
                  <span><Spinner /> Activation…</span>
                ) : (
                  <>
                    <span>{plan.name}</span>
                    <strong>{(plan.amountCents / 100).toFixed(2)} {plan.currency.toUpperCase()}</strong>
                    <small>{plan.interval === "year" ? "Pendant un an" : "Pendant un mois"}</small>
                  </>
                )}
              </button>
            ))}
          </div>
        </section>
        <section className="plans">
          <h2>Concerts</h2>
          <div className="plan-grid">
            {concerts.length === 0 && <p className="empty">Aucun concert annoncé.</p>}
            {concerts.map((concert) => (
              <article className="plan" key={concert.id}>
                <span>{concert.artistName}</span>
                <strong>{concert.name}</strong>
                <small>{new Date(concert.startsAt).toLocaleString("fr-FR")} · {(concert.ticketPriceCents / 100).toFixed(2)} {concert.currency.toUpperCase()}</small>
                {concert.streamUrl ? (
                  <a href={concert.streamUrl} target="_blank" rel="noreferrer">Rejoindre le concert</a>
                ) : (
                  <button className={pending === `concert:${concert.id}` ? "primary is-busy" : "primary"} type="button" disabled={pending !== null} onClick={() => checkout({ concertId: concert.id })}>
                    {pending === `concert:${concert.id}` && <Spinner />}
                    {pending === `concert:${concert.id}` ? "Billet…" : "Prendre un billet"}
                  </button>
                )}
              </article>
            ))}
          </div>
        </section>
        <form className="account" onSubmit={saveProfile} aria-busy={pending === "profile"}>
          <h2>Compte</h2>
          <label>
            Nom
            <input value={name} onChange={(event) => setName(event.target.value)} disabled={pending !== null} />
          </label>
          <button className={pending === "profile" ? "primary is-busy" : "primary"} type="submit" disabled={pending !== null}>
            {pending === "profile" && <Spinner />}
            {pending === "profile" ? "Enregistrement…" : "Enregistrer"}
          </button>
        </form>
        <LegalLinks />
      </main>
    </div>
  );
}

function accessLabel(access: string) {
  if (access === "FREE") return "Gratuit";
  if (access === "PURCHASE") return "Achat";
  return "Abonnement";
}

function ShareLinks({ title }: { title: Title }) {
  const url = `${window.location.origin}/?titre=${title.id}`;
  const text = encodeURIComponent(`${title.name} — ${title.artistName} sur Ô musiki`);
  const encoded = encodeURIComponent(url);
  const links = [
    ["WhatsApp", `https://wa.me/?text=${text}%20${encoded}`],
    ["Facebook", `https://www.facebook.com/sharer/sharer.php?u=${encoded}`],
    ["X", `https://twitter.com/intent/tweet?url=${encoded}&text=${text}`],
    ["Telegram", `https://t.me/share/url?url=${encoded}&text=${text}`],
    ["LinkedIn", `https://www.linkedin.com/sharing/share-offsite/?url=${encoded}`],
  ];
  return (
    <div className="share-menu">
      {links.map(([label, href]) => (
        <a key={label} href={href} target="_blank" rel="noreferrer">{label}</a>
      ))}
      <button
        className="ghost"
        type="button"
        onClick={() => navigator.clipboard?.writeText(url)}
      >
        Copier le lien
      </button>
    </div>
  );
}

function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

function AcceptTerms({
  accepted,
  onChange,
  required = false,
  disabled = false,
}: {
  accepted: boolean;
  onChange: (accepted: boolean) => void;
  required?: boolean;
  disabled?: boolean;
}) {
  return (
    <label className="accept">
      <input
        type="checkbox"
        checked={accepted}
        required={required}
        disabled={disabled}
        onInvalid={(event) => {
          event.currentTarget.setCustomValidity(
            "Acceptez les conditions et la politique de confidentialité pour créer un compte."
          );
        }}
        onChange={(event) => {
          event.currentTarget.setCustomValidity("");
          onChange(event.target.checked);
        }}
      />
      <span>
        J'accepte les <a href="/conditions">conditions d'utilisation</a> et la <a href="/confidentialite">politique de confidentialité</a>.
      </span>
    </label>
  );
}
