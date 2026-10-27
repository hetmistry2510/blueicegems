// =============================================================
// Creates/updates test login users - one per role + a client login.
// Run: node seed-users.js
// All use password: Aurum@2026
// =============================================================
import { serviceClient } from "./src/supabase.js";

const PASSWORD = "Aurum@2026";

const USERS = [
  { email: "owner@aurum.test",    name: "Aarav Mehta",  roleId: "owner",      departmentId: "d1", hourlyCost: 0    },
  { email: "sales@aurum.test",    name: "Priya Shah",   roleId: "sales",      departmentId: "d2", hourlyCost: 0    },
  { email: "hod@aurum.test",      name: "Neha Kapoor",  roleId: "hod",        departmentId: "d3", hourlyCost: 0    },
  { email: "designer@aurum.test", name: "Riya Patel",   roleId: "designer",   departmentId: "d3", hourlyCost: 850, specialty: ["rings","bridal"] },
  { email: "accounts@aurum.test", name: "Meera Iyer",   roleId: "accountant", departmentId: "d5", hourlyCost: 0    },
  // Client login - links to client CL-001 (Indi Jewels)
  { email: "client@aurum.test",   name: "Rakesh Indi",  roleId: "client",     clientCode: "CL-001" },
];

async function nextEmpCode() {
  const { data } = await serviceClient.from("profiles")
    .select("code").like("code", "EMP-%").order("code", { ascending: false }).limit(1);
  const lastNum = data?.[0]?.code ? parseInt(data[0].code.split("-")[1], 10) : 0;
  return `EMP-${String(lastNum + 1).padStart(3, "0")}`;
}

async function findAuthUserByEmail(email) {
  // listUsers is paginated; search a few pages
  for (let page = 1; page <= 5; page++) {
    const { data } = await serviceClient.auth.admin.listUsers({ page, perPage: 100 });
    const hit = data.users.find(u => u.email === email);
    if (hit) return hit;
    if (data.users.length < 100) break;
  }
  return null;
}

(async () => {
  console.log("→ Seeding test users (password for all: " + PASSWORD + ")\n");

  for (const u of USERS) {
    let authUser = await findAuthUserByEmail(u.email);

    if (authUser) {
      // Update password + metadata
      await serviceClient.auth.admin.updateUserById(authUser.id, {
        password: PASSWORD,
        email_confirm: true,
        user_metadata: { name: u.name, role_id: u.roleId },
      });
      console.log(`↻ updated  ${u.email.padEnd(22)} (${u.roleId})`);
    } else {
      const { data, error } = await serviceClient.auth.admin.createUser({
        email: u.email,
        password: PASSWORD,
        email_confirm: true,
        user_metadata: { name: u.name, role_id: u.roleId },
      });
      if (error) { console.error(`✗ ${u.email}: ${error.message}`); continue; }
      authUser = data.user;
      console.log(`+ created  ${u.email.padEnd(22)} (${u.roleId})`);
    }

    // Patch profile
    const patch = {
      name:          u.name,
      role_id:       u.roleId,
      department_id: u.departmentId ?? null,
      hourly_cost:   u.hourlyCost ?? 0,
      specialty:     u.specialty ?? [],
      initials:      u.name.split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase(),
    };
    // Only assign EMP code to staff (not the client login)
    const { data: existingProfile } = await serviceClient.from("profiles")
      .select("code").eq("id", authUser.id).maybeSingle();
    if (!existingProfile?.code && u.roleId !== "client") {
      patch.code = await nextEmpCode();
    }
    await serviceClient.from("profiles").update(patch).eq("id", authUser.id);

    // Client login → link to client via client_sub_users
    if (u.roleId === "client" && u.clientCode) {
      const { data: client } = await serviceClient.from("clients")
        .select("id").eq("code", u.clientCode).single();
      if (client) {
        const { data: existingLink } = await serviceClient.from("client_sub_users")
          .select("id").eq("auth_user_id", authUser.id).maybeSingle();
        if (!existingLink) {
          await serviceClient.from("client_sub_users").insert({
            client_id: client.id,
            auth_user_id: authUser.id,
            name: u.name,
            email: u.email,
            role: "full_access",
            is_active: true,
          });
        }
        console.log(`  ↳ linked to client ${u.clientCode}`);
      }
    }
  }

  console.log("\n✓ Done. Login credentials:");
  console.log("  ┌────────────────────────┬──────────────┬──────────────┐");
  console.log("  │ Email                  │ Password     │ Role         │");
  console.log("  ├────────────────────────┼──────────────┼──────────────┤");
  for (const u of USERS) {
    console.log(`  │ ${u.email.padEnd(22)} │ ${PASSWORD.padEnd(12)} │ ${u.roleId.padEnd(12)} │`);
  }
  console.log("  └────────────────────────┴──────────────┴──────────────┘");
})();
