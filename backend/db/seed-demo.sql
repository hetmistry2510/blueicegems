-- =====================================================================
-- Aurum ERP - DEMO DATA loader
--   Run AFTER schema.sql + rls.sql + seed.sql.
--   Safe to re-run (idempotent: uses ON CONFLICT DO NOTHING).
--   Fills clients, catalog products, boards, columns, cards, invoices,
--   payments - so the API has real data to return.
--
--   Note: profiles/users are NOT seeded here. Create your first user
--   via Supabase Studio → Authentication → Users → Add user (set
--   user_metadata to {"role_id": "owner", "name": "Your Name"}).
-- =====================================================================

-- =====================================================================
-- CLIENTS (7)
-- =====================================================================
insert into public.clients (code, name, contact, email, phone, city, tier, credit_limit, outstanding, terms, since, status) values
  ('CL-001', 'Indi Jewels',         'Rakesh Indi',      'rakesh@indijewels.com',    '+91 98765 12345', 'Mumbai',    'ws-a',   1500000,  685000, 'Net 30',       '2022-03-14', 'active'),
  ('CL-002', 'Tanvi Boutique',      'Tanvi Mehra',      'tanvi@tanviboutique.com',  '+91 98765 67890', 'Delhi',     'retail',  500000,  125000, 'Net 15',       '2023-08-02', 'active'),
  ('CL-003', 'Pearl & Stone Co.',   'Aditya Verma',     'aditya@pearlstone.in',     '+91 98123 45678', 'Jaipur',    'ws-b',    800000,  790000, 'Net 30',       '2021-11-20', 'active'),
  ('CL-004', 'Heritage Jewellers',  'Sunita Heritage',  'sunita@heritage.in',       '+91 98567 89012', 'Ahmedabad', 'vip',    3000000,       0, 'Net 30',       '2020-01-08', 'active'),
  ('CL-005', 'Lotus Bridal',        'Kavya Lotus',      'kavya@lotusbridal.com',    '+91 98345 67890', 'Bangalore', 'ws-a',   1200000, 1185000, 'Net 30',       '2023-02-17', 'credit-hold'),
  ('CL-006', 'Saachi Designs',      'Saachi Reddy',     'saachi@saachidesigns.in',  '+91 98876 54321', 'Hyderabad', 'retail',       0,       0, 'Advance only', '2024-05-11', 'active'),
  ('CL-007', 'Royal Gold House',    'Vivek Singhania',  'vivek@royalgold.in',       '+91 98234 56789', 'Kolkata',   'ws-b',    900000,  245000, 'Net 45',       '2022-09-30', 'active')
on conflict (code) do nothing;

