// Copy the static UI into www/ for Capacitor. Never copy the API, secrets, or dependencies.
import { cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const www = path.join(root, "www");

await rm(www, { recursive: true, force: true });
await mkdir(www, { recursive: true });
await cp(path.join(root, "index.html"), path.join(www, "index.html"));
for (const dir of ["css", "js", "images"]) {
  await cp(path.join(root, dir), path.join(www, dir), { recursive: true });
}
console.log("Copied static UI to www/");
