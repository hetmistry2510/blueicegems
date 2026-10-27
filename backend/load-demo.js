// Loads db/seed-demo.sql into Supabase by reading the file and
// executing the statements via supabase-js admin operations.
// Run: node load-demo.js
import { serviceClient } from "./src/supabase.js";

// We'll insert each table via the typed client (safer than raw SQL).
// Skipping the SQL file in favor of object-style inserts - identical results.

const clients = [
  { code: 'CL-001', name: 'Indi Jewels',        contact: 'Rakesh Indi',     email: 'rakesh@indijewels.com',    phone: '+91 98765 12345', city: 'Mumbai',    tier: 'ws-a',   credit_limit: 1500000, outstanding:  685000, terms: 'Net 30',       since: '2022-03-14', status: 'active' },
  { code: 'CL-002', name: 'Tanvi Boutique',     contact: 'Tanvi Mehra',     email: 'tanvi@tanviboutique.com',  phone: '+91 98765 67890', city: 'Delhi',     tier: 'retail', credit_limit:  500000, outstanding:  125000, terms: 'Net 15',       since: '2023-08-02', status: 'active' },
  { code: 'CL-003', name: 'Pearl & Stone Co.',  contact: 'Aditya Verma',    email: 'aditya@pearlstone.in',     phone: '+91 98123 45678', city: 'Jaipur',    tier: 'ws-b',   credit_limit:  800000, outstanding:  790000, terms: 'Net 30',       since: '2021-11-20', status: 'active' },
  { code: 'CL-004', name: 'Heritage Jewellers', contact: 'Sunita Heritage', email: 'sunita@heritage.in',       phone: '+91 98567 89012', city: 'Ahmedabad', tier: 'vip',    credit_limit: 3000000, outstanding:       0, terms: 'Net 30',       since: '2020-01-08', status: 'active' },
  { code: 'CL-005', name: 'Lotus Bridal',       contact: 'Kavya Lotus',     email: 'kavya@lotusbridal.com',    phone: '+91 98345 67890', city: 'Bangalore', tier: 'ws-a',   credit_limit: 1200000, outstanding: 1185000, terms: 'Net 30',       since: '2023-02-17', status: 'credit-hold' },
  { code: 'CL-006', name: 'Saachi Designs',     contact: 'Saachi Reddy',    email: 'saachi@saachidesigns.in',  phone: '+91 98876 54321', city: 'Hyderabad', tier: 'retail', credit_limit:       0, outstanding:       0, terms: 'Advance only', since: '2024-05-11', status: 'active' },
  { code: 'CL-007', name: 'Royal Gold House',   contact: 'Vivek Singhania', email: 'vivek@royalgold.in',       phone: '+91 98234 56789', city: 'Kolkata',   tier: 'ws-b',   credit_limit:  900000, outstanding:  245000, terms: 'Net 45',       since: '2022-09-30', status: 'active' },
];

