import "dotenv/config";
import { randomBytes, randomInt } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import cors from "cors";
import express from "express";
import {
  activeSubscription,
  grantEntitlement,
  indexTitle,
  platformSetting,
  playCount,
  prisma,
  recordView,
  sellTicket,
  subscriptionExpiry,
  trackEvent,
  unindexTitle,
  upsertViewer,
  viewerCanPlay,
} from "@omusiki/db";
import type { AccessMode, Role } from "@omusiki/types";
import { firebaseAdminAuth, openSingleSession, optionalViewer, requireRole, requireViewer, signDevToken, type AuthedRequest } from "./auth.js";
import { sendArtistInvite } from "./mail.js";
import { cacheDel, cacheGet, cacheSet, createDirectUpload, muxPlaybackId, playbackUrl, resolveDirectUpload, signedPlaybackToken, stripeClient } from "./services.js";

const app = express();
const coversDir = path.join(process.cwd(), "uploads", "covers");
const avatarsDir = path.join(process.cwd(), "uploads", "avatars");
app.use(cors());
app.use("/covers", express.static(coversDir));
app.use("/avatars", express.static(avatarsDir));
app.use(express.json({ limit: "4mb" }));

const titleInclude = { artist: { include: { user: true } }, priceTier: true } as const;

function presentAd(ad: { id: string; name: string; message: string; linkUrl: string | null; imageUrl: string | null }) {
  return {
    id: ad.id,
    name: ad.name,
    message: ad.message,
    linkUrl: ad.linkUrl,
    imageUrl: ad.imageUrl,
  };
}

function readAd(body: { name?: unknown; message?: unknown; linkUrl?: unknown; imageUrl?: unknown }, options?: { partial?: boolean }) {
  const name = String(body.name || "").trim();
  const message = String(body.message || "").trim();
  if (!options?.partial || body.name !== undefined) {
    if (!name || name.length > 80) return { error: "Le nom de la publicité est requis" };
  }
  if (!options?.partial || body.message !== undefined) {
    if (!message || message.length > 280) return { error: "Le texte de la publicité est requis" };
  }
  const linkUrl = readHttpUrl(body.linkUrl);
  const imageUrl = readHttpUrl(body.imageUrl);
  if (linkUrl === false || imageUrl === false) return { error: "Le lien doit commencer par http:// ou https://" };
  return { name, message, linkUrl, imageUrl };
}

