import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api";
import { LegalLinks } from "../legal";
import type { Viewer } from "./types";
import { Spinner } from "./ui";

export function Account({
  viewer,
  onSaved,
  onSignOut,
}: {
  viewer: Viewer | null;
  onSaved: (viewer: Viewer) => void;
  onSignOut: () => void;
}) {
  const [name, setName] = useState(viewer?.name || "");
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    setName(viewer?.name || "");
  }, [viewer?.name]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setMessage("");
    try {
      const updated = await api<Viewer>("/api/me", { method: "PATCH", body: JSON.stringify({ name }) });
      onSaved(updated);
      setMessage("Compte mis à jour");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Enregistrement impossible");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="yt-page">
      <h1>Compte</h1>
      <p className="lede">{viewer?.email}</p>
      {message && <p className="banner">{message}</p>}
      <form className="yt-account" onSubmit={save} aria-busy={pending}>
        <label>
          Nom
          <input value={name} onChange={(event) => setName(event.target.value)} disabled={pending} />
        </label>
        <button className={pending ? "primary is-busy" : "primary"} type="submit" disabled={pending}>
          {pending && <Spinner />}
          {pending ? "Enregistrement…" : "Enregistrer"}
        </button>
      </form>
      <button className="ghost" type="button" onClick={onSignOut}>Sortir</button>
      <LegalLinks />
    </section>
  );
}
