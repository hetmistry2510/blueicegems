// Sales tax from the built-in state and local table. No TaxJar or Avalara.
import { quoteBuiltin } from "./tax-builtin.js";

export { quoteBuiltin };

export async function quoteTax(input) {
  return quoteBuiltin({
    toState: input.toState,
    toZip: input.toZip,
    toCity: input.toCity,
    amount: Number(input.amount) || 0,
    shipping: Number(input.shipping) || 0,
  });
}
