import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { onAuthStateChanged } from "firebase/auth";
import {
  firebaseAuth,
  firebaseReady,
  remember,
  signInWithEmail,
  signOutFirebase,
  sendPasswordReset,
} from "./firebase";
import { accessLabel, api, roleLabel, statusLabel, type ArtistAccount, type ConcertDraft, type RevenueSetting, type Tier, type Title, type Viewer, type WalletView } from "./api";

export function App() {
  const [token, setToken] = useState(firebaseReady ? null : localStorage.getItem("omusiki_cms_token"));
  const [accountName, setAccountName] = useState("");
  const [bio, setBio] = useState("");
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [titles, setTitles] = useState<Title[]>([]);
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [artists, setArtists] = useState<ArtistAccount[]>([]);
  const [revenue, setRevenue] = useState<RevenueSetting | null>(null);
  const [wallet, setWallet] = useState<WalletView | null>(null);
  const [concerts, setConcerts] = useState<ConcertDraft[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [page, setPage] = useState(currentPage);

  async function refresh() {
    const me = await api<Viewer>("/api/me");
    const [studio, priceTiers, roster, setting, artistWallet, artistConcerts] = await Promise.all([
      api<Title[]>("/api/studio/titles"),
      api<Tier[]>("/api/price-tiers"),
      me.role === "ADMIN" ? api<ArtistAccount[]>("/api/admin/artists") : Promise.resolve([]),
      me.role === "ADMIN" ? api<RevenueSetting>("/api/admin/revenue").catch(() => null) : Promise.resolve(null),
      me.role === "ARTIST" ? api<WalletView>("/api/studio/wallet").catch(() => null) : Promise.resolve(null),
      me.role === "ARTIST" ? api<ConcertDraft[]>("/api/studio/concerts").catch(() => []) : Promise.resolve([]),
    ]);
    setViewer(me);
    setAccountName(me.name);
    setBio(me.bio || "");
    setTitles(studio);
    setTiers(priceTiers);
    setArtists(roster);
    setRevenue(setting);
    setWallet(artistWallet);
    setConcerts(artistConcerts);
  }

  useEffect(() => {
    if (!firebaseReady) return;
    return onAuthStateChanged(firebaseAuth(), async (user) => {
      setToken(user ? await remember(user) : null);
    });
  }, []);

  useEffect(() => {
    if (token) refresh().catch((error) => setMessage(error.message));
  }, [token]);

  useEffect(() => {
    const onHash = () => setPage(currentPage());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    if (!viewer) return;
    const allowed = viewer.role === "ADMIN"
      ? ["/", "/titles", "/artists", "/prices", "/revenue"]
      : ["/", "/titles", "/deposit", "/concerts", "/wallet", "/account"];
    if (!allowed.includes(page)) location.hash = "#/";
  }, [viewer, page]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy("signin");
    setMessage("");
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") || "");
    const password = String(form.get("password") || "");
    const displayName = String(form.get("name") || "");
    try {
      if (firebaseReady) {
        setToken(await signInWithEmail(email, password));
        return;
      }
      const session = await api<{ token: string }>("/api/auth/dev-session", {
        method: "POST",
        body: JSON.stringify({ email, name: displayName || email, role: form.get("role") }),
      });
      localStorage.setItem("omusiki_cms_token", session.token);
      setToken(session.token);
      location.hash = "#/";
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Connexion impossible");
    } finally {
      setBusy(null);
    }
  }

  async function createArtist(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy("artist");
    setMessage("");
    const form = new FormData(event.currentTarget);
    try {
      const created = await api<{ email: string; emailed: boolean; temporaryPassword?: string }>(
        "/api/admin/artists",
        { method: "POST", body: JSON.stringify({ name: form.get("name"), email: form.get("email") }) },
      );
      setMessage(
        created.emailed
          ? `Invitation envoyée à ${created.email}`
          : `Compte créé pour ${created.email}. Mot de passe temporaire : ${created.temporaryPassword}`,
      );
      event.currentTarget.reset();
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Création impossible");
    } finally {
      setBusy(null);
    }
  }

  async function saveRevenue(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy("revenue");
    setMessage("");
    const form = new FormData(event.currentTarget);
    try {
      const saved = await api<RevenueSetting>("/api/admin/revenue", {
        method: "PATCH",
        body: JSON.stringify({
          artistSharePercent: Number(form.get("artistSharePercent")),
          viewValueCents: Number(form.get("viewValueCents")),
        }),
      });
      setRevenue(saved);
      setMessage("Part artiste enregistrée");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Enregistrement impossible");
    } finally {
      setBusy(null);
    }
  }

  async function createConcert(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy("concert");
    setMessage("");
    const form = new FormData(event.currentTarget);
    try {
      await api("/api/studio/concerts", {
        method: "POST",
        body: JSON.stringify({
          name: form.get("name"),
          description: form.get("description"),
          startsAt: form.get("startsAt"),
          ticketPriceCents: Number(form.get("ticketPriceCents")),
          streamUrl: form.get("streamUrl"),
        }),
      });
      setMessage("Concert publié");
      event.currentTarget.reset();
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Publication impossible");
    } finally {
      setBusy(null);
    }
  }

  async function saveAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy("account");
    setMessage("");
    try {
      await api("/api/me", { method: "PATCH", body: JSON.stringify({ name: accountName, bio }) });
      setMessage("Compte mis à jour");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Enregistrement impossible");
    } finally {
      setBusy(null);
    }
  }

  async function createTitle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy("title");
    setMessage("");
    const form = new FormData(event.currentTarget);
    try {
      const title = await api<Title>("/api/studio/titles", {
        method: "POST",
        body: JSON.stringify({
          name: form.get("name"),
          genre: form.get("genre"),
          country: form.get("country"),
          access: form.get("access"),
          priceTierId: form.get("priceTierId") || null,
        }),
      });
      await uploadKind(title.id, "trailer", form.get("trailer") as File);
      await uploadKind(title.id, "full", form.get("full") as File);
      await api(`/api/studio/titles/${title.id}/submit`, { method: "POST" });
      setMessage(`« ${title.name} » soumis.`);
      event.currentTarget.reset();
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Dépôt impossible");
    } finally {
      setBusy(null);
    }
  }

  async function uploadKind(titleId: string, kind: "trailer" | "full", file: File | null) {
    if (!file || !file.size) return;
    const upload = await api<{ uploadUrl: string | null }>(`/api/studio/titles/${titleId}/uploads`, {
      method: "POST",
      body: JSON.stringify({ kind }),
    });
    if (upload.uploadUrl) await fetch(upload.uploadUrl, { method: "PUT", body: file });
  }

  async function decide(id: string, status: "APPROVED" | "REFUSED") {
    if (busy) return;
    setBusy(`decide:${id}:${status}`);
    setMessage("");
    try {
      await api(`/api/admin/titles/${id}/decision`, { method: "POST", body: JSON.stringify({ status }) });
      setMessage(status === "APPROVED" ? "Titre validé" : "Titre refusé");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Décision impossible");
    } finally {
      setBusy(null);
    }
  }

  async function createTier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy("tier");
    setMessage("");
    const form = new FormData(event.currentTarget);
    try {
      await api("/api/admin/price-tiers", {
        method: "POST",
        body: JSON.stringify({
          name: form.get("name"),
          amountCents: Number(form.get("amountCents")),
          stripePriceId: form.get("stripePriceId"),
          appleProductId: form.get("appleProductId"),
          googleProductId: form.get("googleProductId"),
        }),
      });
      setMessage("Palier créé");
      event.currentTarget.reset();
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Création impossible");
    } finally {
      setBusy(null);
    }
  }

  if (!token) {
    return (
      <main className="gate">
        <section className="gate-card">
          <span className="mark" aria-hidden="true">Ô</span>
          <div>
            <p className="eyebrow">Backoffice</p>
            <h1>Ô musiki</h1>
          </div>
          <p className="lede">Connectez-vous avec le mot de passe choisi après l'invitation reçue par email.</p>
          {message && <p className="notice">{message}</p>}
          <form id="cms-sign-in" className="form" onSubmit={signIn} aria-busy={busy === "signin" || busy === "reset"}>
            <label>
              Email
              <input name="email" type="email" placeholder="vous@exemple.com" required disabled={busy !== null} />
            </label>
            {firebaseReady && (
              <label>
                Mot de passe
                <input name="password" type="password" placeholder="6 caractères minimum" required minLength={6} disabled={busy !== null} />
              </label>
            )}
            {!firebaseReady && (
              <>
                <label>
                  Nom
                  <input name="name" placeholder="Votre nom" disabled={busy !== null} />
                </label>
                <label>
                  Rôle
                  <select name="role" defaultValue="ADMIN" disabled={busy !== null}>
                    <option value="ADMIN">Administrateur</option>
                    <option value="ARTIST">Artiste</option>
                  </select>
                </label>
              </>
            )}
            <BusyButton active={busy === "signin"} locked={busy !== null} label="Entrer" pendingLabel="Connexion…" />
            {firebaseReady && (
              <BusyButton
                active={busy === "reset"}
                locked={busy !== null}
                label="Mot de passe oublié"
                pendingLabel="Envoi du lien…"
                type="button"
                className="ghost"
                onClick={async () => {
                  if (busy) return;
                  const email = String(new FormData(document.getElementById("cms-sign-in") as HTMLFormElement).get("email") || "");
                  if (!email) return setMessage("Indiquez votre email pour recevoir le lien");
                  setBusy("reset");
                  setMessage("");
                  try {
                    await sendPasswordReset(email);
                    setMessage("Lien de réinitialisation envoyé");
                  } catch (error) {
                    setMessage(error instanceof Error ? error.message : "Envoi impossible");
                  } finally {
                    setBusy(null);
                  }
                }}
              />
            )}
          </form>
        </section>
      </main>
    );
  }

  const admin = viewer?.role === "ADMIN";
  const nav = admin
    ? [
        ["/", "Tableau de bord"],
        ["/titles", "Titres"],
        ["/artists", "Artistes"],
        ["/prices", "Paliers"],
        ["/revenue", "Revenus"],
      ]
    : [
        ["/", "Tableau de bord"],
        ["/titles", "Titres"],
        ["/deposit", "Déposer"],
        ["/concerts", "Concerts"],
        ["/wallet", "Portefeuille"],
        ["/account", "Compte"],
      ];

  const submitted = titles.filter((title) => title.status === "SUBMITTED").length;
  const approved = titles.filter((title) => title.status === "APPROVED").length;

  let content: ReactNode = null;
  const pending = titles.filter((title) => title.status === "SUBMITTED");
  if (page === "/titles") {
    content = (
      <Page title="Titres" lede={admin ? "Le catalogue complet, avec les dépôts qui attendent une décision." : "Les titres que vous avez déposés."}>
        <TitleTable titles={titles} admin={admin} busy={busy} onDecide={decide} />
      </Page>
    );
  } else if (page === "/artists" && admin) {
    content = (
      <Page title="Artistes" lede="Invitez un artiste, puis suivez les comptes déjà ouverts.">
        <form className="panel form" onSubmit={createArtist} aria-busy={busy === "artist"}>
          <label>Nom<input name="name" placeholder="Nom de l'artiste" required disabled={busy !== null} /></label>
          <label>Email<input name="email" type="email" placeholder="artiste@exemple.com" required disabled={busy !== null} /></label>
          <BusyButton active={busy === "artist"} locked={busy !== null} label="Créer et envoyer l'invitation" pendingLabel="Invitation…" />
        </form>
        <ArtistTable artists={artists} />
      </Page>
    );
  } else if (page === "/prices" && admin) {
    content = (
      <Page title="Paliers de prix" lede="Chaque palier est un prix enregistré chez Stripe, Apple et Google.">
        <form className="panel form" onSubmit={createTier} aria-busy={busy === "tier"}>
          <label>Nom<input name="name" placeholder="Titre standard" required disabled={busy !== null} /></label>
          <label>Montant en centimes<input name="amountCents" type="number" placeholder="199" required disabled={busy !== null} /></label>
          <label>Stripe price id<input name="stripePriceId" placeholder="price_..." required disabled={busy !== null} /></label>
          <label>App Store product id<input name="appleProductId" placeholder="fr.omusiki..." required disabled={busy !== null} /></label>
          <label>Play product id<input name="googleProductId" placeholder="title_..." required disabled={busy !== null} /></label>
          <BusyButton active={busy === "tier"} locked={busy !== null} label="Créer le palier" pendingLabel="Création…" />
        </form>
        <TierTable tiers={tiers} />
      </Page>
    );
  } else if (page === "/revenue" && admin && revenue) {
    content = (
      <Page title="Revenus artistes" lede="Chaque écoute complète crédite l'artiste de ce pourcentage de la valeur d'une écoute. Le même pourcentage s'applique au prix d'un billet de concert.">
        <form className="panel form" onSubmit={saveRevenue} aria-busy={busy === "revenue"}>
          <label>Part artiste (%)<input name="artistSharePercent" type="number" min={0} max={100} defaultValue={revenue.artistSharePercent} required disabled={busy !== null} /></label>
          <label>Valeur d'une écoute (centimes)<input name="viewValueCents" type="number" min={0} defaultValue={revenue.viewValueCents} required disabled={busy !== null} /></label>
          <BusyButton active={busy === "revenue"} locked={busy !== null} label="Enregistrer" pendingLabel="Enregistrement…" />
        </form>
      </Page>
    );
  } else if (page === "/wallet" && !admin && wallet) {
    content = (
      <Page title="Portefeuille" lede={`Chaque écoute vous reverse ${wallet.sharePercent} % de ${(wallet.viewValueCents / 100).toFixed(2)} ${wallet.currency.toUpperCase()}.`}>
        <section className="stats">
          <Stat label="Solde" value={`${(wallet.balanceCents / 100).toFixed(2)} ${wallet.currency.toUpperCase()}`} />
        </section>
        <Block title="Derniers crédits">
          {wallet.entries.length === 0 && <p className="empty">Aucune écoute créditée.</p>}
          <ul>
            {wallet.entries.map((entry) => (
              <li key={entry.id}>{(entry.amountCents / 100).toFixed(2)} {wallet.currency.toUpperCase()} · {entry.sharePercent} % · {new Date(entry.createdAt).toLocaleString("fr-FR")}</li>
            ))}
          </ul>
        </Block>
      </Page>
    );
  } else if (page === "/concerts" && !admin) {
    content = (
      <Page title="Concerts" lede="Annoncez un concert en ligne et vendez les billets. Le lien du flux n'est visible qu'après l'achat.">
        <form className="panel form" onSubmit={createConcert} aria-busy={busy === "concert"}>
          <label>Nom<input name="name" placeholder="Soirée makossa" required disabled={busy !== null} /></label>
          <label>Description<textarea name="description" placeholder="Ce que le public va entendre" disabled={busy !== null} /></label>
          <label>Date<input name="startsAt" type="datetime-local" required disabled={busy !== null} /></label>
          <label>Prix du billet (centimes)<input name="ticketPriceCents" type="number" min={0} placeholder="1500" required disabled={busy !== null} /></label>
          <label>Lien du flux<input name="streamUrl" placeholder="https://..." disabled={busy !== null} /></label>
          <BusyButton active={busy === "concert"} locked={busy !== null} label="Publier le concert" pendingLabel="Publication…" />
        </form>
        <Block title="Vos concerts">
          {concerts.length === 0 && <p className="empty">Aucun concert publié.</p>}
          <ul>
            {concerts.map((concert) => (
              <li key={concert.id}>{concert.name} · {new Date(concert.startsAt).toLocaleString("fr-FR")} · {concert.tickets ?? 0} billets</li>
            ))}
          </ul>
        </Block>
      </Page>
    );
  } else if (page === "/deposit" && !admin) {
    content = (
      <Page title="Déposer un titre" lede="Ajoutez la bande-annonce et le contenu complet, puis soumettez-le.">
        <form className="panel form" onSubmit={createTitle} aria-busy={busy === "title"}>
          <label>Titre<input name="name" placeholder="Nom du titre" required disabled={busy !== null} /></label>
          <label>Genre<input name="genre" defaultValue="Makossa" disabled={busy !== null} /></label>
          <label>Pays<input name="country" placeholder="Cameroun" disabled={busy !== null} /></label>
          <label>
            Accès
            <select name="access" defaultValue="SUBSCRIPTION" disabled={busy !== null}>
              <option value="FREE">Gratuit</option>
              <option value="SUBSCRIPTION">Abonnement</option>
              <option value="PURCHASE">Achat du titre</option>
            </select>
          </label>
          <label>
            Palier
            <select name="priceTierId" disabled={busy !== null}>
              <option value="">Sans palier</option>
              {tiers.map((tier) => <option key={tier.id} value={tier.id}>{tier.name}</option>)}
            </select>
          </label>
          <label>Bande-annonce<input name="trailer" type="file" accept="audio/*,video/*" disabled={busy !== null} /></label>
          <label>Contenu complet<input name="full" type="file" accept="audio/*,video/*" disabled={busy !== null} /></label>
          <BusyButton active={busy === "title"} locked={busy !== null} label="Soumettre" pendingLabel="Dépôt…" />
        </form>
      </Page>
    );
  } else if (page === "/account" && !admin) {
    content = (
      <Page title="Compte" lede="Le nom et la biographie visibles sur votre profil.">
        <form className="panel form" onSubmit={saveAccount} aria-busy={busy === "account"}>
          <label>Nom<input value={accountName} onChange={(event) => setAccountName(event.target.value)} disabled={busy !== null} /></label>
          <label>Biographie<textarea value={bio} onChange={(event) => setBio(event.target.value)} placeholder="Quelques lignes sur votre musique" disabled={busy !== null} /></label>
          <BusyButton active={busy === "account"} locked={busy !== null} label="Enregistrer" pendingLabel="Enregistrement…" />
        </form>
      </Page>
    );
  } else {
    content = (
      <Page
        title="Tableau de bord"
        lede={admin ? "L'état du catalogue et les dépôts qui attendent une décision." : "Votre activité dans le studio."}
      >
        <section className="stats">
          <Stat label="Titres" value={titles.length} />
          <Stat label="À valider" value={submitted} />
          <Stat label="Validés" value={approved} />
          <Stat label={admin ? "Artistes" : "Brouillons"} value={admin ? artists.length : titles.filter((title) => title.status === "DRAFT").length} />
        </section>
        {admin && pending.length > 0 && (
          <Block title="À valider">
            <TitleTable titles={pending} admin busy={busy} onDecide={decide} />
          </Block>
        )}
        <Block title={admin ? "Catalogue récent" : "Vos titres"}>
          <TitleTable titles={titles.slice(0, 8)} admin={admin} busy={busy} onDecide={decide} />
        </Block>
      </Page>
    );
  }

  return (
    <div className="app">
      <aside className="side">
        <a className="brand" href="#/">
          <span className="mark" aria-hidden="true">Ô</span>
          <span>
            <strong>Ô musiki</strong>
            <small>Backoffice</small>
          </span>
        </a>
        <nav>
          {nav.map(([id, label]) => (
            <a key={id} href={`#${id}`} className={page === id ? "active" : undefined}>{label}</a>
          ))}
        </nav>
        <div className="who">
          <strong>{viewer?.name}</strong>
          <small>{roleLabel(viewer?.role)}</small>
          <button
            className="ghost"
            type="button"
            onClick={() => {
              signOutFirebase().finally(() => {
                localStorage.removeItem("omusiki_cms_token");
                setToken(null);
              });
            }}
          >
            Sortir
          </button>
        </div>
      </aside>
      <div className="main">
        {message && <p className="notice">{message}</p>}
        {content}
      </div>
    </div>
  );
}

