import { useEffect, useRef, useState, type FormEvent } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { api } from "./api";
import { Landing } from "./landing";
import { legalPage } from "./legal";
import { Studio } from "./studio/shell";
import {
  firebaseAuth,
  firebaseReady,
  remember,
  sessionClaimInProgress,
  signInWithApple,
  signInWithEmail,
  signInWithGoogle,
  sendPasswordReset,
  signOutFirebase,
  signUpWithEmail,
} from "./firebase";

export function App() {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem("omusiki_token"));
  const [sessionReady, setSessionReady] = useState(!firebaseReady);
  const path = window.location.pathname;
  const creating = path === "/inscription";
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!firebaseReady) return;
    return onAuthStateChanged(firebaseAuth(), (user) => {
      if (sessionClaimInProgress()) return;
      if (!user) {
        localStorage.removeItem("omusiki_token");
        setToken(null);
        setSessionReady(true);
        return;
      }
      void remember(user).then((value) => {
        setToken(value);
        setSessionReady(true);
      }).catch(() => {
        setToken(null);
        setSessionReady(true);
      });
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
        body: JSON.stringify({ email, ...(displayName ? { name: displayName } : {}), role: "SUBSCRIBER" }),
      });
      localStorage.setItem("omusiki_token", session.token);
      setToken(session.token);
    } catch (error) {
      setMessage(authMessage(error));
    } finally {
      setPending(null);
    }
  }

  async function social(kind: "google" | "apple") {
    if (pending) return;
    if (!firebaseReady) {
      setMessage("Google et Apple nécessitent un compte Firebase.");
      return;
    }
    if (creating && !accepted) {
      setMessage("Acceptez les conditions et la politique de confidentialité pour créer un compte.");
      return;
    }
    setMessage("");
    setPending(kind);
    try {
      setToken(kind === "google" ? await signInWithGoogle() : await signInWithApple());
    } catch (error) {
      setMessage(authMessage(error));
    } finally {
      setPending(null);
    }
  }

  async function resetPassword() {
    if (pending) return;
    const email = emailRef.current?.value.trim() || "";
    if (!email) {
      setMessage("Indiquez votre email pour réinitialiser le mot de passe.");
      return;
    }
    if (!firebaseReady) {
      setMessage("La réinitialisation du mot de passe nécessite Firebase.");
      return;
    }
    setMessage("");
    setPending("reset");
    try {
      await sendPasswordReset(email);
      setMessage("Un email de réinitialisation a été envoyé.");
    } catch (error) {
      setMessage(authMessage(error));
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
  if (!token && !sessionReady) return <main className="gate" aria-busy="true" />;
  if (!token && !signingIn) return <Landing notice={notice} />;

  if (!token) {
    return (
      <main className="gate">
        <div className="gate-wrap">
          <h1 className="gate-wordmark"><a href="/">Ô musiki</a></h1>
          <p className="gate-hello">{creating ? "Créer un compte" : "Bon retour !"}</p>
          <section className="gate-card">
            {message && <p className="banner">{message}</p>}
            <form onSubmit={signIn} aria-busy={pending !== null}>
              {creating && (
                <input name="name" placeholder="Nom" aria-label="Nom" required disabled={pending !== null} />
              )}
              <input ref={emailRef} name="email" type="email" placeholder="Email" aria-label="Email" required disabled={pending !== null} />
              <input
                name="password"
                type="password"
                placeholder="Mot de passe"
                aria-label="Mot de passe"
                required={firebaseReady}
                minLength={firebaseReady ? 6 : undefined}
                disabled={pending !== null}
              />
              {creating && <AcceptTerms accepted={accepted} onChange={setAccepted} required disabled={pending !== null} />}
              <button className={pending === "email" ? "gate-submit is-busy" : "gate-submit"} type="submit" disabled={pending !== null}>
                {pending === "email" && <Spinner />}
                {pending === "email" ? (creating ? "Création du compte…" : "Connexion…") : (creating ? "S'inscrire" : "Se connecter")}
              </button>
            </form>
            <p className="gate-or"><span>ou</span></p>
            <button className={pending === "google" ? "gate-google is-busy" : "gate-google"} type="button" disabled={pending !== null || (creating && !accepted)} onClick={() => social("google")}>
              {pending === "google" ? <Spinner /> : <GoogleMark />}
              {pending === "google" ? "Connexion avec Google…" : "Continuer avec Google"}
            </button>
            <button className={pending === "apple" ? "gate-apple is-busy" : "gate-apple"} type="button" disabled={pending !== null || (creating && !accepted)} onClick={() => social("apple")}>
              {pending === "apple" ? <Spinner /> : <AppleMark />}
              {pending === "apple" ? "Connexion avec Apple…" : "Continuer avec Apple"}
            </button>
            {!creating && (
              <p className="gate-foot">
                Mot de passe oublié ?{" "}
                <button className="gate-link" type="button" disabled={pending !== null} onClick={resetPassword}>
                  {pending === "reset" ? "Envoi…" : "Réinitialiser"}
                </button>
              </p>
            )}
            <p className="gate-foot">
              {creating ? "Déjà un compte ? " : "Pas encore de compte ? "}
              <a href={creating ? "/connexion" : "/inscription"} aria-disabled={pending !== null}>
                {creating ? "Se connecter" : "S'inscrire"}
              </a>
            </p>
          </section>
        </div>
      </main>
    );
  }

  return <Studio onSignOut={leave} sessionReady={sessionReady} />;
}

function authMessage(error: unknown) {
  const code = typeof error === "object" && error && "code" in error ? String((error as { code: string }).code) : "";
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found" || code === "auth/invalid-email") {
    return "Email ou mot de passe incorrect.";
  }
  if (code === "auth/too-many-requests") return "Trop de tentatives. Réessayez dans un moment.";
  if (code === "auth/email-already-in-use") return "Un compte existe déjà avec cet email.";
  if (code === "auth/weak-password") return "Le mot de passe doit contenir au moins 6 caractères.";
  if (code === "auth/popup-closed-by-user") return "Connexion annulée.";
  return error instanceof Error ? error.message : "Connexion impossible";
}

