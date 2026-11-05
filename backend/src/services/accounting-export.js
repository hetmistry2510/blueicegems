// QuickBooks IIF and Xero invoice CSV. These are the files the export
// buttons download. Live sync uses the same rows when API credentials exist.

function cell(value) {
  const s = String(value ?? "");
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toQuickBooksIif(invoices) {
  const lines = [
    "!TRNS\tTRNSTYPE\tDATE\tACCNT\tNAME\tAMOUNT\tDOCNUM",
    "!SPL\tTRNSTYPE\tDATE\tACCNT\tNAME\tAMOUNT\tDOCNUM",
    "!ENDTRNS",
  ];
  for (const inv of invoices) {
    const name = inv.client?.name || inv.client_name || "Customer";
    const date = inv.issue_date || "";
    const doc = inv.invoice_number || "";
    const total = Number(inv.amount) || 0;
    const stateTax = Number(inv.state_tax) || 0;
    const localTax = Number(inv.local_tax) || 0;
    const tax = stateTax + localTax || Number(inv.tax_amount) || 0;
    const sales = Math.round((total - tax) * 100) / 100;
    lines.push(["TRNS", "INVOICE", date, "Accounts Receivable", name, total.toFixed(2), doc].join("\t"));
    lines.push(["SPL", "INVOICE", date, "Sales", name, (-sales).toFixed(2), doc].join("\t"));
    if (tax) lines.push(["SPL", "INVOICE", date, "Sales Tax Payable", name, (-tax).toFixed(2), doc].join("\t"));
    lines.push("ENDTRNS");
  }
  return lines.join("\n") + "\n";
}

export function toXeroCsv(invoices) {
  const header = [
    "*ContactName", "EmailAddress", "PORegion", "POPostalCode",
    "*InvoiceNumber", "*InvoiceDate", "*DueDate", "Description",
    "*Quantity", "*UnitAmount", "TaxAmount", "*Total", "Currency",
  ];
  const rows = [header.join(",")];
  for (const inv of invoices) {
    const items = inv.items?.length ? inv.items.map((it) => ({ ...it })) : [{
      description: "Jewelry invoice",
      quantity: 1,
      unit_price: Number(inv.subtotal || inv.amount) || 0,
      total: Number(inv.subtotal || inv.amount) || 0,
    }];
    const discount = Number(inv.discount) || 0;
    if (discount > 0.009) {
      items.push({ description: "Discount", quantity: 1, unit_price: -discount, total: -discount });
    }
    items.forEach((it, idx) => {
      const tax = idx === 0 ? (Number(inv.state_tax) || 0) + (Number(inv.local_tax) || 0) : 0;
      rows.push([
        inv.client?.name || inv.client_name || "",
        inv.client?.email || "",
        inv.ship_state || "",
        inv.ship_postal || "",
        inv.invoice_number || "",
        inv.issue_date || "",
        inv.due_date || "",
        it.description || "",
        it.quantity ?? 1,
        Number(it.unit_price || 0).toFixed(2),
        tax.toFixed(2),
        idx === 0 ? Number(inv.amount || 0).toFixed(2) : "",
        inv.currency || "USD",
      ].map(cell).join(","));
    });
  }
  return rows.join("\n") + "\n";
}
