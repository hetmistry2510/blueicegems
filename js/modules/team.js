/* ===========================================
   Team & Permissions - fully dynamic
   Tabs: Members · Roles · Departments
   =========================================== */

const Team = {
  tab: "members",

  render(role) {
    if (Team.tab === "roles")       return Team.renderRoles(role);
    if (Team.tab === "departments") return Team.renderDepartments(role);
    if (Team.tab === "matrix")      return Team.renderMatrix(role);
    return Team.renderMembers(role);
  },

  setTab(t) {
    Team.tab = t;
    AppState.refresh();
  },

  tabs(active) {
    return `
      <div class="chip-group" style="margin-bottom:18px;">
        <button class="chip ${active==='members' ? 'active' : ''}"     onclick="Team.setTab('members')">👤 Members (${DATA.users.length})</button>
        <button class="chip ${active==='roles' ? 'active' : ''}"       onclick="Team.setTab('roles')">🎭 Roles (${DATA.roles.length})</button>
        <button class="chip ${active==='departments' ? 'active' : ''}" onclick="Team.setTab('departments')">🏢 Departments (${DATA.departments.length})</button>
        <button class="chip ${active==='matrix' ? 'active' : ''}"      onclick="Team.setTab('matrix')">🔐 Permission Matrix</button>
      </div>
    `;
  },

  // ---------- Members tab ----------
  memberRoleFilter: "all",

  renderMembers(role) {
    // Apply role filter
    const filter = Team.memberRoleFilter;
    const filtered = filter === "all"
      ? DATA.users
      : DATA.users.filter(u => (u.roleId || u.role) === filter);

    // Count members per role for the chip badges
    const counts = { all: DATA.users.length };
    for (const r of DATA.roles) {
      counts[r.id] = DATA.users.filter(u => (u.roleId || u.role) === r.id).length;
    }

    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Team &amp; Permissions</h1>
          <div class="page-sub">${DATA.users.length} members · ${DATA.roles.length} roles · ${DATA.departments.length} departments</div>
        </div>
        <div class="page-actions">
          <button class="btn" onclick="Team.exportRoster()">📥 Export roster</button>
          ${role === "owner" ? `<button class="btn btn-primary" onclick="Forms.newMember()">+ Invite Member</button>` : ""}
        </div>
      </div>

      ${Team.tabs("members")}

      <div class="chip-group" style="margin-bottom:14px;">
        <button class="chip ${filter==='all'?'active':''}" onclick="Team.setMemberFilter('all')">All (${counts.all})</button>
        ${DATA.roles.filter(r => r.id !== "client").map(r => `
          <button class="chip ${filter===r.id?'active':''}" onclick="Team.setMemberFilter('${r.id}')">${r.icon} ${r.name} (${counts[r.id] || 0})</button>
        `).join("")}
      </div>

      ${filtered.length === 0
        ? `<div class="empty"><div class="empty-icon">👥</div>No ${filter==='all' ? 'members' : DATA.roles.find(r=>r.id===filter)?.name + ' members'} yet.${role === 'owner' ? '<br><button class="btn btn-primary" style="margin-top:10px;" onclick="Forms.newMember()">+ Invite the first one</button>' : ''}</div>`
        : `<table class="table">
            <thead><tr>
              <th>Member</th><th>Email</th><th>Department</th><th>Role</th><th>Cards</th><th></th>
            </tr></thead>
            <tbody>
              ${filtered.map(u => {
                const r = getRole(u.roleId || u.role);
                const d = getDepartment(u.departmentId);
                const cardCount = DATA.cards.filter(c => (c.assignees || []).includes(u.id) && !c.archived).length;
                const isOwnerUser = (u.roleId || u.role) === "owner";
                return `<tr>
                  <td>
                    <div style="display:flex;align-items:center;gap:10px;">
                      <div class="kcard-avatar" style="background:${u.color};border:none;">${u.initials}</div>
                      <div>
                        <strong>${u.name}</strong>
                        ${u.code ? `<div style="font-size:11px;color:var(--color-text-muted);">${u.code}${u.specialty?.length ? ' · ' + u.specialty.join(', ') : ''}</div>` : (u.specialty?.length ? `<div style="font-size:11px;color:var(--color-text-muted);">${u.specialty.join(', ')}</div>` : '')}
                      </div>
                    </div>
                  </td>
                  <td data-label="Email">${u.email}</td>
                  <td data-label="Department">${d ? `<span class="label-pill" style="background:${d.color}22;color:${d.color};">${d.icon} ${d.name}</span>` : '<span style="color:var(--color-text-muted);">-</span>'}</td>
                  <td data-label="Role">${r ? `<span class="label-pill" style="background:${r.color}22;color:${r.color};">${r.icon} ${r.name}</span>` : '<span style="color:var(--color-text-muted);">-</span>'}</td>
                  <td data-label="Cards">${cardCount}</td>
                  <td class="actions-cell">
                    ${role === "owner" ? `<button class="btn btn-sm" onclick="Forms.editUser('${u.id}')">Edit</button>` : ""}
                    ${role === "owner" && !isOwnerUser ? `<button class="btn btn-sm" style="color:var(--color-danger);" onclick="Forms.removeMember('${u.id}')">Remove</button>` : ""}
                  </td>
                </tr>`;
              }).join("")}
            </tbody>
          </table>`
      }
    `;
    document.getElementById("content").innerHTML = html;
  },

  setMemberFilter(f) {
    Team.memberRoleFilter = f;
    AppState.refresh();
  },

  exportRoster() {
    const rows = DATA.users.map(u => {
      const r = getRole(u.roleId || u.role);
      const d = getDepartment(u.departmentId);
      return [u.code || "", u.name, u.email, r?.name || u.role, d?.name || "-", (u.specialty || []).join("; ")];
    });
    Exporter.csv("team-roster", ["Code","Name","Email","Role","Department","Specialty"], rows);
  },

  // ---------- Roles tab ----------
  renderRoles(role) {
    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Team &amp; Permissions</h1>
          <div class="page-sub">${DATA.roles.length} roles · click any role to view/edit permissions</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" onclick="Forms.newRole()">+ Create Role</button>
        </div>
      </div>

      ${Team.tabs("roles")}

      <div class="roles-grid">
        ${DATA.roles.map(r => {
          const memberCount = usersInRole(r.id).length;
          return `
            <div class="role-card" style="border-left:4px solid ${r.color};">
              <div style="display:flex;gap:10px;align-items:flex-start;">
                <div style="font-size:28px;line-height:1;">${r.icon}</div>
                <div style="flex:1;">
                  <div style="font-weight:700;font-size:15px;">${r.name}</div>
                  <div style="font-size:11.5px;color:var(--color-text-muted);margin-top:2px;">${r.description}</div>
                  <div style="margin-top:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                    <span class="label-pill">${memberCount} member${memberCount===1?'':'s'}</span>
                    <span class="label-pill">${r.permissions.length} permissions</span>
                    ${r.isSystem ? '<span class="label-pill" style="background:var(--color-warning-soft);color:var(--color-warning);">SYSTEM</span>' : ''}
                  </div>
                </div>
              </div>
              <div style="display:flex;gap:6px;margin-top:12px;">
                <button class="btn btn-sm" onclick="Forms.editRole('${r.id}')">⚙ Edit permissions</button>
                ${!r.isSystem ? `<button class="btn btn-sm" onclick="Forms.deleteRole('${r.id}')" style="color:var(--color-danger);">🗑 Delete</button>` : ''}
              </div>
            </div>
          `;
        }).join("")}
        <div class="role-card role-card-new" onclick="Forms.newRole()">
          <div style="text-align:center;">
            <div style="font-size:30px;">+</div>
            <div style="font-weight:600;margin-top:6px;">Create new role</div>
            <div style="font-size:11px;color:var(--color-text-muted);margin-top:4px;">Custom role with specific permissions</div>
          </div>
        </div>
      </div>
    `;
    document.getElementById("content").innerHTML = html;
  },

  // ---------- Departments tab ----------
  renderDepartments(role) {
    const html = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Team &amp; Permissions</h1>
          <div class="page-sub">${DATA.departments.length} departments · split or restructure as your business grows</div>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" onclick="Forms.newDepartment()">+ New Department</button>
        </div>
      </div>

      ${Team.tabs("departments")}

      <div class="dept-grid">
        ${DATA.departments.map(d => {
          const members = usersInDepartment(d.id);
          const mgr = d.manager ? userById(d.manager) : null;
          return `
            <div class="dept-card" style="border-top:4px solid ${d.color};">
              <div style="display:flex;align-items:flex-start;gap:12px;">
                <div style="font-size:30px;line-height:1;">${d.icon}</div>
                <div style="flex:1;">
                  <div style="font-weight:700;font-size:16px;">${d.name}</div>
                  <div style="font-size:11.5px;color:var(--color-text-muted);margin-top:2px;">${d.description}</div>
                </div>
              </div>

              <div style="margin-top:14px;font-size:12px;">
                <div style="color:var(--color-text-muted);margin-bottom:4px;">Manager</div>
                <div style="display:flex;align-items:center;gap:8px;">
                  ${mgr ? `<div class="kcard-avatar" style="background:${mgr.color};border:none;">${mgr.initials}</div><span><strong>${mgr.name}</strong></span>` : '<span style="color:var(--color-text-muted);">Unassigned</span>'}
                </div>
              </div>

              <div style="margin-top:14px;font-size:12px;">
                <div style="color:var(--color-text-muted);margin-bottom:6px;">Members (${members.length})</div>
                <div style="display:flex;flex-wrap:wrap;gap:4px;">
                  ${members.length === 0 ? '<span style="color:var(--color-text-muted);font-size:11px;">No members</span>' :
                    members.map(u => `<div class="kcard-avatar" style="background:${u.color};border:none;" title="${u.name}">${u.initials}</div>`).join("")}
                </div>
              </div>

              <div style="display:flex;gap:6px;margin-top:14px;">
                <button class="btn btn-sm" onclick="Forms.editDepartment('${d.id}')">⚙ Edit</button>
                <button class="btn btn-sm" onclick="Forms.splitDepartment('${d.id}')">✂️ Split</button>
                <button class="btn btn-sm" onclick="Forms.deleteDepartment('${d.id}')" style="color:var(--color-danger);">🗑</button>
              </div>
            </div>
          `;
        }).join("")}
        <div class="dept-card dept-card-new" onclick="Forms.newDepartment()">
          <div style="text-align:center;padding:30px 10px;">
            <div style="font-size:30px;">+</div>
            <div style="font-weight:600;margin-top:6px;">Create new department</div>
            <div style="font-size:11px;color:var(--color-text-muted);margin-top:4px;">Organize your team</div>
          </div>
        </div>
      </div>
    `;
    document.getElementById("content").innerHTML = html;
  },

  // ---------- Permission Matrix tab ----------
    renderMatrix(role) {
      const html = `
        <div class="page-header">
          <div>
            <h1 class="page-title">Team &amp; Permissions</h1>
            <div class="page-sub">
            ${AppState.role === "owner"
            ? "Permission matrix - click any cell to toggle": "View only - only Owner can modify permissions"}
              </div>

        ${Team.tabs("matrix")}

        <div style="overflow-x:auto;">
          <table class="table matrix-table">
            <thead>
              <tr>
                <th style="min-width:240px;">Permission</th>
                ${DATA.roles.map(r => `
                  <th style="text-align:center;min-width:90px;" ${r.id === "owner" ? 'title="Owner always has every permission - locked by design"' : ''}>
                    <div style="font-size:18px;">${r.icon}${r.id === "owner" ? " 🔒" : ""}</div>
                    <div style="font-size:11px;color:${r.color};">${r.name}</div>
                  </th>
                `).join("")}
              </tr>
            </thead>
            <tbody>
              ${DATA.permissionCatalog.map(cat => `
                <tr class="matrix-section">
                  <td colspan="${DATA.roles.length + 1}" style="background:var(--color-surface-2);font-weight:700;font-size:12px;text-transform:uppercase;letter-spacing:0.5px;color:var(--color-text-soft);">
                    ${cat.icon} ${cat.category}
                  </td>
                </tr>
                ${cat.items.map(p => `
                  <tr>
                    <td>
                      <strong>${p.label}</strong>
                      ${p.sensitive ? '<span class="label-pill" style="background:var(--color-warning-soft);color:var(--color-warning);font-size:9px;margin-left:6px;">SENSITIVE</span>' : ''}
                      <div style="font-size:11px;color:var(--color-text-muted);">${p.key}</div>
                    </td>
                  ${DATA.roles.map(r => {
                    const has = r.permissions.includes(p.key);
                    const locked = AppState.role !== "owner" ||(r.isSystem && r.id === "owner");// Owner can't be reduced
                    return `
                        <td style="text-align:center;cursor:${locked ? 'not-allowed' : 'pointer'};" ${locked ? '' : `onclick="Team.togglePermission('${r.id}','${p.key}')"`}>
                        <span class="perm-cell ${has ? 'on' : 'off'}" style="${has ? `background:${r.color};` : ''}">${has ? '✓' : ''}</span>
                      </td>
                    `;
                  }).join("")}
                </tr>
              `).join("")}
            `).join("")}
          </tbody>
        </table>
      </div>
    `;
    document.getElementById("content").innerHTML = html;
  },

  async togglePermission(roleId, permKey) {
    if (AppState.role !== "owner") {
  showToast("🔒 Only Owner can edit permissions");
  return;
}
    const r = getRole(roleId);
    if (!r) return;
    if (r.id === "owner") { showToast("Owner permissions can't be reduced"); return; }
    if (r.permissions.includes(permKey)) {
      r.permissions = r.permissions.filter(p => p !== permKey);
    } else {
      r.permissions.push(permKey);
    }
    if (window.__AURUM_LIVE__ && window.API) {
      try { await API.team.roles.togglePermission(roleId, permKey); }
      catch (e) { showToast("Saved locally (" + e.message + ")"); }
    }
    AppState.refresh();
  },
};