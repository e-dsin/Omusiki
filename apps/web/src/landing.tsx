import { useState } from "react";
import { LegalLinks } from "./legal";

const genres = [
  { name: "Makossa", place: "Cameroun" },
  { name: "Bikutsi", place: "Cameroun" },
  { name: "Afrobeat", place: "Nigeria" },
  { name: "Highlife", place: "Ghana" },
  { name: "Soukous", place: "Congo" },
  { name: "Rumba", place: "Congo" },
  { name: "Coupé-Décalé", place: "Côte d'Ivoire" },
  { name: "Ndombolo", place: "Congo" },
];

const steps = [
  {
    n: "01",
    title: "Créez un compte",
    text: "Un nom, un email, un mot de passe. Google et Apple ouvrent le même compte.",
  },
  {
    n: "02",
    title: "Écoutez l'extrait",
    text: "Les bandes-annonces sont ouvertes. Vous entendez le morceau avant de décider.",
  },
  {
    n: "03",
    title: "Ouvrez le titre",
    text: "Le morceau complet est gratuit, inclus dans l'abonnement, ou ouvert par l'achat.",
  },
];

export function Landing({ notice = "" }: { notice?: string }) {
  const [stored] = useState(() => {
    const value = sessionStorage.getItem("omusiki_session_notice") || "";
    if (value) sessionStorage.removeItem("omusiki_session_notice");
    return value;
  });
  const text = notice || stored;
  return (
    <div className="landing">
      <header className="landing-bar">
        <div className="landing-rail landing-bar-inner">
          <a className="brand" href="/">
            <span className="mark" aria-hidden="true">Ô</span>
            <strong>Ô musiki</strong>
          </a>
          <nav aria-label="Compte">
            <a className="ghost" href="/connexion">Se connecter</a>
            <a className="primary" href="/inscription">Créer un compte</a>
          </nav>
        </div>
      </header>
      <main>
        {text ? <p className="banner">{text}</p> : null}
        <section className="landing-hero">
          <div className="landing-rail landing-hero-grid">
            <div className="landing-copy">
              <p className="eyebrow">Streaming africain</p>
              <h1>La musique du continent.</h1>
              <p className="lede">
                Makossa, Bikutsi, Afrobeat, Highlife, Soukous, Rumba, Coupé-Décalé et Ndombolo.
                Les extraits s'écoutent tout de suite. Le titre complet suit votre accès.
              </p>
              <div className="landing-cta">
                <a className="primary" href="/inscription">Créer un compte</a>
                <a className="ghost" href="/connexion">Se connecter</a>
              </div>
              <ul className="landing-facts">
                <li>Extraits ouverts</li>
                <li>Compte en un instant</li>
                <li>Abonnement ou achat</li>
              </ul>
            </div>
            <div className="landing-stage">
              <img
                className="landing-photo"
                src="/welcome/continent.jpg"
                alt="Groupe en concert, guitares, violon et danse"
              />
              <img
                className="landing-photo-float"
                src="/welcome/listen.jpg"
                alt="Chanteuse à la guitare, sur scène"
              />
              <div className="landing-now">
                <p className="eyebrow">À l'écoute</p>
                <strong>L'extrait est ouvert</strong>
                <span>Le morceau complet suit votre accès : gratuit, abonnement ou achat.</span>
              </div>
            </div>
          </div>
        </section>

        <section className="landing-band">
          <div className="landing-rail">
            <div className="landing-section-head">
              <div>
                <p className="eyebrow">Catalogue</p>
                <h2>Du makossa au ndombolo.</h2>
              </div>
              <p>Huit styles au centre du catalogue, des scènes du Cameroun, du Nigeria, du Ghana, de Côte d'Ivoire et du Congo.</p>
            </div>
            <ul className="landing-genres">
              {genres.map((genre) => (
                <li key={genre.name}>
                  <strong>{genre.name}</strong>
                  <span>{genre.place}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="landing-rail landing-steps">
          <div className="landing-section-head">
            <div>
              <p className="eyebrow">Écoute</p>
              <h2>Trois pas, puis le morceau.</h2>
            </div>
            <p>Le compte décide de l'accès. L'extrait reste ouvert pendant que vous choisissez.</p>
          </div>
          <div className="landing-steps-grid">
            {steps.map((step) => (
              <article key={step.n}>
                <span>{step.n}</span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-split">
          <div className="landing-rail landing-split-grid">
            <img src="/welcome/anywhere.jpg" alt="Auditeur au casque, téléphone en main, dans un parc" />
            <div className="landing-copy">
              <p className="eyebrow">Site et application</p>
              <h2>Écoutez ici. Emportez le titre.</h2>
              <p>
                Sur le site, l'abonnement et l'achat passent par Stripe. Dans l'application iOS ou Android, ils passent par l'App Store ou le Play Store. Un titre autorisé peut s'enregistrer sur le téléphone et rester disponible hors ligne jusqu'à la fin de l'accès.
              </p>
              <div className="landing-cta">
                <a className="primary" href="/inscription">Créer un compte</a>
                <a className="ghost" href="/connexion">J'ai déjà un compte</a>
              </div>
            </div>
          </div>
        </section>

        <section className="landing-close">
          <div className="landing-rail">
            <p className="eyebrow">Ô musiki</p>
            <h2>Les sons d'ici vous attendent.</h2>
            <div className="landing-cta">
              <a className="primary" href="/inscription">Créer un compte</a>
              <a className="ghost" href="/connexion">Se connecter</a>
            </div>
          </div>
        </section>
      </main>
      <footer className="landing-foot">
        <div className="landing-rail landing-foot-inner">
          <p>Ô musiki</p>
          <LegalLinks />
        </div>
      </footer>
    </div>
  );
}