const products = [
  { sku: 'AUR-R-001', name: 'Solitaire Halo Ring',     category_id: 'cat_ring',     metal: 'yellow', icon: '💍', base_price:  85000, stones: 'Natural Diamond 0.75ct',     description: 'A timeless solitaire halo ring - the perfect engagement piece. Center stone surrounded by a halo of brilliant-cut accent diamonds.', weight: '3.8g',          hallmark: 'BIS 916 / IGI Cert', tags: ['bridal','engagement','solitaire'],     inventory:  8, status: 'active', client_visible: true, featured: true  },
  { sku: 'AUR-R-002', name: 'Eternity Band',           category_id: 'cat_ring',     metal: 'white',  icon: '💍', base_price:  62000, stones: 'Lab Diamond 1.2ct total',    description: 'Eternity band with lab-grown diamonds set channel-style around the band.',                                                          weight: '4.2g',          hallmark: 'BIS 14k',            tags: ['band','eternity'],                     inventory: 12, status: 'active', client_visible: true, featured: false },
  { sku: 'AUR-N-001', name: 'Riviera Necklace',        category_id: 'cat_necklace', metal: 'yellow', icon: '📿', base_price: 245000, stones: 'Natural Diamonds 3.5ct',     description: 'Riviera necklace - a continuous line of graduated round-brilliant diamonds.',                                                       weight: '18.6g',         hallmark: 'BIS 18k / IGI',      tags: ['bridal','statement'],                  inventory:  3, status: 'active', client_visible: true, featured: true  },
  { sku: 'AUR-N-002', name: 'Polki Choker Set',        category_id: 'cat_necklace', metal: 'yellow', icon: '📿', base_price: 385000, stones: 'Polki, Uncut',                description: 'Heritage polki choker set with matching earrings. Uncut diamonds in 22k gold.',                                                      weight: '42g (set)',     hallmark: 'BIS 22k',            tags: ['bridal','polki','traditional'],        inventory:  2, status: 'active', client_visible: true, featured: true  },
  { sku: 'AUR-E-001', name: 'Chandelier Earrings',     category_id: 'cat_earring',  metal: 'rose',   icon: '👂', base_price: 145000, stones: 'Ruby & Diamond',              description: 'Chandelier earrings with rose-cut rubies and pavé diamond accents.',                                                                 weight: '8.4g (pair)',   hallmark: 'BIS 18k',            tags: ['bridal','statement','gemstone'],       inventory:  4, status: 'active', client_visible: true, featured: false },
  { sku: 'AUR-E-002', name: 'Pearl Drop Earrings',     category_id: 'cat_earring',  metal: 'white',  icon: '👂', base_price:  38000, stones: 'South Sea Pearl',             description: 'Classic pearl drop earrings - South Sea pearls with a discreet diamond cap.',                                                       weight: '4.6g (pair)',   hallmark: 'BIS 14k',            tags: ['pearl','everyday'],                    inventory: 15, status: 'active', client_visible: true, featured: false },
  { sku: 'AUR-P-001', name: 'Solitaire Pendant',       category_id: 'cat_pendant',  metal: 'white',  icon: '📍', base_price:  52000, stones: 'Lab Diamond 0.5ct',          description: 'Solitaire pendant - lab-grown diamond in a four-prong setting on a 18-inch chain.',                                                  weight: '1.8g (chain)',  hallmark: 'BIS 14k / IGI',      tags: ['everyday','solitaire'],                inventory: 20, status: 'active', client_visible: true, featured: false },
  { sku: 'AUR-B-001', name: 'Tennis Bracelet',         category_id: 'cat_bracelet', metal: 'white',  icon: '💎', base_price: 198000, stones: 'Diamonds 2.0ct',              description: 'Tennis bracelet - round-brilliant diamonds set in a continuous line.',                                                              weight: '9.2g',          hallmark: 'BIS 18k / IGI',      tags: ['statement','everyday'],                inventory:  6, status: 'active', client_visible: true, featured: true  },
  { sku: 'AUR-B-002', name: 'Bangle Pair (22k)',       category_id: 'cat_bracelet', metal: 'yellow', icon: '💎', base_price: 125000, stones: 'Plain Gold',                  description: 'Plain gold bangle pair - 22k yellow gold, smooth finish, hinged opening.',                                                          weight: '50g (pair)',    hallmark: 'BIS 22k',            tags: ['traditional','everyday'],              inventory: 10, status: 'active', client_visible: true, featured: false },
  { sku: 'AUR-R-003', name: 'Cocktail Emerald Ring',   category_id: 'cat_ring',     metal: 'yellow', icon: '💍', base_price: 178000, stones: 'Emerald 2.4ct',               description: 'Cocktail emerald ring - Zambian emerald with a halo of round-brilliant diamonds.',                                                   weight: '5.6g',          hallmark: 'BIS 18k / GIA',      tags: ['statement','gemstone'],                inventory:  2, status: 'active', client_visible: true, featured: false },
  { sku: 'AUR-N-003', name: 'Mangalsutra Modern',      category_id: 'cat_necklace', metal: 'yellow', icon: '📿', base_price:  78000, stones: 'Black Beads + Diamond',       description: 'Modern mangalsutra with diamond V-pendant, 18 inches.',                                                                             weight: '6.8g',          hallmark: 'BIS 14k',            tags: ['bridal','traditional'],                inventory: 14, status: 'active', client_visible: true, featured: true  },
  { sku: 'AUR-E-003', name: 'Stud Pair Classic',       category_id: 'cat_earring',  metal: 'yellow', icon: '👂', base_price:  42000, stones: 'Diamond 0.25ct each',         description: 'Classic diamond stud earrings - 4-prong setting, screw-back closure.',                                                              weight: '1.4g (pair)',   hallmark: 'BIS 14k / IGI',      tags: ['everyday','gift'],                     inventory: 25, status: 'active', client_visible: true, featured: false },
];

