// State and local rates used on invoices.
// ZIP overrides (first 3 digits) replace the state's default local rate.

import { round2 } from "./ledger.js";

export const STATE_RATES = {
  AL: { state: 0.04, local: 0.0524 },
  AK: { state: 0, local: 0.0182 },
  AZ: { state: 0.056, local: 0.028 },
  AR: { state: 0.065, local: 0.0297 },
  CA: { state: 0.06, local: 0.0285 },
  CO: { state: 0.029, local: 0.0477 },
  CT: { state: 0.0635, local: 0 },
  DE: { state: 0, local: 0 },
  DC: { state: 0.06, local: 0 },
  FL: { state: 0.06, local: 0.0102 },
  GA: { state: 0.04, local: 0.0337 },
  HI: { state: 0.04, local: 0.0044 },
  ID: { state: 0.06, local: 0.0003 },
  IL: { state: 0.0625, local: 0.0265 },
  IN: { state: 0.07, local: 0 },
  IA: { state: 0.06, local: 0.0094 },
  KS: { state: 0.065, local: 0.0217 },
  KY: { state: 0.06, local: 0 },
  LA: { state: 0.0445, local: 0.0507 },
  ME: { state: 0.055, local: 0 },
  MD: { state: 0.06, local: 0 },
  MA: { state: 0.0625, local: 0 },
  MI: { state: 0.06, local: 0 },
  MN: { state: 0.06875, local: 0.0117 },
  MS: { state: 0.07, local: 0.0007 },
  MO: { state: 0.04225, local: 0.0403 },
  MT: { state: 0, local: 0 },
  NE: { state: 0.055, local: 0.0144 },
  NV: { state: 0.0685, local: 0.0136 },
  NH: { state: 0, local: 0 },
  NJ: { state: 0.06625, local: 0 },
  NM: { state: 0.04875, local: 0.0267 },
  NY: { state: 0.04, local: 0.0449 },
  NC: { state: 0.0475, local: 0.0222 },
  ND: { state: 0.05, local: 0.0186 },
  OH: { state: 0.0575, local: 0.0148 },
  OK: { state: 0.045, local: 0.0445 },
  OR: { state: 0, local: 0 },
  PA: { state: 0.06, local: 0.0034 },
  RI: { state: 0.07, local: 0 },
  SC: { state: 0.06, local: 0.0149 },
  SD: { state: 0.045, local: 0.019 },
  TN: { state: 0.07, local: 0.0247 },
  TX: { state: 0.0625, local: 0.0194 },
  UT: { state: 0.061, local: 0.0109 },
  VT: { state: 0.06, local: 0.0018 },
  VA: { state: 0.053, local: 0.0045 },
  WA: { state: 0.065, local: 0.027 },
  WV: { state: 0.06, local: 0.0048 },
  WI: { state: 0.05, local: 0.0067 },
  WY: { state: 0.04, local: 0.0136 },
};

// Local rate by ZIP prefix for markets where the local slice differs
// from the statewide typical local rate.
export const ZIP_LOCAL = {
  "100": 0.045, "101": 0.045, "102": 0.045, "112": 0.045,
  "900": 0.0325, "901": 0.0325, "902": 0.0325, "941": 0.0275,
  "606": 0.045, "752": 0.02, "770": 0.02, "331": 0.01,
  "981": 0.037, "191": 0.02, "850": 0.028, "303": 0.039,
  "802": 0.05, "891": 0.038, "021": 0,
};

export function quoteBuiltin({ toState, toZip, amount, shipping = 0 }) {
  const state = String(toState || "").trim().toUpperCase();
  const rates = STATE_RATES[state];
  const taxable = Math.max(0, Number(amount || 0) + Number(shipping || 0));
  if (!rates) {
    return { stateTax: 0, localTax: 0, tax: 0, rate: 0, jurisdiction: null, source: "none", taxable: round2(taxable) };
  }
  const prefix = String(toZip || "").replace(/\D/g, "").slice(0, 3);
  const localRate = prefix && Object.prototype.hasOwnProperty.call(ZIP_LOCAL, prefix)
    ? ZIP_LOCAL[prefix]
    : rates.local;
  const stateTax = round2(taxable * rates.state);
  const localTax = round2(taxable * localRate);
  return {
    taxable: round2(taxable),
    stateTax,
    localTax,
    tax: round2(stateTax + localTax),
    rate: round2((rates.state + localRate) * 100000) / 100000,
    jurisdiction: prefix && Object.prototype.hasOwnProperty.call(ZIP_LOCAL, prefix) ? `${state} ${prefix}` : state,
    source: "builtin",
  };
}
