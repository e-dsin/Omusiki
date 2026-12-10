import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { delimiter, dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const app = process.argv[2];
if (app !== "web" && app !== "cms") {
  console.error("Choisissez la cible web ou cms.");
  process.exit(1);
}

const projectId = process.env.GCLOUD_PROJECT;
if (!projectId) {
  console.error("GCLOUD_PROJECT est requis pour vérifier le projet Firebase ciblé.");
  process.exit(1);
}

const appDir = resolve(root, "apps", app);
const requireFromApp = createRequire(resolve(appDir, "package.json"));
const { loadEnv } = await import(pathToFileURL(requireFromApp.resolve("vite")).href);
const env = loadEnv("production", appDir, "VITE_");
const required = ["VITE_API_URL", "VITE_FIREBASE_API_KEY", "VITE_FIREBASE_AUTH_DOMAIN", "VITE_FIREBASE_PROJECT_ID", "VITE_FIREBASE_APP_ID"];
const missing = required.filter((key) => !env[key]?.trim());
if (missing.length) {
  console.error(`Configuration manquante pour ${app} : ${missing.join(", ")}`);
  process.exit(1);
}
if (env.VITE_FIREBASE_PROJECT_ID !== projectId) {
  console.error(`La configuration Firebase de ${app} ne correspond pas au projet de déploiement.`);
  process.exit(1);
}
if (env.VITE_API_URL !== "https://api.omusiki.com") {
  console.error(`L'URL API de ${app} doit être https://api.omusiki.com.`);
  process.exit(1);
}

console.log(`Configuration de production vérifiée pour ${app}.`);
const envForBuild = { ...process.env, PATH: `${dirname(process.execPath)}${delimiter}${process.env.PATH ?? ""}` };
const build = spawnSync("npm", ["run", "build", "-w", `@omusiki/${app}`], { cwd: root, env: envForBuild, stdio: "inherit" });
if (build.error) {
  console.error("Impossible de lancer la compilation.");
  process.exit(1);
}
process.exit(build.status ?? 1);
