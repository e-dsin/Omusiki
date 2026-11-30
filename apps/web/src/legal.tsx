import type { ReactNode } from "react";

const updated = "30 novembre 2026";
const contact = "contact@omusiki.fr";

export function LegalLinks() {
  return (
    <nav className="legal-links" aria-label="Informations légales">
      <a href="/confidentialite">Politique de confidentialité</a>
      <a href="/conditions">Conditions d'utilisation</a>
    </nav>
  );
}

export function legalPage(path: string) {
  if (path === "/confidentialite") return <Privacy />;
  if (path === "/conditions") return <Terms />;
  return null;
}

function Frame({ eyebrow, title, children }: { eyebrow: string; title: string; children: ReactNode }) {
  return (
    <main className="legal">
      <article className="legal-card">
        <a className="legal-back" href="/">← Accueil</a>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="muted">Dernière mise à jour : {updated}</p>
        {children}
        <LegalLinks />
      </article>
    </main>
  );
}

function Privacy() {
  return (
    <Frame eyebrow="Ô musiki" title="Politique de confidentialité">
      <p>
        Ô musiki est un service d'écoute de musiques d'Afrique. Cette page décrit les données utilisées pour créer un compte, ouvrir le catalogue, encaisser un abonnement ou un achat, et lire un titre.
      </p>
      <h2>Données utilisées</h2>
      <ul>
        <li>Le nom et l'adresse email du compte.</li>
        <li>Le mode de connexion : email et mot de passe, Google ou Apple. Le mot de passe est géré par le service d'authentification, il n'est pas stocké par Ô musiki.</li>
        <li>L'abonnement en cours, les achats de titres et les droits d'accès qui en découlent.</li>
        <li>Les lectures lancées, afin de remettre le titre et de mesurer l'usage du catalogue.</li>
        <li>Sur l'application mobile, le jeton de notification de l'appareil et les titres enregistrés pour l'écoute hors ligne, avec leur date de fin d'accès.</li>
      </ul>
      <h2>Pourquoi</h2>
      <p>
        Ces données servent à ouvrir le compte, à décider si un titre est gratuit, inclus dans l'abonnement ou acheté, à encaisser le paiement, à envoyer une notification demandée, et à protéger le service contre un usage abusif. La base est l'exécution du contrat, et, pour la facturation, le respect des obligations comptables.
      </p>
      <h2>Qui les reçoit</h2>
      <p>
        L'hébergeur du service traite les données pour le faire fonctionner. Firebase authentifie le compte. Stripe encaisse les paiements faits sur le site. Apple et Google encaissent les achats faits dans leurs boutiques et peuvent servir à la connexion. Ces prestataires ne reçoivent que ce qui est nécessaire à leur rôle.
      </p>
      <h2>Durée</h2>
      <p>
        Le compte et son historique d'accès sont conservés tant que le compte existe. Les pièces liées à un paiement sont conservées pendant la durée imposée par les obligations comptables. Un titre hors ligne reste sur l'appareil jusqu'à la fin de l'accès, puis l'application retire le fichier.
      </p>
      <h2>Vos droits</h2>
      <p>
        Vous pouvez demander l'accès à vos données, leur rectification ou leur effacement, la limitation ou l'opposition à un traitement, et la portabilité des données que vous avez fournies. Le nom du compte se modifie depuis la page Compte. Pour le reste, écrivez à <a href={`mailto:${contact}`}>{contact}</a>. Vous pouvez aussi saisir la CNIL.
      </p>
    </Frame>
  );
}

function Terms() {
  return (
    <Frame eyebrow="Ô musiki" title="Conditions d'utilisation">
      <p>
        Ô musiki permet d'écouter un catalogue de musiques d'Afrique, notamment makossa, bikutsi, afrobeat, highlife et rumba. L'utilisation du site et de l'application vaut acceptation des présentes conditions.
      </p>
      <h2>Compte</h2>
      <p>
        L'écoute d'un titre complet demande un compte. Vous fournissez un nom et un email exacts, et vous gardez l'accès au compte. La connexion se fait par email, Google ou Apple.
      </p>
      <h2>Accès aux titres</h2>
      <p>
        Les bandes-annonces sont ouvertes. Le morceau complet est gratuit, inclus dans un abonnement actif, ou ouvert par l'achat du titre. Sans l'un de ces accès, la lecture complète est refusée.
      </p>
      <h2>Prix et paiement</h2>
      <p>
        Le prix affiché est celui du forfait ou du titre au moment de la commande. Sur le site, le paiement passe par Stripe. Dans l'application iOS ou Android, il passe par l'App Store ou le Play Store, selon leurs propres règles d'achat et de remboursement.
      </p>
      <h2>Abonnement</h2>
      <p>
        L'abonnement ouvre le catalogue pendant la période payée. Il se renouvelle jusqu'à sa résiliation. La résiliation se fait auprès du moyen utilisé pour payer, avant la date de renouvellement. La période déjà payée reste ouverte jusqu'à son terme.
      </p>
      <h2>Écoute hors ligne</h2>
      <p>
        Un titre autorisé peut être enregistré sur l'appareil mobile. Le fichier n'est utilisable que jusqu'à la fin de l'accès. Il ne peut pas être copié ni partagé en dehors de l'application.
      </p>
      <h2>Usage autorisé</h2>
      <p>
        L'écoute est personnelle. Il est interdit de télécharger le catalogue pour le redistribuer, de contourner le contrôle d'accès, ou d'utiliser le service d'une manière qui en dégrade le fonctionnement.
      </p>
      <h2>Droits sur la musique</h2>
      <p>
        Les enregistrements, les pochettes et les noms d'artistes restent la propriété de leurs titulaires. Ô musiki vous donne un droit d'écoute, pas un droit de reproduction.
      </p>
      <h2>Suspension et fin</h2>
      <p>
        Le compte peut être suspendu en cas de manquement à ces conditions. Vous pouvez cesser d'utiliser le service à tout moment. Les sommes déjà échues restent dues.
      </p>
      <h2>Responsabilité</h2>
      <p>
        Le catalogue évolue et un titre peut être retiré. Ô musiki n'est pas responsable d'une interruption due au réseau, à une boutique d'applications ou à un prestataire de paiement. Rien dans ces conditions n'écarte les droits dont vous bénéficiez en tant que consommateur.
      </p>
      <h2>Droit applicable</h2>
      <p>
        Ces conditions sont soumises au droit français. Une question sur leur application peut être envoyée à <a href={`mailto:${contact}`}>{contact}</a>.
      </p>
    </Frame>
  );
}
