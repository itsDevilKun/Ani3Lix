import { execSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, cpSync, readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dir, "..");
const BACKEND_DIR = join(ROOT, "backend");
const API_REPO = "https://github.com/itsDevilKun/Anivexa-API.git";
const TMP_CLONE = join(tmpdir(), `anivexa-api-sync-${Date.now()}`);

try {
  console.log("Syncing latest Anivexa-API from GitHub...");
  execSync(`git clone --depth 1 ${API_REPO} "${TMP_CLONE}"`, { stdio: "inherit" });

  mkdirSync(BACKEND_DIR, { recursive: true });
  for (const item of ["core", "providers", "extractors", "index.js"]) {
    const dest = join(BACKEND_DIR, item);
    if (existsSync(dest)) rmSync(dest, { recursive: true, force: true });
    cpSync(join(TMP_CLONE, item), dest, { recursive: true });
  }

  // Install any brand-new dependencies added upstream in Anivexa-API
  const apiPkg = JSON.parse(readFileSync(join(TMP_CLONE, "package.json"), "utf8"));
  const webPkgPath = join(ROOT, "package.json");
  const webPkg = JSON.parse(readFileSync(webPkgPath, "utf8"));
  const missing = [];
  for (const [dep, ver] of Object.entries(apiPkg.dependencies || {})) {
    if (!webPkg.dependencies?.[dep]) {
      webPkg.dependencies[dep] = ver;
      missing.push(`${dep}@${ver}`);
    }
  }
  if (missing.length > 0) {
    writeFileSync(webPkgPath, JSON.stringify(webPkg, null, 2) + "\n");
    console.log("Installing new Anivexa-API dependencies:", missing.join(", "));
    execSync("pnpm install --no-frozen-lockfile --ignore-scripts", { cwd: ROOT, stdio: "inherit" });
  }

  console.log("Anivexa-API synced successfully.");
} catch (err) {
  console.warn("Warning: Could not sync Anivexa-API, using bundled backend/:", err.message);
} finally {
  if (existsSync(TMP_CLONE)) {
    rmSync(TMP_CLONE, { recursive: true, force: true });
  }
}
