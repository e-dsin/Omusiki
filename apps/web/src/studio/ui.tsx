import { useState } from "react";
import type { Title } from "./types";

export function accessLabel(access: string) {
  if (access === "FREE") return "Gratuit";
  if (access === "PURCHASE") return "Achat";
  return "Abonnement";
}

export function money(cents: number, currency: string) {
  return `${(cents / 100).toFixed(2)} ${currency.toUpperCase()}`;
}

export function clock(seconds?: number | null) {
  if (!seconds || seconds < 1) return "";
  const minutes = Math.floor(seconds / 60);
  const rest = Math.floor(seconds % 60);
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

const washes = ["#3a2424", "#24323a", "#2a243a", "#243a2e", "#3a3224", "#3a2432"];

export function ArtistFace({ url }: { url?: string | null }) {
  if (url) return <img className="artist-face" src={url} alt="" />;
  return <span className="artist-face artist-face-logo" aria-hidden="true">Ô</span>;
}

export function ArtistLine({ url, children }: { url?: string | null; children: string }) {
  return (
    <span className="artist-line">
      <ArtistFace url={url} />
      <span>{children}</span>
    </span>
  );
}

export function Thumb({ title }: { title: Title }) {
  const wash = washes[title.id.split("").reduce((sum, char) => sum + char.charCodeAt(0), 0) % washes.length];
  const length = clock(title.durationSeconds);
  return (
    <div className="yt-thumb" style={{ background: wash }}>
      {title.coverUrl ? <img src={title.coverUrl} alt="" /> : <span className="thumb-logo" aria-hidden="true">Ô</span>}
      <em>{length || accessLabel(title.access)}</em>
    </div>
  );
}

export function ShareLinks({ title }: { title: Title }) {
  const url = `${window.location.origin}/titre/${encodeURIComponent(title.id)}`;
  const text = encodeURIComponent(`${title.name} — ${title.artistName} sur Ô musiki`);
  const encoded = encodeURIComponent(url);
  const [copied, setCopied] = useState(false);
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
        onClick={() => {
          navigator.clipboard?.writeText(url).then(() => {
            setCopied(true);
          }).catch(() => undefined);
        }}
      >
        {copied ? "Lien copié" : "Copier le lien"}
      </button>
    </div>
  );
}
