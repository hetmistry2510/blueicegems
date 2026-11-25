// Capacitor writes Package.swift with Windows slashes. Xcode on a Mac needs /.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../ios/App/CapApp-SPM/Package.swift");
const text = await readFile(file, "utf8");
const fixed = text.replace(/path: "([^"]*)"/g, (_, pluginPath) => `path: "${pluginPath.replaceAll("\\", "/")}"`);
if (fixed !== text) {
  await writeFile(file, fixed);
  console.log("Normalized iOS package paths for Xcode");
}
