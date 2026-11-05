// =============================================================
// Team: members (profiles), roles, role_permissions, departments
// =============================================================
import { z } from "zod";
import { serviceClient } from "../supabase.js";
import { notFound, badRequest, audit, forbidden } from "../helpers.js";
import { emailMemberInvite } from "../email.js";

export default async function teamRoutes(fastify) {
  // -------- PERMISSION CATALOG (static; mirrors team-data.js) --------
  fastify.get("/permissions", async (req) => {
    req.requireAuth();
    return { catalog: PERMISSION_CATALOG };
  });

  // -------- MEMBERS (profiles) --------
  fastify.get("/members", async (req) => {
    req.requireAuth();
    const { data, error } = await serviceClient.from("profiles")
      .select(`
        id, code, name, email, phone, role_id, department_id,
        hourly_cost, specialty, avatar_color, initials, is_active,
        role:roles(name, icon, color),
        department:departments!profiles_department_id_fkey(name, icon, color)
      `).eq("is_active", true).order("name");
    if (error) throw error;
    return { members: data };
  });

  fastify.post("/members/invite", async (req) => {
    const user = req.requirePermission("invite_members");
    const body = z.object({
      name: z.string().min(1),
      email: z.string().email(),
      phone: z.string().nullable().optional(),
      roleId: z.string().min(1),
      departmentId: z.string().nullable().optional(),
      hourlyCost: z.number().nonnegative().nullable().optional(),
      specialty: z.array(z.string()).optional(),
      password: z.string().min(6).optional(),
    }).parse(req.body);

    if (body.roleId === "owner" && user.roleId !== "owner") {
      throw forbidden("Only the owner can assign the owner role");
    }

    const initialPassword = body.password || "Aurum@2026";
    // Create a Supabase auth user with confirmed status and initial password so they can log in
    const { data: created, error } = await serviceClient.auth.admin.createUser({
      email: body.email,
      password: initialPassword,
      email_confirm: true,
      user_metadata: { name: body.name, role_id: body.roleId },
    });
    if (error) throw error;

    const code = await nextEmpCode();

    // Patch profile with extra fields
    const { data: profile, error: patchErr } = await serviceClient.from("profiles").update({
      phone:         body.phone,
      role_id:       body.roleId,
      department_id: body.departmentId,
      hourly_cost:   body.hourlyCost ?? 0,
      specialty:     body.specialty ?? [],
      initials:      body.name.split(/\s+/).map(w => w[0]).join("").slice(0,2).toUpperCase(),
      code,
    }).eq("id", created.user.id).select().single();
    if (patchErr) throw patchErr;

    // Best-effort invite email. Email failure must NOT roll back user creation.
    try {
      const { data: linkData } = await serviceClient.auth.admin.generateLink({
        type: "invite", email: body.email,
      });
      await emailMemberInvite({
        to: body.email,
        inviteeName: body.name,
        inviterName: user.name,
        role: body.roleId,
        magicLink: linkData?.properties?.action_link ?? "",
      });
    } catch (mailErr) {
      req.log.warn({ mailErr: mailErr?.message }, "invite email failed (user still created)");
    }

    await audit({ actorId: user.id, action: "member_invited", entityType: "profile", entityId: created.user.id, meta: { email: body.email, roleId: body.roleId } });
    return profile; // full profile row so the frontend can render immediately
  });

  fastify.patch("/members/:id", async (req) => {
    const user = req.requirePermission("edit_members");
    const patch = z.object({
      name: z.string().optional(),
      email: z.string().email().optional(),
      phone: z.string().optional(),
      role_id: z.string().optional(),
      department_id: z.string().optional().nullable(),
      hourly_cost: z.number().nonnegative().optional(),
      specialty: z.array(z.string()).optional(),
      password: z.string().min(6, "Password must be at least 6 characters").max(72).optional(),
      is_active: z.boolean().optional(),
    }).strict().parse(req.body);

    if (patch.role_id === "owner" && user.roleId !== "owner") {
      throw forbidden("Only the owner can assign the owner role");
    }
    if (patch.role_id && req.params.id === user.id && patch.role_id !== user.roleId) {
      throw forbidden("You can't change your own role");
    }

    const password = patch.password;
    delete patch.password;

    const authPatch = {};
    if (password) authPatch.password = password;
    if (patch.email) {
      const { data: before } = await serviceClient.from("profiles").select("email").eq("id", req.params.id).maybeSingle();
      if ((before?.email || "").toLowerCase() !== patch.email.toLowerCase()) {
        authPatch.email = patch.email;
        authPatch.email_confirm = true;
      }
    }
    if (Object.keys(authPatch).length) {
      const { error: authErr } = await serviceClient.auth.admin.updateUserById(req.params.id, authPatch);
      if (authErr) throw badRequest(authErr.message || "Could not update the login password.");
    }

    let data = null;
    if (Object.keys(patch).length) {
      const updated = await serviceClient.from("profiles")
        .update(patch).eq("id", req.params.id).select().single();
      if (updated.error) throw updated.error;
      data = updated.data;
    } else {
      const existing = await serviceClient.from("profiles").select("*").eq("id", req.params.id).single();
      if (existing.error) throw existing.error;
      data = existing.data;
    }
    await audit({
      actorId: user.id,
      action: "member_updated",
      entityType: "profile",
      entityId: data.id,
      meta: { ...patch, password: password ? "changed" : undefined },
    });
    return data;
  });

  fastify.delete("/members/:id", async (req) => {
    const user = req.requirePermission("remove_members");
    // Soft-disable: keep audit trail intact
    const { error } = await serviceClient.from("profiles")
      .update({ is_active: false }).eq("id", req.params.id);
    if (error) throw error;
    await serviceClient.from("card_assignees").delete().eq("user_id", req.params.id);
    await serviceClient.from("card_watchers").delete().eq("user_id", req.params.id);
    await serviceClient.from("board_members").delete().eq("user_id", req.params.id);
    await audit({ actorId: user.id, action: "member_deactivated", entityType: "profile", entityId: req.params.id });
    return { ok: true };
  });

  // -------- ROLES --------
  fastify.get("/roles", async (req) => {
    req.requireAuth();
    const { data: roles, error } = await serviceClient.from("roles")
      .select("*, permissions:role_permissions(permission_key)").order("id");
    if (error) throw error;
    const out = roles.map(r => ({
      ...r,
      permissions: (r.permissions ?? []).map(p => p.permission_key),
    }));
    return { roles: out };
  });

  fastify.post("/roles", async (req) => {
    const user = req.requirePermission("manage_roles");
    const body = z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      icon: z.string().optional(),
      color: z.string().optional(),
      description: z.string().optional(),
      permissions: z.array(z.string()).optional(),
    }).parse(req.body);
    const { data: role, error } = await serviceClient.from("roles").insert({
      id: body.id, name: body.name, icon: body.icon, color: body.color, description: body.description, is_system: false,
    }).select().single();
    if (error) throw error;
    if (body.permissions?.length) {
      await serviceClient.from("role_permissions").insert(
        body.permissions.map(p => ({ role_id: role.id, permission_key: p }))
      );
    }
    await audit({ actorId: user.id, action: "role_created", entityType: "role", entityId: role.id });
    return role;
  });

  fastify.patch("/roles/:id", async (req) => {
    const user = req.requirePermission("manage_roles");
    const patch = z.object({
      name: z.string().optional(),
      icon: z.string().optional(),
      color: z.string().optional(),
      description: z.string().optional(),
    }).strict().parse(req.body);
    const { data, error } = await serviceClient.from("roles")
      .update(patch).eq("id", req.params.id).select().single();
    if (error) throw error;
    await audit({ actorId: user.id, action: "role_updated", entityType: "role", entityId: data.id, meta: patch });
    return data;
  });

  fastify.delete("/roles/:id", async (req) => {
    const user = req.requirePermission("manage_roles");
    const { data: role } = await serviceClient.from("roles").select("is_system").eq("id", req.params.id).single();
    if (!role) throw notFound();
    if (role.is_system) {
      const e = new Error("System roles can't be deleted"); e.statusCode = 409; throw e;
    }
    const { count } = await serviceClient.from("profiles").select("id", { count: "exact", head: true }).eq("role_id", req.params.id);
    if ((count ?? 0) > 0) {
      const e = new Error("Reassign members before deleting this role"); e.statusCode = 409; throw e;
    }
    await serviceClient.from("roles").delete().eq("id", req.params.id);
    return { ok: true };
  });

  /** Replace the FULL permission set for a role. */
  fastify.put("/roles/:id/permissions", async (req) => {
    const user = req.requirePermission("manage_roles");
    const { keys } = z.object({ keys: z.array(z.string()) }).parse(req.body);
    if (req.params.id === "owner") {
      const e = new Error("Owner permissions are locked"); e.statusCode = 409; throw e;
    }
    // Wipe and re-insert. Cheap because there are <50 rows max per role.
    await serviceClient.from("role_permissions").delete().eq("role_id", req.params.id);
    if (keys.length) {
      await serviceClient.from("role_permissions").insert(
        keys.map(k => ({ role_id: req.params.id, permission_key: k }))
      );
    }
    await audit({ actorId: user.id, action: "role_permissions_set", entityType: "role", entityId: req.params.id, meta: { count: keys.length } });
    return { ok: true, count: keys.length };
  });

  /** Toggle one permission on/off. */
  fastify.post("/roles/:id/permissions/:key", async (req) => {
    const user = req.requirePermission("manage_roles");
    if (req.params.id === "owner") {
      const e = new Error("Owner permissions are locked"); e.statusCode = 409; throw e;
    }
    const { data: existing } = await serviceClient.from("role_permissions")
      .select("permission_key").eq("role_id", req.params.id).eq("permission_key", req.params.key);
    if (existing?.length) {
      await serviceClient.from("role_permissions").delete()
        .eq("role_id", req.params.id).eq("permission_key", req.params.key);
      return { enabled: false };
    }
    await serviceClient.from("role_permissions").insert({
      role_id: req.params.id, permission_key: req.params.key
    });
    return { enabled: true };
  });

  // -------- DEPARTMENTS --------
  fastify.get("/departments", async (req) => {
    req.requireAuth();
    const { data, error } = await serviceClient.from("departments").select("*").order("name");
    if (error) throw error;
    return { departments: data };
  });

  fastify.post("/departments", async (req) => {
    const user = req.requirePermission("manage_departments");
    const body = z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      icon: z.string().optional(),
      color: z.string().optional(),
      description: z.string().optional(),
      manager_id: z.string().uuid().nullable().optional(),
    }).parse(req.body);
    const { data, error } = await serviceClient.from("departments").insert(body).select().single();
    if (error) throw error;
    await audit({ actorId: user.id, action: "department_created", entityType: "department", entityId: data.id });
    return data;
  });

  fastify.patch("/departments/:id", async (req) => {
    const user = req.requirePermission("manage_departments");
    const patch = z.object({
      name: z.string().optional(),
      icon: z.string().optional(),
      color: z.string().optional(),
      description: z.string().optional(),
      manager_id: z.string().uuid().nullable().optional(),
    }).strict().parse(req.body);
    const { data, error } = await serviceClient.from("departments")
      .update(patch).eq("id", req.params.id).select().single();
    if (error) throw error;
    return data;
  });

  fastify.delete("/departments/:id", async (req) => {
    const user = req.requirePermission("manage_departments");
    // Detach members
    await serviceClient.from("profiles").update({ department_id: null }).eq("department_id", req.params.id);
    await serviceClient.from("departments").delete().eq("id", req.params.id);
    return { ok: true };
  });

  /** Split a department into two; reassign each listed member. */
  fastify.post("/departments/:id/split", async (req) => {
    const user = req.requirePermission("manage_departments");
    const body = z.object({
      aId: z.string().min(1),
      aName: z.string().min(1),
      aManagerId: z.string().uuid().nullable().optional(),
      bId: z.string().min(1),
      bName: z.string().min(1),
      bManagerId: z.string().uuid().nullable().optional(),
      assignments: z.record(z.string().uuid(), z.enum(["A","B"])),
    }).parse(req.body);

    const { data: src } = await serviceClient.from("departments").select("*").eq("id", req.params.id).single();
    if (!src) throw notFound();

    await serviceClient.from("departments").insert([
      { id: body.aId, name: body.aName, icon: src.icon, color: src.color, description: src.description + " (A)", manager_id: body.aManagerId ?? null },
      { id: body.bId, name: body.bName, icon: src.icon, color: src.color, description: src.description + " (B)", manager_id: body.bManagerId ?? null },
    ]);
    for (const [uid, side] of Object.entries(body.assignments)) {
      await serviceClient.from("profiles").update({
        department_id: side === "A" ? body.aId : body.bId,
      }).eq("id", uid);
    }
    await serviceClient.from("departments").delete().eq("id", req.params.id);
    await audit({ actorId: user.id, action: "department_split", entityType: "department", entityId: req.params.id, meta: { aId: body.aId, bId: body.bId } });
    return { ok: true, a: body.aId, b: body.bId };
  });
}

