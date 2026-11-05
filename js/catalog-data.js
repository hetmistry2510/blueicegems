/* ===========================================
   Catalog: dynamic categories + rich products
   Adds `categoryId`, `status`, `clientVisible`, `description`,
   `featured`, `weight`, `hallmark`, `tags` to each product.
   =========================================== */

// --- Categories ---
DATA.catalogCategories = [
  { id: "cat_ring",     name: "Rings",     icon: "💍", color: "#b46b00", order: 1, description: "Engagement, cocktail, bands & solitaires" },
  { id: "cat_necklace", name: "Necklaces", icon: "📿", color: "#6d28d9", order: 2, description: "Riviera, polki, chokers, mangalsutras" },
  { id: "cat_earring",  name: "Earrings",  icon: "👂", color: "#117a4d", order: 3, description: "Studs, drops, chandeliers, jhumkas" },
  { id: "cat_pendant",  name: "Pendants",  icon: "📍", color: "#1a5fb4", order: 4, description: "Solitaire, gemstone, motif pendants" },
  { id: "cat_bracelet", name: "Bracelets", icon: "💎", color: "#0f766e", order: 5, description: "Tennis, bangles, charm, kada" },
];

function getCategory(id) { return DATA.catalogCategories.find(c => c.id === id); }
function getCategoryByName(name) {
  return DATA.catalogCategories.find(c => c.name === name || c.name === name + "s" || (c.name + "s").toLowerCase() === name.toLowerCase());
}

// --- Map existing products to categoryId + add rich fields ---
const _catMap = {
  "Ring":     "cat_ring",
  "Necklace": "cat_necklace",
  "Earring":  "cat_earring",
  "Pendant":  "cat_pendant",
  "Bracelet": "cat_bracelet",
};

DATA.catalog.forEach(p => {
  p.categoryId = p.categoryId || _catMap[p.category] || "cat_ring";
  p.description    = p.description    ?? "";
  p.weight         = p.weight         ?? "";
  p.hallmark       = p.hallmark       ?? "";
  p.tags           = p.tags           ?? [];
  p.featured       = p.featured       ?? false;
  p.image          = p.image          ?? "";
  p.inventory      = p.inventory      ?? 0;
  p.status         = p.status         ?? "active";        // active | draft | archived
  p.clientVisible  = p.clientVisible  ?? true;            // shared with clients
  const today = new Date().toISOString().slice(0, 10);
  p.createdAt      = p.createdAt      ?? today;
  p.updatedAt      = p.updatedAt      ?? today;
});

// Helpers
function productsByCategory(catId) {
  return DATA.catalog.filter(p => p.categoryId === catId);
}
function visibleClientProducts() {
  return DATA.catalog.filter(p => p.status === "active" && p.clientVisible !== false);
}
function clientTierDiscount() {
  // Apply the active client's tier discount when viewing as a client.
  const role = (typeof AppState !== "undefined" && AppState.role);
  if (role === "client") {
    const cl = (typeof Session !== "undefined" && Session.client()) || null;
    if (!cl) {
      if (typeof window !== "undefined" && window.__AURUM_LIVE__) return 0;
      const demo = (typeof clientById === "function" && clientById("c1")) || (DATA.clients || [])[0];
      const demoTier = (DATA.pricingTiers || []).find(t => t.name === demo?.tier || t.id === demo?.tier);
      return demoTier?.discount || 0;
    }
    const tier = (DATA.pricingTiers || []).find(t => t.name === cl.tier || t.id === cl.tier);
    return tier?.discount || 0;
  }
  return 0;
}
function productPriceForClient(p) {
  const d = clientTierDiscount();
  return Math.round(p.basePrice * (1 - d / 100));
}
