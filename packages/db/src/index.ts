import { PrismaClient, type AccessMode, type EntitlementSource } from "@prisma/client";
import { canPlayFull } from "@omusiki/types";

export const prisma = new PrismaClient();
export { canPlayFull };

function isUniqueConflict(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && (error as { code: string }).code === "P2002";
}

export async function upsertViewer(input: {
  providerUserId: string;
  email: string;
  name: string;
  role?: "SUBSCRIBER" | "ARTIST" | "ADMIN";
  syncRole?: boolean;
  syncName?: boolean;
}) {
  const email = input.email.trim().toLowerCase();
  const byProvider = await prisma.user.findUnique({ where: { providerUserId: input.providerUserId } });
  const existing = byProvider ?? await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
  });
  const user = existing
    ? await prisma.user.update({
        where: { id: existing.id },
        data: {
          ...(input.syncName && input.name ? { name: input.name } : {}),
          ...(input.syncRole && input.role ? { role: input.role } : {}),
        },
      })
    : await prisma.user.create({
        data: {
          providerUserId: input.providerUserId,
          email,
          name: input.name || email,
          role: input.role ?? "SUBSCRIBER",
        },
      }).catch(async (error: unknown) => {
        if (!isUniqueConflict(error)) throw error;
        const raced = await prisma.user.findFirst({
          where: { email: { equals: email, mode: "insensitive" } },
        });
        if (!raced) throw error;
        return raced;
      });
  if (user.role === "ARTIST") {
    await prisma.artist.upsert({
      where: { userId: user.id },
      update: {},
      create: { userId: user.id },
    });
  }
  return user;
}

export async function viewerCanPlay(userId: string | null, title: { id: string; access: AccessMode }) {
  if (title.access === "FREE") return true;
  if (!userId) return false;
  const now = new Date();
  const rows = await prisma.entitlement.findMany({
    where: {
      userId,
      status: "active",
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
  });
  return canPlayFull({
    access: title.access,
    hasActiveSubscription: rows.some((row) => row.planId),
    hasTitlePurchase: rows.some((row) => row.titleId === title.id),
  });
}

export async function grantEntitlement(input: {
  userId: string;
  source: EntitlementSource;
  planId?: string | null;
  titleId?: string | null;
  externalId?: string | null;
  expiresAt?: Date | null;
}) {
  if (input.externalId) {
    const existing = await prisma.entitlement.findFirst({
      where: { externalId: input.externalId, source: input.source },
    });
    if (existing) {
      return prisma.entitlement.update({
        where: { id: existing.id },
        data: { status: "active", expiresAt: input.expiresAt ?? existing.expiresAt },
      });
    }
  }
  return prisma.entitlement.create({
    data: {
      userId: input.userId,
      source: input.source,
      planId: input.planId ?? null,
      titleId: input.titleId ?? null,
      externalId: input.externalId ?? null,
      expiresAt: input.expiresAt ?? null,
      status: "active",
    },
  });
}

export function subscriptionExpiry(interval: string, from = new Date()) {
  const next = new Date(from);
  if (interval === "year") next.setFullYear(next.getFullYear() + 1);
  else next.setMonth(next.getMonth() + 1);
  return next;
}

export async function platformSetting() {
  return prisma.platformSetting.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default" },
  });
}