function readHttpUrl(value: unknown) {
  const text = String(value || "").trim();
  if (!text) return null;
  if (!/^https?:\/\//i.test(text)) return false;
  return text;
}

function summarize(title: {
  id: string;
  name: string;
  genre: string;
  album: string | null;
  country: string | null;
  coverUrl: string | null;
  access: AccessMode;
  status: string;
  durationSeconds: number | null;
  trailerPlaybackId: string | null;
  artist: { user: { name: string; avatarUrl: string | null } };
  priceTier?: { amountCents: number; currency: string; appleProductId: string; googleProductId: string } | null;
}) {
  return {
    id: title.id,
    name: title.name,
    artistName: title.artist.user.name,
    artistAvatarUrl: title.artist.user.avatarUrl,
    genre: title.genre,
    album: title.album,
    country: title.country,
    coverUrl: title.coverUrl,
    access: title.access,
    status: title.status,
    durationSeconds: title.durationSeconds,
    hasTrailer: Boolean(title.trailerPlaybackId),
    price: title.priceTier
      ? {
          amountCents: title.priceTier.amountCents,
          currency: title.priceTier.currency,
          appleProductId: title.priceTier.appleProductId,
          googleProductId: title.priceTier.googleProductId,
        }
      : null,
  };
}

function readAlbum(value: unknown) {
  const album = String(value || "").trim();
  return album ? album.slice(0, 80) : null;
}

app.get("/health", (_req, res) => res.json({ ok: true }));

app.post("/api/auth/session", async (req, res) => {
  const header = req.header("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return res.status(401).json({ message: "Sign in required" });
  try {
    await openSingleSession(token);
    res.json({ ok: true });
  } catch {
    res.status(401).json({ message: "Invalid session" });
  }
});

app.post("/api/auth/dev-session", async (req, res) => {
  try {
    if (process.env.ALLOW_DEV_AUTH !== "true") {
      return res.status(404).json({ message: "Dev sign-in is disabled" });
    }
    const email = String(req.body.email || "").trim().toLowerCase();
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    const role = (req.body.role || "SUBSCRIBER") as Role;
    if (!email) return res.status(400).json({ message: "Email is required" });
    const user = await upsertViewer({
      providerUserId: `dev-${email}`,
      email,
      name,
      role,
      syncRole: true,
      syncName: Boolean(name),
    });
    const sessionStamp = randomInt(1, 2_147_483_647);
    await prisma.user.update({ where: { id: user.id }, data: { sessionStamp } });
    const token = signDevToken({
      providerUserId: user.providerUserId,
      email: user.email,
      name: user.name,
      role: user.role,
      sessionStamp,
    });
    res.json({
      token,
      viewer: { id: user.id, email: user.email, name: user.name, role: user.role },
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Connexion impossible" });
  }
});

app.get("/api/me", requireViewer, async (req: AuthedRequest, res) => {
  const artist = req.viewer!.role === "ARTIST"
    ? await prisma.artist.findUnique({ where: { userId: req.viewer!.id } })
    : null;
  const profile = await prisma.user.findUnique({ where: { id: req.viewer!.id }, select: { avatarUrl: true } });
  const subscription = await activeSubscription(req.viewer!.id);
  res.json({
    ...req.viewer,
    avatarUrl: profile?.avatarUrl ?? null,
    bio: artist?.bio ?? "",
    subscription: subscription?.plan
      ? {
          planId: subscription.plan.id,
          name: subscription.plan.name,
          interval: subscription.plan.interval,
          expiresAt: subscription.expiresAt,
        }
      : null,
  });
});

app.patch("/api/me", requireViewer, async (req: AuthedRequest, res) => {
  const name = typeof req.body.name === "string" ? req.body.name : req.viewer!.name;
  const user = await prisma.user.update({ where: { id: req.viewer!.id }, data: { name } });
  if (user.role === "ARTIST" && typeof req.body.bio === "string") {
    await prisma.artist.update({ where: { userId: user.id }, data: { bio: req.body.bio } });
  }
  res.json(user);
});

app.post("/api/me/avatar", requireViewer, requireRole("ARTIST"), async (req: AuthedRequest, res) => {
  const artist = await prisma.artist.findUnique({ where: { userId: req.viewer!.id } });
  if (!artist || artist.deletedAt) return res.status(403).json({ message: "Ce compte artiste est inactif" });
  const image = String(req.body.image || "");
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/=\s]+)$/.exec(image);
  if (!match) return res.status(400).json({ message: "La photo doit être une image JPEG" });
  const bytes = Buffer.from(match[1], "base64");
  if (bytes.length < 32 || bytes.length > 2_500_000) {
    return res.status(400).json({ message: "La photo doit rester sous 2,5 Mo" });
  }
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    return res.status(400).json({ message: "La photo doit être une image JPEG" });
  }
  await mkdir(avatarsDir, { recursive: true });
  await writeFile(path.join(avatarsDir, `${req.viewer!.id}.jpg`), bytes);
  const host = req.get("host");
  const proto = req.header("x-forwarded-proto") || req.protocol;
  const avatarUrl = `${proto}://${host}/avatars/${req.viewer!.id}.jpg?v=${Date.now()}`;
  await prisma.user.update({ where: { id: req.viewer!.id }, data: { avatarUrl } });
  await cacheDel("titles:approved");
  res.json({ avatarUrl });
});

app.post("/api/me/device-token", requireViewer, async (req: AuthedRequest, res) => {
  const token = String(req.body.token || "");
  const platform = String(req.body.platform || "unknown");
  if (!token) return res.status(400).json({ message: "Token is required" });
  const row = await prisma.deviceToken.upsert({
    where: { token },
    update: { userId: req.viewer!.id, platform },
    create: { token, platform, userId: req.viewer!.id },
  });
  res.json(row);
});

app.get("/api/home", optionalViewer, async (req: AuthedRequest, res) => {
  const visible = { status: "APPROVED" as const, deletedAt: null, artist: { deletedAt: null } };
  const history = req.viewer
    ? await prisma.play.findMany({
        where: { userId: req.viewer.id, title: visible },
        orderBy: { startedAt: "desc" },
        take: 80,
        include: { title: { include: titleInclude } },
      })
    : [];
  const recent = [];
  const watched = new Set<string>();
  const genres = new Set<string>();
  const artistIds = new Set<string>();
  for (const play of history) {
    if (watched.has(play.titleId)) continue;
    watched.add(play.titleId);
    genres.add(play.title.genre);
    artistIds.add(play.title.artistId);
    if (recent.length < 12) recent.push(play.title);
  }

  const counts = await prisma.play.groupBy({
    by: ["titleId"],
    _count: { titleId: true },
    orderBy: { _count: { titleId: "desc" } },
    take: 24,
  });
  const playCountById = new Map(counts.map((row) => [row.titleId, row._count.titleId]));
  const ranked = counts.length
    ? await prisma.title.findMany({
        where: { id: { in: counts.map((row) => row.titleId) }, ...visible },
        include: titleInclude,
      })
    : [];
  const popular = ranked
    .sort((a, b) => (playCountById.get(b.id) ?? 0) - (playCountById.get(a.id) ?? 0))
    .slice(0, 12);
  if (!popular.length) {
    popular.push(...await prisma.title.findMany({ where: visible, include: titleInclude, orderBy: { createdAt: "desc" }, take: 12 }));
  }

  const interestWhere = genres.size
    ? {
        ...visible,
        id: { notIn: [...watched] },
        OR: [
          { genre: { in: [...genres] } },
          { artistId: { in: [...artistIds] } },
        ],
      }
    : {
        ...visible,
        ...(popular.length ? { id: { notIn: popular.map((title) => title.id) } } : {}),
      };
  let interests = await prisma.title.findMany({
    where: interestWhere,
    include: titleInclude,
    orderBy: { createdAt: "desc" },
    take: 12,
  });
  if (interests.length < 8) {
    const excluded = new Set([...watched, ...popular.map((title) => title.id), ...interests.map((title) => title.id)]);
    const extra = await prisma.title.findMany({
      where: { ...visible, id: { notIn: [...excluded] } },
      include: titleInclude,
      orderBy: { createdAt: "desc" },
      take: 12,
    });
    interests = [...interests, ...extra.filter((title) => !excluded.has(title.id))].slice(0, 12);
  }

  const withAlbum = await prisma.title.findMany({
    where: { ...visible, album: { not: null } },
    include: titleInclude,
    orderBy: [{ album: "asc" }, { createdAt: "asc" }],
  });
  const groups = new Map<string, { name: string; artistName: string; artistAvatarUrl: string | null; titles: typeof withAlbum }>();
  for (const title of withAlbum) {
    const name = title.album?.trim();
    if (!name) continue;
    const key = `${title.artistId}\u0000${name.toLocaleLowerCase("fr-FR")}`;
    const group = groups.get(key) ?? {
      name,
      artistName: title.artist.user.name,
      artistAvatarUrl: title.artist.user.avatarUrl,
      titles: [],
    };
    group.titles.push(title);
    groups.set(key, group);
  }

  res.json({
    recent: recent.map(summarize),
    popular: popular.map((title) => ({ ...summarize(title), stats: { plays: playCountById.get(title.id) ?? 0 } })),
    interests: interests.map(summarize),
    albums: [...groups.values()].slice(0, 24).map((group) => ({
      name: group.name,
      artistName: group.artistName,
      artistAvatarUrl: group.artistAvatarUrl,
      titles: group.titles.map(summarize),
    })),
  });
});

app.get("/api/titles", optionalViewer, async (_req, res) => {
  const cached = await cacheGet("titles:approved");
  if (cached) return res.json(JSON.parse(cached));
  const titles = await prisma.title.findMany({
    where: { status: "APPROVED", deletedAt: null, artist: { deletedAt: null } },
    include: titleInclude,
    orderBy: { createdAt: "desc" },
  });
  const body = titles.map(summarize);
  await cacheSet("titles:approved", JSON.stringify(body), 30);
  res.json(body);
});

app.get("/api/titles/:id", optionalViewer, async (req: AuthedRequest, res) => {
  const title = await prisma.title.findUnique({ where: { id: req.params.id }, include: titleInclude });
  if (!title || title.deletedAt || title.artist.deletedAt || title.status !== "APPROVED") return res.status(404).json({ message: "Not found" });
  const stats = await playCount(title.id);
  const favorite = req.viewer
    ? await prisma.favorite.findUnique({ where: { userId_titleId: { userId: req.viewer.id, titleId: title.id } } })
    : null;
  res.json({ ...summarize(title), description: title.description, stats, favorite: Boolean(favorite) });
});

const listedTitle = { status: "APPROVED" as const, deletedAt: null, artist: { deletedAt: null } };

async function approvedTitle(id: string) {
  const title = await prisma.title.findUnique({ where: { id }, include: titleInclude });
  if (!title || title.deletedAt || title.artist.deletedAt || title.status !== "APPROVED") return null;
  return title;
}

app.get("/api/library", requireViewer, async (req: AuthedRequest, res) => {
  const userId = req.viewer!.id;
  const [favorites, playlists] = await Promise.all([
    prisma.favorite.findMany({
      where: { userId, title: listedTitle },
      include: { title: { include: titleInclude } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.playlist.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      include: { _count: { select: { items: true } } },
    }),
  ]);
  res.json({
    favorites: favorites.map((row) => summarize(row.title)),
    playlists: playlists.map((row) => ({ id: row.id, name: row.name, count: row._count.items })),
  });
});

app.post("/api/favorites/:titleId", requireViewer, async (req: AuthedRequest, res) => {
  const title = await approvedTitle(req.params.titleId);
  if (!title) return res.status(404).json({ message: "Not found" });
  await prisma.favorite.upsert({
    where: { userId_titleId: { userId: req.viewer!.id, titleId: title.id } },
    update: {},
    create: { userId: req.viewer!.id, titleId: title.id },
  });
  res.json({ favorite: true });
});

app.delete("/api/favorites/:titleId", requireViewer, async (req: AuthedRequest, res) => {
  await prisma.favorite.deleteMany({ where: { userId: req.viewer!.id, titleId: req.params.titleId } });
  res.json({ favorite: false });
});

app.post("/api/playlists", requireViewer, async (req: AuthedRequest, res) => {
  const name = String(req.body?.name || "").trim().slice(0, 60);
  if (!name) return res.status(400).json({ message: "Le nom de la liste est requis." });
  const count = await prisma.playlist.count({ where: { userId: req.viewer!.id } });
  if (count >= 40) return res.status(400).json({ message: "Vous avez atteint le nombre maximal de listes." });
  const playlist = await prisma.playlist.create({ data: { userId: req.viewer!.id, name } });
  res.status(201).json({ id: playlist.id, name: playlist.name, count: 0 });
});

app.get("/api/playlists/:id", requireViewer, async (req: AuthedRequest, res) => {
  const playlist = await prisma.playlist.findFirst({
    where: { id: req.params.id, userId: req.viewer!.id },
    include: {
      items: {
        where: { title: listedTitle },
        orderBy: { position: "asc" },
        include: { title: { include: titleInclude } },
      },
    },
  });
  if (!playlist) return res.status(404).json({ message: "Not found" });
  res.json({
    id: playlist.id,
    name: playlist.name,
    titles: playlist.items.map((item) => summarize(item.title)),
  });
});

app.delete("/api/playlists/:id", requireViewer, async (req: AuthedRequest, res) => {
  const playlist = await prisma.playlist.findFirst({ where: { id: req.params.id, userId: req.viewer!.id } });
  if (!playlist) return res.status(404).json({ message: "Not found" });
  await prisma.playlist.delete({ where: { id: playlist.id } });
  res.json({ ok: true });
});

app.post("/api/playlists/:id/items", requireViewer, async (req: AuthedRequest, res) => {
  const playlist = await prisma.playlist.findFirst({ where: { id: req.params.id, userId: req.viewer!.id } });
  if (!playlist) return res.status(404).json({ message: "Not found" });
  const title = await approvedTitle(String(req.body?.titleId || ""));
  if (!title) return res.status(404).json({ message: "Not found" });
  const existing = await prisma.playlistItem.findUnique({
    where: { playlistId_titleId: { playlistId: playlist.id, titleId: title.id } },
  });
  if (!existing) {
    const count = await prisma.playlistItem.count({ where: { playlistId: playlist.id } });
    if (count >= 200) return res.status(400).json({ message: "Cette liste est pleine." });
    await prisma.playlistItem.create({ data: { playlistId: playlist.id, titleId: title.id, position: count } });
  }
  res.json({ ok: true });
});

app.delete("/api/playlists/:id/items/:titleId", requireViewer, async (req: AuthedRequest, res) => {
  const playlist = await prisma.playlist.findFirst({ where: { id: req.params.id, userId: req.viewer!.id } });
  if (!playlist) return res.status(404).json({ message: "Not found" });
  await prisma.playlistItem.deleteMany({ where: { playlistId: playlist.id, titleId: req.params.titleId } });
  res.json({ ok: true });
});

app.get("/api/search", async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (!q) return res.json([]);
  const suggest = req.query.suggest === "1";
  if (!suggest) await trackEvent("search", { q });
  const host = process.env.MEILI_HOST;
  if (host) {
    const response = await fetch(`${host}/indexes/titles/search`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.MEILI_MASTER_KEY ?? ""}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ q, filter: 'status = "APPROVED"', ...(suggest ? { limit: 8 } : {}) }),
    });
    if (response.ok) {
      const data = (await response.json()) as { hits: Array<{ id: string }> };
      const ids = data.hits.map((hit) => hit.id);
      const titles = await prisma.title.findMany({ where: { id: { in: ids }, deletedAt: null, artist: { deletedAt: null } }, include: titleInclude });
      const room = suggest ? Math.max(0, 8 - ids.length) : undefined;
      const extra = room === 0 ? [] : await prisma.title.findMany({
        where: {
          status: "APPROVED",
          deletedAt: null,
          artist: { deletedAt: null },
          id: { notIn: ids.length ? ids : ["none"] },
          album: { contains: q, mode: "insensitive" },
        },
        include: titleInclude,
        ...(room ? { take: room } : {}),
      });
      return res.json([...titles, ...extra].map(summarize));
    }
  }
  const titles = await prisma.title.findMany({
    where: {
      status: "APPROVED",
      deletedAt: null,
      artist: { deletedAt: null },
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { genre: { contains: q, mode: "insensitive" } },
        { album: { contains: q, mode: "insensitive" } },
        { artist: { user: { name: { contains: q, mode: "insensitive" } } } },
      ],
    },
    include: titleInclude,
    ...(suggest ? { take: 8, orderBy: { name: "asc" as const } } : {}),
  });
  res.json(titles.map(summarize));
});

