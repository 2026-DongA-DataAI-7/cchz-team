import { cp, rm, mkdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
function check(d) {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const f = join(d, e.name);
    if (e.isDirectory()) check(f);
    else if (f.endsWith(".js")) {
      const r = spawnSync(process.execPath, ["--check", f], {
        stdio: "inherit",
      });
      if (r.status !== 0) process.exit(1);
    }
  }
}
check("apps/api/src");
check("apps/web/src");
check("apps/admin");
check("apps/partner");
check("shared");
await rm("dist", { recursive: true, force: true });
await mkdir("dist", { recursive: true });
await cp("apps/web/index.html", "dist/index.html");
await cp("apps/web/src", "dist/src", { recursive: true });
await cp("apps/web/public", "dist", { recursive: true });
console.log(
  "Build complete: dist/ (offline React source modules, syntax checked)",
);