function currentPage() {
  const hash = location.hash.replace(/^#/, "");
  return hash.startsWith("/") ? hash : "/";
}

function BusyButton({
  active,
  locked,
  label,
  pendingLabel,
  type = "submit",
  className = "primary",
  onClick,
}: {
  active: boolean;
  locked: boolean;
  label: string;
  pendingLabel: string;
  type?: "submit" | "button";
  className?: string;
  onClick?: () => void;
}) {
  return (
    <button className={active ? `${className} is-busy` : className} type={type} disabled={locked} onClick={onClick} aria-busy={active}>
      {active && <Spinner />}
      {active ? pendingLabel : label}
    </button>
  );
}

function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

function Page({ title, lede, children }: { title: string; lede: string; children: ReactNode }) {
  return (
    <section className="view">
      <header className="view-head">
        <h1>{title}</h1>
        <p>{lede}</p>
      </header>
      {children}
    </section>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="block">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <article className="stat">
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  );
}

function TitleTable({ titles, admin, busy, onDecide }: { titles: Title[]; admin: boolean; busy: string | null; onDecide: (id: string, status: "APPROVED" | "REFUSED") => void }) {
  if (titles.length === 0) return <p className="empty">Aucun titre dans cette vue.</p>;
  const decidable = admin && titles.some((title) => title.status === "SUBMITTED");
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Titre</th>
            {admin && <th>Artiste</th>}
            <th>Genre</th>
            <th>Accès</th>
            <th>Statut</th>
            {decidable && <th></th>}
          </tr>
        </thead>
        <tbody>
          {titles.map((title) => (
            <tr key={title.id}>
              <td>{title.name}</td>
              {admin && <td>{title.artistName}</td>}
              <td>{title.genre}</td>
              <td>{accessLabel(title.access)}</td>
              <td><span className={`badge ${title.status.toLowerCase()}`}>{statusLabel(title.status)}</span></td>
              {decidable && (
                <td className="actions">
                  {title.status === "SUBMITTED" && (
                    <>
                      <BusyButton active={busy === `decide:${title.id}:APPROVED`} locked={busy !== null} label="Valider" pendingLabel="Validation…" type="button" onClick={() => onDecide(title.id, "APPROVED")} />
                      <BusyButton active={busy === `decide:${title.id}:REFUSED`} locked={busy !== null} label="Refuser" pendingLabel="Refus…" type="button" className="ghost" onClick={() => onDecide(title.id, "REFUSED")} />
                    </>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ArtistTable({ artists }: { artists: ArtistAccount[] }) {
  if (artists.length === 0) return <p className="empty">Aucun artiste pour le moment.</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr><th>Nom</th><th>Email</th><th>Titres</th></tr>
        </thead>
        <tbody>
          {artists.map((artist) => (
            <tr key={artist.id}>
              <td>{artist.name}</td>
              <td>{artist.email}</td>
              <td>{artist.titles}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TierTable({ tiers }: { tiers: Tier[] }) {
  if (tiers.length === 0) return <p className="empty">Aucun palier pour le moment.</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr><th>Nom</th><th>Prix</th></tr>
        </thead>
        <tbody>
          {tiers.map((tier) => (
            <tr key={tier.id}>
              <td>{tier.name}</td>
              <td>{(tier.amountCents / 100).toFixed(2)} EUR</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
