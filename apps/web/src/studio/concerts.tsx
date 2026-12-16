import { useState } from "react";
import { api } from "../api";
import type { Concert } from "./types";
import { ArtistLine, Spinner, money } from "./ui";

export function Concerts({ concerts, onChange }: { concerts: Concert[]; onChange: (concerts: Concert[]) => void }) {
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  async function buy(concert: Concert) {
    if (pending) return;
    setPending(concert.id);
    setMessage("");
    try {
      const session = await api<{ url: string | null; message?: string }>("/api/checkout/stripe", {
        method: "POST",
        body: JSON.stringify({ concertId: concert.id }),
      });
      if (session.url) {
        window.location.href = session.url;
        return;
      }
      setMessage(session.message || "Stripe n'est pas configuré");
      onChange(await api<Concert[]>("/api/concerts"));
      setPending(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Paiement impossible");
      setPending(null);
    }
  }

  return (
    <section className="yt-page">
      <h1>Concerts</h1>
      <p className="lede">Les concerts en ligne. Le lien du flux s'ouvre après le billet.</p>
      {message && <p className="banner">{message}</p>}
      {concerts.length === 0 && <p className="empty">Aucun concert annoncé.</p>}
      <div className="yt-shows">
        {concerts.map((concert) => (
          <article className="yt-show" key={concert.id}>
            <div>
              <h2>{concert.name}</h2>
              <p><ArtistLine url={concert.artistAvatarUrl}>{`${concert.artistName} · ${new Date(concert.startsAt).toLocaleString("fr-FR")}`}</ArtistLine></p>
              {concert.description && <p>{concert.description}</p>}
            </div>
            <div className="yt-show-buy">
              <strong>{money(concert.ticketPriceCents, concert.currency)}</strong>
              {concert.streamUrl ? (
                <a className="primary" href={concert.streamUrl} target="_blank" rel="noreferrer">Rejoindre</a>
              ) : (
                <button className={pending === concert.id ? "primary is-busy" : "primary"} type="button" disabled={pending !== null} onClick={() => buy(concert)}>
                  {pending === concert.id && <Spinner />}
                  {pending === concert.id ? "Billet…" : "Prendre un billet"}
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