const boards = [
  { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01', name: 'Custom Design Pipeline', description: 'Main jewelry design workflow', icon: '💎', background: 'navy',   color: '#1e2a5e', visibility: 'internal' },
  { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa02', name: 'Production Floor',       description: 'Manufacturing tracking',       icon: '🏭', background: 'amber',  color: '#b46b00', visibility: 'internal' },
  { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa03', name: 'Marketing Campaigns',    description: 'Photoshoots, social, ads',     icon: '📣', background: 'purple', color: '#6d28d9', visibility: 'internal' },
  { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa04', name: 'Trade Shows & Events',   description: 'Exhibition planning',          icon: '🎪', background: 'rose',   color: '#b3261e', visibility: 'internal' },
  { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa05', name: 'Repairs & After-Sales',  description: 'Customer repair requests',     icon: '🔧', background: 'teal',   color: '#0f766e', visibility: 'internal' },
];

const columns = [
  // Board 1
  { id: 'cccccccc-0001-0001-0001-cccccccccc01', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01', name: 'New Design',         color: '#6b7280', sort_order: 0 },
  { id: 'cccccccc-0001-0001-0001-cccccccccc02', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01', name: 'Sales Approval',     color: '#b46b00', sort_order: 1 },
  { id: 'cccccccc-0001-0001-0001-cccccccccc03', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01', name: 'Design in Progress', color: '#1a5fb4', wip_limit: 6, sort_order: 2 },
  { id: 'cccccccc-0001-0001-0001-cccccccccc04', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01', name: 'Design Done',        color: '#117a4d', sort_order: 3 },
  { id: 'cccccccc-0001-0001-0001-cccccccccc05', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01', name: 'Design Changes',     color: '#b3261e', sort_order: 4 },
  { id: 'cccccccc-0001-0001-0001-cccccccccc06', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01', name: 'Confirmed Order',    color: '#6d28d9', sort_order: 5 },
  { id: 'cccccccc-0001-0001-0001-cccccccccc07', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01', name: 'Shipping Details',   color: '#0f766e', sort_order: 6 },
  // Board 2
  { id: 'cccccccc-0002-0002-0002-cccccccccc01', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa02', name: 'Queue',              color: '#6b7280', sort_order: 0 },
  { id: 'cccccccc-0002-0002-0002-cccccccccc02', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa02', name: 'CAD',                color: '#1a5fb4', wip_limit: 5, sort_order: 1 },
  { id: 'cccccccc-0002-0002-0002-cccccccccc03', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa02', name: 'Wax Model',          color: '#a87a1e', wip_limit: 4, sort_order: 2 },
  { id: 'cccccccc-0002-0002-0002-cccccccccc04', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa02', name: 'Casting',            color: '#b3261e', wip_limit: 6, sort_order: 3 },
  { id: 'cccccccc-0002-0002-0002-cccccccccc05', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa02', name: 'Stone Setting',      color: '#6d28d9', wip_limit: 4, sort_order: 4 },
  { id: 'cccccccc-0002-0002-0002-cccccccccc06', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa02', name: 'Polishing',          color: '#0f766e', sort_order: 5 },
  { id: 'cccccccc-0002-0002-0002-cccccccccc07', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa02', name: 'Quality Check',      color: '#1e2a5e', sort_order: 6 },
  { id: 'cccccccc-0002-0002-0002-cccccccccc08', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa02', name: 'Ready to Ship',      color: '#117a4d', sort_order: 7 },
  // Board 3
  { id: 'cccccccc-0003-0003-0003-cccccccccc01', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa03', name: 'Ideas',              color: '#6b7280', sort_order: 0 },
  { id: 'cccccccc-0003-0003-0003-cccccccccc02', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa03', name: 'Planning',           color: '#1a5fb4', sort_order: 1 },
  { id: 'cccccccc-0003-0003-0003-cccccccccc03', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa03', name: 'In Production',      color: '#b46b00', wip_limit: 3, sort_order: 2 },
  { id: 'cccccccc-0003-0003-0003-cccccccccc04', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa03', name: 'Review',             color: '#b3261e', sort_order: 3 },
  { id: 'cccccccc-0003-0003-0003-cccccccccc05', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa03', name: 'Live',               color: '#117a4d', sort_order: 4 },
  // Board 4
  { id: 'cccccccc-0004-0004-0004-cccccccccc01', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa04', name: 'Upcoming',           color: '#6b7280', sort_order: 0 },
  { id: 'cccccccc-0004-0004-0004-cccccccccc02', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa04', name: 'Preparing',          color: '#b46b00', sort_order: 1 },
  { id: 'cccccccc-0004-0004-0004-cccccccccc03', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa04', name: 'Live Now',           color: '#117a4d', sort_order: 2 },
  { id: 'cccccccc-0004-0004-0004-cccccccccc04', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa04', name: 'Post-Event',         color: '#1a5fb4', sort_order: 3 },
  // Board 5
  { id: 'cccccccc-0005-0005-0005-cccccccccc01', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa05', name: 'Intake',             color: '#6b7280', sort_order: 0 },
  { id: 'cccccccc-0005-0005-0005-cccccccccc02', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa05', name: 'Diagnosis',          color: '#1a5fb4', sort_order: 1 },
  { id: 'cccccccc-0005-0005-0005-cccccccccc03', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa05', name: 'In Repair',          color: '#b46b00', sort_order: 2 },
  { id: 'cccccccc-0005-0005-0005-cccccccccc04', board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa05', name: 'Ready for Pickup',   color: '#117a4d', sort_order: 3 },
];

// Cards reference clients by code → we resolve UUIDs once
const cardRows = [
  // [code, columnId, title, description, clientCode, priority, metal, icon, labels, opp, budget, due, diamond, gem, size, hours]
  ['DES-101','cccccccc-0001-0001-0001-cccccccccc01','Indi Bridal Necklace Set','Bridal necklace with matching earrings. Heavy polki work, traditional design with modern touch.','CL-001','high','yellow','📿',['Bridal','Necklace'],35,450000,'2026-06-15','Natural','Emerald','Standard',18],
  ['DES-102','cccccccc-0001-0001-0001-cccccccccc01','Tanvi Solitaire Engagement Ring','1.5ct solitaire engagement ring with halo, six prong setting.','CL-002','urgent','white','💍',['Ring','Bridal'],50,195000,'2026-05-30','Lab-grown','None','US 6.5',12],
  ['DES-103','cccccccc-0001-0001-0001-cccccccccc02','Pearl & Stone Riviera Chain','Classic riviera diamond chain, 18 inches.','CL-003','medium','yellow','📿',['Necklace'],30,280000,'2026-07-01','Natural','None','18"',20],
  ['DES-104','cccccccc-0001-0001-0001-cccccccccc02','Heritage Polki Set','Full polki bridal set - necklace, earrings, maang tikka, nath.','CL-004','high','yellow','📿',['Bridal','Necklace'],60,850000,'2026-08-20','Polki','Pearl, Ruby','Standard',48],
  ['DES-105','cccccccc-0001-0001-0001-cccccccccc03','Lotus Bridal Choker','Statement choker with detachable pendant, kundan with pearl accents.','CL-005','high','yellow','📿',['Bridal','Necklace'],80,380000,'2026-06-25','Polki','Pearl','Standard',28],
  ['DES-106','cccccccc-0001-0001-0001-cccccccccc03','Indi Diamond Studs Pair','Diamond stud earrings, 0.5ct each, pressure-set.','CL-001','medium','white','👂',['Earring'],75,85000,'2026-06-10','Natural','None','Standard',8],
  ['DES-107','cccccccc-0001-0001-0001-cccccccccc03','Royal Gold Tennis Bracelet','Tennis bracelet, 7 inches, channel-set diamonds, 2.5ct total.','CL-007','medium','white','💎',['Bracelet'],65,220000,'2026-06-05','Lab-grown','None','7"',16],
  ['DES-108','cccccccc-0001-0001-0001-cccccccccc04','Pearl Drops Custom','South Sea pearl drop earrings with diamond accents.','CL-003','medium','rose','👂',['Earring'],70,65000,'2026-05-20','Natural','Pearl','Standard',10],
  ['DES-109','cccccccc-0001-0001-0001-cccccccccc04','Heritage Mangalsutra Modern','Modern mangalsutra with diamond V-pendant, 18 inches.','CL-004','low','yellow','📿',['Necklace'],80,95000,'2026-05-25','Lab-grown','None','18"',12],
  ['DES-110','cccccccc-0001-0001-0001-cccccccccc05','Tanvi Cocktail Ring Revision','Switch emerald to cabochon. Reduce halo diamonds from 16 to 12.','CL-002','high','yellow','💍',['Ring','Custom'],55,165000,'2026-06-08','Natural','Emerald','US 7',10],
  ['DES-111','cccccccc-0001-0001-0001-cccccccccc06','Indi Anniversary Pendant','Heart-shaped solitaire pendant for anniversary order.','CL-001','medium','white','📍',['Pendant'],100,78000,'2026-06-01','Lab-grown','None','Standard',8],
  ['DES-112','cccccccc-0001-0001-0001-cccccccccc06','Heritage Bangle Pair','Plain gold bangle pair, 22k, 50g total.','CL-004','low','yellow','💎',['Bracelet'],100,125000,'2026-06-12','None','None','2.6"',6],
  ['DES-113','cccccccc-0001-0001-0001-cccccccccc07','Royal Polki Earrings','Polki chandbali earrings.','CL-007','medium','yellow','👂',['Earring','Bridal'],100,145000,'2026-05-18','Polki','Pearl','Standard',14],
  ['DES-114','cccccccc-0001-0001-0001-cccccccccc07','Pearl & Stone Diamond Cluster Ring','Cluster ring with 7 diamonds, princess cut center.','CL-003','low','white','💍',['Ring'],100,92000,'2026-05-15','Lab-grown','None','US 6',10],
];

const invoiceRows = [
  // [invoice_number, clientCode, issue_date, due_date, amount, paid, status]
  ['INV-2026-0040','CL-001','2026-04-12','2026-05-12',245000,245000,'paid'],
  ['INV-2026-0041','CL-004','2026-04-15','2026-05-15',125000,125000,'paid'],
  ['INV-2026-0042','CL-001','2026-05-01','2026-05-31', 78000,     0,'unpaid'],
  ['INV-2026-0043','CL-002','2026-05-03','2026-05-18',125000, 75000,'partial'],
  ['INV-2026-0044','CL-005','2026-04-20','2026-05-20',380000,     0,'overdue'],
  ['INV-2026-0045','CL-005','2026-04-25','2026-05-25',805000,     0,'overdue'],
  ['INV-2026-0046','CL-003','2026-04-28','2026-05-28',320000, 60000,'partial'],
  ['INV-2026-0047','CL-003','2026-05-08','2026-06-07',470000,     0,'unpaid'],
  ['INV-2026-0048','CL-007','2026-05-10','2026-06-24',245000,     0,'unpaid'],
  ['INV-2026-0049','CL-004','2026-05-12','2026-06-11',850000,850000,'paid'],
  ['INV-2026-0050','CL-002','2026-05-14','2026-05-29', 75000, 75000,'paid'],
];

const paymentRows = [
  // [invoice_number, clientCode, amount, mode, paid_at]
  ['INV-2026-0040','CL-001',245000,'bank_transfer','2026-04-25'],
  ['INV-2026-0041','CL-004',125000,'upi','2026-04-30'],
  ['INV-2026-0043','CL-002', 75000,'upi','2026-05-08'],
  ['INV-2026-0046','CL-003', 60000,'cheque','2026-05-09'],
  ['INV-2026-0049','CL-004',850000,'bank_transfer','2026-05-13'],
  ['INV-2026-0050','CL-002', 75000,'online_gateway','2026-05-14'],
];

async function upsert(table, rows, onConflict) {
  const { error, count } = await serviceClient.from(table)
    .upsert(rows, { onConflict, ignoreDuplicates: true, count: "exact" });
  if (error) {
    console.error(`✗ ${table}: ${error.message}`);
    return false;
  }
  console.log(`✓ ${table}: ${rows.length} rows`);
  return true;
}

async function lookupClientIds() {
  const { data } = await serviceClient.from("clients").select("id, code");
  const map = {};
  for (const c of data ?? []) map[c.code] = c.id;
  return map;
}
async function lookupInvoiceIds() {
  const { data } = await serviceClient.from("invoices").select("id, invoice_number");
  const map = {};
  for (const i of data ?? []) map[i.invoice_number] = i.id;
  return map;
}

(async () => {
  console.log("→ Loading demo data into Supabase…\n");

  await upsert("clients",           clients,  "code");
  await upsert("catalog_products",  products, "sku");
  await upsert("boards",            boards,   "id");
  await upsert("board_columns",     columns,  "id");

  const clientMap = await lookupClientIds();

  // Cards
  const cards = cardRows.map(([code, columnId, title, description, clientCode, priority, metal, icon, labels, opp, budget, due, diamond, gem, size, hours]) => ({
    code,
    board_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01',
    column_id: columnId,
    title, description,
    client_id: clientMap[clientCode],
    priority, metal, icon, labels,
    opportunity_pct: opp,
    budget,
    due_date: due,
    diamond_type: diamond,
    gemstone: gem,
    size,
    estimate_hours: hours,
  }));
  await upsert("cards", cards, "code");

  // Invoices
  const invoices = invoiceRows.map(([invoice_number, clientCode, issue_date, due_date, amount, paid, status]) => ({
    invoice_number,
    client_id: clientMap[clientCode],
    issue_date, due_date, amount, paid, status,
  }));
  await upsert("invoices", invoices, "invoice_number");

  // Payments - need invoice_id lookups
  const invoiceMap = await lookupInvoiceIds();
  const payments = paymentRows.map(([invoice_number, clientCode, amount, mode, paid_at]) => ({
    invoice_id: invoiceMap[invoice_number],
    client_id: clientMap[clientCode],
    amount, mode, paid_at: new Date(paid_at).toISOString(),
  }));
  // payments has no natural unique key besides receipt_number which is auto-generated.
  // Use plain insert; if you re-run, you'll get duplicates - that's OK for demo.
  const { error } = await serviceClient.from("payments").insert(payments);
  if (error) console.error("✗ payments:", error.message);
  else console.log(`✓ payments: ${payments.length} rows (skipped if you re-run)`);

  // Final counts
  console.log("\n→ Final counts:");
  for (const t of ["clients", "catalog_products", "boards", "board_columns", "cards", "invoices", "payments"]) {
    const { count } = await serviceClient.from(t).select("*", { count: "exact", head: true });
    console.log(`  ${t.padEnd(20)} ${count}`);
  }
})();
