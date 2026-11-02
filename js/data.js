/* ===========================================
   Aurum ERP - Static Mock Data
   =========================================== */

const DATA = { 


  // -------- Users / Team --------
  users: [
    { id: "u1", name: "Aarav Mehta", role: "owner", monthlysalary: 100000, initials: "AM", color: "#1e2a5e", email: "aarav@aurumjewels.in"},
    { id: "u2", name: "Priya Shah", role: "sales", monthlysalary: 40000, initials: "PS", color: "#b46b00", email: "priya@aurumjewels.in"},
    { id: "u3", name: "Vikram Joshi", role: "sales", monthlysalary: 40000, initials: "VJ", color: "#a87a1e", email: "vikram@aurumjewels.in"},
    { id: "u4", name: "Neha Kapoor", role: "hod", monthlysalary: 70000, initials: "NK", color: "#6d28d9", email: "neha@aurumjewels.in",},
    { id: "u5", name: "Riya Patel", role: "designer", monthlysalary: 35000, initials: "RP", color: "#117a4d", email: "riya@aurumjewels.in", specialty: ["rings", "bridal"], hourlyCost: 850},
    { id: "u6", name: "Karan Singh", role: "designer", monthlysalary: 45000, initials: "KS", color: "#1a5fb4", email: "karan@aurumjewels.in", specialty: ["necklaces", "pendants"], hourlyCost: 950},
    { id: "u7", name: "Anjali Rao", role: "designer", monthlysalary:30000, initials: "AR", color: "#b3261e", email: "anjali@aurumjewels.in", specialty: ["earrings", "bracelets"], hourlyCost: 780},
    { id: "u8", name: "Dev Sharma", role: "designer", monthlysalry:40000, initials: "DS", color: "#0f766e", email: "dev@aurumjewels.in", specialty: ["bridal", "necklaces"], hourlyCost: 900},
    { id: "u9", name: "Meera Iyer", role: "accountant", monthlysalary:50000, initials: "MI", color: "#1a5fb4", email: "meera@aurumjewels.in"},
  ],
  // -------- Attendance --------
  attendance: [],

  // -------- Client-assigned tasks (client → their own team members) --------
  // Populated from localStorage by client-portal.js on load (see rehydrateClientTasks)
  clientTasks: [],

  // -------- Clients --------
  clients: [
    {
      id: "c1", code: "CL-001", name: "Indi Jewels",
      contact: "Rakesh Indi", email: "rakesh@indijewels.com", phone: "+91 98765 12345",
      city: "Mumbai", tier: "Wholesale-A",
      creditLimit: 1500000, outstanding: 685000, terms: "Net 30",
      since: "2022-03-14", status: "active",
      subUsers: [
        { id: "su1", name: "Amit Indi", email: "amit@indijewels.com", password: "Amit@123",
          permissions: { view: true, editor: true, delete: false, payment: false, invoice: true, archive: false }, active: true, createdAt: "2026-01-10" },
        { id: "su2", name: "Sonal Indi", email: "sonal@indijewels.com", password: "Sonal@123",
          permissions: { view: true, editor: false, delete: false, payment: false, invoice: false, archive: false }, active: true, createdAt: "2026-02-04" },
      ],
    },
    {
      id: "c2", code: "CL-002", name: "Tanvi Boutique",
      contact: "Tanvi Mehra", email: "tanvi@tanviboutique.com", phone: "+91 98765 67890",
      city: "Delhi", tier: "Retail",
      creditLimit: 500000, outstanding: 125000, terms: "Net 15",
      since: "2023-08-02", status: "active",
      subUsers: [],
    },
    {
      id: "c3", code: "CL-003", name: "Pearl & Stone Co.",
      contact: "Aditya Verma", email: "aditya@pearlstone.in", phone: "+91 98123 45678",
      city: "Jaipur", tier: "Wholesale-B",
      creditLimit: 800000, outstanding: 790000, terms: "Net 30",
      since: "2021-11-20", status: "active",
      subUsers: [
        { id: "su3", name: "Riya Verma", email: "riya@pearlstone.in", password: "Riya@123",
          permissions: { view: true, editor: true, delete: true, payment: true, invoice: true, archive: true }, active: true, createdAt: "2025-11-20" },
      ],
    },
    {
      id: "c4", code: "CL-004", name: "Heritage Jewellers",
      contact: "Sunita Heritage", email: "sunita@heritage.in", phone: "+91 98567 89012",
      city: "Ahmedabad", tier: "VIP",
      creditLimit: 3000000, outstanding: 0, terms: "Net 30",
      since: "2020-01-08", status: "active",
      subUsers: [],
    },
    {
      id: "c5", code: "CL-005", name: "Lotus Bridal",
      contact: "Kavya Lotus", email: "kavya@lotusbridal.com", phone: "+91 98345 67890",
      city: "Bangalore", tier: "Wholesale-A",
      creditLimit: 1200000, outstanding: 1185000, terms: "Net 30",
      since: "2023-02-17", status: "credit-hold",
      subUsers: [],
    },
    {
      id: "c6", code: "CL-006", name: "Saachi Designs",
      contact: "Saachi Reddy", email: "saachi@saachidesigns.in", phone: "+91 98876 54321",
      city: "Hyderabad", tier: "Retail",
      creditLimit: 0, outstanding: 0, terms: "Advance only",
      since: "2024-05-11", status: "active",
      subUsers: [],
    },
    {
      id: "c7", code: "CL-007", name: "Royal Gold House",
      contact: "Vivek Singhania", email: "vivek@royalgold.in", phone: "+91 98234 56789",
      city: "Kolkata", tier: "Wholesale-B",
      creditLimit: 900000, outstanding: 245000, terms: "Net 45",
      since: "2022-09-30", status: "active",
      subUsers: [],
    },
  ],

  // Pricing tiers
  pricingTiers: [
    { id: "retail", name: "Retail", discount: 0 },
    { id: "ws-a", name: "Wholesale-A", discount: 10 },
    { id: "ws-b", name: "Wholesale-B", discount: 15 },
    { id: "vip", name: "VIP", discount: 22 },
  ],

  // -------- Catalog --------
  catalog: [
    { id: "p1", sku: "AUR-R-001", name: "Solitaire Halo Ring", category: "Ring", metal: "yellow", icon: "💍", basePrice: 85000, stones: "Natural Diamond 0.75ct" },
    { id: "p2", sku: "AUR-R-002", name: "Eternity Band", category: "Ring", metal: "white", icon: "💍", basePrice: 62000, stones: "Lab Diamond 1.2ct total" },
    { id: "p3", sku: "AUR-N-001", name: "Riviera Necklace", category: "Necklace", metal: "yellow", icon: "📿", basePrice: 245000, stones: "Natural Diamonds 3.5ct" },
    { id: "p4", sku: "AUR-N-002", name: "Polki Choker Set", category: "Necklace", metal: "yellow", icon: "📿", basePrice: 385000, stones: "Polki, Uncut" },
    { id: "p5", sku: "AUR-E-001", name: "Chandelier Earrings", category: "Earring", metal: "rose", icon: "👂", basePrice: 145000, stones: "Ruby & Diamond" },
    { id: "p6", sku: "AUR-E-002", name: "Pearl Drop Earrings", category: "Earring", metal: "white", icon: "👂", basePrice: 38000, stones: "South Sea Pearl" },
    { id: "p7", sku: "AUR-P-001", name: "Solitaire Pendant", category: "Pendant", metal: "white", icon: "📍", basePrice: 52000, stones: "Lab Diamond 0.5ct" },
    { id: "p8", sku: "AUR-B-001", name: "Tennis Bracelet", category: "Bracelet", metal: "white", icon: "💎", basePrice: 198000, stones: "Diamonds 2.0ct" },
    { id: "p9", sku: "AUR-B-002", name: "Bangle Pair (22k)", category: "Bracelet", metal: "yellow", icon: "💎", basePrice: 125000, stones: "Plain Gold" },
    { id: "p10", sku: "AUR-R-003", name: "Cocktail Emerald Ring", category: "Ring", metal: "yellow", icon: "💍", basePrice: 178000, stones: "Emerald 2.4ct" },
    { id: "p11", sku: "AUR-N-003", name: "Mangalsutra Modern", category: "Necklace", metal: "yellow", icon: "📿", basePrice: 78000, stones: "Black Beads + Diamond" },
    { id: "p12", sku: "AUR-E-003", name: "Stud Pair Classic", category: "Earring", metal: "yellow", icon: "👂", basePrice: 42000, stones: "Diamond 0.25ct each" },
  ],

  // -------- Kanban cards --------
  // statuses: new, sales, progress, done, change, confirmed, shipping
  cards: [
    {
      id: "DES-101", title: "Indi Bridal Necklace Set", clientId: "c1", clientName: "Indi Jewels",
      status: "new", priority: "high", metal: "yellow", icon: "📿",
      labels: ["Bridal", "Necklace"], assignees: [], opportunity: 35,
      budget: 450000, dueDate: "2026-06-15", createdAt: "2026-05-12",
      description: "Bridal necklace with matching earrings. Heavy polki work, traditional design with modern touch.",
      diamondType: "Natural", gemstone: "Emerald", size: "Standard", estimateHrs: 18,
      hasVoiceNote: true,
      approvalStatus: "pending", // pending | approved | rejected - set on client-submitted requests
      clientCode: "CL-001",
      comments: [
        { author: "Rakesh Indi", time: "2 days ago", text: "Please ensure the chandbalis match the necklace pattern." },
      ],
      activity: [
        { time: "2 days ago", text: "Card created from voice submission by Rakesh Indi" },
      ],
    },
    {
      id: "DES-102", title: "Tanvi Solitaire Engagement Ring", clientId: "c2", clientName: "Tanvi Boutique",
      status: "new", priority: "urgent", metal: "white", icon: "💍",
      labels: ["Ring", "Bridal"], assignees: [], opportunity: 50,
      budget: 195000, dueDate: "2026-05-30", createdAt: "2026-05-13",
      description: "1.5ct solitaire engagement ring with halo, six prong setting.",
      diamondType: "Lab-grown", gemstone: "None", size: "US 6.5", estimateHrs: 12,
      hasVoiceNote: true,
      approvalStatus: "pending", // pending | approved | rejected - set on client-submitted requests
      clientCode: "CL-002",
      comments: [],
      activity: [{ time: "1 day ago", text: "Card created" }],
    },
    {
      id: "DES-103", title: "Pearl & Stone Riviera Chain", clientId: "c3", clientName: "Pearl & Stone Co.",
      status: "sales", priority: "medium", metal: "yellow", icon: "📿",
      labels: ["Necklace"], assignees: ["u2"], opportunity: 30,
      budget: 280000, dueDate: "2026-07-01", createdAt: "2026-05-10",
      description: "Classic riviera diamond chain, 18 inches.",
      diamondType: "Natural", gemstone: "None", size: "18\"", estimateHrs: 20,
      approvalStatus: "pending", // pending | approved | rejected - set on client-submitted requests
      clientCode: "CL-003",
      comments: [
        { author: "Priya Shah", time: "1 day ago", text: "Awaiting client confirmation on diamond clarity grade." },
      ],
      activity: [
        { time: "3 days ago", text: "Card created" },
        { time: "1 day ago", text: "Priya Shah set opportunity value to 30%" },
      ],
    },
    {
      id: "DES-104", title: "Heritage Polki Set", clientId: "c4", clientName: "Heritage Jewellers",
      status: "sales", priority: "high", metal: "yellow", icon: "📿",
      labels: ["Bridal", "Necklace"], assignees: ["u3"], opportunity: 60,
      budget: 850000, dueDate: "2026-08-20", createdAt: "2026-05-08",
      description: "Full polki bridal set - necklace, earrings, maang tikka, nath.",
      diamondType: "Polki", gemstone: "Pearl, Ruby", size: "Standard", estimateHrs: 48,
      approvalStatus: "pending", // pending | approved | rejected - set on client-submitted requests
      clientCode: "CL-004",
      comments: [],
      activity: [
        { time: "5 days ago", text: "Card created" },
        { time: "2 days ago", text: "Vikram Joshi sent for approval" },
      ],
    },
    {
      id: "DES-105", title: "Lotus Bridal Choker", clientId: "c5", clientName: "Lotus Bridal",
      status: "progress", priority: "high", metal: "yellow", icon: "📿",
      labels: ["Bridal", "Necklace"], assignees: ["u6"], opportunity: 80,
      budget: 380000, dueDate: "2026-06-25", createdAt: "2026-05-01",
      description: "Statement choker with detachable pendant, kundan with pearl accents.",
      diamondType: "Polki", gemstone: "Pearl", size: "Standard", estimateHrs: 28,
      actualHrs: 14,
      phase: "CAD",
      timelogs: [
        { user: "u6", date: "2026-05-12", hours: 4.5, billable: true, note: "Initial CAD sketches" },
        { user: "u6", date: "2026-05-13", hours: 5.0, billable: true, note: "Refined choker pattern" },
        { user: "u6", date: "2026-05-14", hours: 4.5, billable: true, note: "Pendant design" },
      ],
      comments: [
        { author: "Neha Kapoor", time: "4 days ago", text: "Karan, please align pearl pattern with reference image." },
      ],
      activity: [
        { time: "12 days ago", text: "Card created" },
        { time: "10 days ago", text: "Approved by Priya Shah" },
        { time: "10 days ago", text: "Neha Kapoor assigned to Karan Singh (28h estimate)" },
      ],
    },
    {
      id: "DES-106", title: "Indi Diamond Studs Pair", clientId: "c1", clientName: "Indi Jewels",
      status: "progress", priority: "medium", metal: "white", icon: "👂",
      labels: ["Earring"], assignees: ["u7"], opportunity: 75,
      budget: 85000, dueDate: "2026-06-10", createdAt: "2026-05-04",
      description: "Diamond stud earrings, 0.5ct each, pressure-set.",
      diamondType: "Natural", gemstone: "None", size: "Standard", estimateHrs: 8,
      actualHrs: 5.5,
      phase: "CAD",
      timelogs: [
        { user: "u7", date: "2026-05-13", hours: 3.0, billable: true, note: "CAD prototype" },
        { user: "u7", date: "2026-05-14", hours: 2.5, billable: true, note: "Setting detail" },
      ],
      comments: [],
      activity: [{ time: "8 days ago", text: "Assigned to Anjali Rao by Neha Kapoor" }],
    },
    {
      id: "DES-107", title: "Royal Gold Tennis Bracelet", clientId: "c7", clientName: "Royal Gold House",
      status: "progress", priority: "medium", metal: "white", icon: "💎",
      labels: ["Bracelet"], assignees: ["u5"], opportunity: 65,
      budget: 220000, dueDate: "2026-06-05", createdAt: "2026-05-03",
      description: "Tennis bracelet, 7 inches, channel-set diamonds, 2.5ct total.",
      diamondType: "Lab-grown", gemstone: "None", size: "7\"", estimateHrs: 16,
      actualHrs: 11,
      phase: "Wax",
      timelogs: [
        { user: "u5", date: "2026-05-10", hours: 4.0, billable: true, note: "CAD finalized" },
        { user: "u5", date: "2026-05-12", hours: 3.5, billable: true, note: "Wax model" },
        { user: "u5", date: "2026-05-14", hours: 3.5, billable: true, note: "Setting refinement" },
      ],
      comments: [],
      activity: [{ time: "10 days ago", text: "Assigned to Riya Patel" }],
    },
    {
      id: "DES-108", title: "Pearl Drops Custom", clientId: "c3", clientName: "Pearl & Stone Co.",
      status: "done", priority: "medium", metal: "rose", icon: "👂",
      labels: ["Earring"], assignees: ["u7"], opportunity: 70,
      budget: 65000, dueDate: "2026-05-20", createdAt: "2026-04-28",
      description: "South Sea pearl drop earrings with diamond accents.",
      diamondType: "Natural", gemstone: "Pearl", size: "Standard", estimateHrs: 10,
      actualHrs: 9.5,
      timelogs: [{ user: "u7", date: "2026-05-08", hours: 9.5, billable: true, note: "Full design + 3D render" }],
      comments: [
        { author: "Anjali Rao", time: "yesterday", text: "Renders ready for client review." },
      ],
      activity: [
        { time: "2 days ago", text: "Anjali Rao marked Design Done" },
        { time: "yesterday", text: "Priya Shah forwarded preview to client" },
      ],
    },
    {
      id: "DES-109", title: "Heritage Mangalsutra Modern", clientId: "c4", clientName: "Heritage Jewellers",
      status: "done", priority: "low", metal: "yellow", icon: "📿",
      labels: ["Necklace"], assignees: ["u8"], opportunity: 80,
      budget: 95000, dueDate: "2026-05-25", createdAt: "2026-04-25",
      description: "Modern mangalsutra with diamond V-pendant, 18 inches.",
      diamondType: "Lab-grown", gemstone: "None", size: "18\"", estimateHrs: 12,
      actualHrs: 12.5,
      timelogs: [{ user: "u8", date: "2026-05-05", hours: 12.5, billable: true, note: "Complete design" }],
      comments: [],
      activity: [{ time: "3 days ago", text: "Dev Sharma marked Design Done" }],
    },
    {
      id: "DES-110", title: "Tanvi Cocktail Ring Revision", clientId: "c2", clientName: "Tanvi Boutique",
      status: "change", priority: "high", metal: "yellow", icon: "💍",
      labels: ["Ring", "Custom"], assignees: ["u5"], opportunity: 55,
      budget: 165000, dueDate: "2026-06-08", createdAt: "2026-04-22",
      description: "Client wants emerald cabochon instead of faceted, and slightly smaller halo.",
      diamondType: "Natural", gemstone: "Emerald", size: "US 7", estimateHrs: 10,
      actualHrs: 8,
      changeNotes: "Switch emerald to cabochon cut. Reduce halo diamonds from 16 to 12.",
      comments: [
        { author: "Priya Shah", time: "yesterday", text: "Riya, please prioritize this revision - client wants by Friday." },
      ],
      activity: [
        { time: "yesterday", text: "Tanvi Mehra requested changes" },
        { time: "yesterday", text: "Priya Shah moved to Design Changes" },
      ],
    },
    {
      id: "DES-111", title: "Indi Anniversary Pendant", clientId: "c1", clientName: "Indi Jewels",
      status: "confirmed", priority: "medium", metal: "white", icon: "📍",
      labels: ["Pendant"], assignees: ["u6"], opportunity: 100,
      budget: 78000, dueDate: "2026-06-01", createdAt: "2026-04-18",
      description: "Heart-shaped solitaire pendant for anniversary order.",
      diamondType: "Lab-grown", gemstone: "None", size: "Standard", estimateHrs: 8,
      actualHrs: 7.5,
      finalPrice: 78000,
      timelogs: [{ user: "u6", date: "2026-04-30", hours: 7.5, billable: true, note: "Full design" }],
      comments: [],
      activity: [
        { time: "10 days ago", text: "Card confirmed by client" },
        { time: "10 days ago", text: "Invoice INV-2026-0042 auto-generated" },
      ],
    },
    {
      id: "DES-112", title: "Heritage Bangle Pair", clientId: "c4", clientName: "Heritage Jewellers",
      status: "confirmed", priority: "low", metal: "yellow", icon: "💎",
      labels: ["Bracelet"], assignees: ["u8"], opportunity: 100,
      budget: 125000, dueDate: "2026-06-12", createdAt: "2026-04-15",
      description: "Plain gold bangle pair, 22k, 50g total.",
      diamondType: "None", gemstone: "None", size: "2.6\"", estimateHrs: 6,
      actualHrs: 5.5,
      finalPrice: 125000,
      timelogs: [{ user: "u8", date: "2026-04-26", hours: 5.5, billable: true, note: "CAD + casting prep" }],
      comments: [],
      activity: [{ time: "14 days ago", text: "Confirmed by Heritage Jewellers" }],
    },
    {
      id: "DES-113", title: "Royal Polki Earrings", clientId: "c7", clientName: "Royal Gold House",
      status: "shipping", priority: "medium", metal: "yellow", icon: "👂",
      labels: ["Earring", "Bridal"], assignees: ["u7"], opportunity: 100,
      budget: 145000, dueDate: "2026-05-18", createdAt: "2026-04-05",
      description: "Polki chandbali earrings.",
      diamondType: "Polki", gemstone: "Pearl", size: "Standard", estimateHrs: 14,
      actualHrs: 14,
      finalPrice: 145000,
      tracking: { courier: "BlueDart", number: "BD8723451209", expected: "2026-05-19" },
      timelogs: [{ user: "u7", date: "2026-04-22", hours: 14, billable: true, note: "Complete design + handover to production" }],
      comments: [],
      activity: [
        { time: "5 days ago", text: "Production complete" },
        { time: "5 days ago", text: "Shipping details added" },
      ],
    },
    {
      id: "DES-114", title: "Pearl & Stone Diamond Cluster Ring", clientId: "c3", clientName: "Pearl & Stone Co.",
      status: "shipping", priority: "low", metal: "white", icon: "💍",
      labels: ["Ring"], assignees: ["u5"], opportunity: 100,
      budget: 92000, dueDate: "2026-05-15", createdAt: "2026-04-02",
      description: "Cluster ring with 7 diamonds, princess cut center.",
      diamondType: "Lab-grown", gemstone: "None", size: "US 6", estimateHrs: 10,
      actualHrs: 10,
      finalPrice: 92000,
      tracking: { courier: "DTDC", number: "DT112233445", expected: "2026-05-16" },
      timelogs: [{ user: "u5", date: "2026-04-18", hours: 10, billable: true, note: "Full design" }],
      comments: [],
      activity: [{ time: "3 days ago", text: "Shipped via DTDC" }],
    },
  ],

  // -------- Invoices --------
  invoices: [
    { id: "INV-2026-0040", clientId: "c1", clientName: "Indi Jewels", date: "2026-04-12", dueDate: "2026-05-12", amount: 245000, paid: 245000, status: "paid", items: 3 },
    { id: "INV-2026-0041", clientId: "c4", clientName: "Heritage Jewellers", date: "2026-04-15", dueDate: "2026-05-15", amount: 125000, paid: 125000, status: "paid", items: 1 },
    { id: "INV-2026-0042", clientId: "c1", clientName: "Indi Jewels", date: "2026-05-01", dueDate: "2026-05-31", amount: 78000, paid: 0, status: "unpaid", items: 1 },
    { id: "INV-2026-0043", clientId: "c2", clientName: "Tanvi Boutique", date: "2026-05-03", dueDate: "2026-05-18", amount: 125000, paid: 75000, status: "partial", items: 2 },
    { id: "INV-2026-0044", clientId: "c5", clientName: "Lotus Bridal", date: "2026-04-20", dueDate: "2026-05-20", amount: 380000, paid: 0, status: "overdue", items: 1 },
    { id: "INV-2026-0045", clientId: "c5", clientName: "Lotus Bridal", date: "2026-04-25", dueDate: "2026-05-25", amount: 805000, paid: 0, status: "overdue", items: 4 },
    { id: "INV-2026-0046", clientId: "c3", clientName: "Pearl & Stone Co.", date: "2026-04-28", dueDate: "2026-05-28", amount: 320000, paid: 60000, status: "partial", items: 2 },
    { id: "INV-2026-0047", clientId: "c3", clientName: "Pearl & Stone Co.", date: "2026-05-08", dueDate: "2026-06-07", amount: 470000, paid: 0, status: "unpaid", items: 3 },
    { id: "INV-2026-0048", clientId: "c7", clientName: "Royal Gold House", date: "2026-05-10", dueDate: "2026-06-24", amount: 245000, paid: 0, status: "unpaid", items: 1 },
    { id: "INV-2026-0049", clientId: "c4", clientName: "Heritage Jewellers", date: "2026-05-12", dueDate: "2026-06-11", amount: 850000, paid: 850000, status: "paid", items: 4 },
    { id: "INV-2026-0050", clientId: "c2", clientName: "Tanvi Boutique", date: "2026-05-14", dueDate: "2026-05-29", amount: 75000, paid: 75000, status: "paid", items: 1 },
  ],

  // -------- Payments --------
  payments: [
    { id: "PAY-001", date: "2026-04-25", clientId: "c1", clientName: "Indi Jewels", amount: 245000, mode: "Bank Transfer", invoice: "INV-2026-0040" },
    { id: "PAY-002", date: "2026-04-30", clientId: "c4", clientName: "Heritage Jewellers", amount: 125000, mode: "UPI", invoice: "INV-2026-0041" },
    { id: "PAY-003", date: "2026-05-08", clientId: "c2", clientName: "Tanvi Boutique", amount: 75000, mode: "UPI", invoice: "INV-2026-0043" },
    { id: "PAY-004", date: "2026-05-09", clientId: "c3", clientName: "Pearl & Stone Co.", amount: 60000, mode: "Cheque", invoice: "INV-2026-0046" },
    { id: "PAY-005", date: "2026-05-13", clientId: "c4", clientName: "Heritage Jewellers", amount: 850000, mode: "Bank Transfer", invoice: "INV-2026-0049" },
    { id: "PAY-006", date: "2026-05-14", clientId: "c2", clientName: "Tanvi Boutique", amount: 75000, mode: "Online Gateway", invoice: "INV-2026-0050" },
  ],

  // Notifications
  notifications: [],

  // -------- Automation rules --------
  automations: [
    { id: "a1", trigger: "Sales approves design", action: "Move to 'Design in Progress' → Notify HOD", active: true },
    { id: "a2", trigger: "Sales approval pending > 1 day", action: "Send reminder to assigned salesperson", active: true },
    { id: "a3", trigger: "Sales approval pending > 2 days", action: "Escalate to manager + Owner", active: true },
    { id: "a4", trigger: "Designer marks Done", action: "Move to 'Design Done' → Notify Sales", active: true },
    { id: "a5", trigger: "Client confirms order", action: "Move to 'Confirmed Order' → Auto-generate invoice", active: true },
    { id: "a6", trigger: "Customer reaches 80% credit", action: "Notify Owner + Sales", active: true },
    { id: "a7", trigger: "Customer exceeds credit limit", action: "Block order → Set 'Credit Hold' → Notify Owner", active: true },
    { id: "a8", trigger: "Payment received", action: "Update outstanding + auto-release held orders", active: true },
    { id: "a9", trigger: "Invoice overdue", action: "Send reminder day 1, 7, 14, 30", active: true },
    { id: "a10", trigger: "Shipping tracking added", action: "Notify client via SMS + Email", active: true },
  ],
};