app.get("/api/titles/:id/playback", optionalViewer, async (req: AuthedRequest, res) => {
  const kind = req.query.kind === "full" ? "full" : "trailer";
  const title = await prisma.title.findUnique({ where: { id: req.params.id }, include: { artist: true } });
  if (!title || title.deletedAt || title.artist.deletedAt || title.status !== "APPROVED") return res.status(404).json({ message: "Not found" });
  if (kind === "trailer") {
    const playbackId = title.trailerPlaybackId;
    const hlsUrl = playbackUrl(playbackId);
    return res.json({ kind, playbackId: muxPlaybackId(playbackId), hlsUrl, token: null, audio: await audioOnly(hlsUrl, null) });
  }
  const allowed = await viewerCanPlay(req.viewer?.id ?? null, title);
  if (!allowed) return res.status(402).json({ message: "Subscription or title purchase required" });
  const playbackId = title.fullPlaybackId;
  const token = playbackId ? await signedPlaybackToken(playbackId) : null;
  const hlsUrl = playbackUrl(playbackId);
  await trackEvent("full_play", { titleId: title.id, userId: req.viewer?.id });
  res.json({ kind, playbackId: muxPlaybackId(playbackId), hlsUrl, token, audio: await audioOnly(hlsUrl, token) });
});

app.get("/api/titles/:id/download", requireViewer, async (req: AuthedRequest, res) => {
  const title = await prisma.title.findUnique({ where: { id: req.params.id }, include: { artist: true } });
  if (!title || title.deletedAt || title.artist.deletedAt || title.status !== "APPROVED" || !title.offlineFileUrl) {
    return res.status(404).json({ message: "No offline file" });
  }
  const subscription = await activeSubscription(req.viewer!.id);
  if (!subscription) return res.status(402).json({ message: "Active subscription required" });
  const expiresAt = subscription.expiresAt?.toISOString() ?? null;
  await cacheSet(`download:${req.viewer!.id}:${title.id}`, title.offlineFileUrl, 15 * 60);
  res.json({ url: title.offlineFileUrl, expiresAt });
});

