// Copy static UI into public/ for Vercel outputDirectory.
import { cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "public");

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(path.join(root, "index.html"), path.join(out, "index.html"));
for (const dir of ["css", "js", "images"]) {
  await cp(path.join(root, dir), path.join(out, dir), { recursive: true });
}
console.log("Prepared public/ for Vercel");
