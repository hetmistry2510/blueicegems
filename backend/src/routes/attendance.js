// Attendance for the studio team.
// The owner and the head of design check employees in and out.
// Employees do not write their own day. Clients read the live floor and do not check in.
// Clients do not see leave requests.
// Punches live in attendance_days. Leave lives in leave_requests.
// Holidays live in company_holidays.
// If those tables are not created yet, the same rows are kept in audit_log
// and copied into the tables the next time attendance is opened.
import { serviceClient } from "../supabase.js";
import { badRequest, isTeamMemberMeta, notFound } from "../helpers.js";

const LEAVE_TYPES = new Set(["Casual", "Sick", "Paid", "Unpaid", "Half day"]);
const LEAVE_STATUS = new Set(["submitted", "pending", "approved", "rejected"]);
const LEAVE_ENTITY = "attendance_leave";
const DAY_ENTITY = "attendance_day";

const HOLIDAY_SEED = [
  ["Diwali", "Diwali", "2026-11-09", "🪔"],
  ["Vikram Samvat New Year", "Vikram Samvat New Year Day", "2026-11-10", "✨"],
  ["Bhai Bij", "Bhai Bij", "2026-11-11", "🤝"],
  ["Christmas", "Christmas Day", "2026-12-25", "🎄"],
  ["Gandhi Jayanti", "Mahatma Gandhi Birthday", "2026-10-02", "👓"],
  ["Janmashtami", "Janmashtami (Shravan Vad 8)", "2026-09-04", "🦚"],
  ["Raksha Bandhan", "Raksha Bandhan", "2026-08-28", "🎀"],
  ["Independence Day", "Independence Day", "2026-08-15", "🇮🇳"],
  ["Holi - Dhulati", "Hol 2nd Day (Dhulati)", "2026-03-04", "🎨"],
  ["Republic Day", "Republic Day", "2026-01-26", "🏛️"],
];

function staffOnly(request) {
  const user = request.requireAuth();
  if (user.roleId === "client") {
    const error = new Error("Attendance is for the studio team.");
    error.statusCode = 403;
    error.code = "forbidden";
    throw error;
  }
  return user;
}

function dateOnly(value, label) {
  const text = String(value || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw badRequest(label || "Choose a date");
  return text;
}

function timeOrNull(value) {
  if (value == null || value === "") return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw badRequest("Invalid time");
  return date.toISOString();
}

function isUuid(id) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id || ""));
}

function seesTeam(user) {
  return user.roleId === "owner" || user.roleId === "hod" || user.roleId === "client";
}

function canMarkFloor(user) {
  return user.roleId === "owner" || user.roleId === "hod";
}

function teamMember(user) {
  const meta = user.supabaseUser?.user_metadata || {};
  return user.roleId === "client" && isTeamMemberMeta(meta);
}

function mapDay(row, profile, redact) {
  return {
    userId: row.user_id,
    userName: redact ? (profile?.code || "Staff") : (profile?.name || "Staff"),
    role: profile?.role_id || "",
    date: String(row.work_date).slice(0, 10),
    checkIn: row.check_in,
    lunchIn: row.lunch_in,
    lunchOut: row.lunch_out,
    checkOut: row.check_out,
    location: redact ? "" : (row.location || ""),
    updatedAt: row.updated_at,
  };
}

function mapHoliday(row) {
  return {
    id: row.id,
    name: row.name,
    subtitle: row.subtitle || "",
    date: String(row.holiday_on).slice(0, 10),
    icon: row.icon || "🎉",
    fixed: row.fixed !== false,
  };
}

async function profilesById(ids) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return new Map();
  const { data, error } = await serviceClient.from("profiles").select("id, name, code, role_id").in("id", unique);
  if (error) throw error;
  return new Map((data || []).map((row) => [row.id, row]));
}

function missingTable(error) {
  if (!error) return false;
  const msg = `${error.message || ""} ${error.details || ""}`;
  return error.code === "PGRST205" || error.code === "42P01" || /schema cache|does not exist|Could not find the table/i.test(msg);
}

function mapAuditLeave(row) {
  const meta = row.meta && typeof row.meta === "object" ? row.meta : {};
  return {
    id: row.entity_id,
    userId: meta.userId || row.actor_id,
    userName: meta.userName || "Staff",
    role: meta.role || "",
    type: meta.type,
    startsOn: meta.startsOn,
    endsOn: meta.endsOn,
    reason: meta.reason || "",
    status: meta.status || row.action,
    createdAt: meta.createdAt || row.created_at,
    updatedAt: row.created_at,
  };
}

