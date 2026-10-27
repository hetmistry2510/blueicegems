// Jewelry floor: metal rates, inventory, bench jobs, appraisals, repairs, QR tags.
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { serviceClient } from "../supabase.js";
import { raise, nextNumber } from "../services/db.js";
import { ensureFreshRates, quotePiece } from "../services/metal.js";
import { newTagCode, tagSvg } from "../services/qr.js";
import { round2 } from "../services/ledger.js";

export default async function floorRoutes(fastify) {
  fastify.get("/api/floor/rates", async (req) => {
    req.requireAuth();
    return ensureFreshRates();
  });

  fastify.post("/api/floor/rates/refresh", async (req) => {
    req.requireAuth();
    return ensureFreshRates();
  });

  fastify.post("/api/floor/price", async (req) => {
    req.requireAuth();
    const body = z.object({
      metal: z.enum(["gold", "silver"]).default("gold"),
      karat: z.string().optional(),
      weightGrams: z.number().nonnegative(),
      labor: z.number().nonnegative().optional(),
      stones: z.number().nonnegative().optional(),
      ratePerOz: z.number().positive().optional(),
    }).parse(req.body);
    return quotePiece(body);
  });

  fastify.get("/api/floor/inventory", async (req) => {
    req.requireAuth();
    const { data, error } = await serviceClient.from("inventory_items").select("*").order("kind").order("name");
    raise(error);
    const items = (data || []).map(it => ({ ...it, belowReorder: Number(it.qty) <= Number(it.reorder_level) }));
    return { items };
  });

  fastify.post("/api/floor/inventory", async (req) => {
    const user = req.requireAuth();
    const body = z.object({
      sku: z.string().min(1),
      name: z.string().min(1),
      kind: z.enum(["finished", "metal", "stone", "finding"]),
      qty: z.number().nonnegative().default(0),
      unit: z.string().default("ea"),
      reorderLevel: z.number().nonnegative().default(0),
      unitCost: z.number().nonnegative().optional(),
      metal: z.string().optional(),
      location: z.string().optional(),
    }).parse(req.body);
    const { data, error } = await serviceClient.from("inventory_items").insert({
      sku: body.sku, name: body.name, kind: body.kind, qty: body.qty, unit: body.unit,
      reorder_level: body.reorderLevel, unit_cost: body.unitCost || 0,
      metal: body.metal || null, location: body.location || null,
    }).select().single();
    raise(error);
    if (body.qty) await moveQty(data.id, body.qty, "opening", user);
    return data;
  });

  fastify.post("/api/floor/inventory/:id/move", async (req) => {
    const user = req.requireAuth();
    const body = z.object({
      qtyDelta: z.number(),
      reason: z.string().optional(),
    }).parse(req.body);
    const { data: item, error } = await serviceClient.from("inventory_items").select("*").eq("id", req.params.id).single();
    if (error || !item) {
      const e = new Error("Inventory item not found");
      e.statusCode = 404;
      throw e;
    }
    const qty = round2(Number(item.qty) + Number(body.qtyDelta));
    if (qty < -0.0001) {
      const e = new Error("That would take stock below zero");
      e.statusCode = 400;
      throw e;
    }
    await serviceClient.from("inventory_items").update({ qty }).eq("id", item.id);
    await moveQty(item.id, body.qtyDelta, body.reason || "adjust", user);
    return { ...item, qty, belowReorder: qty <= Number(item.reorder_level) };
  });

  fastify.get("/api/floor/bench", async (req) => {
    req.requireAuth();
    const { data, error } = await serviceClient.from("bench_jobs")
      .select("*, card:cards(code, title)")
      .order("created_at", { ascending: false }).limit(200);
    raise(error);
    return { jobs: data };
  });

  fastify.post("/api/floor/bench", async (req) => {
    const user = req.requireAuth();
    const body = z.object({
      cardId: z.string().uuid().optional(),
      jewelerId: z.string().uuid().optional(),
      metalIssuedG: z.number().nonnegative().default(0),
      metalItemId: z.string().uuid().optional(),
      stones: z.array(z.object({
        itemId: z.string().uuid().optional(),
        name: z.string(),
        qty: z.number().nonnegative(),
      })).default([]),
      notes: z.string().optional(),
    }).parse(req.body);
    const jobNumber = await nextNumber("bench_jobs", "job_number", "BCH");
    const { data, error } = await serviceClient.from("bench_jobs").insert({
      job_number: jobNumber,
      card_id: body.cardId || null,
      jeweler_id: body.jewelerId || null,
      status: "issued",
      metal_issued_g: body.metalIssuedG,
      stones_issued: body.stones,
      notes: body.notes || null,
    }).select().single();
    raise(error);
    if (body.metalItemId && body.metalIssuedG) {
      await applyStock(body.metalItemId, -body.metalIssuedG, "bench issue", data.id, user);
    }
    for (const stone of body.stones) {
      if (stone.itemId && stone.qty) await applyStock(stone.itemId, -stone.qty, "bench issue", data.id, user);
    }
    return data;
  });

  fastify.post("/api/floor/bench/:id/receive", async (req) => {
    req.requireAuth();
    const body = z.object({
      metalReturnedG: z.number().nonnegative(),
      stonesReturned: z.array(z.object({
        itemId: z.string().uuid().optional(),
        name: z.string(),
        qty: z.number().nonnegative(),
      })).default([]),
    }).parse(req.body);
    const { data: job, error } = await serviceClient.from("bench_jobs").select("*").eq("id", req.params.id).single();
    if (error || !job) {
      const e = new Error("Bench job not found");
      e.statusCode = 404;
      throw e;
    }
    const loss = round2(Number(job.metal_issued_g) - Number(body.metalReturnedG));
    if (loss < -0.001) {
      const e = new Error("Returned metal is heavier than the metal issued");
      e.statusCode = 400;
      throw e;
    }
    const { data, error: updErr } = await serviceClient.from("bench_jobs").update({
      metal_returned_g: body.metalReturnedG,
      stones_returned: body.stonesReturned,
      loss_g: loss,
      status: "reconciled",
    }).eq("id", job.id).select().single();
    raise(updErr);
    return data;
  });

  fastify.get("/api/floor/appraisals", async (req) => {
    req.requireAuth();
    const { data, error } = await serviceClient.from("appraisals")
      .select("*, card:cards(code, title)")
      .order("created_at", { ascending: false }).limit(200);
    raise(error);
    return { appraisals: data };
  });

  fastify.post("/api/floor/appraisals", async (req) => {
    req.requireAuth();
    const body = z.object({
      cardId: z.string().uuid().optional(),
      productId: z.string().uuid().optional(),
      lab: z.enum(["GIA", "IGI", "other"]),
      certNumber: z.string().min(3),
      appraisalValue: z.number().nonnegative(),
      fileId: z.string().uuid().optional(),
      notes: z.string().optional(),
    }).parse(req.body);
    if (!body.cardId && !body.productId) {
      const e = new Error("Attach the certificate to a piece or a catalog product");
      e.statusCode = 400;
      throw e;
    }
    const { data, error } = await serviceClient.from("appraisals").insert({
      card_id: body.cardId || null,
      product_id: body.productId || null,
      lab: body.lab,
      cert_number: body.certNumber,
      appraisal_value: body.appraisalValue,
      file_id: body.fileId || null,
      notes: body.notes || null,
    }).select().single();
    raise(error);
    return data;
  });

  fastify.get("/api/floor/repairs", async (req) => {
    req.requireAuth();
    const { data, error } = await serviceClient.from("repairs")
      .select("*, client:clients(name, code)")
      .order("created_at", { ascending: false }).limit(200);
    raise(error);
    return { repairs: data };
  });

  fastify.post("/api/floor/repairs", async (req) => {
    req.requireAuth();
    const body = z.object({
      clientId: z.string().uuid().optional(),
      cardId: z.string().uuid().optional(),
      intakeNotes: z.string().min(1),
      serviceCharge: z.number().nonnegative().default(0),
      warrantyUntil: z.string().optional(),
    }).parse(req.body);
    const repairNumber = await nextNumber("repairs", "repair_number", "RPR");
    const { data, error } = await serviceClient.from("repairs").insert({
      repair_number: repairNumber,
      client_id: body.clientId || null,
      card_id: body.cardId || null,
      intake_notes: body.intakeNotes,
      service_charge: body.serviceCharge,
      warranty_until: body.warrantyUntil || null,
      status: "intake",
    }).select().single();
    raise(error);
    return data;
  });

  fastify.post("/api/floor/repairs/:id/status", async (req) => {
    req.requireAuth();
    const body = z.object({ status: z.enum(["intake", "in_shop", "ready", "picked_up"]) }).parse(req.body);
    const patch = { status: body.status };
    if (body.status === "picked_up") patch.picked_up_at = new Date().toISOString();
    const { data, error } = await serviceClient.from("repairs").update(patch).eq("id", req.params.id).select().single();
    raise(error);
    return data;
  });

  fastify.post("/api/floor/tags", async (req) => {
    req.requireAuth();
    const body = z.object({
      targetType: z.enum(["card", "catalog"]),
      targetId: z.string().uuid(),
    }).parse(req.body);
    const { data: existing } = await serviceClient.from("qr_tags")
      .select("*").eq("target_type", body.targetType).eq("target_id", body.targetId).maybeSingle();
    if (existing) return existing;
    const { data, error } = await serviceClient.from("qr_tags").insert({
      code: newTagCode(),
      target_type: body.targetType,
      target_id: body.targetId,
    }).select().single();
    raise(error);
    return data;
  });

  fastify.get("/api/floor/tags/:code/svg", async (req, reply) => {
    req.requireAuth();
    const { default: config } = await import("../config.js");
    const origin = config.publicAppUrl || `${req.protocol}://${req.hostname}`;
    const svg = await tagSvg(`${origin}/?tag=${encodeURIComponent(req.params.code)}`);
    reply.header("Content-Type", "image/svg+xml");
    return reply.send(svg);
  });

  fastify.get("/api/qr/:code", async (req) => {
    req.requireAuth();
    const code = String(req.params.code || "").toUpperCase();
    const { data, error } = await serviceClient.from("qr_tags").select("*").eq("code", code).maybeSingle();
    if (error) raise(error);
    if (!data) {
      const e = new Error("Tag not found");
      e.statusCode = 404;
      throw e;
    }
    if (data.target_type === "card") {
      const { data: card } = await serviceClient.from("cards").select("id, code, title").eq("id", data.target_id).maybeSingle();
      return { ...data, title: card?.title, ref: card?.code };
    }
    const { data: product } = await serviceClient.from("catalog_products").select("id, sku, name").eq("id", data.target_id).maybeSingle();
    return { ...data, title: product?.name, ref: product?.sku };
  });
}

async function moveQty(itemId, qtyDelta, reason, user) {
  await serviceClient.from("inventory_movements").insert({
    id: randomUUID(),
    item_id: itemId,
    qty_delta: qtyDelta,
    reason,
    created_by: user?.isDev ? null : user?.id || null,
  });
}

async function applyStock(itemId, qtyDelta, reason, refId, user) {
  const { data: item } = await serviceClient.from("inventory_items").select("qty").eq("id", itemId).single();
  if (!item) return;
  const qty = round2(Number(item.qty) + Number(qtyDelta));
  await serviceClient.from("inventory_items").update({ qty: Math.max(0, qty) }).eq("id", itemId);
  await serviceClient.from("inventory_movements").insert({
    item_id: itemId, qty_delta: qtyDelta, reason, ref_type: "bench", ref_id: refId,
    created_by: user?.isDev ? null : user?.id || null,
  });
}