function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

function GoogleMark() {
  return (
    <svg className="gate-mark" viewBox="0 0 18 18" aria-hidden="true">
      <path fill="#4285F4" d="M17.6 9.2c0-.6-.1-1.2-.2-1.8H9v3.4h4.8c-.2 1.1-.8 2.1-1.8 2.7v2.2h2.9c1.7-1.6 2.7-3.9 2.7-6.5z" />
      <path fill="#34A853" d="M9 18c2.4 0 4.5-.8 6-2.2l-2.9-2.2c-.8.6-1.9.9-3.1.9-2.4 0-4.4-1.6-5.1-3.8H.9v2.3C2.4 16 5.5 18 9 18z" />
      <path fill="#FBBC05" d="M3.9 10.7c-.2-.6-.3-1.2-.3-1.7s.1-1.2.3-1.7V5H.9C.3 6.2 0 7.6 0 9s.3 2.8.9 4l3-2.3z" />
      <path fill="#EA4335" d="M9 3.6c1.3 0 2.5.5 3.4 1.3l2.6-2.6C13.5.9 11.4 0 9 0 5.5 0 2.4 2 0.9 5l3 2.3C4.6 5.2 6.6 3.6 9 3.6z" />
    </svg>
  );
}

function AppleMark() {
  return (
    <svg className="gate-mark" viewBox="0 0 14 17" aria-hidden="true">
      <path fill="currentColor" d="M11.4 9c0-2 1.6-3 1.7-3-1-1.4-2.4-1.6-2.9-1.6-1.2-.1-2.4.7-3 .7s-1.6-.7-2.6-.7c-1.3 0-2.6.8-3.3 2-1.4 2.4-.4 6 1 8 .7 1 1.5 2 2.5 2 1 0 1.4-.6 2.6-.6s1.5.6 2.6.6 1.8-1 2.4-2c.8-1.1 1.1-2.2 1.1-2.3-.1 0-2.1-.8-2.1-3.1zM9.6 3.4c.5-.6.9-1.5.8-2.4-.8 0-1.7.5-2.3 1.2-.5.6-.9 1.5-.8 2.3.9.1 1.7-.4 2.3-1.1z" />
    </svg>
  );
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
