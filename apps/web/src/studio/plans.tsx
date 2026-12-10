import { useState } from "react";
import { api } from "../api";
import type { Plan, Subscription, Viewer } from "./types";
import { Spinner, money } from "./ui";

export function Plans({
  plans,
  subscription,
  onSubscription,
}: {
  plans: Plan[];
  subscription: Subscription | null;
  onSubscription: (subscription: Subscription | null) => void;
}) {
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  async function subscribe(plan: Plan) {
    if (pending) return;
    setPending(plan.id);
    setMessage("");
    try {
      const session = await api<{ url: string | null; message?: string }>("/api/checkout/stripe", {
        method: "POST",
        body: JSON.stringify({ planId: plan.id }),
      });
      if (session.url) {
        window.location.href = session.url;
        return;
      }
      setMessage(session.message || "Stripe n'est pas configuré");
      const me = await api<Viewer & { subscription?: Subscription | null }>("/api/me");
      onSubscription(me.subscription ?? null);
      setPending(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Paiement impossible");
      setPending(null);
    }
  }

  return (
    <section className="yt-page">
      <h1>Abonnements</h1>
      <p className="lede">
        {subscription
          ? `${subscription.name} actif${subscription.expiresAt ? ` jusqu'au ${new Date(subscription.expiresAt).toLocaleDateString("fr-FR")}` : ""}. Les titres du catalogue sont ouverts pendant cette période.`
          : "Sans abonnement, seuls les titres gratuits sont ouverts. Un mois ou une année ouvre le catalogue."}
      </p>
      {message && <p className="banner">{message}</p>}
      <div className="yt-offers">
        <article className="yt-offer">
          <span>Gratuit</span>
          <strong>0 {plans[0]?.currency?.toUpperCase() || "EUR"}</strong>
          <small>Titres gratuits seulement</small>
        </article>
        {plans.map((plan) => (
          <article className="yt-offer" key={plan.id}>
            <span>{plan.name}</span>
            <strong>{money(plan.amountCents, plan.currency)}</strong>
            <small>{plan.interval === "year" ? "Pendant un an" : "Pendant un mois"}</small>
            <button className={pending === plan.id ? "primary is-busy" : "primary"} type="button" disabled={pending !== null} onClick={() => subscribe(plan)}>
              {pending === plan.id && <Spinner />}
              {pending === plan.id ? "Activation…" : "S'abonner"}
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
