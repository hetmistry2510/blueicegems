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
import { ensureSystemBoards, healApprovedCardsOntoDesignerBoard } from "../services/system-boards.js";

export default async function bootstrapRoutes(fastify) {
  fastify.get("/", async (req, reply) => {
    // In production this endpoint requires a logged-in user and the
    // response is REDACTED based on their role (see below).
    // In development the dev-bypass user (owner) gets everything.
    const user = config.isProd ? req.requireAuth() : (req.user || { roleId: "owner", permissions: [] });
    const isOwner = user.roleId === "owner" || !!user.isDev;
    const isClient = user.roleId === "client";
    // Designers/HOD/sales/production must always receive boards + cards even
    // if role_permissions were trimmed in the live DB — otherwise the
    // Designer Board opens empty while the owner still sees every order.
    const staffWorkRoles = new Set(["designer", "hod", "sales", "production"]);
    const isStaffWork = staffWorkRoles.has(String(user.roleId || "").toLowerCase());
    // Demo board ids (b1/b2) cannot store covers. Create real shared boards first.
    if (isOwner || isStaffWork) {
      await ensureSystemBoards(req.log, user.id || null);
      try {
        await healApprovedCardsOntoDesignerBoard(req.log);
      } catch (err) {
        req.log?.warn?.({ err: err.message }, "designer board heal skipped");
      }
    }
    const perms = new Set(user.permissions || []);
    const allow = (key) => isOwner || perms.has(key);
    const myClientId = isClient ? await clientIdForUser(user) : null;
    const mine = myClientId || "00000000-0000-0000-0000-000000000000";
    const seeWork = isOwner || isStaffWork || allow("view_all_boards") || allow("edit_cards") || allow("create_cards");
    const seeMoney = isOwner || allow("view_invoices") || allow("record_payment") || allow("create_invoices") || allow("edit_invoices");
    const seeCatalog = isOwner || isClient || allow("view_catalog") || allow("manage_catalog");
    const seeRules = isOwner || allow("manage_automations");
    const seeDirectory = isOwner || allow("edit_members") || allow("invite_members") || allow("view_salary");
    const seeClients = isOwner || isClient || allow("view_clients");
    const seeSubUsers = isOwner || isClient || allow("edit_clients");
    const seeRoles = isOwner || allow("manage_roles");
    const blank = Promise.resolve({ data: [], error: null });

    // Parallel fetch. Each query is limited to what this role is allowed to see.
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
      catalogFiles,
    ] = await Promise.all([
      isClient
        ? serviceClient.from("clients").select("*").eq("id", mine)
        : seeClients
          ? serviceClient.from("clients").select("*").order("code")
          : seeWork
            ? serviceClient.from("clients").select("id, code, tier, status").order("code")
            : blank,
      seeCatalog ? serviceClient.from("pricing_tiers").select("*") : blank,
      serviceClient.from("catalog_categories").select("*").order("sort_order"),
      seeCatalog ? serviceClient.from("catalog_products").select("*") : blank,
      isClient
        ? serviceClient.from("boards").select("*").eq("archived", false).or(`client_id.eq.${mine},client_id.is.null`)
        : seeWork
          ? serviceClient.from("boards").select("*").eq("archived", false)
          : blank,
      (isClient || seeWork) ? serviceClient.from("board_columns").select("*").order("sort_order") : blank,
      (isClient || seeWork) ? serviceClient.from("board_members").select("*") : blank,
      isClient
        ? serviceClient.from("cards").select("*").eq("archived", false).eq("client_id", mine)
        : seeWork
          ? serviceClient.from("cards").select("*").eq("archived", false)
          : blank,
      (isClient || seeWork) ? serviceClient.from("card_assignees").select("*") : blank,
      (isClient || seeWork) ? serviceClient.from("card_watchers").select("*") : blank,
      (isClient || seeWork) ? serviceClient.from("card_comments").select("*").order("created_at", { ascending: false }) : blank,
      (isClient || seeWork) ? serviceClient.from("card_checklists").select("*") : blank,
      (isClient || seeWork) ? serviceClient.from("card_checklist_items").select("*") : blank,
      (isClient || seeWork)
        ? serviceClient.from("card_activity").select("*").order("created_at", { ascending: false }).limit(100)
        : blank,
      seeWork ? serviceClient.from("card_time_logs").select("*") : blank,
      isClient
        ? serviceClient.from("invoices").select("*").eq("client_id", mine).order("issue_date", { ascending: false })
        : seeMoney
          ? serviceClient.from("invoices").select("*").order("issue_date", { ascending: false })
          : blank,
      isClient
        ? serviceClient.from("payments").select("*").eq("client_id", mine).order("paid_at", { ascending: false })
        : seeMoney
          ? serviceClient.from("payments").select("*").order("paid_at", { ascending: false })
          : blank,
      serviceClient.from("roles").select("*"),
      seeRoles ? serviceClient.from("role_permissions").select("*") : blank,
      serviceClient.from("departments").select("*"),
      seeDirectory
        ? serviceClient.from("profiles").select("*")
        : serviceClient.from("profiles").select("id, code, name, role_id, department_id, specialty, avatar_color, initials, is_active"),
      seeRules ? serviceClient.from("automation_rules").select("*") : blank,
      // Card photos/voice-notes/attachments - needed so cards keep their
      // media after a page refresh instead of relying only on the
      // uploading browser's localStorage (see migration 0001).
      (!isClient && !seeWork) ? blank : serviceClient.from("files").select("*").eq("owner_type", "card"),
      (isClient || seeMoney) ? serviceClient.from("invoice_items").select("*") : blank,
      (isClient || seeMoney) ? serviceClient.from("files").select("*").eq("owner_type", "invoice") : blank,
      !seeSubUsers
        ? blank
        : isClient
          ? serviceClient.from("client_sub_users").select("*").eq("client_id", mine)
          : serviceClient.from("client_sub_users").select("*"),
      serviceClient.from("files").select("*").eq("owner_type", "catalog"),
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
      ["catalog_files", catalogFiles.error],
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
        : { ...c, name: c.code || c.name, contact: null, email: null, phone: null, city: null, outstanding: seeMoney ? c.outstanding : 0, credit_limit: seeMoney ? c.credit_limit : 0 });
      // Hide salary, and hide staff emails from roles that do not manage the team.
      outProfiles = outProfiles.map(p => ({
        ...p,
        hourly_cost: allow("view_salary") ? p.hourly_cost : 0,
        email: seeDirectory ? p.email : null,
        phone: seeDirectory ? p.phone : null,
      }));
    }
    if (!seeMoney && !isClient) {
      outInvoices = [];
      outPayments = [];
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
    const visibleProductIds = new Set(outProducts.map(p => p.id));
    const outCatalogFiles = await Promise.all(
      (catalogFiles.data ?? [])
        .filter(f => visibleProductIds.has(f.owner_id))
        .map(withUrl)
    );

    return {
      clients:           outClients,
      pricingTiers:      pricingTiers.data ?? [],
      catalogCategories: catalogCategories.data ?? [],
      catalogProducts:   outProducts,
      catalogFiles:      outCatalogFiles,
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