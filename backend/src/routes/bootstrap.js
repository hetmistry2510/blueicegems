// =============================================================
// /api/bootstrap — dev-only one-shot snapshot
// Returns every entity the frontend prototype needs so the in-memory
// DATA store can be hydrated with live Supabase rows on page load.
//
// Not auth-gated (development only). In production this should either
// be removed or wrapped in `requireOwner()` + RLS.
// =============================================================
import { serviceClient } from "../supabase.js";
import config from "../config.js";
import { getSignedDownloadUrl, publicUrlFor } from "../spaces.js";

export default async function bootstrapRoutes(fastify) {
  fastify.get("/", async (req, reply) => {
    // In production this endpoint requires a logged-in user and the
    // response is REDACTED based on their role (see below).
    // In development the dev-bypass user (owner) gets everything.
    const user = config.isProd ? req.requireAuth() : (req.user || { roleId: "owner" });
    const isOwner = user.roleId === "owner";
    const isClient = user.roleId === "client";

    // Parallel fetch all collections
    const [
      clients, pricingTiers,
      catalogCategories, catalogProducts,
      boards, boardColumns, boardMembers,
      cards, cardAssignees, cardWatchers, cardComments, cardChecklists, cardChecklistItems, cardActivity, cardTimeLogs,
      invoices, payments,
      roles, rolePermissions, departments, profiles,
      automationRules,
      cardFiles,
      // Client team members — the table already existed and clients.js
      // already joined it for a single client's detail view, but the
      // bootstrap snapshot never included it, so every client's subUsers
      // list was hardcoded to [] on the frontend regardless of what was
      // actually in the database (see mapClients() in bootstrap.js).
      clientSubUsers,
    ] = await Promise.all([
      serviceClient.from("clients").select("*").order("code"),
      serviceClient.from("pricing_tiers").select("*"),
      serviceClient.from("catalog_categories").select("*").order("sort_order"),
      serviceClient.from("catalog_products").select("*"),
      serviceClient.from("boards").select("*").eq("archived", false),
      serviceClient.from("board_columns").select("*").order("sort_order"),
      serviceClient.from("board_members").select("*"),
      serviceClient.from("cards").select("*").eq("archived", false),
      serviceClient.from("card_assignees").select("*"),
      serviceClient.from("card_watchers").select("*"),
      serviceClient.from("card_comments").select("*").order("created_at", { ascending: false }),
      serviceClient.from("card_checklists").select("*"),
      serviceClient.from("card_checklist_items").select("*"),
      serviceClient.from("card_activity").select("*").order("created_at", { ascending: false }).limit(100),
      serviceClient.from("card_time_logs").select("*"),
      serviceClient.from("invoices").select("*").order("issue_date", { ascending: false }),
      serviceClient.from("payments").select("*").order("paid_at", { ascending: false }),
      serviceClient.from("roles").select("*"),
      serviceClient.from("role_permissions").select("*"),
      serviceClient.from("departments").select("*"),
      serviceClient.from("profiles").select("*"),
      serviceClient.from("automation_rules").select("*"),
      // Card photos/voice-notes/attachments — needed so cards keep their
      // media after a page refresh instead of relying only on the
      // uploading browser's localStorage (see migration 0001).
      serviceClient.from("files").select("*").eq("owner_type", "card"),
      serviceClient.from("client_sub_users").select("*"),
    ]);


    // Surface any errors
    const errs = [
      ["clients", clients.error], ["pricing_tiers", pricingTiers.error],
      ["catalog_categories", catalogCategories.error], ["catalog_products", catalogProducts.error],
      ["boards", boards.error], ["board_columns", boardColumns.error],
      ["cards", cards.error], ["invoices", invoices.error], ["payments", payments.error],
      ["roles", roles.error], ["role_permissions", rolePermissions.error],
      ["departments", departments.error], ["profiles", profiles.error],
      ["files", cardFiles.error], ["client_sub_users", clientSubUsers.error],
    ].filter(([, e]) => e);
    if (errs.length) {
      reply.code(500);
      return { error: "load_failed", details: errs.map(([t, e]) => `${t}: ${e.message}`) };
    }

    // ---------- Role-based redaction ----------
    let outClients   = clients.data ?? [];
    let outCards     = cards.data ?? [];
    let outInvoices  = invoices.data ?? [];
    let outPayments  = payments.data ?? [];
    let outProducts  = catalogProducts.data ?? [];
    let outProfiles  = profiles.data ?? [];
    let outTimeLogs  = cardTimeLogs.data ?? [];

    if (!isOwner) {
      // Hide client PII from non-owner staff (they see codes only via the UI helpers,
      // but we also strip it at the source for defense in depth).
      outClients = outClients.map(c => isClient
        ? c // client role filtered below to their own row
        : { ...c, name: c.code, contact: null, email: null, phone: null, city: null });
      // Hide salary data
      outProfiles = outProfiles.map(p => ({ ...p, hourly_cost: 0 }));
    }

    let outFiles = cardFiles.data ?? [];
    // Same redaction pattern as clients themselves above: non-owner staff
    // see names/roles but not contact PII.
    let outSubUsers = (clientSubUsers.data ?? []).map(su => isOwner
      ? su
      : { ...su, email: null });
    // Resolve each file's actual playable/viewable URL server-side (signed
    // URLs require Spaces credentials the browser doesn't have). Done once
    // here at bootstrap time rather than per-card on demand.
    outFiles = await Promise.all(outFiles.map(async f => {
      let url = null;
      try {
        url = f.visibility === "public" ? publicUrlFor(f.spaces_key) : await getSignedDownloadUrl(f.spaces_key);
      } catch (e) {
        url = null; // e.g. local-dev fallback file with no real Spaces key
      }
      return { ...f, url };
    }));

    if (isClient) {
      // Resolve their client id and filter everything to their own data
      const { data: link } = await serviceClient.from("client_sub_users")
        .select("client_id").eq("auth_user_id", user.id).eq("is_active", true).limit(1).maybeSingle();
      const myClientId = link?.client_id || null;
      outClients  = (clients.data ?? []).filter(c => c.id === myClientId);
      outCards    = outCards.filter(c => c.client_id === myClientId);
      outInvoices = outInvoices.filter(i => i.client_id === myClientId);
      outPayments = outPayments.filter(p => p.client_id === myClientId);
      outProducts = outProducts.filter(p => p.status === "active" && p.client_visible !== false);
      outProfiles = outProfiles.map(p => ({ ...p, name: p.code || "Staff", email: null, phone: null, hourly_cost: 0 }));
      outTimeLogs = []; // never expose staff time logs to clients
      outSubUsers = outSubUsers.filter(su => su.client_id === myClientId);
    }

    // Scope files to whatever set of cards is actually being returned
    // (archived cards are excluded from `cards`, so exclude their files too).
    const visibleCardIds = new Set(outCards.map(c => c.id));
    outFiles = outFiles.filter(f => visibleCardIds.has(f.owner_id));

    return {
      clients:           outClients,
      pricingTiers:      pricingTiers.data ?? [],
      catalogCategories: catalogCategories.data ?? [],
      catalogProducts:   outProducts,
      boards:            boards.data ?? [],
      boardColumns:      boardColumns.data ?? [],
      boardMembers:      boardMembers.data ?? [],
      cards:             outCards,
      cardFiles:         outFiles,
      cardAssignees:     cardAssignees.data ?? [],
      cardWatchers:      cardWatchers.data ?? [],
      cardComments:      cardComments.data ?? [],
      cardChecklists:    cardChecklists.data ?? [],
      cardChecklistItems: cardChecklistItems.data ?? [],
      cardActivity:      cardActivity.data ?? [],
      cardTimeLogs:      outTimeLogs,
      invoices:          outInvoices,
      payments:          outPayments,
      roles:             roles.data ?? [],
      rolePermissions:   rolePermissions.data ?? [],
      departments:       departments.data ?? [],
      profiles:          outProfiles,
      automationRules:   automationRules.data ?? [],
      clientSubUsers:    outSubUsers,
      _meta: { generated_at: new Date().toISOString(), source: "supabase", env: config.env, redacted: !isOwner },
    };
  });
}