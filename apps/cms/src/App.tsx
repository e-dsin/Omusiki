import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { onAuthStateChanged } from "firebase/auth";
import MuxPlayer from "@mux/mux-player-react";
import {
  disconnectFirebase,
  firebaseAuth,
  firebaseReady,
  remember,
  sessionClaimInProgress,
  signInWithEmail,
  signOutFirebase,
  sendPasswordReset,
} from "./firebase";
import { accessLabel, api, roleLabel, statusLabel, type Ad, type ArtistAccount, type ConcertDraft, type RevenueSetting, type Tier, type Title, type TitleMedia, type TitlePreview, type Viewer, type WalletView } from "./api";

export function App() {
  const [token, setToken] = useState(firebaseReady ? null : localStorage.getItem("omusiki_cms_token"));
  const [accountName, setAccountName] = useState("");
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [titles, setTitles] = useState<Title[]>([]);
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [artists, setArtists] = useState<ArtistAccount[]>([]);
  const [revenue, setRevenue] = useState<RevenueSetting | null>(null);
  const [wallet, setWallet] = useState<WalletView | null>(null);
  const [concerts, setConcerts] = useState<ConcertDraft[]>([]);
  const [ads, setAds] = useState<Ad[]>([]);
  const [review, setReview] = useState<TitlePreview | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [upload, setUpload] = useState<{ kind: "cover" | "trailer" | "full"; percent: number } | null>(null);
  const [page, setPage] = useState(currentPage);
  const devSignIn = useRef(false);

  async function refresh() {
    const me = await api<Viewer>("/api/me");
    setViewer(me);
    setAccountName(me.name);
    setBio(me.bio || "");
    setAvatarUrl(me.avatarUrl || null);
    if (me.role !== "ADMIN" && me.role !== "ARTIST") {
      setTitles([]);
      setTiers([]);
      setArtists([]);
      setRevenue(null);
      setWallet(null);
      setConcerts([]);
      setAds([]);
      return;
    }
    const [studio, priceTiers, roster, setting, artistWallet, artistConcerts, publishedAds] = await Promise.all([
      api<Title[]>("/api/studio/titles"),
      api<Tier[]>("/api/price-tiers"),
      me.role === "ADMIN" ? api<ArtistAccount[]>("/api/admin/artists") : Promise.resolve([]),
      me.role === "ADMIN" ? api<RevenueSetting>("/api/admin/revenue").catch(() => null) : Promise.resolve(null),
      me.role === "ARTIST" ? api<WalletView>("/api/studio/wallet").catch(() => null) : Promise.resolve(null),
      me.role === "ARTIST" ? api<ConcertDraft[]>("/api/studio/concerts").catch(() => []) : Promise.resolve([]),
      me.role === "ADMIN" ? api<Ad[]>("/api/admin/ads") : Promise.resolve([]),
    ]);
    setTitles(studio);
    setTiers(priceTiers);
    setArtists(roster);
    setRevenue(setting);
    setWallet(artistWallet);
    setConcerts(artistConcerts);
    setAds(publishedAds);
  }

  useEffect(() => {
    if (!firebaseReady) return;
    return onAuthStateChanged(firebaseAuth(), (user) => {
      if (sessionClaimInProgress()) return;
      if (!user) {
        setToken(localStorage.getItem("omusiki_cms_token"));
        return;
      }
      void remember(user).then(setToken).catch(() => setToken(null));
    });
  }, []);

  useEffect(() => {
    if (token) refresh().catch((error) => setMessage(error.message));
  }, [token]);

  useEffect(() => {
    const onReplaced = () => {
      setMessage("Ce compte est ouvert sur un autre appareil.");
      signOutFirebase().finally(() => setToken(null));
    };
    window.addEventListener("omusiki-session-replaced", onReplaced);
    return () => window.removeEventListener("omusiki-session-replaced", onReplaced);
  }, []);

  useEffect(() => {
    const onHash = () => setPage(currentPage());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    if (!viewer) return;
    const allowed = viewer.role === "ADMIN"
      ? ["/", "/titles", "/artists", "/prices", "/revenue", "/ads"]
      : viewer.role === "ARTIST"
        ? ["/", "/titles", "/deposit", "/concerts", "/wallet", "/account"]
        : ["/"];
    const editing = viewer.role === "ARTIST" && page.startsWith("/titles/");
    if (!editing && !allowed.includes(page)) location.hash = "#/";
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
      if (firebaseReady && !devSignIn.current) {
        if (password.length < 6) {
          setMessage("Le mot de passe doit contenir au moins 6 caractères.");
          return;
        }
        setToken(await signInWithEmail(email, password));
        return;
      }
      if (firebaseReady) await disconnectFirebase();
      const session = await api<{ token: string }>("/api/auth/dev-session", {
        method: "POST",
        body: JSON.stringify({ email, ...(displayName ? { name: displayName } : {}), role: form.get("role") || "ARTIST" }),
      });
      localStorage.setItem("omusiki_cms_token", session.token);
      setToken(session.token);
      location.hash = "#/";
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Connexion impossible");
    } finally {
      devSignIn.current = false;
      setBusy(null);
    }
  }

  async function createArtist(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy("artist");
    setMessage("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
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
      formElement.reset();
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Création impossible");
    } finally {
      setBusy(null);
    }
  }

  async function saveArtist(id: string, name: string, email: string) {
    if (busy) return;
    setBusy(`artist-save:${id}`);
    setMessage("");
    try {
      await api(`/api/admin/artists/${id}`, { method: "PATCH", body: JSON.stringify({ name, email }) });
      setMessage("Artiste modifié");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Modification impossible");
      throw error;
    } finally {
      setBusy(null);
    }
  }

  async function resendArtist(id: string) {
    if (busy) return;
    setBusy(`artist-mail:${id}`);
    setMessage("");
    try {
      const sent = await api<{ email: string; emailed: boolean; temporaryPassword?: string }>(
        `/api/admin/artists/${id}/activation`,
        { method: "POST" },
      );
      setMessage(
        sent.emailed
          ? `Email d'activation renvoyé à ${sent.email}`
          : `Email non envoyé. Mot de passe temporaire pour ${sent.email} : ${sent.temporaryPassword}`,
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Envoi impossible");
    } finally {
      setBusy(null);
    }
  }

  async function deleteArtist(id: string, name: string) {
    if (busy) return;
    if (!window.confirm(`Retirer ${name} du catalogue ? Ses titres et concerts restent enregistrés, mais ne seront plus accessibles au public.`)) return;
    setBusy(`artist-delete:${id}`);
    setMessage("");
    try {
      await api(`/api/admin/artists/${id}`, { method: "DELETE" });
      setMessage("Artiste retiré du catalogue");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Suppression impossible");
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
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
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
      formElement.reset();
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
      if (avatarFile) {
        if (!avatarFile.type.startsWith("image/")) throw new Error("La photo de profil doit être une image");
        const image = await avatarDataUrl(avatarFile);
        const saved = await api<{ avatarUrl: string }>("/api/me/avatar", { method: "POST", body: JSON.stringify({ image }) });
        setAvatarUrl(saved.avatarUrl);
      }
      await api("/api/me", { method: "PATCH", body: JSON.stringify({ name: accountName, bio }) });
      setMessage("Compte mis à jour");
      setAvatarFile(null);
      setAvatarPreview((current) => {
        if (current) URL.revokeObjectURL(current);
        return null;
      });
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
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      const title = await api<Title>("/api/studio/titles", {
        method: "POST",
        body: JSON.stringify({
          name: form.get("name"),
          genre: form.get("genre"),
          album: form.get("album") || null,
          country: form.get("country"),
          access: form.get("access"),
          priceTierId: form.get("priceTierId") || null,
        }),
      });
      await uploadCover(title.id, form.get("cover") as File);
      await uploadKind(title.id, "trailer", form.get("trailer") as File);
      await uploadKind(title.id, "full", form.get("full") as File);
      await api(`/api/studio/titles/${title.id}/submit`, { method: "POST" });
      setMessage(`« ${title.name} » soumis.`);
      formElement.reset();
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Dépôt impossible");
    } finally {
      setUpload(null);
      setBusy(null);
    }
  }

  async function uploadCover(titleId: string, file: File | null) {
    if (!file || !file.size) return;
    if (!file.type.startsWith("image/")) throw new Error("La couverture doit être une image");
    setUpload({ kind: "cover", percent: 20 });
    const image = await coverDataUrl(file);
    setUpload({ kind: "cover", percent: 70 });
    await api(`/api/studio/titles/${titleId}/cover`, { method: "POST", body: JSON.stringify({ image }) });
    setUpload({ kind: "cover", percent: 100 });
  }

  async function uploadKind(titleId: string, kind: "trailer" | "full", file: File | null) {
    if (!file || !file.size) return;
    setUpload({ kind, percent: 0 });
    const upload = await api<{ uploadId?: string; uploadUrl: string | null }>(`/api/studio/titles/${titleId}/uploads`, {
      method: "POST",
      body: JSON.stringify({ kind }),
    });
    if (upload.uploadUrl) {
      await putFile(upload.uploadUrl, file, (percent) => setUpload({ kind, percent }));
    }
    if (!upload.uploadId || upload.uploadId.startsWith("dev-")) return;
    try {
      await api(`/api/studio/titles/${titleId}/uploads/${encodeURIComponent(upload.uploadId)}/complete`, {
        method: "POST",
        body: JSON.stringify({ kind }),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message !== "Request failed") throw error;
    }
  }

  async function saveTitle(title: Title, form: FormData) {
    if (busy) return;
    setBusy(`save:${title.id}`);
    setMessage("");
    try {
      const saved = await api<Title>(`/api/studio/titles/${title.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: form.get("name"),
          genre: form.get("genre"),
          album: form.get("album") || null,
          country: form.get("country"),
          description: form.get("description"),
          access: form.get("access"),
          priceTierId: form.get("priceTierId") || null,
        }),
      });
      const trailer = form.get("trailer") as File | null;
      const full = form.get("full") as File | null;
      await uploadCover(title.id, form.get("cover") as File | null);
      await uploadKind(title.id, "trailer", trailer);
      await uploadKind(title.id, "full", full);
      const replaced = Boolean((trailer && trailer.size) || (full && full.size));
      if (replaced && title.status === "APPROVED" && !title.deletedAt) {
        await api(`/api/studio/titles/${title.id}/submit`, { method: "POST", body: JSON.stringify({ resubmit: true }) });
        setMessage(`« ${saved.name} » mis à jour. Le nouveau fichier est soumis à validation.`);
      } else {
        setMessage(`« ${saved.name} » mis à jour.`);
      }
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Enregistrement impossible");
    } finally {
      setUpload(null);
      setBusy(null);
    }
  }

  async function submitTitle(id: string) {
    if (busy) return;
    setBusy(`submit:${id}`);
    setMessage("");
    try {
      await api(`/api/studio/titles/${id}/submit`, { method: "POST" });
      setMessage("Titre soumis");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Soumission impossible");
    } finally {
      setBusy(null);
    }
  }

  async function withdrawTitle(id: string, deleted: boolean) {
    if (busy) return;
    setBusy(`${deleted ? "withdraw" : "restore"}:${id}`);
    setMessage("");
    try {
      await api(`/api/studio/titles/${id}/deletion`, { method: "POST", body: JSON.stringify({ deleted }) });
      setMessage(deleted ? "Titre retiré de votre catalogue" : "Titre remis dans votre catalogue");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Mise à jour impossible");
    } finally {
      setBusy(null);
    }
  }

  async function removeTitle(id: string, deleted: boolean) {
    if (busy) return;
    setBusy(`${deleted ? "remove" : "restore"}:${id}`);
    setMessage("");
    try {
      await api(`/api/admin/titles/${id}/deletion`, { method: "POST", body: JSON.stringify({ deleted }) });
      setMessage(deleted ? "Titre retiré du catalogue" : "Titre restauré");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Retrait impossible");
    } finally {
      setBusy(null);
    }
  }

  async function createAd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy("ad");
    setMessage("");
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      await api("/api/admin/ads", {
        method: "POST",
        body: JSON.stringify({
          name: form.get("name"),
          message: form.get("message"),
          linkUrl: form.get("linkUrl"),
          imageUrl: form.get("imageUrl"),
        }),
      });
      setMessage("Publicité publiée");
      formElement.reset();
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Publication impossible");
    } finally {
      setBusy(null);
    }
  }

  async function toggleAd(ad: Ad) {
    if (busy) return;
    setBusy(`ad:${ad.id}`);
    setMessage("");
    try {
      await api(`/api/admin/ads/${ad.id}`, { method: "PATCH", body: JSON.stringify({ active: !ad.active }) });
      setMessage(ad.active ? "Publicité masquée" : "Publicité publiée");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Mise à jour impossible");
    } finally {
      setBusy(null);
    }
  }

  async function deleteAd(id: string) {
    if (busy) return;
    setBusy(`ad-delete:${id}`);
    setMessage("");
    try {
      await api(`/api/admin/ads/${id}`, { method: "DELETE" });
      setMessage("Publicité retirée");
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Retrait impossible");
    } finally {
      setBusy(null);
    }
  }

  async function openReview(id: string) {
    if (busy) return;
    setBusy(`review:${id}`);
    setMessage("");
    try {
      setReview(await api<TitlePreview>(`/api/admin/titles/${id}/preview`));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Aperçu impossible");
    } finally {
      setBusy(null);
    }
  }

  async function decide(id: string, status: "APPROVED" | "REFUSED") {
    if (busy) return;
    setBusy(`decide:${id}:${status}`);
    setMessage("");
    try {
      await api(`/api/admin/titles/${id}/decision`, { method: "POST", body: JSON.stringify({ status }) });
      setMessage(status === "APPROVED" ? "Titre validé" : "Titre refusé");
      setReview((current) => current?.id === id ? { ...current, status } : current);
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
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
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
      formElement.reset();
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
          <p className="lede">Une invitation utilise le mot de passe. Le compte artiste de démonstration entre avec le rôle Artiste, sans mot de passe.</p>
          {message && <p className="notice">{message}</p>}
          <form id="cms-sign-in" className="form" onSubmit={signIn} aria-busy={busy === "signin" || busy === "reset"}>
            <label>
              Email
              <input name="email" type="email" placeholder="vous@exemple.com" required disabled={busy !== null} />
            </label>
            {firebaseReady && (
              <label>
                Mot de passe
                <input name="password" type="password" placeholder="6 caractères minimum" disabled={busy !== null} />
              </label>
            )}
            <label>
              Nom
              <input name="name" placeholder="Votre nom" disabled={busy !== null} />
            </label>
            <label>
              Rôle
              <select name="role" defaultValue="ARTIST" disabled={busy !== null}>
                <option value="ARTIST">Artiste</option>
                <option value="ADMIN">Administrateur</option>
              </select>
            </label>
            {firebaseReady ? (
              <>
                <BusyButton
                  active={busy === "signin" && !devSignIn.current}
                  locked={busy !== null}
                  label="Entrer"
                  pendingLabel="Connexion…"
                  onClick={() => { devSignIn.current = false; }}
                />
                <BusyButton
                  active={busy === "signin" && devSignIn.current}
                  locked={busy !== null}
                  label="Entrer avec ce rôle"
                  pendingLabel="Connexion…"
                  className="ghost"
                  onClick={() => { devSignIn.current = true; }}
                />
              </>
            ) : (
              <BusyButton active={busy === "signin"} locked={busy !== null} label="Entrer" pendingLabel="Connexion…" />
            )}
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
  const artist = viewer?.role === "ARTIST";
  const nav = admin
    ? [
        ["/", "Tableau de bord"],
        ["/titles", "Titres"],
        ["/artists", "Artistes"],
        ["/prices", "Paliers"],
        ["/ads", "Publicités"],
        ["/revenue", "Revenus"],
      ]
    : artist
    ? [
        ["/", "Tableau de bord"],
        ["/titles", "Titres"],
        ["/deposit", "Déposer"],
        ["/concerts", "Concerts"],
        ["/wallet", "Portefeuille"],
        ["/account", "Compte"],
      ]
    : [];

  const activeTitles = titles.filter((title) => !title.deletedAt);
  const submitted = activeTitles.filter((title) => title.status === "SUBMITTED").length;
  const approved = activeTitles.filter((title) => title.status === "APPROVED").length;

  let content: ReactNode = null;
  const pending = activeTitles.filter((title) => title.status === "SUBMITTED");
  const editingId = artist && page.startsWith("/titles/") ? decodeURIComponent(page.slice("/titles/".length).split("/")[0] || "") : "";
  const editing = editingId ? titles.find((title) => title.id === editingId) : undefined;
  if (editingId) {
    content = editing ? (
      <Page title={editing.name} lede="Modifiez les informations, la couverture ou les fichiers. Un nouveau fichier sur un titre déjà validé repart en validation.">
        <p><a href="#/titles">← Titres</a></p>
        <TitleEditor key={`${editing.id}:${editing.status}:${editing.coverUrl || ""}:${editing.deletedAt || ""}`} title={editing} tiers={tiers} busy={busy} upload={upload} onSave={saveTitle} onSubmit={submitTitle} onWithdraw={withdrawTitle} />
      </Page>
    ) : (
      <Page title="Titre introuvable" lede="Ce titre ne fait pas partie de votre catalogue.">
        <a className="ghost" href="#/titles">Retour aux titres</a>
      </Page>
    );
  } else if (page === "/titles" && (admin || artist)) {
    content = (
      <Page title="Titres" lede={admin ? "Le catalogue complet, avec les dépôts qui attendent une décision. Ouvrez un dépôt pour écouter le fichier avant de le valider ou de le refuser." : "Consultez vos titres, modifiez-les, soumettez-les ou retirez-les du catalogue."}>
        {admin && review && <ReviewPanel review={review} busy={busy} onClose={() => setReview(null)} onDecide={decide} />}
        <TitleTable titles={titles} admin={admin} busy={busy} onDecide={decide} onReview={admin ? openReview : undefined} onRemove={admin ? removeTitle : undefined} onEdit={artist ? (id) => { location.hash = `#/titles/${id}`; } : undefined} onSubmit={artist ? submitTitle : undefined} onWithdraw={artist ? withdrawTitle : undefined} />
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
        <ArtistTable artists={artists} busy={busy} onSave={saveArtist} onResend={resendArtist} onDelete={deleteArtist} />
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
  } else if (page === "/ads" && admin) {
    content = (
      <Page title="Publicités" lede="Ces annonces s'affichent dans l'application mobile tant que l'auditeur n'a pas d'abonnement actif.">
        <form className="panel form" onSubmit={createAd} aria-busy={busy === "ad"}>
          <label>Nom<input name="name" placeholder="Nom du partenaire" required disabled={busy !== null} /></label>
          <label>Texte<textarea name="message" placeholder="Le message affiché dans l'application" required disabled={busy !== null} /></label>
          <label>Lien<input name="linkUrl" placeholder="https://..." disabled={busy !== null} /></label>
          <label>Image<input name="imageUrl" placeholder="https://.../visuel.jpg" disabled={busy !== null} /></label>
          <BusyButton active={busy === "ad"} locked={busy !== null} label="Publier" pendingLabel="Publication…" />
        </form>
        <AdTable ads={ads} busy={busy} onToggle={toggleAd} onDelete={deleteAd} />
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
  } else if (page === "/wallet" && artist && wallet) {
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
  } else if (page === "/concerts" && artist) {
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
  } else if (page === "/deposit" && artist) {
    content = (
      <Page title="Déposer un titre" lede="Ajoutez la couverture, la bande-annonce et le contenu complet, puis soumettez-le. L'album est facultatif.">
        <form className="form form-split" onSubmit={createTitle} aria-busy={busy === "title"}>
          <section className="panel">
            <h2>Informations</h2>
            <label>Titre<input name="name" placeholder="Nom du titre" required disabled={busy !== null} /></label>
            <label>Genre<input name="genre" defaultValue="Makossa" disabled={busy !== null} /></label>
            <label>Album<input name="album" placeholder="Facultatif" maxLength={80} disabled={busy !== null} /></label>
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
          </section>
          <section className="panel">
            <h2>Fichiers</h2>
            <label>Couverture<input name="cover" type="file" accept="image/*" disabled={busy !== null} /></label>
            <label>Bande-annonce<input name="trailer" type="file" accept="audio/*,video/*" disabled={busy !== null} /></label>
            <label>Contenu complet<input name="full" type="file" accept="audio/*,video/*" disabled={busy !== null} /></label>
            {upload && <UploadProgress kind={upload.kind} percent={upload.percent} />}
            <BusyButton active={busy === "title"} locked={busy !== null} label="Soumettre" pendingLabel={upload ? `${uploadLabel(upload.kind)} ${upload.percent} %` : "Dépôt…"} />
          </section>
        </form>
      </Page>
    );
  } else if (page === "/account" && artist) {
    content = (
      <Page title="Compte" lede="Le nom, la photo et la biographie visibles sur votre profil et sur vos titres.">
        <form className="panel form" onSubmit={saveAccount} aria-busy={busy === "account"}>
          <div className="profile-photo">
            {avatarPreview || avatarUrl ? <img src={avatarPreview || avatarUrl || ""} alt="" /> : <span className="mark" aria-hidden="true">Ô</span>}
          </div>
          <label>
            Photo de profil
            <input
              type="file"
              accept="image/*"
              disabled={busy !== null}
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                setAvatarFile(file);
                setAvatarPreview((current) => {
                  if (current) URL.revokeObjectURL(current);
                  return file ? URL.createObjectURL(file) : null;
                });
              }}
            />
          </label>
          <label>Nom<input value={accountName} onChange={(event) => setAccountName(event.target.value)} disabled={busy !== null} /></label>
          <label>Biographie<textarea value={bio} onChange={(event) => setBio(event.target.value)} placeholder="Quelques lignes sur votre musique" disabled={busy !== null} /></label>
          <BusyButton active={busy === "account"} locked={busy !== null} label="Enregistrer" pendingLabel="Enregistrement…" />
        </form>
      </Page>
    );
  } else if (viewer && !admin && !artist) {
    content = (
      <Page title="Dépôt indisponible" lede="Ce compte n'est pas un compte artiste, donc le studio refuse chaque dépôt.">
        <p className="lede">Sortez, puis entrez avec artiste@omusiki.test et le rôle Artiste.</p>
      </Page>
    );
  } else {
    content = (
      <Page
        title="Tableau de bord"
        lede={admin ? "L'état du catalogue et les dépôts qui attendent une décision." : "Votre activité dans le studio."}
      >
        <section className="stats">
          <Stat label="Titres" value={activeTitles.length} />
          <Stat label="À valider" value={submitted} />
          <Stat label="Validés" value={approved} />
          <Stat label={admin ? "Artistes" : "Brouillons"} value={admin ? artists.length : activeTitles.filter((title) => title.status === "DRAFT").length} />
        </section>
        {admin && review && <ReviewPanel review={review} busy={busy} onClose={() => setReview(null)} onDecide={decide} />}
        {admin && pending.length > 0 && (
          <Block title="À valider">
            <TitleTable titles={pending} admin busy={busy} onDecide={decide} onReview={openReview} onRemove={removeTitle} />
          </Block>
        )}
        <Block title={admin ? "Catalogue récent" : "Vos titres"}>
          <TitleTable titles={(admin ? titles : activeTitles).slice(0, 8)} admin={admin} busy={busy} onDecide={decide} onReview={admin ? openReview : undefined} onRemove={admin ? removeTitle : undefined} onEdit={artist ? (id) => { location.hash = `#/titles/${id}`; } : undefined} onSubmit={artist ? submitTitle : undefined} onWithdraw={artist ? withdrawTitle : undefined} />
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
            <a key={id} href={`#${id}`} className={page === id || (id === "/titles" && page.startsWith("/titles/")) ? "active" : undefined}>{label}</a>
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

function uploadLabel(kind: "cover" | "trailer" | "full") {
  if (kind === "cover") return "Couverture";
  return kind === "trailer" ? "Bande-annonce" : "Contenu complet";
}

async function avatarDataUrl(file: File) {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const originX = Math.floor((bitmap.width - side) / 2);
  const originY = Math.floor((bitmap.height - side) / 2);
  const size = Math.max(1, Math.min(512, side));
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("La photo n'a pas pu être préparée");
  context.drawImage(bitmap, originX, originY, side, side, 0, 0, size, size);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  if (!blob) throw new Error("La photo n'a pas pu être préparée");
  return blobToDataUrl(blob);
}

async function coverDataUrl(file: File) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("La couverture n'a pas pu être préparée");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  if (!blob) throw new Error("La couverture n'a pas pu être préparée");
  return blobToDataUrl(blob);
}

async function blobToDataUrl(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return `data:image/jpeg;base64,${btoa(binary)}`;
}

function putFile(url: string, file: File, onProgress: (percent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    request.upload.onprogress = (event) => {
      if (!event.lengthComputable || event.total <= 0) return;
      onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        onProgress(100);
        resolve();
      } else {
        reject(new Error("Le fichier n'a pas pu être envoyé"));
      }
    };
    request.onerror = () => reject(new Error("Le fichier n'a pas pu être envoyé"));
    request.send(file);
  });
}

function UploadProgress({ kind, percent }: { kind: "cover" | "trailer" | "full"; percent: number }) {
  const label = uploadLabel(kind);
  return (
    <div className="upload-progress">
      <div>
        <span>{label}</span>
        <strong>{percent} %</strong>
      </div>
      <progress max={100} value={percent} aria-label={`${label} ${percent} %`} />
    </div>
  );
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

function ReviewPanel({
  review,
  busy,
  onClose,
  onDecide,
}: {
  review: TitlePreview;
  busy: string | null;
  onClose: () => void;
  onDecide: (id: string, status: "APPROVED" | "REFUSED") => void;
}) {
  const [kind, setKind] = useState<"trailer" | "full">(review.full.playbackId || review.full.hlsUrl ? "full" : "trailer");
  useEffect(() => {
    setKind(review.full.playbackId || review.full.hlsUrl ? "full" : "trailer");
  }, [review.id, review.full.playbackId, review.full.hlsUrl]);
  return (
    <article className="review" id="title-review">
      <header className="review-head">
        <div>
          <h2>{review.name}</h2>
          <p className="review-artist">
            {review.artistAvatarUrl ? <img src={review.artistAvatarUrl} alt="" /> : <span className="mark" aria-hidden="true">Ô</span>}
            <span>
            {review.artistName || "Artiste"} · {review.genre}{review.album ? ` · ${review.album}` : ""}
            {review.country ? ` · ${review.country}` : ""} · {accessLabel(review.access)} · {review.deletedAt ? "Supprimé" : statusLabel(review.status)}
            </span>
          </p>
        </div>
        {review.coverUrl ? <img className="review-cover" src={review.coverUrl} alt="" /> : null}
      </header>
      {review.description ? <p className="copy">{review.description}</p> : <p className="empty">Aucune description.</p>}
      <div className="review-actions">
        <button className={kind === "trailer" ? "primary" : "ghost"} type="button" onClick={() => setKind("trailer")}>Bande-annonce</button>
        <button className={kind === "full" ? "primary" : "ghost"} type="button" onClick={() => setKind("full")}>Titre complet</button>
        <button className="ghost" type="button" onClick={onClose}>Fermer</button>
      </div>
      <PreviewStage media={kind === "full" ? review.full : review.trailer} />
      {!review.deletedAt && review.status === "SUBMITTED" && (
        <div className="review-actions">
          <BusyButton active={busy === `decide:${review.id}:APPROVED`} locked={busy !== null} label="Valider" pendingLabel="Validation…" type="button" className="primary" onClick={() => onDecide(review.id, "APPROVED")} />
          <BusyButton active={busy === `decide:${review.id}:REFUSED`} locked={busy !== null} label="Refuser" pendingLabel="Refus…" type="button" className="ghost" onClick={() => onDecide(review.id, "REFUSED")} />
        </div>
      )}
    </article>
  );
}

function PreviewStage({ media }: { media: TitleMedia }) {
  const playbackId = mediaPlaybackId(media);
  const [publicStream, setPublicStream] = useState<boolean | null>(playbackId && !media.token ? true : null);
  useEffect(() => {
    if (!playbackId || !media.token) {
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
  }, [playbackId, media.token]);
  if (!playbackId && !media.hlsUrl) return <p className="empty">Ce fichier n'a pas été déposé.</p>;
  if (!playbackId && media.hlsUrl && !media.hlsUrl.includes(".m3u8")) {
    const audio = /\.(mp3|wav|aac|ogg|m4a)(\?|$)/i.test(media.hlsUrl);
    return (
      <div className="review-stage">
        {audio ? <audio src={media.hlsUrl} controls /> : <video src={media.hlsUrl} controls />}
      </div>
    );
  }
  if (!playbackId || publicStream === null) {
    return <p className="empty">{playbackId ? "Ouverture…" : "Ce fichier n'est pas lisible dans le navigateur."}</p>;
  }
  return (
    <div className="review-stage">
      <MuxPlayer
        playbackId={playbackId}
        tokens={media.token && publicStream === false ? { playback: media.token } : undefined}
        streamType="on-demand"
        accentColor="#e254d4"
      />
    </div>
  );
}

function mediaPlaybackId(media: TitleMedia) {
  const explicit = media.playbackId?.trim();
  if (explicit && !explicit.startsWith("http")) return explicit;
  const fromUrl = media.hlsUrl?.match(/stream\.mux\.com\/([^./?]+)/);
  return fromUrl?.[1] ?? null;
}

function TitleEditor({
  title,
  tiers,
  busy,
  upload,
  onSave,
  onSubmit,
  onWithdraw,
}: {
  title: Title;
  tiers: Tier[];
  busy: string | null;
  upload: { kind: "cover" | "trailer" | "full"; percent: number } | null;
  onSave: (title: Title, form: FormData) => Promise<void>;
  onSubmit: (id: string) => void;
  onWithdraw: (id: string, deleted: boolean) => void;
}) {
  const locked = busy !== null;
  return (
    <form className="form form-split" onSubmit={(event) => { event.preventDefault(); void onSave(title, new FormData(event.currentTarget)); }} aria-busy={busy === `save:${title.id}`}>
      <section className="panel">
        <h2>Informations</h2>
        <label>Titre<input name="name" defaultValue={title.name} required maxLength={120} disabled={locked} /></label>
        <label>Genre<input name="genre" defaultValue={title.genre} maxLength={40} disabled={locked} /></label>
        <label>Album<input name="album" defaultValue={title.album || ""} placeholder="Facultatif" maxLength={80} disabled={locked} /></label>
        <label>Pays<input name="country" defaultValue={title.country || ""} maxLength={40} disabled={locked} /></label>
        <label>Description<textarea name="description" defaultValue={title.description || ""} maxLength={2000} placeholder="Le texte affiché sur la page du titre" disabled={locked} /></label>
        <label>
          Accès
          <select name="access" defaultValue={title.access} disabled={locked}>
            <option value="FREE">Gratuit</option>
            <option value="SUBSCRIPTION">Abonnement</option>
            <option value="PURCHASE">Achat du titre</option>
          </select>
        </label>
        <label>
          Palier
          <select name="priceTierId" defaultValue={title.priceTierId || ""} disabled={locked}>
            <option value="">Sans palier</option>
            {tiers.map((tier) => <option key={tier.id} value={tier.id}>{tier.name}</option>)}
          </select>
        </label>
      </section>
      <section className="panel">
        <h2>Fichiers</h2>
        {title.coverUrl ? <img className="review-cover" src={title.coverUrl} alt="" /> : <p className="empty">Aucune couverture.</p>}
        <label>Nouvelle couverture<input name="cover" type="file" accept="image/*" disabled={locked} /></label>
        <label>Bande-annonce{title.hasTrailer ? " · déjà déposée" : ""}<input name="trailer" type="file" accept="audio/*,video/*" disabled={locked} /></label>
        <label>Contenu complet{title.hasFull ? " · déjà déposé" : ""}<input name="full" type="file" accept="audio/*,video/*" disabled={locked} /></label>
        {upload && <UploadProgress kind={upload.kind} percent={upload.percent} />}
        <BusyButton active={busy === `save:${title.id}`} locked={locked} label="Enregistrer" pendingLabel={upload ? `${uploadLabel(upload.kind)} ${upload.percent} %` : "Enregistrement…"} />
        <div className="actions">
          {!title.deletedAt && (title.status === "DRAFT" || title.status === "REFUSED") && (
            <BusyButton active={busy === `submit:${title.id}`} locked={locked} label="Soumettre" pendingLabel="Soumission…" type="button" className="ghost" onClick={() => onSubmit(title.id)} />
          )}
          {!title.deletedAt && (
            <BusyButton active={busy === `withdraw:${title.id}`} locked={locked} label="Retirer" pendingLabel="Retrait…" type="button" className="ghost" onClick={() => onWithdraw(title.id, true)} />
          )}
          {title.deletedAt && (
            <BusyButton active={busy === `restore:${title.id}`} locked={locked} label="Remettre" pendingLabel="Remise…" type="button" className="ghost" onClick={() => onWithdraw(title.id, false)} />
          )}
        </div>
      </section>
    </form>
  );
}

function TitleTable({ titles, admin, busy, onDecide, onReview, onRemove, onEdit, onSubmit, onWithdraw }: { titles: Title[]; admin: boolean; busy: string | null; onDecide: (id: string, status: "APPROVED" | "REFUSED") => void; onReview?: (id: string) => void; onRemove?: (id: string, deleted: boolean) => void; onEdit?: (id: string) => void; onSubmit?: (id: string) => void; onWithdraw?: (id: string, deleted: boolean) => void }) {
  if (titles.length === 0) return <p className="empty">Aucun titre dans cette vue.</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Titre</th>
            {admin && <th>Artiste</th>}
            <th>Genre</th>
            <th>Album</th>
            <th>Accès</th>
            <th>Statut</th>
            {(admin || onEdit) && <th></th>}
          </tr>
        </thead>
        <tbody>
          {titles.map((title) => (
            <tr key={title.id}>
              <td>{title.name}</td>
              {admin && <td>{title.artistName}</td>}
              <td>{title.genre}</td>
              <td>{title.album || "—"}</td>
              <td>{accessLabel(title.access)}</td>
              <td><span className={`badge ${title.deletedAt ? "deleted" : title.status.toLowerCase()}`}>{title.deletedAt ? "Supprimé" : statusLabel(title.status)}</span></td>
              {(admin || onEdit) && (
                <td className="actions">
                  {onEdit && (
                    <BusyButton active={false} locked={busy !== null} label="Modifier" pendingLabel="Modifier" type="button" className="ghost" onClick={() => onEdit(title.id)} />
                  )}
                  {onSubmit && !title.deletedAt && (title.status === "DRAFT" || title.status === "REFUSED") && (
                    <BusyButton active={busy === `submit:${title.id}`} locked={busy !== null} label="Soumettre" pendingLabel="Soumission…" type="button" onClick={() => onSubmit(title.id)} />
                  )}
                  {onWithdraw && !title.deletedAt && (
                    <BusyButton active={busy === `withdraw:${title.id}`} locked={busy !== null} label="Retirer" pendingLabel="Retrait…" type="button" className="ghost" onClick={() => onWithdraw(title.id, true)} />
                  )}
                  {onWithdraw && title.deletedAt && (
                    <BusyButton active={busy === `restore:${title.id}`} locked={busy !== null} label="Remettre" pendingLabel="Remise…" type="button" onClick={() => onWithdraw(title.id, false)} />
                  )}
                  {onReview && (
                    <BusyButton active={busy === `review:${title.id}`} locked={busy !== null} label="Voir" pendingLabel="Ouverture…" type="button" className="ghost" onClick={() => onReview(title.id)} />
                  )}
                  {admin && !title.deletedAt && title.status === "SUBMITTED" && (
                    <>
                      <BusyButton active={busy === `decide:${title.id}:APPROVED`} locked={busy !== null} label="Valider" pendingLabel="Validation…" type="button" onClick={() => onDecide(title.id, "APPROVED")} />
                      <BusyButton active={busy === `decide:${title.id}:REFUSED`} locked={busy !== null} label="Refuser" pendingLabel="Refus…" type="button" className="ghost" onClick={() => onDecide(title.id, "REFUSED")} />
                    </>
                  )}
                  {onRemove && !title.deletedAt && (
                    <BusyButton active={busy === `remove:${title.id}`} locked={busy !== null} label="Retirer" pendingLabel="Retrait…" type="button" className="ghost" onClick={() => onRemove(title.id, true)} />
                  )}
                  {onRemove && title.deletedAt && (
                    <BusyButton active={busy === `restore:${title.id}`} locked={busy !== null} label="Restaurer" pendingLabel="Restauration…" type="button" onClick={() => onRemove(title.id, false)} />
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

function AdTable({ ads, busy, onToggle, onDelete }: { ads: Ad[]; busy: string | null; onToggle: (ad: Ad) => void; onDelete: (id: string) => void }) {
  if (ads.length === 0) return <p className="empty">Aucune publicité pour le moment.</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr><th>Nom</th><th>Texte</th><th>Statut</th><th></th></tr>
        </thead>
        <tbody>
          {ads.map((ad) => (
            <tr key={ad.id}>
              <td>{ad.name}</td>
              <td>{ad.message}</td>
              <td><span className={`badge ${ad.active ? "approved" : "draft"}`}>{ad.active ? "Publiée" : "Masquée"}</span></td>
              <td className="actions">
                <BusyButton active={busy === `ad:${ad.id}`} locked={busy !== null} label={ad.active ? "Masquer" : "Publier"} pendingLabel="Mise à jour…" type="button" className="ghost" onClick={() => onToggle(ad)} />
                <BusyButton active={busy === `ad-delete:${ad.id}`} locked={busy !== null} label="Retirer" pendingLabel="Retrait…" type="button" className="ghost" onClick={() => onDelete(ad.id)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ArtistTable({
  artists,
  busy,
  onSave,
  onResend,
  onDelete,
}: {
  artists: ArtistAccount[];
  busy: string | null;
  onSave: (id: string, name: string, email: string) => Promise<void>;
  onResend: (id: string) => void;
  onDelete: (id: string, name: string) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  if (artists.length === 0) return <p className="empty">Aucun artiste pour le moment.</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr><th>Nom</th><th>Email</th><th>Titres</th><th></th></tr>
        </thead>
        <tbody>
          {artists.map((artist) => (
            editing === artist.id ? (
              <tr key={artist.id}>
                <td colSpan={4}>
                  <form
                    className="artist-edit"
                    onSubmit={async (event) => {
                      event.preventDefault();
                      const form = new FormData(event.currentTarget);
                      try {
                        await onSave(artist.id, String(form.get("name") || ""), String(form.get("email") || ""));
                        setEditing(null);
                      } catch {
                        // The page notice already explains the failure.
                      }
                    }}
                  >
                    <input name="name" aria-label="Nom" defaultValue={artist.name} required disabled={busy !== null} />
                    <input name="email" type="email" aria-label="Email" defaultValue={artist.email} required disabled={busy !== null} />
                    <BusyButton active={busy === `artist-save:${artist.id}`} locked={busy !== null} label="Enregistrer" pendingLabel="Enregistrement…" />
                    <BusyButton active={false} locked={busy !== null} label="Annuler" pendingLabel="Annuler" type="button" className="ghost" onClick={() => setEditing(null)} />
                  </form>
                </td>
              </tr>
            ) : (
              <tr key={artist.id}>
                <td>{artist.name} {artist.deletedAt && <span className="badge deleted">Inactif</span>}</td>
                <td>{artist.email}</td>
                <td>{artist.titles}</td>
                <td className="actions">
                  <BusyButton active={false} locked={busy !== null} label="Modifier" pendingLabel="Modifier" type="button" className="ghost" onClick={() => setEditing(artist.id)} />
                  <BusyButton active={busy === `artist-mail:${artist.id}`} locked={busy !== null} label="Renvoyer l'activation" pendingLabel="Envoi…" type="button" className="ghost" onClick={() => onResend(artist.id)} />
                  {!artist.deletedAt && (
                    <BusyButton active={busy === `artist-delete:${artist.id}`} locked={busy !== null} label="Supprimer" pendingLabel="Retrait…" type="button" className="ghost" onClick={() => onDelete(artist.id, artist.name)} />
                  )}
                </td>
              </tr>
            )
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
