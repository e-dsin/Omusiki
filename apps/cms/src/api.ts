import { firebaseAuth, firebaseReady } from "./firebase";

const base = import.meta.env.VITE_API_URL || "http://localhost:3001";

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  if (firebaseReady && firebaseAuth().currentUser) {
    localStorage.setItem("omusiki_cms_token", await firebaseAuth().currentUser!.getIdToken());
  }
  const token = localStorage.getItem("omusiki_cms_token");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`${base}${path}`, { ...init, headers });
  const body = await response.json().catch(() => ({})) as { message?: string; code?: string };
  if (!response.ok) {
    if (body.code === "session_replaced") {
      localStorage.removeItem("omusiki_cms_token");
      window.dispatchEvent(new Event("omusiki-session-replaced"));
    }
    throw new Error(body.message || "Request failed");
  }
  return body as T;
}

export interface Viewer { name: string; email: string; role: string; bio?: string; avatarUrl?: string | null }
export interface Title {
  id: string;
  name: string;
  genre: string;
  album?: string | null;
  country?: string | null;
  description?: string | null;
  coverUrl?: string | null;
  priceTierId?: string | null;
  hasTrailer?: boolean;
  hasFull?: boolean;
  status: string;
  access: string;
  artistName?: string;
  deletedAt?: string | null;
}
export interface TitleMedia { playbackId?: string | null; hlsUrl?: string | null; token?: string | null }
export interface TitlePreview {
  id: string;
  name: string;
  artistName?: string;
  genre: string;
  album?: string | null;
  country?: string | null;
  coverUrl?: string | null;
  artistAvatarUrl?: string | null;
  description?: string | null;
  access: string;
  status: string;
  deletedAt?: string | null;
  trailer: TitleMedia;
  full: TitleMedia;
}
export interface Tier { id: string; name: string; amountCents: number }
export interface ArtistAccount { id: string; name: string; email: string; titles: number; deletedAt?: string | null }
export interface RevenueSetting { artistSharePercent: number; viewValueCents: number; currency: string }
export interface WalletView {
  balanceCents: number;
  currency: string;
  sharePercent: number;
  viewValueCents: number;
  entries: { id: string; amountCents: number; sharePercent: number; createdAt: string; titleId?: string | null; concertId?: string | null }[];
}
export interface Ad {
  id: string;
  name: string;
  message: string;
  linkUrl: string | null;
  imageUrl: string | null;
  active?: boolean;
}
export interface ConcertDraft {
  id: string;
  name: string;
  startsAt: string;
  ticketPriceCents: number;
  currency: string;
  tickets?: number;
  streamUrl?: string | null;
}

export function roleLabel(role: string | undefined) {
  if (role === "ADMIN") return "Administrateur";
  if (role === "ARTIST") return "Artiste";
  return role || "";
}

export function statusLabel(status: string) {
  if (status === "SUBMITTED") return "Soumis";
  if (status === "APPROVED") return "Validé";
  if (status === "REFUSED") return "Refusé";
  return "Brouillon";
}

export function accessLabel(access: string) {
  if (access === "FREE") return "Gratuit";
  if (access === "PURCHASE") return "Achat";
  return "Abonnement";
}
