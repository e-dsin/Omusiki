import { test } from "node:test";
import { deepStrictEqual } from "node:assert";
import { targetsForPaths } from "./detect-deploy-targets.mjs";

test("sélectionne les clients séparément", () => {
  deepStrictEqual(targetsForPaths(["apps/web/src/App.tsx"]), { backend: false, web: true, cms: false });
  deepStrictEqual(targetsForPaths(["apps/cms/src/App.tsx"]), { backend: false, web: false, cms: true });
});
test("sélectionne le backend et les changements partagés", () => {
  deepStrictEqual(targetsForPaths(["packages/db/prisma/schema.prisma"]), { backend: true, web: false, cms: false });
  deepStrictEqual(targetsForPaths(["packages/types/src/index.ts"]), { backend: true, web: true, cms: true });
  deepStrictEqual(targetsForPaths(["package-lock.json"]), { backend: true, web: true, cms: true });
  deepStrictEqual(targetsForPaths(["firebase.json"]), { backend: false, web: true, cms: true });
});
test("combine les changements et ignore la documentation et le mobile", () => {
  deepStrictEqual(targetsForPaths(["apps/api/src/index.ts", "apps/cms/src/App.tsx"]), { backend: true, web: false, cms: true });
  deepStrictEqual(targetsForPaths(["README.md", "apps/mobile/App.tsx"]), { backend: false, web: false, cms: false });
});
