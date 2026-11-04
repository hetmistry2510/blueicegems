// =============================================================
// /api/bootstrap - dev-only one-shot snapshot
// Returns every entity the frontend prototype needs so the in-memory
// DATA store can be hydrated with live Supabase rows on page load.
//
// Not auth-gated (development only). In production this should either
// be removed or wrapped in `requireOwner()` + RLS.
// =============================================================
import { serviceClient } from "../supabase.js";
import config from "../config.js";
import { clientIdForUser } from "../helpers.js";
import { syncClientProductBoards } from "../services/product-steps.js";
import { applyCardSpecs } from "../services/card-specs.js";
import { getSignedDownloadUrl, publicUrlFor, localFileUrl } from "../spaces.js";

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
      invoiceItems,
      invoiceFiles,
      // Client team members - the table already existed and clients.js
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
      // Card photos/voice-notes/attachments - needed so cards keep their
      // media after a page refresh instead of relying only on the
      // uploading browser's localStorage (see migration 0001).
      serviceClient.from("files").select("*").eq("owner_type", "card"),
      serviceClient.from("invoice_items").select("*"),
      serviceClient.from("files").select("*").eq("owner_type", "invoice"),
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
      ["files", cardFiles.error], ["invoice_items", invoiceItems.error],
      ["invoice_files", invoiceFiles.error], ["client_sub_users", clientSubUsers.error],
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
    let outProfiles  = (profiles.data ?? []).filter(p => p.is_active !== false);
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
    // see names/roles but not contact PII. A logged-in client keeps their
    // own team emails (filtered below).
    let outSubUsers = (clientSubUsers.data ?? []).map(su => isOwner || isClient
      ? su
      : { ...su, email: null });
    let outBoards = boards.data ?? [];
    let outBoardColumns = boardColumns.data ?? [];
    let outBoardMembers = boardMembers.data ?? [];
    let outAssignees = cardAssignees.data ?? [];
    let outWatchers = cardWatchers.data ?? [];
    let outComments = cardComments.data ?? [];
    let outChecklists = cardChecklists.data ?? [];
    let outChecklistItems = cardChecklistItems.data ?? [];
    let outActivity = cardActivity.data ?? [];
    let outAutomations = automationRules.data ?? [];
    // Resolve each file's actual playable/viewable URL server-side (signed
    // URLs require Spaces credentials the browser doesn't have). Done once
    // here at bootstrap time rather than per-card on demand.
    if (isClient) {
      // Their order board must list every product step (Queue, CAD, Wax,
      // Casting, ...) and each order must sit on the step production reached.
      const myClientIdForSteps = await clientIdForUser(user);
      if (myClientIdForSteps) {
        if (!boardColumns.data) boardColumns.data = [];
        if (!cards.data) cards.data = [];
        try {
          await syncClientProductBoards({
            clientId: myClientIdForSteps,
            boards: boards.data ?? [],
            columns: boardColumns.data,
            cards: cards.data,
          });
        } catch (err) {
          req.log.error({ err }, "client product steps sync failed");
        }
        outCards = cards.data;
        outBoardColumns = boardColumns.data;
      }
      // Resolve their client id and filter everything to their own data.
      // A missing link must return nothing — `client_id === null` would
      // otherwise match internal cards that have no client.
      const myClientId = await clientIdForUser(user);
      const mine = (row) => !!myClientId && row.client_id === myClientId;
      outClients  = (clients.data ?? []).filter(c => c.id === myClientId);
      outCards    = outCards.filter(mine);
      outInvoices = outInvoices.filter(mine);
      outPayments = outPayments.filter(mine);
      outProducts = outProducts.filter(p => p.status === "active" && p.client_visible !== false);
      outProfiles = outProfiles.map(p => ({ ...p, name: p.code || "Staff", email: null, phone: null, hourly_cost: 0 }));
      outTimeLogs = []; // never expose staff time logs to clients
      outSubUsers = (clientSubUsers.data ?? []).filter(su => su.client_id === myClientId);
      outBoards = (boards.data ?? []).filter(mine);
      const myBoardIds = new Set(outBoards.map(b => b.id));
      const myCardIds = new Set(outCards.map(c => c.id));
      outBoardColumns = (boardColumns.data ?? []).filter(c => myBoardIds.has(c.board_id));
      outBoardMembers = (boardMembers.data ?? []).filter(m => myBoardIds.has(m.board_id));
      outAssignees = (cardAssignees.data ?? []).filter(r => myCardIds.has(r.card_id));
      outWatchers = (cardWatchers.data ?? []).filter(r => myCardIds.has(r.card_id));
      outComments = (cardComments.data ?? []).filter(r => myCardIds.has(r.card_id));
      outChecklists = (cardChecklists.data ?? []).filter(r => myCardIds.has(r.card_id));
      const listIds = new Set(outChecklists.map(c => c.id));
      outChecklistItems = (cardChecklistItems.data ?? []).filter(r => listIds.has(r.checklist_id));
      outActivity = (cardActivity.data ?? []).filter(r => myCardIds.has(r.card_id));
      outAutomations = [];
    }

    // Scope files to visible cards BEFORE generating signed URLs (avoids signing unused files)
    const visibleCardIds = new Set(outCards.map(c => c.id));
    outFiles = outFiles.filter(f => visibleCardIds.has(f.owner_id));

    const visibleInvoiceIds = new Set(outInvoices.map(i => i.id));
    let outInvoiceItems = (invoiceItems.data ?? []).filter(it => visibleInvoiceIds.has(it.invoice_id));
    let outInvoiceFiles = (invoiceFiles.data ?? []).filter(f => visibleInvoiceIds.has(f.owner_id));

    const origin = `${req.protocol}://${req.headers.host}`;
    const withUrl = async (f) => {
      let url = localFileUrl(f.spaces_key, origin);
      if (!url && f.spaces_key) {
        try {
          url = f.visibility === "public" ? publicUrlFor(f.spaces_key) : await getSignedDownloadUrl(f.spaces_key);
        } catch (e) {
          url = null;
        }
      }
      return { ...f, url };
    };

    // Resolve each visible file's actual URL with cached 24h signatures
    outFiles = await Promise.all(outFiles.map(withUrl));
    outInvoiceFiles = await Promise.all(outInvoiceFiles.map(withUrl));

    return {
      clients:           outClients,
      pricingTiers:      pricingTiers.data ?? [],
      catalogCategories: catalogCategories.data ?? [],
      catalogProducts:   outProducts,
      boards:            outBoards,
      boardColumns:      outBoardColumns,
      boardMembers:      outBoardMembers,
      cards:             outCards.map(applyCardSpecs),
      cardFiles:         outFiles,
      cardAssignees:     outAssignees,
      cardWatchers:      outWatchers,
      cardComments:      outComments,
      cardChecklists:    outChecklists,
      cardChecklistItems: outChecklistItems,
      cardActivity:      outActivity,
      cardTimeLogs:      outTimeLogs,
      invoices:          outInvoices,
      company: {
        name: config.company.name,
        address: config.company.address,
        phone: config.company.phone,
        email: config.company.email,
        bankName: config.company.bankName,
        accountName: config.company.accountName,
        accountNumber: config.company.accountNumber,
        zelle: config.company.zelle,
        achRouting: config.company.achRouting,
        wireRouting: config.company.wireRouting,
        terms: config.company.terms,
      },
      invoiceItems:      outInvoiceItems,
      invoiceFiles:      outInvoiceFiles,
      payments:          outPayments,
      roles:             roles.data ?? [],
      rolePermissions:   rolePermissions.data ?? [],
      departments:       departments.data ?? [],
      profiles:          outProfiles,
      automationRules:   outAutomations,
      clientSubUsers:    outSubUsers,
      _meta: { generated_at: new Date().toISOString(), source: "supabase", env: config.env, redacted: !isOwner },
    };
  });
}