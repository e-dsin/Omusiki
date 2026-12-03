import "dotenv/config";
import { firebaseAdminAuth } from "./auth.js";

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) {
    console.error("Usage: npm run set-admin -w @omusiki/api -- you@example.com");
    process.exit(1);
  }
  const auth = firebaseAdminAuth();
  if (!auth) {
    console.error("Firebase Admin is not configured in apps/api/.env.");
    process.exit(1);
  }
  const user = await auth.getUserByEmail(email);
  await auth.setCustomUserClaims(user.uid, { role: "ADMIN" });
  console.log(`ADMIN claim set for ${email}. Sign out of the backoffice and sign in again.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
