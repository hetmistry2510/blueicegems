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

const _seedDetails = {
  p1:  { description: "A timeless solitaire halo ring - the perfect engagement piece. Center stone surrounded by a halo of brilliant-cut accent diamonds. Hand-finished prongs.", weight: "3.8g", hallmark: "BIS 916 / IGI Cert", tags: ["bridal","engagement","solitaire"], featured: true, inventory: 8 },
  p2:  { description: "Eternity band with lab-grown diamonds set channel-style around the band. Modern, minimal, and brilliant.", weight: "4.2g", hallmark: "BIS 14k", tags: ["band","eternity"], featured: false, inventory: 12 },
  p3:  { description: "Riviera necklace - a continuous line of graduated round-brilliant diamonds. Statement piece for special occasions.", weight: "18.6g", hallmark: "BIS 18k / IGI", tags: ["bridal","statement"], featured: true, inventory: 3 },
  p4:  { description: "Heritage polki choker set with matching earrings. Uncut diamonds in 22k gold setting, pearl drop details.", weight: "42g (set)", hallmark: "BIS 22k", tags: ["bridal","polki","traditional"], featured: true, inventory: 2 },
  p5:  { description: "Chandelier earrings with rose-cut rubies and pavé diamond accents. Movement and brilliance with every turn.", weight: "8.4g (pair)", hallmark: "BIS 18k", tags: ["bridal","statement","gemstone"], featured: false, inventory: 4 },
  p6:  { description: "Classic pearl drop earrings - South Sea pearls with a discreet diamond cap. Timeless and elegant.", weight: "4.6g (pair)", hallmark: "BIS 14k", tags: ["pearl","everyday"], featured: false, inventory: 15 },
  p7:  { description: "Solitaire pendant - lab-grown diamond in a four-prong setting on a 18-inch chain.", weight: "1.8g (with chain)", hallmark: "BIS 14k / IGI", tags: ["everyday","solitaire"], featured: false, inventory: 20 },
  p8:  { description: "Tennis bracelet - round-brilliant diamonds set in a continuous line. 7-inch length with safety clasp.", weight: "9.2g", hallmark: "BIS 18k / IGI", tags: ["statement","everyday"], featured: true, inventory: 6 },
  p9:  { description: "Plain gold bangle pair - 22k yellow gold, smooth finish, hinged opening. Sold as a pair.", weight: "50g (pair)", hallmark: "BIS 22k", tags: ["traditional","everyday"], featured: false, inventory: 10 },
  p10: { description: "Cocktail emerald ring - Zambian emerald centered with a halo of round-brilliant diamonds.", weight: "5.6g", hallmark: "BIS 18k / GIA", tags: ["statement","gemstone"], featured: false, inventory: 2 },
  p11: { description: "Modern mangalsutra - black bead chain with diamond V-pendant. 18-inch length.", weight: "6.8g", hallmark: "BIS 14k", tags: ["bridal","traditional"], featured: true, inventory: 14 },
  p12: { description: "Classic diamond stud earrings - 0.25ct each, 4-prong setting, screw-back closure.", weight: "1.4g (pair)", hallmark: "BIS 14k / IGI", tags: ["everyday","gift"], featured: false, inventory: 25 },
};

DATA.catalog.forEach(p => {
  p.categoryId = _catMap[p.category] || "cat_ring";
  const seed = _seedDetails[p.id] || {};
  p.description    = p.description    ?? seed.description    ?? "-";
  p.weight         = p.weight         ?? seed.weight         ?? "-";
  p.hallmark       = p.hallmark       ?? seed.hallmark       ?? "-";
  p.tags           = p.tags           ?? seed.tags           ?? [];
  p.featured       = p.featured       ?? seed.featured       ?? false;
  p.inventory      = p.inventory      ?? seed.inventory      ?? 0;
  p.status         = p.status         ?? "active";        // active | draft | archived
  p.clientVisible  = p.clientVisible  ?? true;            // shared with clients
  p.createdAt      = p.createdAt      ?? "2025-12-01";
  p.updatedAt      = p.updatedAt      ?? "2026-05-10";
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
    const cl = (typeof Session !== "undefined" && Session.client()) || clientById("c1") || DATA.clients[0];
    const tier = DATA.pricingTiers.find(t => t.name === cl?.tier || t.id === cl?.tier);
    return tier?.discount || 0;
  }
  return 0;
}
function productPriceForClient(p) {
  const d = clientTierDiscount();
  return Math.round(p.basePrice * (1 - d / 100));
}