app.post("/api/titles/:id/plays", requireViewer, async (req: AuthedRequest, res) => {
  try {
    const view = await recordView({
      userId: req.viewer!.id,
      titleId: req.params.id,
      secondsHeard: Number(req.body.secondsHeard || 0),
    });
    res.status(201).json(view);
  } catch (error) {
    const status = (error as { status?: number }).status || 500;
    const message = error instanceof Error ? error.message : "Lecture impossible";
    res.status(status).json({ message });
  }
});

app.post("/api/studio/titles", requireViewer, requireRole("ARTIST"), async (req: AuthedRequest, res) => {
  const artist = await prisma.artist.findUnique({ where: { userId: req.viewer!.id } });
  if (!artist || artist.deletedAt) return res.status(403).json({ message: "Ce compte artiste est inactif" });
  const title = await prisma.title.create({
    data: {
      artistId: artist.id,
      name: String(req.body.name || "Sans titre"),
      genre: String(req.body.genre || "Makossa"),
      album: readAlbum(req.body.album),
      country: req.body.country ? String(req.body.country) : null,
      description: req.body.description ? String(req.body.description) : null,
      access: (req.body.access || "SUBSCRIPTION") as AccessMode,
      priceTierId: req.body.priceTierId ? String(req.body.priceTierId) : null,
      status: "DRAFT",
    },
  });
  res.status(201).json(title);
});

app.post("/api/studio/titles/:id/cover", requireViewer, requireRole("ARTIST"), async (req: AuthedRequest, res) => {
  const title = await prisma.title.findUnique({ where: { id: req.params.id }, include: { artist: true } });
  if (!title || title.deletedAt || title.artist.userId !== req.viewer!.id) return res.status(404).json({ message: "Not found" });
  const image = String(req.body.image || "");
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/=\s]+)$/.exec(image);
  if (!match) return res.status(400).json({ message: "La couverture doit être une image JPEG" });
  const bytes = Buffer.from(match[1], "base64");
  if (bytes.length < 32 || bytes.length > 2_500_000) {
    return res.status(400).json({ message: "La couverture doit rester sous 2,5 Mo" });
  }
  await mkdir(coversDir, { recursive: true });
  await writeFile(path.join(coversDir, `${title.id}.jpg`), bytes);
  const host = req.get("host");
  const proto = req.header("x-forwarded-proto") || req.protocol;
  const coverUrl = `${proto}://${host}/covers/${title.id}.jpg`;
  await prisma.title.update({ where: { id: title.id }, data: { coverUrl } });
  res.json({ coverUrl });
});

app.post("/api/studio/titles/:id/uploads", requireViewer, requireRole("ARTIST"), async (req: AuthedRequest, res) => {
  const kind = req.body.kind === "full" || req.body.kind === "cover" ? req.body.kind : "trailer";
  const title = await prisma.title.findUnique({ where: { id: req.params.id }, include: { artist: true } });
  if (!title || title.deletedAt || title.artist.userId !== req.viewer!.id) return res.status(404).json({ message: "Not found" });
  const upload = await createDirectUpload({ titleId: title.id, kind });
  res.json(upload);
});

app.post("/api/studio/titles/:id/uploads/:uploadId/complete", requireViewer, requireRole("ARTIST"), async (req: AuthedRequest, res) => {
  const kind = req.body.kind === "full" ? "full" : "trailer";
  const title = await prisma.title.findUnique({ where: { id: req.params.id }, include: { artist: true } });
  if (!title || title.deletedAt || (req.viewer!.role !== "ADMIN" && title.artist.userId !== req.viewer!.id)) {
    return res.status(404).json({ message: "Not found" });
  }
  try {
    const resolved = await resolveDirectUpload(req.params.uploadId);
    if (!resolved?.playbackId) return res.status(202).json({ status: "processing" });
    const data = kind === "full"
      ? { fullMuxAssetId: resolved.assetId, fullPlaybackId: resolved.playbackId, durationSeconds: resolved.durationSeconds || undefined }
      : { trailerMuxAssetId: resolved.assetId, trailerPlaybackId: resolved.playbackId };
    await prisma.title.update({ where: { id: title.id }, data });
    res.json({ playbackId: resolved.playbackId, status: "ready" });
  } catch (error) {
    res.status(502).json({ message: error instanceof Error ? error.message : "Mux indisponible" });
  }
});

app.post("/api/studio/titles/:id/submit", requireViewer, requireRole("ARTIST"), async (req: AuthedRequest, res) => {
  const existing = await prisma.title.findUnique({ where: { id: req.params.id }, include: { artist: true } });
  if (!existing || existing.deletedAt || (req.viewer!.role !== "ADMIN" && existing.artist.userId !== req.viewer!.id)) {
    return res.status(404).json({ message: "Not found" });
  }
  if (existing.status === "APPROVED" && req.body?.resubmit !== true) {
    return res.status(409).json({ message: "Ce titre est déjà validé" });
  }
  const title = await prisma.title.update({
    where: { id: existing.id },
    data: { status: "SUBMITTED" },
  });
  if (existing.status === "APPROVED") {
    await cacheDel("titles:approved").catch(() => undefined);
    await unindexTitle(title.id).catch(() => undefined);
  }
  res.json(title);
});

app.patch("/api/studio/titles/:id", requireViewer, requireRole("ARTIST"), async (req: AuthedRequest, res) => {
  const existing = await prisma.title.findUnique({ where: { id: req.params.id }, include: titleInclude });
  if (!existing || existing.artist.userId !== req.viewer!.id || existing.artist.deletedAt) {
    return res.status(404).json({ message: "Not found" });
  }
  const name = String(req.body.name ?? existing.name).trim().slice(0, 120);
  if (!name) return res.status(400).json({ message: "Le nom du titre est requis." });
  const genre = String(req.body.genre ?? existing.genre).trim().slice(0, 40) || existing.genre;
  const access = req.body.access === "FREE" || req.body.access === "SUBSCRIPTION" || req.body.access === "PURCHASE"
    ? req.body.access as AccessMode
    : existing.access;
  let priceTierId = existing.priceTierId;
  if ("priceTierId" in (req.body ?? {})) {
    const tierId = String(req.body.priceTierId || "");
    if (!tierId) priceTierId = null;
    else {
      const tier = await prisma.priceTier.findUnique({ where: { id: tierId } });
      if (!tier) return res.status(400).json({ message: "Palier inconnu." });
      priceTierId = tier.id;
    }
  }
  const title = await prisma.title.update({
    where: { id: existing.id },
    data: {
      name,
      genre,
      album: "album" in (req.body ?? {}) ? readAlbum(req.body.album) : existing.album,
      country: "country" in (req.body ?? {}) ? (String(req.body.country || "").trim().slice(0, 40) || null) : existing.country,
      description: "description" in (req.body ?? {}) ? (String(req.body.description || "").trim().slice(0, 2000) || null) : existing.description,
      access,
      priceTierId,
    },
    include: titleInclude,
  });
  if (title.status === "APPROVED" && !title.deletedAt) await publishTitle(title);
  res.json(presentStudio(title));
});

