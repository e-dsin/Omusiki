export interface HomeShelves {
  recent: Title[];
  popular: Title[];
  interests: Title[];
}

export interface Title {
  id: string;
  name: string;
  artistName: string;
  genre: string;
  country: string | null;
  access: string;
  hasTrailer: boolean;
  coverUrl?: string | null;
  durationSeconds?: number | null;
  description?: string | null;
  stats?: { plays: number };
}

export interface Viewer {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface Plan {
  id: string;
  name: string;
  amountCents: number;
  currency: string;
  interval: string;
}

export interface Concert {
  id: string;
  name: string;
  artistName: string;
  description: string | null;
  startsAt: string;
  ticketPriceCents: number;
  currency: string;
  streamUrl: string | null;
}

export interface Playback {
  playbackId?: string | null;
  hlsUrl: string | null;
  token: string | null;
}

export interface Subscription {
  name: string;
  interval: string;
  expiresAt: string | null;
}
