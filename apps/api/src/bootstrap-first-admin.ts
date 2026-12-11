import "dotenv/config";
import { randomBytes } from "node:crypto";
import { prisma } from "@omusiki/db";
import type { UserRecord } from "firebase-admin/auth";
import { firebaseAdminAuth } from "./auth.js";

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  const expectedProject = process.argv[3]?.trim();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !expectedProject) {
    throw new Error("Usage : npm run bootstrap-first-admin -w @omusiki/api -- EMAIL FIREBASE_PROJECT_ID");
  }
  if (process.env.FIREBASE_PROJECT_ID !== expectedProject) {
    throw new Error("Le projet Firebase configuré ne correspond pas au projet demandé.");
  }
  const auth = firebaseAdminAuth();
  if (!auth) throw new Error("Firebase Admin n'est pas configuré.");

  const existingAdmin = await prisma.user.findFirst({ where: { role: "ADMIN" } });
  if (existingAdmin && existingAdmin.email.toLowerCase() !== email) {
    throw new Error("Un autre administrateur existe déjà ; initialisation refusée.");
  }
  let firebaseUser: UserRecord | undefined;
  try {
    firebaseUser = await auth.getUserByEmail(email);
  } catch (error) {
    if ((error as { code?: string }).code !== "auth/user-not-found") throw error;
  }
  if (!firebaseUser) {
    // A random, undisclosed password lets the owner choose one through password reset.
    // Keep the new account disabled until its claim and database record are ready.
    firebaseUser = await auth.createUser({ email, password: randomBytes(32).toString("base64url"), disabled: true });
  } else if (!firebaseUser.disabled && firebaseUser.customClaims?.role !== "ADMIN") {
    throw new Error("Un compte Firebase actif existe déjà sans le rôle ADMIN ; initialisation refusée.");
  }

  await auth.setCustomUserClaims(firebaseUser.uid, { ...firebaseUser.customClaims, role: "ADMIN" });
  const uid = firebaseUser.uid;
  await prisma.$transaction(async (tx) => {
    const admin = await tx.user.findFirst({ where: { role: "ADMIN" } });
    if (admin && (admin.email.toLowerCase() !== email || admin.providerUserId !== uid)) {
      throw new Error("Un autre administrateur existe déjà ; initialisation refusée.");
    }
    const byEmail = await tx.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
    const byUid = await tx.user.findUnique({ where: { providerUserId: uid } });
    if ((byEmail && byEmail.providerUserId !== uid) || (byUid && byUid.email.toLowerCase() !== email)) {
      throw new Error("Le compte de la base ne correspond pas au compte Firebase.");
    }
    await tx.user.upsert({
      where: { providerUserId: uid },
      update: { role: "ADMIN" },
      create: { providerUserId: uid, email, name: firebaseUser.displayName || email, role: "ADMIN" },
    });
  }, { isolationLevel: "Serializable" });
  if (firebaseUser.disabled) await auth.updateUser(uid, { disabled: false });
  console.log(`Premier administrateur initialisé pour ${email}.`);
  console.log("Le propriétaire peut définir son mot de passe avec « Mot de passe oublié » dans le CMS.");
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Échec de l'initialisation");
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
