// Client invoice PDF. Built-in Helvetica, no native dependencies.
// Layout follows a jewelry wholesale invoice: letterhead, bill-to,
// one row per product (item, description, qty, rate, amount), shipping,
// balance due, then bank details and terms.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const LETTERHEAD = {
  address: "48 STREET, 48 WEST 600 SUITE New York 10036|U.S.A",
  phone: "646 284 1191",
  email: "gatewayofdiamonds@gmail.com",
  bankName: "Bank of America",
  accountName: "GATEWAY OF DIAMONDS LLC",
  accountNumber: "483115310451",
  zelle: "gatewayofdiamonds@gmail.com",
  achRouting: "021000322",
  wireRouting: "026009593",
  terms: "All sales are final (no returns/exchanges except for manufacturing defects). Goods are conflict-free regarding Russia (EU 833/2014 compliant), explicitly disclosed as laboratory-grown diamonds, and remain property of Gateway of Diamonds LLC until paid in full. Late payments incur a 2.5% monthly interest charge.",
};

function filled(value, fallback) {
  const text = String(value ?? "").trim();
  return text || fallback;
}

function esc(value) {
  return String(value ?? "")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function round2(n) {
  const v = Number(n);
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0;
}

export function usd(n) {
  const v = round2(n);
  const sign = v < 0 ? "-" : "";
  return sign + "$" + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function plainAmount(n) {
  return Math.abs(round2(n)).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function qtyText(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "0.00";
  const rounded = Math.round(v * 1000) / 1000;
  if (Math.abs(rounded - Math.round(rounded)) < 1e-9) return rounded.toFixed(2);
  return String(rounded);
}

function textWidth(str, size) {
  let w = 0;
  for (const ch of String(str)) {
    if (ch === " " || ch === ".") w += size * 0.28;
    else if (ch === ",") w += size * 0.28;
    else if (ch >= "0" && ch <= "9") w += size * 0.56;
    else if (ch === "$") w += size * 0.56;
    else w += size * 0.5;
  }
  return w;
}

function prettyDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  if (!m) return String(iso || "");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${m[3]} ${months[Number(m[2]) - 1] || ""} ${m[1]}`.trim();
}

function addressLines(address) {
  return String(address || "")
    .split(/\s*\|\s*|\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function wrap(str, max) {
  const words = String(str || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const word of words) {
    const next = cur ? `${cur} ${word}` : word;
    if (next.length > max) {
      if (cur) lines.push(cur);
      cur = word;
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function jpegSize(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 32 || buf.length > 2_500_000) return null;
  if (buf[0] !== 0xFF || buf[1] !== 0xD8) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xFF) { i++; continue; }
    while (i < buf.length && buf[i] === 0xFF) i++;
    if (i >= buf.length) return null;
    const marker = buf[i++];
    if (marker === 0xD9 || marker === 0xDA) return null;
    if (marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) continue;
    if (i + 1 >= buf.length) return null;
    const len = buf.readUInt16BE(i);
    if (len < 2 || i + len > buf.length) return null;
    if (marker === 0xC0 || marker === 0xC1 || marker === 0xC2) {
      const height = buf.readUInt16BE(i + 3);
      const width = buf.readUInt16BE(i + 5);
      const components = buf[i + 7];
      if (components !== 3 || !width || !height) return null;
      return { w: width, h: height };
    }
    i += len;
  }
  return null;
}

function splitItem(description) {
  const parts = String(description || "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  return { item: parts[0] || "Item", detail: parts.slice(1).join(" ") };
}

let logoJpeg = null;
try {
  logoJpeg = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../images/god-logo-print.jpg"));
} catch {
  logoJpeg = null;
}

function invoiceLines(inv) {
  const units = (inv.metadata && Array.isArray(inv.metadata.units)) ? inv.metadata.units : [];
  const photos = Array.isArray(inv.lineImageBuffers) ? inv.lineImageBuffers : [];
  const items = (inv.items && inv.items.length)
    ? inv.items
    : [{ description: inv.notes || "Jewelry order", quantity: 1, unit_price: inv.subtotal || inv.amount, total: inv.subtotal || inv.amount }];
  return items.map((it, i) => {
    const parsed = splitItem(it.description);
    const quantity = Number(it.quantity ?? 1);
    const rate = Number(it.unit_price ?? 0);
    const total = Number.isFinite(Number(it.total)) ? Number(it.total) : round2(quantity * rate);
    const info = jpegSize(photos[i]);
    return {
      item: parsed.item,
      detail: parsed.detail,
      quantity,
      unit: units[i] || "pcs",
      rate,
      total,
      image: info ? { jpeg: photos[i], w: info.w, h: info.h } : null,
    };
  });
}

/**
 * @param {object} inv invoice with items[], client, bill_to, metadata
 * @param {object} [company]
 * @returns {Buffer}
 */
function billName(value) {
  const text = String(value || "").trim();
  if (!text || /^aurum(\s+erp)?$/i.test(text)) return "Gateway of Diamonds";
  return text;
}

export function renderInvoicePdf(inv, company = {}) {
  const name = billName(company.name);
  const legalName = /^gateway of diamonds$/i.test(name) ? "GATEWAY OF DIAMONDS LLC" : name.toUpperCase();
  if (/^aurum(\s+erp)?$/i.test(String(company.accountName || "").trim())) {
    company = { ...company, accountName: "" };
  }
  const addr = addressLines(filled(company.address, LETTERHEAD.address));
  const phone = filled(company.phone, LETTERHEAD.phone);
  const email = filled(company.email, LETTERHEAD.email);
  const bankName = filled(company.bankName, LETTERHEAD.bankName);
  const accountName = filled(company.accountName, LETTERHEAD.accountName);
  const accountNumber = filled(company.accountNumber, LETTERHEAD.accountNumber);
  const zelle = filled(company.zelle, LETTERHEAD.zelle);
  const achRouting = filled(company.achRouting, LETTERHEAD.achRouting);
  const wireRouting = filled(company.wireRouting, LETTERHEAD.wireRouting);
  const bill = inv.bill_to || {};
  const client = inv.client || {};
  const meta = inv.metadata || {};
  const clientBillName = bill.name || client.name || "";
  const billRest = [
    bill.contact || client.contact || "",
    ...addressLines(bill.line || client.address_line || client.metadata?.address_line || ""),
    [bill.city || client.city, bill.state || inv.ship_state, bill.postal || inv.ship_postal].filter(Boolean).join(", "),
    bill.phone || client.phone || "",
    bill.email || client.email || "",
  ].filter(Boolean);

  const lines = invoiceLines(inv);
  const lineSum = round2(lines.reduce((s, it) => s + it.total, 0));
  const storedSubtotal = Number(inv.subtotal) > 0 ? round2(inv.subtotal) : null;
  const explicitDiscount = round2(inv.discount || 0);
  const discount = explicitDiscount > 0.009
    ? explicitDiscount
    : (storedSubtotal != null ? round2(Math.max(0, lineSum - storedSubtotal)) : 0);
  const subtotal = storedSubtotal != null ? storedSubtotal : round2(Math.max(0, lineSum - discount));
  const shipping = round2(meta.shipping ?? inv.shipping ?? 0);
  const stateTax = round2(inv.state_tax || 0);
  const localTax = round2(inv.local_tax || 0);
  const total = round2(inv.amount != null ? inv.amount : subtotal + shipping + stateTax + localTax);
  const paid = round2(inv.paid || 0);
  const balance = Math.max(0, round2(total - paid));
  const terms = meta.terms || inv.terms || "Due on Receipt";
  const po = meta.po_number || inv.po_number || "";
  const notes = inv.notes || "";
  const termsText = filled(company.terms, LETTERHEAD.terms);
  const logoInfo = jpegSize(logoJpeg);

  const pages = [];
  let cmds = [];
  let pageImages = [];
  let y = 750;

  const text = (size, x, yy, str, font = "F1", color = "0 0 0") => {
    cmds.push(`BT /${font} ${size} Tf ${color} rg ${x} ${yy} Td (${esc(str)}) Tj ET`);
  };
  const textRight = (size, right, yy, str, font = "F1", color = "0 0 0") => {
    text(size, right - textWidth(str, size), yy, str, font, color);
  };
  const rule = (x1, x2, yy) => {
    cmds.push(`0.75 0.78 0.82 RG 0.6 w ${x1} ${yy} m ${x2} ${yy} l S`);
  };
  const finishPage = () => {
    pages.push({ stream: cmds.join("\n"), images: pageImages });
    pageImages = [];
    cmds = [];
    y = 750;
  };
  const need = (h) => {
    if (y - h < 48) finishPage();
  };

  const drawLetterhead = () => {
    const top = y;
    let leftY = top;
    if (logoInfo) {
      const drawW = 156;
      const drawH = drawW * (logoInfo.h / logoInfo.w);
      const bottom = top - drawH + 10;
      pageImages.push({ name: "Logo", jpeg: logoJpeg, w: logoInfo.w, h: logoInfo.h });
      cmds.push(`q ${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} 48 ${bottom.toFixed(2)} cm /Logo Do Q`);
      leftY = bottom - 14;
      text(9, 62, leftY, "Gateway of Diamonds", "F1", "0.09 0.36 0.34");
      leftY -= 20;
    }
    text(11, 48, leftY, legalName, "F2");
    for (const line of addr) {
      leftY -= 12;
      text(8, 48, leftY, line);
    }
    if (phone) { leftY -= 12; text(8, 48, leftY, phone); }
    if (email) { leftY -= 12; text(8, 48, leftY, email); }
    text(20, 400, top, "Invoice", "F2");
    text(10, 400, top - 18, `# ${inv.invoice_number || ""}`);
    text(8, 400, top - 40, "Balance Due");
    text(14, 400, top - 58, usd(balance), "F2");
    y = Math.min(leftY, top - 58) - 26;
  };

  const drawBillTo = () => {
    const top = y;
    text(8, 48, y, "Bill To");
    y -= 14;
    text(11, 48, y, clientBillName, "F2");
    for (const line of billRest) {
      y -= 12;
      text(9, 48, y, line);
    }
    const facts = [
      ["Invoice Date", prettyDate(inv.issue_date)],
      ["Terms", terms],
      ["Due Date", prettyDate(inv.due_date)],
      ["P.O.#", po || "-"],
    ];
    let fy = top;
    for (const [label, value] of facts) {
      text(9, 340, fy, `${label} :`);
      text(9, 430, fy, value, "F2");
      fy -= 14;
    }
    y = Math.min(y, fy) - 16;
  };

  const drawTableHead = () => {
    cmds.push(`0.23 0.23 0.23 rg 48 ${y - 4} 516 16 re f`);
    text(8, 54, y, "#", "F2", "1 1 1");
    text(8, 78, y, "Item & Description", "F2", "1 1 1");
    textRight(8, 400, y, "Qty", "F2", "1 1 1");
    textRight(8, 470, y, "Rate", "F2", "1 1 1");
    textRight(8, 556, y, "Amount", "F2", "1 1 1");
    y -= 20;
  };

  drawLetterhead();
  drawBillTo();
  drawTableHead();

  lines.forEach((it, index) => {
    const hasImg = !!(it.image && it.image.jpeg);
    const block = (hasImg ? 56 : 28) + (it.detail ? 12 : 0);
    if (y - block < 120) {
      finishPage();
      text(9, 48, y, `${name}  ·  Invoice ${inv.invoice_number || ""}`);
      y -= 18;
      drawTableHead();
    }
    const textX = hasImg ? 126 : 78;
    if (hasImg) {
      const imgName = `Im${pageImages.filter((img) => img.name.startsWith("Im")).length}`;
      pageImages.push({ name: imgName, jpeg: it.image.jpeg, w: it.image.w, h: it.image.h });
      const draw = 46;
      const bottom = y - draw + 10;
      cmds.push(`q ${draw} 0 0 ${draw} 74 ${bottom.toFixed(2)} cm /${imgName} Do Q`);
    }
    text(9, 54, y, String(index + 1));
    text(9, textX, y, it.item.slice(0, hasImg ? 36 : 42), "F2");
    textRight(9, 400, y, qtyText(it.quantity));
    textRight(9, 470, y, plainAmount(it.rate));
    textRight(9, 556, y, plainAmount(it.total));
    y -= 12;
    text(8, 390, y, it.unit);
    if (it.detail) {
      text(8, textX, y, it.detail.slice(0, hasImg ? 40 : 64));
    }
    y -= hasImg ? 40 : 16;
  });

  y -= 6;
  rule(330, 564, y);
  y -= 16;
  const totalRow = (label, value, bold = false, shaded = false) => {
    need(16);
    if (shaded) cmds.push(`0.93 0.93 0.93 rg 330 ${y - 4} 234 16 re f`);
    text(bold ? 11 : 9, 340, y, label, bold ? "F2" : "F1");
    textRight(bold ? 11 : 9, 556, y, value, bold ? "F2" : "F1");
    y -= 15;
  };
  if (discount > 0.009) totalRow("Discount", "-" + plainAmount(discount));
  totalRow("Sub Total", plainAmount(subtotal));
  totalRow("Shipping charge", plainAmount(shipping));
  if (stateTax) totalRow("State sales tax", plainAmount(stateTax));
  if (localTax) totalRow("Local sales tax", plainAmount(localTax));
  totalRow("Total", usd(total), true);
  totalRow("Balance Due", usd(balance), true, true);

  if (notes) {
    y -= 8;
    need(28);
    text(8, 48, y, "Notes", "F2");
    y -= 12;
    for (const line of wrap(notes, 90).slice(0, 6)) {
      need(12);
      text(8, 48, y, line);
      y -= 11;
    }
  }

  if (y < 230) finishPage();
  else y -= 18;

  const bankBits = [
    bankName ? bankName.toUpperCase() : "",
    accountName ? `ACCOUNT NAME : ${accountName}` : "",
    zelle ? `ZELLE : ${zelle}` : "",
    accountNumber ? `ACCOUNT NUMBER : ${accountNumber}` : "",
    achRouting ? `For electronic transfers, payments, direct deposits, and ordering checks: ${achRouting}` : "",
    wireRouting ? `For U.S. wire transfers: ${wireRouting}` : "",
  ].filter(Boolean);

  if (bankBits.length) {
    need(20 + bankBits.length * 12);
    for (const line of bankBits) {
      text(9, 48, y, line, line === bankBits[0] ? "F2" : "F1");
      y -= 13;
    }
    y -= 8;
  }

  need(36);
  text(10, 48, y, "Terms & Conditions", "F2");
  y -= 14;
  for (const line of wrap(termsText, 95)) {
    need(12);
    text(8, 48, y, line);
    y -= 11;
  }

  finishPage();
  return buildPdf(pages);
}

function buildPdf(pageStreams) {
  const pages = pageStreams.map((p) => (typeof p === "string" ? { stream: p, images: [] } : p));
  const objects = [];
  const add = (body) => { objects.push(body); return objects.length; };
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add("<< /Type /Pages /Kids [] /Count 0 >>");
  const font1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const font2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");
  const pageIds = [];
  for (const page of pages) {
    const streamBuf = Buffer.from(page.stream || "", "latin1");
    const contentId = add(Buffer.concat([
      Buffer.from(`<< /Length ${streamBuf.length} >>\nstream\n`, "latin1"),
      streamBuf,
      Buffer.from("\nendstream", "latin1"),
    ]));
    const images = page.images || [];
    const imageIds = images.map((img) => add(Buffer.concat([
      Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${img.w} /Height ${img.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.jpeg.length} >>\nstream\n`, "latin1"),
      img.jpeg,
      Buffer.from("\nendstream", "latin1"),
    ])));
    const xobj = images.map((img, i) => `/${img.name} ${imageIds[i]} 0 R`).join(" ");
    const resources = xobj
      ? `<< /Font << /F1 ${font1} 0 R /F2 ${font2} 0 R >> /XObject << ${xobj} >> >>`
      : `<< /Font << /F1 ${font1} 0 R /F2 ${font2} 0 R >> >>`;
    const pageId = add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contentId} 0 R /Resources ${resources} >>`);
    pageIds.push(pageId);
  }
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  const chunks = [Buffer.from("%PDF-1.4\n", "latin1")];
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(chunks.reduce((n, c) => n + c.length, 0));
    const body = Buffer.isBuffer(objects[i]) ? objects[i] : Buffer.from(String(objects[i]), "latin1");
    chunks.push(Buffer.from(`${i + 1} 0 obj\n`, "latin1"), body, Buffer.from("\nendobj\n", "latin1"));
  }
  const xref = chunks.reduce((n, c) => n + c.length, 0);
  let trailer = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    trailer += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  trailer += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  chunks.push(Buffer.from(trailer, "latin1"));
  return Buffer.concat(chunks);
}
