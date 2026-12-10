import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export function targetsForPaths(paths) {
  const targets = { backend: false, web: false, cms: false };
  for (const path of paths) {
    const shared = path === "package.json" || path === "package-lock.json" || path.startsWith("packages/types/") || path === ".github/workflows/deploy-dev.yml" || path === "scripts/detect-deploy-targets.mjs";
    const firebase = path === "firebase.json" || path === ".firebaserc" || path === "scripts/firebase-predeploy.mjs";
    if (shared) targets.backend = targets.web = targets.cms = true;
    if (firebase) targets.web = targets.cms = true;
    if (path.startsWith("apps/api/") || path.startsWith("apps/functions/") || path.startsWith("packages/db/") || path.startsWith("deploy/vps/")) targets.backend = true;
    if (path.startsWith("apps/web/")) targets.web = true;
    if (path.startsWith("apps/cms/")) targets.cms = true;
  }
  return targets;
}

function main() {
  const { GITHUB_EVENT_NAME: event, DEPLOY_BASE_SHA: before, GITHUB_SHA: after, GITHUB_OUTPUT: output } = process.env;
  if (!output) throw new Error("GITHUB_OUTPUT est requis.");
  let targets;
  if (event === "workflow_dispatch" || !before || /^0+$/.test(before)) {
    targets = { backend: true, web: true, cms: true };
  } else {
    if (!/^[a-f0-9]{40}$/.test(before) || !after || !/^[a-f0-9]{40}$/.test(after)) throw new Error("Révisions Git invalides.");
    try {
      const paths = execFileSync("git", ["diff", "--no-renames", "--name-only", "-z", before, after], { encoding: "utf8" }).split("\0").filter(Boolean);
      targets = targetsForPaths(paths);
    } catch {
      // A force-push can make the last successful commit unavailable. Never miss a deploy.
      console.warn("Dernière version déployée indisponible : tous les composants seront vérifiés.");
      targets = { backend: true, web: true, cms: true };
    }
  }
  appendFileSync(output, Object.entries(targets).map(([key, value]) => `${key}=${value}\n`).join(""));
  console.log(`Composants sélectionnés : ${Object.entries(targets).filter(([, value]) => value).map(([key]) => key).join(", ") || "aucun"}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