-- =====================================================================
-- CATALOG PRODUCTS (12)
-- =====================================================================
insert into public.catalog_products (sku, name, category_id, metal, icon, base_price, stones, description, weight, hallmark, tags, inventory, status, client_visible, featured) values
  ('AUR-R-001', 'Solitaire Halo Ring',     'cat_ring',     'yellow',  '💍',  85000, 'Natural Diamond 0.75ct',
    'A timeless solitaire halo ring - the perfect engagement piece. Center stone surrounded by a halo of brilliant-cut accent diamonds.',
    '3.8g',  'BIS 916 / IGI Cert',   ARRAY['bridal','engagement','solitaire'],  8, 'active', true, true),

  ('AUR-R-002', 'Eternity Band',           'cat_ring',     'white',   '💍',  62000, 'Lab Diamond 1.2ct total',
    'Eternity band with lab-grown diamonds set channel-style around the band. Modern, minimal, and brilliant.',
    '4.2g',  'BIS 14k',              ARRAY['band','eternity'],                  12, 'active', true, false),

  ('AUR-N-001', 'Riviera Necklace',        'cat_necklace', 'yellow',  '📿', 245000, 'Natural Diamonds 3.5ct',
    'Riviera necklace - a continuous line of graduated round-brilliant diamonds. Statement piece for special occasions.',
    '18.6g', 'BIS 18k / IGI',        ARRAY['bridal','statement'],               3, 'active', true, true),

  ('AUR-N-002', 'Polki Choker Set',        'cat_necklace', 'yellow',  '📿', 385000, 'Polki, Uncut',
    'Heritage polki choker set with matching earrings. Uncut diamonds in 22k gold setting, pearl drop details.',
    '42g (set)', 'BIS 22k',          ARRAY['bridal','polki','traditional'],     2, 'active', true, true),

  ('AUR-E-001', 'Chandelier Earrings',     'cat_earring',  'rose',    '👂', 145000, 'Ruby & Diamond',
    'Chandelier earrings with rose-cut rubies and pavé diamond accents. Movement and brilliance with every turn.',
    '8.4g (pair)', 'BIS 18k',        ARRAY['bridal','statement','gemstone'],    4, 'active', true, false),

  ('AUR-E-002', 'Pearl Drop Earrings',     'cat_earring',  'white',   '👂',  38000, 'South Sea Pearl',
    'Classic pearl drop earrings - South Sea pearls with a discreet diamond cap. Timeless and elegant.',
    '4.6g (pair)', 'BIS 14k',        ARRAY['pearl','everyday'],                 15, 'active', true, false),

  ('AUR-P-001', 'Solitaire Pendant',       'cat_pendant',  'white',   '📍',  52000, 'Lab Diamond 0.5ct',
    'Solitaire pendant - lab-grown diamond in a four-prong setting on a 18-inch chain.',
    '1.8g (with chain)', 'BIS 14k / IGI', ARRAY['everyday','solitaire'],        20, 'active', true, false),

  ('AUR-B-001', 'Tennis Bracelet',         'cat_bracelet', 'white',   '💎', 198000, 'Diamonds 2.0ct',
    'Tennis bracelet - round-brilliant diamonds set in a continuous line. 7-inch length with safety clasp.',
    '9.2g',  'BIS 18k / IGI',        ARRAY['statement','everyday'],             6, 'active', true, true),

  ('AUR-B-002', 'Bangle Pair (22k)',       'cat_bracelet', 'yellow',  '💎', 125000, 'Plain Gold',
    'Plain gold bangle pair - 22k yellow gold, smooth finish, hinged opening. Sold as a pair.',
    '50g (pair)', 'BIS 22k',         ARRAY['traditional','everyday'],          10, 'active', true, false),

  ('AUR-R-003', 'Cocktail Emerald Ring',   'cat_ring',     'yellow',  '💍', 178000, 'Emerald 2.4ct',
    'Cocktail emerald ring - Zambian emerald centered with a halo of round-brilliant diamonds.',
    '5.6g',  'BIS 18k / GIA',        ARRAY['statement','gemstone'],             2, 'active', true, false),

  ('AUR-N-003', 'Mangalsutra Modern',      'cat_necklace', 'yellow',  '📿',  78000, 'Black Beads + Diamond',
    'Modern mangalsutra - black bead chain with diamond V-pendant. 18-inch length.',
    '6.8g',  'BIS 14k',              ARRAY['bridal','traditional'],            14, 'active', true, true),

  ('AUR-E-003', 'Stud Pair Classic',       'cat_earring',  'yellow',  '👂',  42000, 'Diamond 0.25ct each',
    'Classic diamond stud earrings - 0.25ct each, 4-prong setting, screw-back closure.',
    '1.4g (pair)', 'BIS 14k / IGI',  ARRAY['everyday','gift'],                 25, 'active', true, false)
on conflict (sku) do nothing;