// Helper: pick next EMP-### code
async function nextEmpCode() {
  const { data } = await serviceClient.from("profiles")
    .select("code").like("code", "EMP-%").order("code", { ascending: false }).limit(1);
  const lastNum = data?.[0]?.code ? parseInt(data[0].code.split("-")[1], 10) : 0;
  return `EMP-${String(lastNum + 1).padStart(3, "0")}`;
}

// Permission catalog - static list mirrored from team-data.js so the frontend
// can render the matrix without hard-coding it.
const PERMISSION_CATALOG = [
  { category: "Workspace & Boards", icon: "📋", items: [
    { key: "view_all_boards",   label: "View all boards" },
    { key: "create_boards",     label: "Create boards" },
    { key: "edit_boards",       label: "Edit board settings" },
    { key: "delete_boards",     label: "Delete boards", sensitive: true },
    { key: "create_cards",      label: "Create cards" },
    { key: "edit_cards",        label: "Edit any card" },
    { key: "delete_cards",      label: "Delete cards", sensitive: true },
    { key: "assign_designers",  label: "Assign cards to members" },
    { key: "approve_designs",   label: "Approve designs / move stages" },
    { key: "manage_columns",    label: "Add/edit/delete columns" },
  ]},
  { category: "Clients", icon: "👥", items: [
    { key: "view_clients",      label: "View clients" },
    { key: "create_clients",    label: "Add new clients" },
    { key: "edit_clients",      label: "Edit client info" },
    { key: "delete_clients",    label: "Delete clients", sensitive: true },
    { key: "view_opportunity",  label: "View opportunity value %" },
  ]},
  { category: "Finance", icon: "💰", items: [
    { key: "view_invoices",     label: "View invoices" },
    { key: "create_invoices",   label: "Create invoices" },
    { key: "edit_invoices",     label: "Edit invoices" },
    { key: "record_payment",    label: "Record payments" },
    { key: "issue_refunds",     label: "Issue refunds", sensitive: true },
    { key: "set_credit_limits", label: "Set/change credit limits", sensitive: true },
    { key: "override_credit_hold", label: "Override credit hold", sensitive: true },
    { key: "send_invoice",      label: "Send invoice via email" },
    { key: "view_cost_data",    label: "View cost data", sensitive: true },
    { key: "view_margin",       label: "View margin / profit", sensitive: true },
  ]},
  { category: "Catalog", icon: "💎", items: [
    { key: "view_catalog",         label: "View catalog" },
    { key: "manage_catalog",       label: "Add/edit/delete products" },
    { key: "manage_pricing_tiers", label: "Configure pricing tiers", sensitive: true },
  ]},
  { category: "Reports", icon: "📊", items: [
    { key: "view_reports", label: "Access reports" },
    { key: "view_pnl",     label: "View P&L", sensitive: true },
    { key: "view_gst",     label: "View sales tax reports" },
    { key: "export_data",  label: "Export reports" },
  ]},
  { category: "Team Management", icon: "👥", items: [
    { key: "invite_members",      label: "Invite new members", sensitive: true },
    { key: "edit_members",        label: "Edit member profiles", sensitive: true },
    { key: "remove_members",      label: "Remove members", sensitive: true },
    { key: "manage_roles",        label: "Create/edit/delete roles", sensitive: true },
    { key: "manage_departments",  label: "Manage departments", sensitive: true },
    { key: "view_salary",         label: "View hourly rates/salary", sensitive: true },
  ]},
  { category: "Automation & System", icon: "⚙️", items: [
    { key: "manage_automations", label: "Create/edit automations", sensitive: true },
    { key: "view_audit_log",     label: "View audit log" },
    { key: "manage_settings",    label: "System settings", sensitive: true },
  ]},
];
