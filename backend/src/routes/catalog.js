// =============================================================
// Catalog: categories + products + pricing tiers
// =============================================================
import { z } from "zod";
import { serviceClient, userClient } from "../supabase.js";
import { notFound, audit } from "../helpers.js";

export default async function catalogRoutes(fastify) {
  // ---------- CATEGORIES ----------
  fastify.get("/categories", async (req) => {
    req.requireAuth();
    const { data, error } = await serviceClient
      .from("catalog_categories").select("*").order("sort_order");
    if (error) throw error;
    return { categories: data };
  });

  fastify.post("/categories", async (req) => {
    const user = req.requireOwner();
    const body = z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      icon: z.string().optional(),
      color: z.string().optional(),
      description: z.string().optional(),
    }).parse(req.body);
    const { data: last } = await serviceClient.from("catalog_categories")
      .select("sort_order").order("sort_order", { ascending: false }).limit(1);
    const sortOrder = (last?.[0]?.sort_order ?? 0) + 1;
    const { data, error } = await serviceClient.from("catalog_categories").insert({
      ...body, sort_order: sortOrder,
    }).select().single();
    if (error) throw error;
    await audit({ actorId: user.id, action: "category_created", entityType: "catalog_category", entityId: data.id, meta: body });
    return data;
  });

  fastify.patch("/categories/:id", async (req) => {
    const user = req.requireOwner();
    const patch = z.object({
      name: z.string().optional(),
      icon: z.string().optional(),
      color: z.string().optional(),
      description: z.string().optional(),
      sort_order: z.number().int().optional(),
    }).strict().parse(req.body);
    const { data, error } = await serviceClient.from("catalog_categories")
      .update(patch).eq("id", req.params.id).select().single();
    if (error) throw error;
    return data;
  });

  fastify.delete("/categories/:id", async (req) => {
    const user = req.requireOwner();
    // Refuse if products still attached
    const { count } = await serviceClient.from("catalog_products")
      .select("id", { count: "exact", head: true }).eq("category_id", req.params.id);
    if ((count ?? 0) > 0) {
      const e = new Error("Category has products; move or delete them first.");
      e.statusCode = 409; throw e;
    }
    await serviceClient.from("catalog_categories").delete().eq("id", req.params.id);
    return { ok: true };
  });

  fastify.post("/categories/reorder", async (req) => {
    req.requireOwner();
    const { order } = z.object({
      order: z.array(z.object({ id: z.string(), sortOrder: z.number().int() })),
    }).parse(req.body);
    for (const o of order) {
      await serviceClient.from("catalog_categories").update({ sort_order: o.sortOrder }).eq("id", o.id);
    }
    return { ok: true };
  });

  // ---------- PRODUCTS ----------
  fastify.get("/products", async (req) => {
    const user = req.requireAuth();
    const supabase = userClient(user.token);
    const q = supabase.from("catalog_products").select("*");
    if (req.query.categoryId)    q.eq("category_id", req.query.categoryId);
    if (req.query.status)        q.eq("status", req.query.status);
    if (req.query.featured === "true") q.eq("featured", true);
    if (req.query.search) {
      const s = `%${req.query.search}%`;
      q.or(`name.ilike.${s},sku.ilike.${s},stones.ilike.${s}`);
    }
    const { data, error } = await q.order("name");
    if (error) throw error;
    return { products: data };
  });

  fastify.get("/products/:id", async (req) => {
    const user = req.requireAuth();
    const supabase = userClient(user.token);
    const { data, error } = await supabase.from("catalog_products")
      .select("*, category:catalog_categories(*)").eq("id", req.params.id).single();
    if (error || !data) throw notFound("Product not found");
    return data;
  });

  fastify.post("/products", async (req) => {
    const user = req.requirePermission("manage_catalog");
    const body = z.object({
      sku: z.string().min(1),
      name: z.string().min(1),
      category_id: z.string().min(1),
      metal: z.string().optional(),
      icon: z.string().optional(),
      base_price: z.number().positive(),
      stones: z.string().optional(),
      description: z.string().optional(),
      weight: z.string().optional(),
      hallmark: z.string().optional(),
      tags: z.array(z.string()).optional(),
      inventory: z.number().int().nonnegative().optional(),
      status: z.enum(["active","draft","archived"]).default("active"),
      client_visible: z.boolean().default(true),
      featured: z.boolean().default(false),
      cover_file_id: z.string().uuid().nullable().optional(),
    }).parse(req.body);
    const { data, error } = await serviceClient.from("catalog_products").insert(body).select().single();
    if (error) throw error;
    await audit({ actorId: user.id, action: "product_created", entityType: "catalog_product", entityId: data.id, meta: { sku: data.sku } });
    return data;
  });

  fastify.patch("/products/:id", async (req) => {
    const user = req.requirePermission("manage_catalog");
    const patch = z.object({
      sku: z.string().optional(),
      name: z.string().optional(),
      category_id: z.string().optional(),
      metal: z.string().optional(),
      icon: z.string().optional(),
      base_price: z.number().optional(),
      stones: z.string().optional(),
      description: z.string().optional(),
      weight: z.string().optional(),
      hallmark: z.string().optional(),
      tags: z.array(z.string()).optional(),
      inventory: z.number().int().optional(),
      status: z.enum(["active","draft","archived"]).optional(),
      client_visible: z.boolean().optional(),
      featured: z.boolean().optional(),
      cover_file_id: z.string().uuid().nullable().optional(),
    }).strict().parse(req.body);
    const { data, error } = await serviceClient.from("catalog_products")
      .update(patch).eq("id", req.params.id).select().single();
    if (error) throw error;
    return data;
  });

  fastify.delete("/products/:id", async (req) => {
    const user = req.requirePermission("manage_catalog");
    await serviceClient.from("catalog_products").delete().eq("id", req.params.id);
    await audit({ actorId: user.id, action: "product_deleted", entityType: "catalog_product", entityId: req.params.id });
    return { ok: true };
  });

  fastify.post("/products/:id/duplicate", async (req) => {
    const user = req.requirePermission("manage_catalog");
    const { data: src } = await serviceClient.from("catalog_products").select("*").eq("id", req.params.id).single();
    if (!src) throw notFound();
    const { id, created_at, updated_at, ...rest } = src;
    const { data, error } = await serviceClient.from("catalog_products").insert({
      ...rest, sku: src.sku + "-COPY", name: src.name + " (copy)", status: "draft", featured: false,
    }).select().single();
    if (error) throw error;
    return data;
  });

  fastify.post("/products/:id/toggle-publish", async (req) => {
    const user = req.requirePermission("manage_catalog");
    const { data: p } = await serviceClient.from("catalog_products")
      .select("client_visible").eq("id", req.params.id).single();
    if (!p) throw notFound();
    const next = !p.client_visible;
    const { data, error } = await serviceClient.from("catalog_products")
      .update({ client_visible: next }).eq("id", req.params.id).select().single();
    if (error) throw error;
    await audit({ actorId: user.id, action: next ? "product_published" : "product_hidden", entityType: "catalog_product", entityId: data.id });
    return data;
  });

  fastify.post("/products/:id/toggle-featured", async (req) => {
    req.requirePermission("manage_catalog");
    const { data: p } = await serviceClient.from("catalog_products")
      .select("featured").eq("id", req.params.id).single();
    if (!p) throw notFound();
    const { data, error } = await serviceClient.from("catalog_products")
      .update({ featured: !p.featured }).eq("id", req.params.id).select().single();
    if (error) throw error;
    return data;
  });

  // ---------- PRICING TIERS ----------
  fastify.get("/pricing-tiers", async (req) => {
    req.requireAuth();
    const { data, error } = await serviceClient.from("pricing_tiers").select("*").order("discount");
    if (error) throw error;
    return { tiers: data };
  });

  fastify.patch("/pricing-tiers/:id", async (req) => {
    const user = req.requirePermission("manage_pricing_tiers");
    const patch = z.object({
      name: z.string().optional(),
      discount: z.number().nonnegative().optional(),
    }).strict().parse(req.body);
    const { data, error } = await serviceClient.from("pricing_tiers")
      .update(patch).eq("id", req.params.id).select().single();
    if (error) throw error;
    return data;
  });
}