async function listAuditLeaves(user) {
  const { data, error } = await serviceClient
    .from("audit_log")
    .select("*")
    .eq("entity_type", LEAVE_ENTITY)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw error;
  const latest = new Map();
  for (const row of data || []) {
    if (row.entity_id && !latest.has(row.entity_id)) latest.set(row.entity_id, row);
  }
  const leaves = [];
  for (const row of latest.values()) {
    const leave = mapAuditLeave(row);
    if (!leave.id || !leave.type || !leave.startsOn || !leave.endsOn) continue;
    if (leave.status === "cancelled" || leave.role === "client" || leave.role === "owner") continue;
    if (!seesTeam(user) && leave.userId !== user.id && row.actor_id !== user.id) continue;
    leaves.push(leave);
  }
  return leaves;
}

async function latestLeave(id) {
  const { data, error } = await serviceClient
    .from("audit_log")
    .select("*")
    .eq("entity_type", LEAVE_ENTITY)
    .eq("entity_id", id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

function mapLeaveRow(row, profile) {
  return {
    id: row.id,
    userId: row.user_id,
    userName: profile?.name || "Staff",
    role: profile?.role_id || "",
    type: row.leave_type,
    startsOn: String(row.starts_on).slice(0, 10),
    endsOn: String(row.ends_on).slice(0, 10),
    reason: row.reason || "",
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function writeAuditLeave(actorId, id, meta, status) {
  const { data, error } = await serviceClient.from("audit_log").insert({
    actor_id: actorId,
    action: status,
    entity_type: LEAVE_ENTITY,
    entity_id: id,
    meta: { ...meta, status },
  }).select("*").single();
  if (error) throw error;
  return mapAuditLeave(data);
}

// Real employees land in leave_requests. Preview ids stay in the audit log.
async function writeLeave(actorId, id, meta, status) {
  const userId = meta.userId;
  const canStore = isUuid(id) && isUuid(userId) && (status === "cancelled" || LEAVE_STATUS.has(status));
  if (canStore && status === "cancelled") {
    const { error } = await serviceClient.from("leave_requests").delete().eq("id", id);
    if (error && !missingTable(error)) throw error;
    if (!error) {
      try { await writeAuditLeave(actorId, id, meta, "cancelled"); } catch (e) { /* the table row is gone */ }
      return { ok: true };
    }
  } else if (canStore) {
    const { data, error } = await serviceClient.from("leave_requests").upsert({
      id,
      user_id: userId,
      leave_type: meta.type,
      starts_on: meta.startsOn,
      ends_on: meta.endsOn,
      reason: meta.reason || "",
      status,
    }, { onConflict: "id" }).select("*").single();
    if (!error) {
      const profiles = await profilesById([data.user_id]);
      return mapLeaveRow(data, profiles.get(data.user_id));
    }
    if (!missingTable(error)) throw error;
  }
  return writeAuditLeave(actorId, id, meta, status);
}

async function listLeaves(user) {
  const auditLeaves = await listAuditLeaves(user);
  let query = serviceClient.from("leave_requests").select("*").order("created_at", { ascending: false });
  if (!canMarkFloor(user)) query = query.eq("user_id", user.id);
  const { data, error } = await query;
  if (error) {
    if (missingTable(error)) return auditLeaves;
    throw error;
  }
  const profiles = await profilesById((data || []).map((row) => row.user_id));
  const leaves = (data || [])
    .map((row) => mapLeaveRow(row, profiles.get(row.user_id)))
    .filter((leave) => leave.role !== "client" && leave.role !== "owner");
  const ids = new Set(leaves.map((leave) => leave.id));
  for (const leave of auditLeaves) {
    if (ids.has(leave.id) || !isUuid(leave.id) || !isUuid(leave.userId)) continue;
    if (!LEAVE_TYPES.has(leave.type) || !LEAVE_STATUS.has(leave.status)) continue;
    const { error: copyError } = await serviceClient.from("leave_requests").upsert({
      id: leave.id,
      user_id: leave.userId,
      leave_type: leave.type,
      starts_on: leave.startsOn,
      ends_on: leave.endsOn,
      reason: leave.reason || "",
      status: leave.status,
    }, { onConflict: "id", ignoreDuplicates: true });
    if (!copyError) ids.add(leave.id);
    leaves.push(leave);
  }
  return leaves;
}

async function loadLeave(id) {
  const { data, error } = await serviceClient.from("leave_requests").select("*").eq("id", id).maybeSingle();
  if (error && !missingTable(error)) throw error;
  if (data) {
    const profiles = await profilesById([data.user_id]);
    const profile = profiles.get(data.user_id);
    return {
      id: data.id,
      actorId: data.user_id,
      meta: {
        userId: data.user_id,
        userName: profile?.name || "Staff",
        role: profile?.role_id || "",
        type: data.leave_type,
        startsOn: String(data.starts_on).slice(0, 10),
        endsOn: String(data.ends_on).slice(0, 10),
        reason: data.reason || "",
        createdAt: data.created_at,
        status: data.status,
      },
    };
  }
  const row = await latestLeave(id);
  if (!row) return null;
  const meta = row.meta && typeof row.meta === "object" ? row.meta : {};
  return {
    id,
    actorId: row.actor_id,
    meta: { ...meta, status: meta.status || row.action },
  };
}

function mapAuditDay(row) {
  const meta = row.meta && typeof row.meta === "object" ? row.meta : {};
  return {
    userId: meta.userId || row.actor_id,
    userName: meta.userName || "Staff",
    role: meta.role || "",
    date: meta.date,
    checkIn: meta.checkIn || null,
    lunchIn: meta.lunchIn || null,
    lunchOut: meta.lunchOut || null,
    checkOut: meta.checkOut || null,
    location: meta.location || "",
    updatedAt: row.created_at,
  };
}

async function listAuditDays(user) {
  const { data, error } = await serviceClient
    .from("audit_log")
    .select("*")
    .eq("entity_type", DAY_ENTITY)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw error;
  const latest = new Map();
  for (const row of data || []) {
    if (row.entity_id && !latest.has(row.entity_id)) latest.set(row.entity_id, row);
  }
  const days = [];
  for (const row of latest.values()) {
    const day = mapAuditDay(row);
    if (!day.userId || !day.date || !day.checkIn) continue;
    if (day.role === "owner") continue;
    if (day.role === "client" && day.userId !== user.id) continue;
    if (String(day.userId).startsWith("preview-") || String(day.userId).startsWith("demo-")) continue;
    if (!seesTeam(user) && day.userId !== user.id && row.actor_id !== user.id) continue;
    days.push(day);
  }
  return days;
}

async function writeDay(actor, employee, meta) {
  const { data: existing, error: readErr } = await serviceClient.from("attendance_days")
    .select("*")
    .eq("user_id", employee.id)
    .eq("work_date", meta.date)
    .maybeSingle();
  let previous = existing;
  if (readErr) {
    if (!missingTable(readErr)) throw readErr;
    const { data: audits } = await serviceClient.from("audit_log")
      .select("meta")
      .eq("entity_type", DAY_ENTITY)
      .eq("entity_id", `${employee.id}|${meta.date}`)
      .order("created_at", { ascending: false })
      .limit(1);
    const prev = audits?.[0]?.meta || {};
    previous = {
      check_in: prev.checkIn || null,
      lunch_in: prev.lunchIn || null,
      lunch_out: prev.lunchOut || null,
      check_out: prev.checkOut || null,
      location: prev.location || null,
    };
  }
  const sent = (key) => Object.prototype.hasOwnProperty.call(meta, key);
  const checkIn = sent("checkIn") ? meta.checkIn : (previous?.check_in ?? null);
  const lunchIn = sent("lunchIn") ? meta.lunchIn : (previous?.lunch_in ?? null);
  const lunchOut = sent("lunchOut") ? meta.lunchOut : (previous?.lunch_out ?? null);
  const checkOut = sent("checkOut") ? meta.checkOut : (previous?.check_out ?? null);
  const location = sent("location") ? (meta.location || null) : (previous?.location ?? null);
  if ((lunchIn || lunchOut || checkOut) && !checkIn) throw badRequest("Check in first");
  if (lunchOut && !lunchIn) throw badRequest("Start lunch first");
  const stored = {
    userId: employee.id,
    userName: employee.name || "Staff",
    role: employee.role_id || "",
    date: meta.date,
    checkIn,
    lunchIn,
    lunchOut,
    checkOut,
    location: location || "",
  };
  const { data, error } = await serviceClient.from("attendance_days").upsert({
    user_id: employee.id,
    work_date: meta.date,
    check_in: checkIn,
    lunch_in: lunchIn,
    lunch_out: lunchOut,
    check_out: checkOut,
    location,
  }, { onConflict: "user_id,work_date" }).select("*").single();
  if (!error) return mapDay(data, employee, false);
  if (!missingTable(error)) throw error;
  const { data: audit, error: auditError } = await serviceClient.from("audit_log").insert({
    actor_id: actor.id,
    action: stored.checkOut ? "check_out" : (stored.lunchIn && !stored.lunchOut ? "lunch_in" : "check_in"),
    entity_type: DAY_ENTITY,
    entity_id: `${employee.id}|${meta.date}`,
    meta: stored,
  }).select("*").single();
  if (auditError) throw auditError;
  return mapAuditDay(audit);
}

async function employeeById(id) {
  if (!isUuid(id)) return null;
  const { data, error } = await serviceClient.from("profiles").select("id, name, role_id").eq("id", id).maybeSingle();
  if (error) throw error;
  return data || null;
}

async function safeDays(user) {
  const auditDays = await listAuditDays(user);
  let query = serviceClient.from("attendance_days").select("*").order("work_date", { ascending: false });
  if (!seesTeam(user)) query = query.eq("user_id", user.id);
  const { data, error } = await query;
  if (error) {
    if (missingTable(error)) return auditDays;
    throw error;
  }
  const redact = user.roleId === "client";
  const profiles = await profilesById((data || []).map((row) => row.user_id));
  const tableDays = (data || [])
    .map((row) => mapDay(row, profiles.get(row.user_id), redact))
    .filter((day) => day.role !== "owner" && (day.role !== "client" || day.userId === user.id));
  const byKey = new Map(auditDays.map((day) => [day.userId + "|" + day.date, day]));
  const tableKeys = new Set();
  for (const day of tableDays) {
    const key = day.userId + "|" + day.date;
    tableKeys.add(key);
    const current = byKey.get(key);
    if (!current || String(day.updatedAt || "") >= String(current.updatedAt || "")) byKey.set(key, day);
  }
  for (const day of auditDays) {
    const key = day.userId + "|" + day.date;
    if (tableKeys.has(key) || !isUuid(day.userId) || !day.checkIn || !day.date) continue;
    const { error: copyError } = await serviceClient.from("attendance_days").upsert({
      user_id: day.userId,
      work_date: day.date,
      check_in: day.checkIn,
      lunch_in: day.lunchIn || null,
      lunch_out: day.lunchOut || null,
      check_out: day.checkOut || null,
      location: redact ? null : (day.location || null),
    }, { onConflict: "user_id,work_date", ignoreDuplicates: true });
    if (!copyError) tableKeys.add(key);
  }
  const days = [...byKey.values()];
  if (redact) {
    for (const day of days) {
      if (day.userId !== user.id) day.location = "";
    }
  }
  return days;
}

async function safeHolidays() {
  const { count, error } = await serviceClient
    .from("company_holidays")
    .select("id", { count: "exact", head: true });
  if (error) {
    if (missingTable(error)) return [];
    throw error;
  }
  if (!count) {
    const { error: insertError } = await serviceClient.from("company_holidays").insert(
      HOLIDAY_SEED.map(([name, subtitle, holiday_on, icon]) => ({
        name, subtitle, holiday_on, icon, fixed: true,
      }))
    );
    if (insertError && insertError.code !== "23505" && !missingTable(insertError)) throw insertError;
  }
  const { data, error: readError } = await serviceClient
    .from("company_holidays")
    .select("*")
    .order("holiday_on", { ascending: true });
  if (readError) {
    if (missingTable(readError)) return [];
    throw readError;
  }
  return (data || []).map(mapHoliday);
}

export default async function attendanceRoutes(fastify) {
  fastify.get("/", async (request) => {
    const user = request.requireAuth();
    if (user.roleId === "client") {
      const [days, holidays] = await Promise.all([safeDays(user), safeHolidays()]);
      return { days, leaves: [], holidays };
    }
    const [days, leaves, holidays] = await Promise.all([
      safeDays(user),
      listLeaves(user),
      safeHolidays(),
    ]);
    return { days, leaves, holidays };
  });

  fastify.put("/day", async (request) => {
    const user = request.requireAuth();
    const body = request.body || {};
    const workDate = dateOnly(body.date, "Choose the work day");
    const meta = { date: workDate };
    if (Object.prototype.hasOwnProperty.call(body, "checkIn")) meta.checkIn = timeOrNull(body.checkIn);
    if (Object.prototype.hasOwnProperty.call(body, "lunchIn")) meta.lunchIn = timeOrNull(body.lunchIn);
    if (Object.prototype.hasOwnProperty.call(body, "lunchOut")) meta.lunchOut = timeOrNull(body.lunchOut);
    if (Object.prototype.hasOwnProperty.call(body, "checkOut")) meta.checkOut = timeOrNull(body.checkOut);
    if (Object.prototype.hasOwnProperty.call(body, "location")) meta.location = String(body.location || "").slice(0, 160);
    if (teamMember(user)) {
      return writeDay(user, { id: user.id, name: user.name || "Team member", role_id: "client" }, meta);
    }
    if (user.roleId === "client" || !canMarkFloor(user)) {
      const error = new Error("Only the owner and head of design check employees in and out.");
      error.statusCode = 403;
      error.code = "forbidden";
      throw error;
    }
    const employee = await employeeById(body.userId);
    if (!employee) throw badRequest("Choose an employee");
    if (employee.role_id === "owner" || employee.role_id === "client") {
      throw badRequest("That person does not check in");
    }
    return writeDay(user, employee, meta);
  });

  fastify.post("/leave", async (request) => {
    const user = staffOnly(request);
    const body = request.body || {};
    const type = String(body.type || "");
    if (!LEAVE_TYPES.has(type)) throw badRequest("Choose a leave type");
    const startsOn = dateOnly(body.startsOn, "Choose the first day");
    const endsOn = dateOnly(body.endsOn, "Choose the last day");
    if (endsOn < startsOn) throw badRequest("The last day is before the first day");
    const reason = String(body.reason || "").trim().slice(0, 500);
    const filingForStaff = user.roleId === "owner";
    const role = filingForStaff && body.role && !["client", "owner"].includes(String(body.role).toLowerCase())
      ? String(body.role).toLowerCase().slice(0, 40)
      : user.roleId;
    const userName = filingForStaff && body.userName
      ? String(body.userName).slice(0, 80)
      : (user.name || "Staff");
    const userId = filingForStaff && body.userId
      ? String(body.userId).slice(0, 80)
      : user.id;
    if (role === "owner" || role === "client") throw badRequest("The owner does not apply for leave");
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    return writeLeave(user.id, id, {
      userId, userName, role, type, startsOn, endsOn, reason, createdAt,
    }, "submitted");
  });

  fastify.patch("/leave/:id", async (request) => {
    const user = staffOnly(request);
    if (user.roleId !== "owner") {
      const error = new Error("Only the owner can decide leave");
      error.statusCode = 403;
      error.code = "forbidden";
      throw error;
    }
    const status = String((request.body || {}).status || "");
    if (!LEAVE_STATUS.has(status)) throw badRequest("Unknown leave status");
    const found = await loadLeave(request.params.id);
    if (!found) throw notFound("Leave request not found");
    return writeLeave(found.actorId || user.id, found.id, found.meta, status);
  });

  fastify.delete("/leave/:id", async (request) => {
    const user = staffOnly(request);
    const found = await loadLeave(request.params.id);
    if (!found) throw notFound("Leave request not found");
    const meta = found.meta;
    const owner = user.roleId === "owner";
    const mine = found.actorId === user.id || meta.userId === user.id;
    if (!owner && !mine) {
      const forbidden = new Error("You can only cancel your own leave");
      forbidden.statusCode = 403;
      forbidden.code = "forbidden";
      throw forbidden;
    }
    const status = meta.status || "";
    if (!owner && !["submitted", "pending"].includes(status)) {
      throw badRequest("This leave is already decided");
    }
    await writeLeave(found.actorId || user.id, found.id, meta, "cancelled");
    return { ok: true };
  });

  fastify.post("/holidays", async (request) => {
    const user = staffOnly(request);
    if (user.roleId !== "owner") {
      const error = new Error("Only the owner can add a holiday");
      error.statusCode = 403;
      error.code = "forbidden";
      throw error;
    }
    const body = request.body || {};
    const name = String(body.name || "").trim().slice(0, 80);
    if (!name) throw badRequest("Name the holiday");
    const subtitle = String(body.subtitle || name).trim().slice(0, 120);
    const holidayOn = dateOnly(body.date, "Choose the holiday date");
    const icon = String(body.icon || "🎉").slice(0, 8);
    const { data, error } = await serviceClient.from("company_holidays").insert({
      name, subtitle, holiday_on: holidayOn, icon, fixed: true,
    }).select("*").single();
    if (error) throw error;
    return mapHoliday(data);
  });

  fastify.delete("/holidays/:id", async (request) => {
    const user = staffOnly(request);
    if (user.roleId !== "owner") {
      const error = new Error("Only the owner can remove a holiday");
      error.statusCode = 403;
      error.code = "forbidden";
      throw error;
    }
    const { error } = await serviceClient.from("company_holidays").delete().eq("id", request.params.id);
    if (error) throw error;
    return { ok: true };
  });
}
