import { useEffect, useState, type FormEvent } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { api } from "./api";
import { Landing } from "./landing";
import { LegalLinks, legalPage } from "./legal";
import { Studio } from "./studio/shell";
import {
  firebaseAuth,
  firebaseReady,
  remember,
  sessionClaimInProgress,
  signInWithApple,
  signInWithEmail,
  signInWithGoogle,
  signOutFirebase,
  signUpWithEmail,
} from "./firebase";

export function App() {
  const [token, setToken] = useState(firebaseReady ? null : localStorage.getItem("omusiki_token"));
  const path = window.location.pathname;
  const creating = path === "/inscription";
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [pending, setPending] = useState<string | null>(null);

  useEffect(() => {
    if (!firebaseReady) return;
    return onAuthStateChanged(firebaseAuth(), (user) => {
      if (sessionClaimInProgress()) return;
      if (!user) {
        setToken(null);
        return;
      }
      void remember(user).then(setToken).catch(() => setToken(null));
    });
  }, []);

  if (token && (path === "/connexion" || path === "/inscription")) {
    window.history.replaceState(null, "", "/");
  }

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

  function leave() {
    signOutFirebase().finally(() => {
      setToken(null);
      if (window.location.pathname !== "/") window.location.href = "/";
    });
  }

  useEffect(() => {
    const onReplaced = () => {
      const text = "Ce compte est ouvert sur un autre appareil.";
      sessionStorage.setItem("omusiki_session_notice", text);
      setNotice(text);
      leave();
    };
    window.addEventListener("omusiki-session-replaced", onReplaced);
    return () => window.removeEventListener("omusiki-session-replaced", onReplaced);
  }, []);

  const page = legalPage(path);
  if (page) return page;

  const signingIn = path === "/connexion" || path === "/inscription";
  if (!token && !signingIn) return <Landing notice={notice} />;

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

  return <Studio onSignOut={leave} />;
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
