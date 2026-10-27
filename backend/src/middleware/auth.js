// =============================================================
// Auth middleware (Fastify plugin)
//   - Extracts JWT from Authorization: Bearer <token>
//   - Verifies via Supabase
//   - Loads role + permissions
//   - Adds request.user and request.requireAuth() / request.requirePermission()
// =============================================================
import fp from "fastify-plugin";
import { serviceClient, getUserContext } from "../supabase.js";
import config from "../config.js";

// Synthetic dev-only Owner used when DEV_ALLOW_UNAUTH=true and no JWT is sent.
// Has roleId="owner" so requirePermission() short-circuits via the Owner override.
const DEV_OWNER = {
  id: "00000000-0000-0000-0000-000000000000",
  code: "DEV",
  name: "Dev Owner",
  email: "dev@local",
  roleId: "owner",
  roleName: "Owner",
  departmentId: null,
  permissions: [],
  hourlyCost: 0,
  isDev: true,
  token: null,
};

// In-memory token cache to avoid making 2 remote Supabase calls on every single API request.
const TOKEN_CACHE = new Map();

function getCachedUser(token) {
  const hit = TOKEN_CACHE.get(token);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    TOKEN_CACHE.delete(token);
    return null;
  }
  return hit.user;
}

function setCachedUser(token, user, ttlMs = 60000) {
  if (TOKEN_CACHE.size > 1000) {
    const now = Date.now();
    for (const [k, v] of TOKEN_CACHE.entries()) {
      if (now > v.expiresAt) TOKEN_CACHE.delete(k);
    }
  }
  TOKEN_CACHE.set(token, { user, expiresAt: Date.now() + ttlMs });
}

async function plugin(fastify) {
  fastify.decorateRequest("user", null);

  fastify.addHook("preHandler", async (request) => {
    const header = request.headers.authorization;

    // No JWT - fall back to dev-only synthetic owner if allowed
    if (!header || !header.startsWith("Bearer ")) {
      if (!config.isProd && config.devAllowUnauth) {
        request.user = DEV_OWNER;
      }
      return;
    }

    const token = header.slice(7);
    const cached = getCachedUser(token);
    if (cached) {
      request.user = cached;
      return;
    }

    try {
      const { data, error } = await serviceClient.auth.getUser(token);
      if (error || !data?.user) return;
      const ctx = await getUserContext(data.user.id);
      if (!ctx) return;
      const user = { ...ctx, token, supabaseUser: data.user };
      request.user = user;
      setCachedUser(token, user, 60000);
    } catch (err) {
      request.log.warn({ err }, "auth: jwt verification failed");
    }
  });

  // Force-401 helper used by protected routes.
  fastify.decorateRequest("requireAuth", function () {
    if (!this.user) {
      const e = new Error("Authentication required");
      e.statusCode = 401;
      e.code = "unauthenticated";
      throw e;
    }
    return this.user;
  });

  // Permission check helper. Pass one or many keys; throws 403 if user lacks all.
  // Owner role always has every permission (matches the seeded role_permissions).
  fastify.decorateRequest("requirePermission", function (...keys) {
    const u = this.requireAuth();
    if (u.roleId === "owner") return u;
    const has = keys.every(k => u.permissions.includes(k));
    if (!has) {
      const e = new Error(`Missing required permission(s): ${keys.join(", ")}`);
      e.statusCode = 403;
      e.code = "forbidden";
      throw e;
    }
    return u;
  });

  fastify.decorateRequest("requireOwner", function () {
    const u = this.requireAuth();
    if (u.roleId !== "owner") {
      const e = new Error("Owner only");
      e.statusCode = 403;
      e.code = "forbidden";
      throw e;
    }
    return u;
  });
}

// fastify-plugin marker so decorators leak to parent scope
export const authPlugin = fp(plugin, { name: "aurum-auth" });
