import { prisma } from "../src/index.ts";

const artistEmail = "artiste@omusiki.test";
const artistUser = await prisma.user.upsert({
  where: { email: artistEmail },
  update: { providerUserId: `dev-${artistEmail}` },
  create: {
    providerUserId: `dev-${artistEmail}`,
    email: artistEmail,
    name: "Artiste pilote",
    role: "ARTIST",
  },
});

const artist = await prisma.artist.upsert({
  where: { userId: artistUser.id },
  update: {},
  create: { userId: artistUser.id, verificationStatus: "verified" },
});

const adminEmail = "admin@omusiki.test";
await prisma.user.upsert({
  where: { email: adminEmail },
  update: { providerUserId: `dev-${adminEmail}` },
  create: {
    providerUserId: `dev-${adminEmail}`,
    email: adminEmail,
    name: "Administrateur",
    role: "ADMIN",
  },
});

const tier = await prisma.priceTier.upsert({
  where: { id: "tier-standard" },
  update: {},
  create: {
    id: "tier-standard",
    name: "Titre standard",
    amountCents: 199,
    currency: "eur",
    stripePriceId: "price_title_standard",
    appleProductId: "fr.omusiki.title.standard",
    googleProductId: "title_standard",
  },
});

await prisma.plan.upsert({
  where: { id: "plan-premium" },
  update: { name: "Mensuel", interval: "month" },
  create: {
    id: "plan-premium",
    name: "Mensuel",
    amountCents: 999,
    currency: "eur",
    interval: "month",
    stripePriceId: "price_premium_month",
    appleProductId: "fr.omusiki.premium.month",
    googleProductId: "premium_month",
  },
});

await prisma.plan.upsert({
  where: { id: "plan-year" },
  update: {},
  create: {
    id: "plan-year",
    name: "Annuel",
    amountCents: 7990,
    currency: "eur",
    interval: "year",
    stripePriceId: "price_premium_year",
    appleProductId: "fr.omusiki.premium.year",
    googleProductId: "premium_year",
  },
});

await prisma.platformSetting.upsert({
  where: { id: "default" },
  update: {},
  create: { id: "default", artistSharePercent: 70, viewValueCents: 10, currency: "eur" },
});

await prisma.title.upsert({
  where: { id: "title-diba" },
  update: {},
  create: {
    id: "title-diba",
    artistId: artist.id,
    name: "Diba la Bobe",
    genre: "Makossa",
    country: "Cameroon",
    description: "Titre libre avec bande-annonce.",
    status: "APPROVED",
    access: "FREE",
  },
});

await prisma.title.upsert({
  where: { id: "title-lagos" },
  update: {},
  create: {
    id: "title-lagos",
    artistId: artist.id,
    name: "Lagos Nights",
    genre: "Afrobeat",
    country: "Nigeria",
    description: "Le contenu complet demande un abonnement. La bande-annonce reste libre.",
    status: "APPROVED",
    access: "SUBSCRIPTION",
  },
});

await prisma.title.upsert({
  where: { id: "title-single" },
  update: {},
  create: {
    id: "title-single",
    artistId: artist.id,
    name: "Lion Indomptable",
    genre: "Afropop",
    country: "Cameroon",
    status: "APPROVED",
    access: "PURCHASE",
    priceTierId: tier.id,
  },
});

await prisma.$disconnect();