-- =====================================================================
-- BOARDS (5) - fixed UUIDs so cards can reference them
-- =====================================================================
insert into public.boards (id, name, description, icon, background, color, visibility) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01', 'Custom Design Pipeline', 'Main jewelry design workflow - from client request to shipping', '💎', 'navy',   '#1e2a5e', 'internal'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa02', 'Production Floor',       'Manufacturing tracking - CAD, wax, casting, polishing, QC',       '🏭', 'amber',  '#b46b00', 'internal'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa03', 'Marketing Campaigns',    'Photoshoots, social posts, exhibitions, ad creatives',            '📣', 'purple', '#6d28d9', 'internal'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa04', 'Trade Shows & Events',   'Exhibition planning, booth design, lead capture',                 '🎪', 'rose',   '#b3261e', 'internal'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa05', 'Repairs & After-Sales',  'Customer repair requests, sizing, polishing services',            '🔧', 'teal',   '#0f766e', 'internal')
on conflict (id) do nothing;

-- =====================================================================
-- BOARD COLUMNS - fixed UUIDs (board prefix + col index)
-- =====================================================================
insert into public.board_columns (id, board_id, name, color, wip_limit, sort_order) values
  -- Board 1: Custom Design Pipeline
  ('cccccccc-0001-0001-0001-cccccccccc01', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01', 'New Design',         '#6b7280', null, 0),
  ('cccccccc-0001-0001-0001-cccccccccc02', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01', 'Sales Approval',     '#b46b00', null, 1),
  ('cccccccc-0001-0001-0001-cccccccccc03', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01', 'Design in Progress', '#1a5fb4',    6, 2),
  ('cccccccc-0001-0001-0001-cccccccccc04', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01', 'Design Done',        '#117a4d', null, 3),
  ('cccccccc-0001-0001-0001-cccccccccc05', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01', 'Design Changes',     '#b3261e', null, 4),
  ('cccccccc-0001-0001-0001-cccccccccc06', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01', 'Confirmed Order',    '#6d28d9', null, 5),
  ('cccccccc-0001-0001-0001-cccccccccc07', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01', 'Shipping Details',   '#0f766e', null, 6),
  -- Board 2: Production Floor
  -- Order Confirmed is the hand-off from design. sort_order -1 keeps it
  -- first even on databases that already have Queue at 0.
  ('cccccccc-0002-0002-0002-cccccccccc00', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa02', 'Order Confirmed',    '#16a34a', null, -1),
  ('cccccccc-0002-0002-0002-cccccccccc01', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa02', 'Queue',              '#6b7280', null, 0),
  ('cccccccc-0002-0002-0002-cccccccccc02', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa02', 'CAD',                '#1a5fb4',    5, 1),
  ('cccccccc-0002-0002-0002-cccccccccc03', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa02', 'Wax Model',          '#a87a1e',    4, 2),
  ('cccccccc-0002-0002-0002-cccccccccc04', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa02', 'Casting',            '#b3261e',    6, 3),
  ('cccccccc-0002-0002-0002-cccccccccc05', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa02', 'Stone Setting',      '#6d28d9',    4, 4),
  ('cccccccc-0002-0002-0002-cccccccccc06', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa02', 'Polishing',          '#0f766e', null, 5),
  ('cccccccc-0002-0002-0002-cccccccccc07', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa02', 'Quality Check',      '#1e2a5e', null, 6),
  ('cccccccc-0002-0002-0002-cccccccccc08', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa02', 'Ready to Ship',      '#117a4d', null, 7),
  -- Board 3: Marketing Campaigns
  ('cccccccc-0003-0003-0003-cccccccccc01', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa03', 'Ideas',              '#6b7280', null, 0),
  ('cccccccc-0003-0003-0003-cccccccccc02', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa03', 'Planning',           '#1a5fb4', null, 1),
  ('cccccccc-0003-0003-0003-cccccccccc03', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa03', 'In Production',      '#b46b00',    3, 2),
  ('cccccccc-0003-0003-0003-cccccccccc04', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa03', 'Review',             '#b3261e', null, 3),
  ('cccccccc-0003-0003-0003-cccccccccc05', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa03', 'Live',               '#117a4d', null, 4),
  -- Board 4: Trade Shows & Events
  ('cccccccc-0004-0004-0004-cccccccccc01', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa04', 'Upcoming',           '#6b7280', null, 0),
  ('cccccccc-0004-0004-0004-cccccccccc02', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa04', 'Preparing',          '#b46b00', null, 1),
  ('cccccccc-0004-0004-0004-cccccccccc03', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa04', 'Live Now',           '#117a4d', null, 2),
  ('cccccccc-0004-0004-0004-cccccccccc04', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa04', 'Post-Event',         '#1a5fb4', null, 3),
  -- Board 5: Repairs
  ('cccccccc-0005-0005-0005-cccccccccc01', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa05', 'Intake',             '#6b7280', null, 0),
  ('cccccccc-0005-0005-0005-cccccccccc02', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa05', 'Diagnosis',          '#1a5fb4', null, 1),
  ('cccccccc-0005-0005-0005-cccccccccc03', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa05', 'In Repair',          '#b46b00', null, 2),
  ('cccccccc-0005-0005-0005-cccccccccc04', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa05', 'Ready for Pickup',   '#117a4d', null, 3)
on conflict (id) do nothing;

-- =====================================================================
-- CARDS - 14 on Board 1 (Custom Design Pipeline)
-- =====================================================================
insert into public.cards (code, board_id, column_id, title, description, client_id, priority, metal, icon, labels, opportunity_pct, budget, due_date, diamond_type, gemstone, size, estimate_hours)
select
  v.code,
  v.board_id,
  v.column_id,
  v.title,
  v.description,
  c.id,
  v.priority,
  v.metal,
  v.icon,
  v.labels,
  v.opportunity_pct,
  v.budget,
  v.due_date,
  v.diamond_type,
  v.gemstone,
  v.size,
  v.estimate_hours
from (values
  ('DES-101', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01'::uuid, 'cccccccc-0001-0001-0001-cccccccccc01'::uuid, 'Indi Bridal Necklace Set',           'Bridal necklace with matching earrings. Heavy polki work, traditional design with modern touch.', 'CL-001'::text, 'high'::text,    'yellow'::text, '📿'::text, ARRAY['Bridal','Necklace'],     35::int, 450000::numeric, '2026-06-15'::date, 'Natural'::text,   'Emerald'::text,    'Standard'::text, 18::numeric),
  ('DES-102', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01'::uuid, 'cccccccc-0001-0001-0001-cccccccccc01'::uuid, 'Tanvi Solitaire Engagement Ring',    '1.5ct solitaire engagement ring with halo, six prong setting.',                                   'CL-002',       'urgent',        'white',        '💍',       ARRAY['Ring','Bridal'],         50,      195000,          '2026-05-30',       'Lab-grown',       'None',             'US 6.5',         12),
  ('DES-103', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01'::uuid, 'cccccccc-0001-0001-0001-cccccccccc02'::uuid, 'Pearl & Stone Riviera Chain',        'Classic riviera diamond chain, 18 inches.',                                                       'CL-003',       'medium',        'yellow',       '📿',       ARRAY['Necklace'],              30,      280000,          '2026-07-01',       'Natural',         'None',             '18"',            20),
  ('DES-104', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01'::uuid, 'cccccccc-0001-0001-0001-cccccccccc02'::uuid, 'Heritage Polki Set',                 'Full polki bridal set - necklace, earrings, maang tikka, nath.',                                  'CL-004',       'high',          'yellow',       '📿',       ARRAY['Bridal','Necklace'],     60,      850000,          '2026-08-20',       'Polki',           'Pearl, Ruby',      'Standard',       48),
  ('DES-105', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01'::uuid, 'cccccccc-0001-0001-0001-cccccccccc03'::uuid, 'Lotus Bridal Choker',                'Statement choker with detachable pendant, kundan with pearl accents.',                            'CL-005',       'high',          'yellow',       '📿',       ARRAY['Bridal','Necklace'],     80,      380000,          '2026-06-25',       'Polki',           'Pearl',            'Standard',       28),
  ('DES-106', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01'::uuid, 'cccccccc-0001-0001-0001-cccccccccc03'::uuid, 'Indi Diamond Studs Pair',            'Diamond stud earrings, 0.5ct each, pressure-set.',                                                'CL-001',       'medium',        'white',        '👂',       ARRAY['Earring'],               75,       85000,          '2026-06-10',       'Natural',         'None',             'Standard',        8),
  ('DES-107', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01'::uuid, 'cccccccc-0001-0001-0001-cccccccccc03'::uuid, 'Royal Gold Tennis Bracelet',         'Tennis bracelet, 7 inches, channel-set diamonds, 2.5ct total.',                                   'CL-007',       'medium',        'white',        '💎',       ARRAY['Bracelet'],              65,      220000,          '2026-06-05',       'Lab-grown',       'None',             '7"',             16),
  ('DES-108', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01'::uuid, 'cccccccc-0001-0001-0001-cccccccccc04'::uuid, 'Pearl Drops Custom',                 'South Sea pearl drop earrings with diamond accents.',                                             'CL-003',       'medium',        'rose',         '👂',       ARRAY['Earring'],               70,       65000,          '2026-05-20',       'Natural',         'Pearl',            'Standard',       10),
  ('DES-109', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01'::uuid, 'cccccccc-0001-0001-0001-cccccccccc04'::uuid, 'Heritage Mangalsutra Modern',        'Modern mangalsutra with diamond V-pendant, 18 inches.',                                           'CL-004',       'low',           'yellow',       '📿',       ARRAY['Necklace'],              80,       95000,          '2026-05-25',       'Lab-grown',       'None',             '18"',            12),
  ('DES-110', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01'::uuid, 'cccccccc-0001-0001-0001-cccccccccc05'::uuid, 'Tanvi Cocktail Ring Revision',       'Switch emerald to cabochon. Reduce halo diamonds from 16 to 12.',                                 'CL-002',       'high',          'yellow',       '💍',       ARRAY['Ring','Custom'],         55,      165000,          '2026-06-08',       'Natural',         'Emerald',          'US 7',           10),
  ('DES-111', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01'::uuid, 'cccccccc-0001-0001-0001-cccccccccc06'::uuid, 'Indi Anniversary Pendant',           'Heart-shaped solitaire pendant for anniversary order.',                                           'CL-001',       'medium',        'white',        '📍',       ARRAY['Pendant'],              100,       78000,          '2026-06-01',       'Lab-grown',       'None',             'Standard',        8),
  ('DES-112', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01'::uuid, 'cccccccc-0001-0001-0001-cccccccccc06'::uuid, 'Heritage Bangle Pair',               'Plain gold bangle pair, 22k, 50g total.',                                                         'CL-004',       'low',           'yellow',       '💎',       ARRAY['Bracelet'],             100,      125000,          '2026-06-12',       'None',            'None',             '2.6"',            6),
  ('DES-113', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01'::uuid, 'cccccccc-0001-0001-0001-cccccccccc07'::uuid, 'Royal Polki Earrings',               'Polki chandbali earrings.',                                                                       'CL-007',       'medium',        'yellow',       '👂',       ARRAY['Earring','Bridal'],     100,      145000,          '2026-05-18',       'Polki',           'Pearl',            'Standard',       14),
  ('DES-114', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01'::uuid, 'cccccccc-0001-0001-0001-cccccccccc07'::uuid, 'Pearl & Stone Diamond Cluster Ring', 'Cluster ring with 7 diamonds, princess cut center.',                                              'CL-003',       'low',           'white',        '💍',       ARRAY['Ring'],                 100,       92000,          '2026-05-15',       'Lab-grown',       'None',             'US 6',           10)
) as v(code, board_id, column_id, title, description, client_code, priority, metal, icon, labels, opportunity_pct, budget, due_date, diamond_type, gemstone, size, estimate_hours)
join public.clients c on c.code = v.client_code
on conflict (code) do nothing;

-- =====================================================================
-- INVOICES (11)
-- =====================================================================
insert into public.invoices (invoice_number, client_id, issue_date, due_date, amount, paid, status)
select x.invoice_number, c.id, x.issue_date, x.due_date, x.amount, x.paid, x.status
from (values
  ('INV-2026-0040', 'CL-001'::text, '2026-04-12'::date, '2026-05-12'::date, 245000::numeric, 245000::numeric, 'paid'::text),
  ('INV-2026-0041', 'CL-004',       '2026-04-15',       '2026-05-15',       125000,          125000,          'paid'),
  ('INV-2026-0042', 'CL-001',       '2026-05-01',       '2026-05-31',        78000,               0,          'unpaid'),
  ('INV-2026-0043', 'CL-002',       '2026-05-03',       '2026-05-18',       125000,           75000,          'partial'),
  ('INV-2026-0044', 'CL-005',       '2026-04-20',       '2026-05-20',       380000,               0,          'overdue'),
  ('INV-2026-0045', 'CL-005',       '2026-04-25',       '2026-05-25',       805000,               0,          'overdue'),
  ('INV-2026-0046', 'CL-003',       '2026-04-28',       '2026-05-28',       320000,           60000,          'partial'),
  ('INV-2026-0047', 'CL-003',       '2026-05-08',       '2026-06-07',       470000,               0,          'unpaid'),
  ('INV-2026-0048', 'CL-007',       '2026-05-10',       '2026-06-24',       245000,               0,          'unpaid'),
  ('INV-2026-0049', 'CL-004',       '2026-05-12',       '2026-06-11',       850000,          850000,          'paid'),
  ('INV-2026-0050', 'CL-002',       '2026-05-14',       '2026-05-29',        75000,           75000,          'paid')
) as x(invoice_number, client_code, issue_date, due_date, amount, paid, status)
join public.clients c on c.code = x.client_code
on conflict (invoice_number) do nothing;

-- =====================================================================
-- PAYMENTS (6) - receipt_number is auto-generated by trigger
-- =====================================================================
insert into public.payments (invoice_id, client_id, amount, mode, paid_at)
select i.id, c.id, x.amount, x.mode, x.paid_at::timestamptz
from (values
  ('INV-2026-0040', 'CL-001', 245000::numeric, 'bank_transfer'::text, '2026-04-25'),
  ('INV-2026-0041', 'CL-004', 125000,          'upi',                  '2026-04-30'),
  ('INV-2026-0043', 'CL-002',  75000,          'upi',                  '2026-05-08'),
  ('INV-2026-0046', 'CL-003',  60000,          'cheque',               '2026-05-09'),
  ('INV-2026-0049', 'CL-004', 850000,          'bank_transfer',        '2026-05-13'),
  ('INV-2026-0050', 'CL-002',  75000,          'online_gateway',       '2026-05-14')
) as x(invoice_number, client_code, amount, mode, paid_at)
join public.invoices i on i.invoice_number = x.invoice_number
join public.clients  c on c.code           = x.client_code;

-- =====================================================================
-- DONE - summary
-- =====================================================================
do $$
declare
  c1 int; c2 int; c3 int; c4 int; c5 int; c6 int;
begin
  select count(*) into c1 from public.clients;
  select count(*) into c2 from public.catalog_products;
  select count(*) into c3 from public.boards;
  select count(*) into c4 from public.board_columns;
  select count(*) into c5 from public.cards;
  select count(*) into c6 from public.invoices;
  raise notice '────────────────────────────────';
  raise notice 'Demo data loaded:';
  raise notice '  clients:          %', c1;
  raise notice '  catalog_products: %', c2;
  raise notice '  boards:           %', c3;
  raise notice '  board_columns:    %', c4;
  raise notice '  cards:            %', c5;
  raise notice '  invoices:         %', c6;
  raise notice '────────────────────────────────';
end $$;