app.post("/api/studio/titles/:id/deletion", requireViewer, requireRole("ARTIST"), async (req: AuthedRequest, res) => {
  const existing = await prisma.title.findUnique({ where: { id: req.params.id }, include: titleInclude });
  if (!existing || existing.artist.userId !== req.viewer!.id) return res.status(404).json({ message: "Not found" });
  const remove = req.body.deleted !== false;
  const title = await prisma.title.update({
    where: { id: existing.id },
    data: { deletedAt: remove ? existing.deletedAt ?? new Date() : null },
    include: titleInclude,
  });
  await cacheDel("titles:approved").catch(() => undefined);
  if (remove) await unindexTitle(title.id).catch(() => undefined);
  else if (title.status === "APPROVED") await publishTitle(title);
  res.json(presentStudio(title));
});

app.get("/api/studio/titles", requireViewer, requireRole("ARTIST"), async (req: AuthedRequest, res) => {
  const artist = await prisma.artist.findUnique({ where: { userId: req.viewer!.id } });
  const titles = await prisma.title.findMany({
    where: req.viewer!.role === "ADMIN" ? {} : { artistId: artist?.id },
    include: titleInclude,
    orderBy: { updatedAt: "desc" },
  });
  res.json(titles.map(presentStudio));
});

app.get("/api/admin/titles/:id/preview", requireViewer, requireRole("ADMIN"), async (req, res) => {
  const title = await prisma.title.findUnique({ where: { id: req.params.id }, include: titleInclude });
  if (!title) return res.status(404).json({ message: "Titre introuvable" });
  const [trailer, full] = await Promise.all([
    previewPlayback(title.trailerPlaybackId),
    previewPlayback(title.fullPlaybackId),
  ]);
  res.json({
    ...summarize(title),
    description: title.description,
    deletedAt: title.deletedAt,
    trailer,
    full,
  });
});

function presentStudio(title: Parameters<typeof summarize>[0] & {
  description: string | null;
  deletedAt: Date | null;
  priceTierId: string | null;
  fullPlaybackId: string | null;
}) {
  return {
    ...summarize(title),
    description: title.description,
    deletedAt: title.deletedAt,
    priceTierId: title.priceTierId,
    hasFull: Boolean(title.fullPlaybackId),
  };
}

async function publishTitle(title: {
  id: string;
  name: string;
  genre: string;
  album: string | null;
  country: string | null;
  status: string;
  artist: { user: { name: string } };
}) {
  await cacheDel("titles:approved");
  await indexTitle({
    id: title.id,
    name: title.name,
    genre: title.genre,
    album: title.album,
    country: title.country,
    artistName: title.artist.user.name,
    status: title.status,
  }).catch(() => undefined);
}

async function previewPlayback(playbackId: string | null) {
  if (!playbackId) return { playbackId: null, hlsUrl: null, token: null, audio: false };
  const token = await signedPlaybackToken(playbackId).catch(() => null);
  const hlsUrl = playbackUrl(playbackId);
  return { playbackId: muxPlaybackId(playbackId), hlsUrl, token, audio: await audioOnly(hlsUrl, token) };
}

const audioFiles = /\.(mp3|wav|aac|ogg|m4a)(\?|$)/i;
const videoCodecs = /avc1|hev1|hvc1|vp09|vp9|av01|dvh1/i;
const audioAnswers = new Map<string, boolean>();

async function audioOnly(hlsUrl: string | null, token: string | null) {
  if (!hlsUrl) return false;
  if (audioFiles.test(hlsUrl)) return true;
  if (!hlsUrl.includes(".m3u8")) return false;
  const cached = audioAnswers.get(hlsUrl);
  if (cached !== undefined) return cached;
  const url = token ? `${hlsUrl}${hlsUrl.includes("?") ? "&" : "?"}token=${encodeURIComponent(token)}` : hlsUrl;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!response.ok) return false;
    const text = (await response.text()).slice(0, 12000);
    const audio = !/RESOLUTION=/i.test(text) && !videoCodecs.test(text) && /mp4a|ac-3|ec-3|opus|flac/i.test(text);
    audioAnswers.set(hlsUrl, audio);
    return audio;
  } catch {
    return false;
  }
}

app.post("/api/admin/titles/:id/decision", requireViewer, requireRole("ADMIN"), async (req, res) => {
  const status = req.body.status === "REFUSED" ? "REFUSED" : "APPROVED";
  const current = await prisma.title.findUnique({ where: { id: req.params.id } });
  if (!current) return res.status(404).json({ message: "Not found" });
  if (current.deletedAt) return res.status(409).json({ message: "Restaurez le titre avant de changer sa décision" });
  const title = await prisma.title.update({
    where: { id: req.params.id },
    data: { status },
    include: titleInclude,
  });
  if (status === "APPROVED") {
    await cacheDel("titles:approved");
    await fetch(`${process.env.FUNCTIONS_URL || "http://localhost:3002"}/titles/${title.id}/approved`, {
      method: "POST",
    }).catch(() => undefined);
    await indexTitle({
      id: title.id,
      name: title.name,
      genre: title.genre,
      album: title.album,
      country: title.country,
      artistName: title.artist.user.name,
      status: title.status,
    });
  }
  res.json(summarize(title));
});

app.post("/api/admin/titles/:id/deletion", requireViewer, requireRole("ADMIN"), async (req, res) => {
  const existing = await prisma.title.findUnique({ where: { id: req.params.id }, include: titleInclude });
  if (!existing) return res.status(404).json({ message: "Not found" });
  const remove = req.body.deleted !== false;
  if (!remove && existing.artist.deletedAt) {
    return res.status(409).json({ message: "Cet artiste est inactif" });
  }
  const title = await prisma.title.update({
    where: { id: existing.id },
    data: { deletedAt: remove ? existing.deletedAt ?? new Date() : null },
    include: titleInclude,
  });
  await cacheDel("titles:approved").catch(() => undefined);
  if (remove) {
    await unindexTitle(title.id).catch(() => undefined);
  } else if (title.status === "APPROVED") {
    await indexTitle({
      id: title.id,
      name: title.name,
      genre: title.genre,
      album: title.album,
      country: title.country,
      artistName: title.artist.user.name,
      status: title.status,
    }).catch(() => undefined);
  }
  res.json({ ...summarize(title), description: title.description, deletedAt: title.deletedAt });
});

app.get("/api/ads", optionalViewer, async (req: AuthedRequest, res) => {
  if (req.viewer && await activeSubscription(req.viewer.id)) return res.json([]);
  const ads = await prisma.ad.findMany({ where: { active: true }, orderBy: { createdAt: "desc" } });
  res.json(ads.map(presentAd));
});