// Status meta (column definitions)
const STATUS_COLUMNS = [
  { id: "new", name: "New Design", color: "#6b7280" },
  { id: "sales", name: "Sales Approval", color: "#b46b00" },
  { id: "progress", name: "Design in Progress", color: "#1a5fb4" },
  { id: "done", name: "Design Done", color: "#117a4d" },
  { id: "change", name: "Design Changes", color: "#b3261e" },
  { id: "confirmed", name: "Confirmed Order", color: "#6d28d9" },
  { id: "shipping", name: "Shipping Details", color: "#0f766e" },
];

// Helpers
function inr(n) {
  if (n == null) return "-";
  return "$" + Number(n).toLocaleString("en-US");
}
const usd = inr;
const fmtCurrency = inr;
function userById(id) { return DATA.users.find(u => u.id === id); }
function clientById(id) { return DATA.clients.find(c => c.id === id); }
function statusMeta(id) { return STATUS_COLUMNS.find(s => s.id === id); }
function fmtDate(d) {
  if (!d) return "";
  const dt = new Date(d);
  return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}
function daysFromNow(d) {
  const dt = new Date(d);
  const today = new Date("2026-05-15");
  return Math.round((dt - today) / (1000 * 60 * 60 * 24));
}

// Compute aggregate stats
DATA.computed = {
  totalCards: DATA.cards.length,
  cardsByStatus: STATUS_COLUMNS.map(s => ({
    ...s,
    count: DATA.cards.filter(c => c.status === s.id).length
  })),
  totalReceivables: DATA.invoices.reduce((s, i) => s + (i.amount - i.paid), 0),
  totalRevenue: DATA.invoices.reduce((s, i) => s + i.paid, 0),
  overdueCount: DATA.invoices.filter(i => i.status === "overdue").length,
  pipelineValue: DATA.cards
    .filter(c => ["new", "sales", "progress", "done", "change"].includes(c.status))
    .reduce((s, c) => s + (c.budget * (c.opportunity || 0) / 100), 0),
  totalDesignHours: DATA.cards.reduce((s, c) => s + (c.actualHrs || 0), 0),
};
function calculatePayroll(user) {

  const records = DATA.attendance.filter(a =>
    a.userId === user.id
  );

  const presentDays = records.length;

  const absentDays = Math.max(0, 26 - presentDays);

  const totalWorkedHours = records.reduce(
    (sum, r) => sum + Number(r.workedHours || 0),
    0
  );

  const requiredHours = 26 * 8;

  const hourlyRate =
    user.monthlysalary / requiredHours;

  const payableSalary =
    Math.round(hourlyRate * totalWorkedHours);

  return {
    presentDays,
    absentDays,
    totalWorkedHours,
    payableSalary
  };
}