export async function activeSubscription(userId: string) {
  const now = new Date();
  return prisma.entitlement.findFirst({
    where: {
      userId,
      planId: { not: null },
      status: "active",
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    include: { plan: true },
    orderBy: { expiresAt: "desc" },
  });
}

async function artistWallet(artistId: string, currency: string) {
  return prisma.wallet.upsert({
    where: { artistId },
    update: {},
    create: { artistId, currency },
  });
}

async function creditArtist(input: {
  artistId: string;
  amountCents: number;
  sharePercent: number;
  currency: string;
  playId?: string;
  titleId?: string;
  concertId?: string;
}) {
  if (input.amountCents <= 0) return null;
  const wallet = await artistWallet(input.artistId, input.currency);
  const [entry] = await prisma.$transaction([
    prisma.walletEntry.create({
      data: {
        walletId: wallet.id,
        playId: input.playId,
        titleId: input.titleId,
        concertId: input.concertId,
        amountCents: input.amountCents,
        sharePercent: input.sharePercent,
      },
    }),
    prisma.wallet.update({
      where: { id: wallet.id },
      data: { balanceCents: { increment: input.amountCents } },
    }),
  ]);
  return entry;
}

export async function recordView(input: { userId: string; titleId: string; secondsHeard: number }) {
  const title = await prisma.title.findUnique({ where: { id: input.titleId }, include: { artist: true } });
  if (!title || title.deletedAt || title.artist.deletedAt || title.status !== "APPROVED") {
    const error = new Error("Not found") as Error & { status?: number };
    error.status = 404;
    throw error;
  }
  const allowed = await viewerCanPlay(input.userId, title);
  if (!allowed) {
    const error = new Error("Subscription or title purchase required") as Error & { status?: number };
    error.status = 402;
    throw error;
  }
  const play = await prisma.play.create({
    data: { userId: input.userId, titleId: title.id, secondsHeard: Math.max(0, input.secondsHeard) },
  });
  const setting = await platformSetting();
  const sharePercent = Math.min(100, Math.max(0, setting.artistSharePercent));
  const amountCents = Math.round((setting.viewValueCents * sharePercent) / 100);
  await creditArtist({
    artistId: title.artistId,
    amountCents,
    sharePercent,
    currency: setting.currency,
    playId: play.id,
    titleId: title.id,
  });
  return { playId: play.id, creditedCents: amountCents, sharePercent };
}

export async function sellTicket(input: { userId: string; concertId: string; externalId?: string }) {
  const concert = await prisma.concert.findUnique({ where: { id: input.concertId }, include: { artist: true } });
  if (!concert || concert.deletedAt || concert.artist.deletedAt || concert.status !== "PUBLISHED") {
    const error = new Error("Concert introuvable") as Error & { status?: number };
    error.status = 404;
    throw error;
  }
  const existing = await prisma.ticket.findUnique({
    where: { concertId_userId: { concertId: concert.id, userId: input.userId } },
  });
  if (existing) return { ticket: existing, alreadyOwned: true };
  const ticket = await prisma.ticket.create({
    data: { concertId: concert.id, userId: input.userId, status: "paid" },
  });
  const setting = await platformSetting();
  const sharePercent = Math.min(100, Math.max(0, setting.artistSharePercent));
  const amountCents = Math.round((concert.ticketPriceCents * sharePercent) / 100);
  await creditArtist({
    artistId: concert.artistId,
    amountCents,
    sharePercent,
    currency: concert.currency,
    concertId: concert.id,
  });
  return { ticket, alreadyOwned: false, externalId: input.externalId ?? null };
}

export async function playCount(titleId: string) {
  const grouped = await prisma.play.aggregate({
    where: { titleId },
    _count: true,
    _sum: { secondsHeard: true },
  });
  return { plays: grouped._count, secondsHeard: grouped._sum.secondsHeard ?? 0 };
}

export async function indexTitle(title: {
  id: string;
  name: string;
  genre: string;
  album: string | null;
  country: string | null;
  artistName: string;
  status: string;
}) {
  const host = process.env.MEILI_HOST;
  if (!host || title.status !== "APPROVED") return;
  await fetch(`${host}/indexes/titles/documents`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.MEILI_MASTER_KEY ?? ""}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([{ ...title, album: title.album || "" }]),
  });
}

export async function unindexTitle(id: string) {
  const host = process.env.MEILI_HOST;
  if (!host) return;
  await fetch(`${host}/indexes/titles/documents/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${process.env.MEILI_MASTER_KEY ?? ""}` },
  });
}

export async function pushNewContent(titleName: string) {
  const tokens = await prisma.deviceToken.findMany();
  if (!tokens.length) return;
  await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(
      tokens.map((row) => ({
        to: row.token,
        title: "Nouveau contenu",
        body: titleName,
      }))
    ),
  });
}

export async function trackEvent(name: string, properties: Record<string, unknown>) {
  const token = process.env.MIXPANEL_TOKEN;
  if (!token) return;
  const payload = Buffer.from(
    JSON.stringify({ event: name, properties: { token, ...properties } })
  ).toString("base64");
  await fetch(`https://api.mixpanel.com/track/?data=${payload}`);
}