app.get("/api/admin/ads", requireViewer, requireRole("ADMIN"), async (_req, res) => {
  const ads = await prisma.ad.findMany({ orderBy: { createdAt: "desc" } });
  res.json(ads.map((ad) => ({ ...presentAd(ad), active: ad.active })));
});

app.post("/api/admin/ads", requireViewer, requireRole("ADMIN"), async (req, res) => {
  const draft = readAd(req.body);
  if ("error" in draft) return res.status(400).json({ message: draft.error });
  const ad = await prisma.ad.create({ data: draft });
  res.status(201).json({ ...presentAd(ad), active: ad.active });
});

app.patch("/api/admin/ads/:id", requireViewer, requireRole("ADMIN"), async (req, res) => {
  const existing = await prisma.ad.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ message: "Not found" });
  const draft = readAd({ ...existing, ...req.body }, { partial: true });
  if ("error" in draft) return res.status(400).json({ message: draft.error });
  const ad = await prisma.ad.update({
    where: { id: existing.id },
    data: {
      ...draft,
      active: typeof req.body.active === "boolean" ? req.body.active : existing.active,
    },
  });
  res.json({ ...presentAd(ad), active: ad.active });
});

app.delete("/api/admin/ads/:id", requireViewer, requireRole("ADMIN"), async (req, res) => {
  const existing = await prisma.ad.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ message: "Not found" });
  await prisma.ad.delete({ where: { id: existing.id } });
  res.status(204).end();
});

app.get("/api/plans", async (_req, res) => {
  res.json(await prisma.plan.findMany());
});

app.post("/api/admin/plans", requireViewer, requireRole("ADMIN"), async (req, res) => {
  const plan = await prisma.plan.create({
    data: {
      name: String(req.body.name),
      amountCents: Number(req.body.amountCents),
      currency: String(req.body.currency || "eur"),
      interval: String(req.body.interval || "month"),
      stripePriceId: String(req.body.stripePriceId),
      appleProductId: String(req.body.appleProductId),
      googleProductId: String(req.body.googleProductId),
    },
  });
  res.status(201).json(plan);
});

app.get("/api/price-tiers", async (_req, res) => {
  res.json(await prisma.priceTier.findMany());
});

app.post("/api/admin/price-tiers", requireViewer, requireRole("ADMIN"), async (req, res) => {
  const tier = await prisma.priceTier.create({
    data: {
      name: String(req.body.name),
      amountCents: Number(req.body.amountCents),
      currency: String(req.body.currency || "eur"),
      stripePriceId: String(req.body.stripePriceId),
      appleProductId: String(req.body.appleProductId),
      googleProductId: String(req.body.googleProductId),
    },
  });
  res.status(201).json(tier);
});

app.get("/api/admin/artists", requireViewer, requireRole("ADMIN"), async (_req, res) => {
  const artists = await prisma.artist.findMany({
    include: { user: true, _count: { select: { titles: true } } },
    orderBy: { user: { name: "asc" } },
  });
  res.json(artists.map((artist) => ({
    id: artist.id,
    name: artist.user.name,
    email: artist.user.email,
    titles: artist._count.titles,
    deletedAt: artist.deletedAt,
  })));
});

app.post("/api/admin/artists", requireViewer, requireRole("ADMIN"), async (req, res) => {
  const name = String(req.body.name || "").trim();
  const email = String(req.body.email || "").trim().toLowerCase();
  if (!name || !email) return res.status(400).json({ message: "Le nom et l'email sont requis" });

  const adminAuth = firebaseAdminAuth();
  if (!adminAuth) return res.status(503).json({ message: "Firebase Auth n'est pas configuré" });

  const temporaryPassword = randomBytes(18).toString("base64url");
  const cmsUrl = process.env.CMS_URL || "http://localhost:5174";
  let firebaseUid = "";
  try {
    const record = await adminAuth.createUser({
      email,
      password: temporaryPassword,
      displayName: name,
      emailVerified: false,
    });
    firebaseUid = record.uid;
    await adminAuth.setCustomUserClaims(record.uid, { role: "ARTIST" });
    const resetLink = await adminAuth.generatePasswordResetLink(email, { url: cmsUrl });
    const user = await upsertViewer({
      providerUserId: record.uid,
      email,
      name,
      role: "ARTIST",
      syncRole: true,
      syncName: true,
    });
    const delivery = await sendArtistInvite({ to: email, name, temporaryPassword, resetLink, cmsUrl });
    if (!delivery.emailed && process.env.ALLOW_DEV_AUTH !== "true") {
      throw new Error("SMTP is not configured");
    }
    res.status(201).json({
      id: user.id,
      email: user.email,
      emailed: delivery.emailed,
      ...(delivery.emailed ? {} : { temporaryPassword, resetLink }),
    });
  } catch (error) {
    if (firebaseUid) {
      await adminAuth.deleteUser(firebaseUid).catch(() => undefined);
      const created = await prisma.user.findUnique({ where: { providerUserId: firebaseUid } });
      if (created) {
        await prisma.artist.deleteMany({ where: { userId: created.id } });
        await prisma.user.delete({ where: { id: created.id } });
      }
    }
    const code = (error as { code?: string }).code;
    if (code === "auth/email-already-exists") {
      return res.status(409).json({ message: "Un compte existe déjà pour cet email" });
    }
    const message = error instanceof Error ? error.message : "Création impossible";
    res.status(message === "SMTP is not configured" ? 503 : 500).json({ message });
  }
});

app.patch("/api/admin/artists/:id", requireViewer, requireRole("ADMIN"), async (req, res) => {
  const artist = await prisma.artist.findUnique({ where: { id: req.params.id }, include: { user: true } });
  if (!artist) return res.status(404).json({ message: "Artiste introuvable" });
  const name = String(req.body.name || "").trim();
  const email = String(req.body.email || "").trim().toLowerCase();
  if (!name || !email) return res.status(400).json({ message: "Le nom et l'email sont requis" });
  const taken = await prisma.user.findFirst({ where: { email, NOT: { id: artist.userId } } });
  if (taken) return res.status(409).json({ message: "Un compte existe déjà pour cet email" });

  const adminAuth = firebaseAdminAuth();
  if (adminAuth && !artist.user.providerUserId.startsWith("dev-")) {
    try {
      await adminAuth.updateUser(artist.user.providerUserId, { email, displayName: name });
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === "auth/email-already-exists") {
        return res.status(409).json({ message: "Un compte existe déjà pour cet email" });
      }
      if (code !== "auth/user-not-found") {
        return res.status(500).json({ message: "La modification du compte a échoué" });
      }
    }
  }
  const user = await prisma.user.update({ where: { id: artist.userId }, data: { name, email } });
  const titles = await prisma.title.count({ where: { artistId: artist.id, deletedAt: null } });
  res.json({ id: artist.id, name: user.name, email: user.email, titles });
});

