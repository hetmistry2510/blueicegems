// Shop tags. The printed code opens the piece or the order inside Aurum.
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

export function newTagCode() {
  return `AUR-${randomBytes(5).toString("hex").toUpperCase()}`;
}

export async function tagSvg(text) {
  const QRCode = require("qrcode");
  return QRCode.toString(String(text), { type: "svg", margin: 1, width: 280, errorCorrectionLevel: "M" });
}
