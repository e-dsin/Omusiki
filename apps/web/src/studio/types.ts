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
  durationSeconds?: number | null;
  description?: string | null;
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

export interface NowPlaying {
  title: Title;
  kind: "trailer" | "full";
  playback: Playback;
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
  artistAvatarUrl?: string | null;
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
  audio?: boolean;
}

export interface Subscription {
  name: string;
  interval: string;
  expiresAt: string | null;
}