app.post("/api/admin/artists/:id/activation", requireViewer, requireRole("ADMIN"), async (req, res) => {
  const artist = await prisma.artist.findUnique({ where: { id: req.params.id }, include: { user: true } });
  if (!artist) return res.status(404).json({ message: "Artiste introuvable" });
  const adminAuth = firebaseAdminAuth();
  if (!adminAuth) return res.status(503).json({ message: "Firebase Auth n'est pas configuré" });

  const temporaryPassword = randomBytes(18).toString("base64url");
  const cmsUrl = process.env.CMS_URL || "http://localhost:5174";
  try {
    let record = null as Awaited<ReturnType<typeof adminAuth.getUser>> | null;
    if (!artist.user.providerUserId.startsWith("dev-")) {
      record = await adminAuth.getUser(artist.user.providerUserId).catch(() => null);
    }
    if (!record) record = await adminAuth.getUserByEmail(artist.user.email).catch(() => null);
    if (!record) {
      record = await adminAuth.createUser({
        email: artist.user.email,
        password: temporaryPassword,
        displayName: artist.user.name,
        emailVerified: false,
      });
    } else {
      await adminAuth.updateUser(record.uid, { password: temporaryPassword, displayName: artist.user.name });
    }
    await adminAuth.setCustomUserClaims(record.uid, { role: "ARTIST" });
    if (artist.user.providerUserId !== record.uid) {
      await prisma.user.update({ where: { id: artist.userId }, data: { providerUserId: record.uid } });
    }
    const resetLink = await adminAuth.generatePasswordResetLink(artist.user.email, { url: cmsUrl });
    const delivery = await sendArtistInvite({
      to: artist.user.email,
      name: artist.user.name,
      temporaryPassword,
      resetLink,
      cmsUrl,
    });
    if (!delivery.emailed && process.env.ALLOW_DEV_AUTH !== "true") {
      return res.status(503).json({ message: "L'envoi d'email n'est pas configuré" });
    }
    res.json({
      email: artist.user.email,
      emailed: delivery.emailed,
      ...(delivery.emailed ? {} : { temporaryPassword, resetLink }),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Envoi impossible";
    res.status(500).json({ message });
  }
});

app.delete("/api/admin/artists/:id", requireViewer, requireRole("ADMIN"), async (req: AuthedRequest, res) => {
  const artist = await prisma.artist.findUnique({
    where: { id: req.params.id },
    include: {
      titles: { select: { id: true } },
    },
  });
  if (!artist) return res.status(404).json({ message: "Artiste introuvable" });
  if (artist.userId === req.viewer!.id) {
    return res.status(409).json({ message: "Vous ne pouvez pas retirer votre propre compte" });
  }

  const now = new Date();
  await prisma.$transaction([
    prisma.artist.update({
      where: { id: artist.id },
      data: { deletedAt: artist.deletedAt ?? now },
    }),
    prisma.title.updateMany({
      where: { artistId: artist.id, deletedAt: null },
      data: { deletedAt: now },
    }),
    prisma.concert.updateMany({
      where: { artistId: artist.id, deletedAt: null },
      data: { deletedAt: now },
    }),
  ]);
  await Promise.all(artist.titles.map((title) => unindexTitle(title.id).catch(() => undefined)));
  await cacheDel("titles:approved").catch(() => undefined);
  res.status(204).end();
});

app.post("/api/checkout/stripe", requireViewer, async (req: AuthedRequest, res) => {
  const stripe = stripeClient();
  const concert = req.body.concertId
    ? await prisma.concert.findUnique({ where: { id: String(req.body.concertId) } })
    : null;
  if (req.body.concertId && (!concert || concert.deletedAt || concert.status !== "PUBLISHED")) {
    return res.status(404).json({ message: "Concert introuvable" });
  }
  const plan = req.body.planId ? await prisma.plan.findUnique({ where: { id: String(req.body.planId) } }) : null;
  const title = req.body.titleId
    ? await prisma.title.findUnique({ where: { id: String(req.body.titleId) }, include: { priceTier: true } })
    : null;
  if (title?.deletedAt) return res.status(404).json({ message: "Not found" });
  if (!concert && !plan && !title) return res.status(400).json({ message: "Choose a plan, a concert, or a priced title" });
  if (!stripe) {
    if (process.env.ALLOW_DEV_AUTH === "true" && plan) {
      const expiresAt = subscriptionExpiry(plan.interval);
      await grantEntitlement({
        userId: req.viewer!.id,
        source: "stripe",
        planId: plan.id,
        externalId: `dev-${req.viewer!.id}-${plan.id}-${Date.now()}`,
        expiresAt,
      });
      const label = plan.interval === "year" ? "annuel" : "mensuel";
      return res.json({
        url: null,
        dev: true,
        expiresAt,
        message: `Abonnement ${label} actif jusqu'au ${expiresAt.toLocaleDateString("fr-FR")}. Sans abonnement, seuls les titres gratuits sont ouverts.`,
      });
    }
    if (process.env.ALLOW_DEV_AUTH === "true" && concert) {
      await sellTicket({ userId: req.viewer!.id, concertId: concert.id });
      return res.json({ url: null, dev: true, message: `Billet confirmé pour ${concert.name}.` });
    }
    return res.json({
      url: null,
      dev: true,
      message: "Stripe is not configured. Use the store purchase path or set STRIPE_SECRET_KEY.",
    });
  }
  const price = plan?.stripePriceId || title?.priceTier?.stripePriceId;
  if (!concert && !price) return res.status(400).json({ message: "Choose a plan or a priced title" });
  const session = await stripe.checkout.sessions.create({
    mode: plan ? "subscription" : "payment",
    line_items: concert
      ? [{
          quantity: 1,
          price_data: {
            currency: concert.currency,
            unit_amount: concert.ticketPriceCents,
            product_data: { name: concert.name },
          },
        }]
      : [{ price: plan?.stripePriceId || title?.priceTier?.stripePriceId || "", quantity: 1 }],
    success_url: process.env.STRIPE_SUCCESS_URL || "http://localhost:5173/?checkout=success",
    cancel_url: process.env.STRIPE_CANCEL_URL || "http://localhost:5173/?checkout=cancel",
    client_reference_id: req.viewer!.id,
    metadata: {
      userId: req.viewer!.id,
      planId: plan?.id || "",
      titleId: title?.id || "",
      concertId: concert?.id || "",
    },
  });
  res.json({ url: session.url });
});

app.post("/api/checkout/aftawallet", requireViewer, async (req: AuthedRequest, res) => {
  const plan = await prisma.plan.findUnique({ where: { id: String(req.body.planId || "") } });
  if (!plan) return res.status(404).json({ message: "Plan not found" });
  res.json({
    url: process.env.AFTAWALLET_CHECKOUT_URL || null,
    reference: `afta-${req.viewer!.id}-${plan.id}`,
    amountCents: plan.amountCents,
    currency: "xaf",
  });
});

app.post("/api/billing/apple", requireViewer, async (req: AuthedRequest, res) => {
  await settleStorePurchase(req, res, "apple", String(req.body.productId || ""), String(req.body.transactionId || ""));
});

app.post("/api/billing/google", requireViewer, async (req: AuthedRequest, res) => {
  await settleStorePurchase(req, res, "google", String(req.body.productId || ""), String(req.body.purchaseToken || ""));
});

async function settleStorePurchase(
  req: AuthedRequest,
  res: express.Response,
  source: "apple" | "google",
  productId: string,
  externalId: string
) {
  if (!productId || !externalId) return res.status(400).json({ message: "Product and transaction are required" });
  const plan = await prisma.plan.findFirst({
    where: source === "apple" ? { appleProductId: productId } : { googleProductId: productId },
  });
  const tier = await prisma.priceTier.findFirst({
    where: source === "apple" ? { appleProductId: productId } : { googleProductId: productId },
  });
  const title = tier ? await prisma.title.findFirst({ where: { priceTierId: tier.id, status: "APPROVED", deletedAt: null } }) : null;
  if (!plan && !title) return res.status(404).json({ message: "Unknown store product" });
  const entitlement = await grantEntitlement({
    userId: req.viewer!.id,
    source,
    planId: plan?.id,
    titleId: plan ? null : title?.id,
    externalId,
    expiresAt: plan ? subscriptionExpiry(plan.interval) : null,
  });
  res.json(entitlement);
}

app.get("/api/admin/revenue", requireViewer, requireRole("ADMIN"), async (_req, res) => {
  res.json(await platformSetting());
});

app.patch("/api/admin/revenue", requireViewer, requireRole("ADMIN"), async (req, res) => {
  const artistSharePercent = Number(req.body.artistSharePercent);
  const viewValueCents = Number(req.body.viewValueCents);
  if (!Number.isInteger(artistSharePercent) || artistSharePercent < 0 || artistSharePercent > 100) {
    return res.status(400).json({ message: "Le pourcentage doit être un entier entre 0 et 100" });
  }
  if (!Number.isInteger(viewValueCents) || viewValueCents < 0) {
    return res.status(400).json({ message: "La valeur d'une écoute doit être un nombre de centimes positif" });
  }
  const setting = await prisma.platformSetting.upsert({
    where: { id: "default" },
    update: { artistSharePercent, viewValueCents },
    create: { id: "default", artistSharePercent, viewValueCents },
  });
  res.json(setting);
});

app.get("/api/studio/wallet", requireViewer, requireRole("ARTIST"), async (req: AuthedRequest, res) => {
  const artist = await prisma.artist.findUnique({ where: { userId: req.viewer!.id } });
  if (!artist) return res.status(403).json({ message: "Artist profile missing" });
  const setting = await platformSetting();
  const wallet = await prisma.wallet.findUnique({
    where: { artistId: artist.id },
    include: { entries: { orderBy: { createdAt: "desc" }, take: 20 } },
  });
  res.json({
    balanceCents: wallet?.balanceCents ?? 0,
    currency: wallet?.currency ?? setting.currency,
    sharePercent: setting.artistSharePercent,
    viewValueCents: setting.viewValueCents,
    entries: wallet?.entries ?? [],
  });
});

function presentConcert(concert: {
  id: string;
  name: string;
  description: string | null;
  startsAt: Date;
  ticketPriceCents: number;
  currency: string;
  status: string;
  streamUrl: string | null;
  artist: { user: { name: string; avatarUrl: string | null } };
}, revealStream: boolean) {
  return {
    id: concert.id,
    name: concert.name,
    artistName: concert.artist.user.name,
    artistAvatarUrl: concert.artist.user.avatarUrl,
    description: concert.description,
    startsAt: concert.startsAt,
    ticketPriceCents: concert.ticketPriceCents,
    currency: concert.currency,
    status: concert.status,
    streamUrl: revealStream ? concert.streamUrl : null,
  };
}

app.get("/api/concerts", optionalViewer, async (req: AuthedRequest, res) => {
  const concerts = await prisma.concert.findMany({
    where: { status: "PUBLISHED", deletedAt: null, artist: { deletedAt: null } },
    include: {
      artist: { include: { user: true } },
      tickets: { where: { userId: req.viewer?.id ?? "anonymous" } },
    },
    orderBy: { startsAt: "asc" },
  });
  res.json(concerts.map((concert) => presentConcert(concert, Boolean(req.viewer && concert.tickets.length))));
});

app.post("/api/concerts/:id/tickets", requireViewer, async (req: AuthedRequest, res) => {
  if (process.env.ALLOW_DEV_AUTH !== "true") {
    return res.status(402).json({ message: "Le billet se prend par le paiement." });
  }
  try {
    const result = await sellTicket({ userId: req.viewer!.id, concertId: req.params.id });
    res.status(result.alreadyOwned ? 200 : 201).json(result.ticket);
  } catch (error) {
    const status = (error as { status?: number }).status || 500;
    res.status(status).json({ message: error instanceof Error ? error.message : "Achat impossible" });
  }
});

app.get("/api/studio/concerts", requireViewer, requireRole("ARTIST"), async (req: AuthedRequest, res) => {
  const artist = await prisma.artist.findUnique({ where: { userId: req.viewer!.id } });
  if (!artist) return res.status(403).json({ message: "Artist profile missing" });
  const concerts = await prisma.concert.findMany({
    where: { artistId: artist.id },
    include: { artist: { include: { user: true } }, _count: { select: { tickets: true } } },
    orderBy: { startsAt: "desc" },
  });
  res.json(concerts.map((concert) => ({ ...presentConcert(concert, true), tickets: concert._count.tickets })));
});

app.post("/api/studio/concerts", requireViewer, requireRole("ARTIST"), async (req: AuthedRequest, res) => {
  const artist = await prisma.artist.findUnique({ where: { userId: req.viewer!.id } });
  if (!artist || artist.deletedAt) return res.status(403).json({ message: "Ce compte artiste est inactif" });
  const startsAt = new Date(String(req.body.startsAt || ""));
  if (Number.isNaN(startsAt.getTime())) return res.status(400).json({ message: "La date du concert est requise" });
  const ticketPriceCents = Number(req.body.ticketPriceCents);
  if (!Number.isInteger(ticketPriceCents) || ticketPriceCents < 0) {
    return res.status(400).json({ message: "Le prix du billet est requis" });
  }
  const concert = await prisma.concert.create({
    data: {
      artistId: artist.id,
      name: String(req.body.name || "Concert"),
      description: req.body.description ? String(req.body.description) : null,
      startsAt,
      ticketPriceCents,
      currency: String(req.body.currency || "eur"),
      streamUrl: req.body.streamUrl ? String(req.body.streamUrl) : null,
      status: "PUBLISHED",
    },
    include: { artist: { include: { user: true } } },
  });
  res.status(201).json(presentConcert(concert, true));
});

app.use((error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(error);
  res.status(500).json({ message: "Internal error" });
});

const port = Number(process.env.PORT || 3001);
app.listen(port, () => {
  console.log(`API listening on ${port}`);
});