const METALS = [
  { value: "925-silver", label: "925 Silver" },
  { value: "9k", label: "9K Gold" },
  { value: "10k", label: "10K Gold" },
  { value: "14k", label: "14K Gold" },
  { value: "18k", label: "18K Gold" },
  { value: "22k", label: "22K Gold" },
  { value: "platinum", label: "Platinum" },
  { value: "titanium", label: "Titanium" },
  { value: "brass", label: "Brass" },
  { value: "steel", label: "Steel" },
];

const METAL_LABELS = {
  yellow: "Yellow Gold",
  white: "White Gold",
  rose: "Rose Gold",
  silver: "Silver",
  gold: "Gold",
};
METALS.forEach(m => { METAL_LABELS[m.value] = m.label; });

function metalLabel(value) {
  if (!value) return "";
  const key = String(value);
  if (METAL_LABELS[key]) return METAL_LABELS[key];
  const lower = key.toLowerCase();
  const hit = METALS.find(m => m.value === lower || m.label.toLowerCase() === lower);
  return hit ? hit.label : key;
}

function metalOptions(selected) {
  const current = selected || "";
  const items = METALS.slice();
  if (current && !items.some(m => m.value === current)) {
    items.unshift({ value: current, label: metalLabel(current) });
  }
  return items.map(m => {
    const safe = String(m.value).replace(/"/g, "&quot;");
    return `<option value="${safe}"${m.value === current ? " selected" : ""}>${m.label}</option>`;
  }).join("");
}

const STONE_TYPES = [
  "CZ",
  "Moissanite",
  "CVD",
  "Natural A3",
  "Natural A4",
  "Black Natural",
];

const DIAMOND_TYPES = [
  "Natural",
  "Lab-grown",
  "Polki",
  "Moissanite",
  "CZ",
  "CVD",
  "Natural A3",
  "Natural A4",
  "Black Natural",
  "None",
];

function _optionList(items, selected, placeholder) {
  const current = selected || "";
  const list = items.slice();
  if (current && !list.includes(current)) list.unshift(current);
  const blank = placeholder
    ? `<option value=""${!current ? " selected" : ""}>${placeholder}</option>`
    : "";
  return blank + list.map(s => {
    const safe = String(s).replace(/"/g, "&quot;");
    return `<option value="${safe}"${s === current ? " selected" : ""}>${s}</option>`;
  }).join("");
}

function stoneTypeOptions(selected) {
  return _optionList(STONE_TYPES, selected, "Choose stone type");
}

function diamondTypeOptions(selected) {
  const items = DIAMOND_TYPES.slice();
  if (!items.includes("-")) items.push("-");
  return _optionList(items, selected || "Natural");
}