const base = process.env.EXPO_PUBLIC_API_URL || "http://localhost:3001";

export interface Viewer {
  id: string;
  name: string;
  email: string;
  role: string;
  subscription?: { planId: string; name: string; interval: string; expiresAt: string | null } | null;
}

export interface StorePrice {
  amountCents: number;
  currency: string;
  appleProductId: string;
  googleProductId: string;
}

export interface Title {
  id: string;
  name: string;
  artistName: string;
  artistAvatarUrl?: string | null;
  genre: string;
  album?: string | null;
  country: string | null;
  access: string;
  hasTrailer: boolean;
  coverUrl?: string | null;
  description?: string;
  price?: StorePrice | null;
  stats?: { plays: number };
  favorite?: boolean;
}

export interface PlaylistSummary {
  id: string;
  name: string;
  count: number;
}

export interface Library {
  favorites: Title[];
  playlists: PlaylistSummary[];
}

export interface AlbumGroup {
  name: string;
  artistName: string;
  artistAvatarUrl?: string | null;
  titles: Title[];
}

export interface HomeShelves {
  recent: Title[];
  popular: Title[];
  interests: Title[];
  albums: AlbumGroup[];
}

export interface Concert {
  id: string;
  name: string;
  artistName: string;
  artistAvatarUrl?: string | null;
  startsAt: string;
  ticketPriceCents: number;
  currency: string;
  streamUrl: string | null;
}

export interface Ad {
  id: string;
  name: string;
  message: string;
  linkUrl: string | null;
  imageUrl: string | null;
}

export interface Plan extends StorePrice {
  id: string;
  name: string;
  interval: string;
}

export interface Playback {
  playbackId?: string | null;
  hlsUrl: string | null;
  token?: string | null;
  audio?: boolean;
}

let replacedHandler: (() => void) | null = null;

export function onSessionReplaced(handler: () => void) {
  replacedHandler = handler;
}

export async function api<T>(path: string, token: string | null, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`${base}${path}`, { ...init, headers });
  const body = await response.json().catch(() => ({})) as { message?: string; code?: string };
  if (!response.ok) {
    if (body.code === "session_replaced") replacedHandler?.();
    throw new Error(body.message || "Request failed");
  }
  return body as T;
}

export function explain(error: unknown) {
  const message = error instanceof Error ? error.message : "Une erreur est survenue";
  if (message.includes("Active subscription required")) return "Un abonnement actif est nécessaire pour l'écoute hors ligne.";
  if (message.includes("Subscription or title purchase")) return "Un abonnement ou l'achat du titre est nécessaire.";
  if (message.includes("No offline file")) return "Ce titre n'a pas encore de fichier hors ligne.";
  if (message === "Request failed") return "La requête a échoué.";
  if (message === "Not found") return "Introuvable.";
  return message;
}

export function accessLabel(access: string) {
  if (access === "FREE") return "Gratuit";
  if (access === "PURCHASE") return "Achat";
  return "Abonnement";
}

export function money(cents: number, currency: string) {
  return `${(cents / 100).toFixed(2)} ${currency.toUpperCase()}`;
}
