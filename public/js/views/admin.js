/**
 * AdminView — School Admin panel: students, teachers, streams, allocations, settings
 */
const AdminView = {
  _currentTab: 'students',
  _selectedStudentId: null,
  _selectedStudentName: '',

  async init() {
    await this.switchTab('students');
  },

  switchTab(tab) {
    this._currentTab = tab;
    document.querySelectorAll('#view-admin .tab').forEach((t, i) => {
      const tabs = ['students', 'teachers', 'streams', 'bookings', 'settings'];
      t.classList.toggle('active', tabs[i] === tab);
    });
    this.renderCurrentTab();
  },

  renderCurrentTab() {
    switch (this._currentTab) {
      case 'students':  return this.loadUsers('student');
      case 'teachers':  return this.loadUsers('teacher');
      case 'streams':   return this.loadStreams();
      case 'bookings':  return this.loadAllBookings();
      case 'settings':  return this.loadSettings();
    }
  },

  async loadUsers(role) {
    const container = document.getElementById('admin-content');
    container.innerHTML = '<div class="spinner"></div>';
    try {
      const { users } = await API.users.list({ role });
      const isStudent = role === 'student';

      // For students: fetch all their allocations in parallel so we can show balances inline
      let allocMap = {};
      if (isStudent && users.length) {
        const results = await Promise.allSettled(
          users.map(u => API.users.allocations(u.id).then(d => ({ id: u.id, allocations: d.allocations || [] })))
        );
        results.forEach(r => {
          if (r.status === 'fulfilled') allocMap[r.value.id] = r.value.allocations;
        });
      }

      container.innerHTML = `
        <div style="display:flex;justify-content:flex-end;margin-bottom:12px">
          <button class="btn btn-primary btn-sm" onclick="AdminView.openAddUser('${role}')">+ Register ${role === 'student' ? 'Student' : 'Teacher'}</button>
        </div>
        ${!users.length ? `<div class="empty-state"><div class="empty-icon">${isStudent ? '🎓' : '👨‍🏫'}</div><h3>No ${role}s yet</h3><p>Register your first ${role} above.</p></div>` : `
          <div class="table-wrap">
            <table>
              <thead><tr><th>Name</th><th>Contact</th><th>Status</th>${isStudent ? '<th>Class Balance</th>' : ''}<th></th></tr></thead>
              <tbody>
                ${users.map(u => {
                  const allocs = allocMap[u.id] || [];
                  const safeName = u.name.replace(/'/g, "\\'");
                  return `
                  <tr>
                    <td>
                      <div style="display:flex;align-items:center;gap:8px;cursor:pointer" onclick="AdminView.openUserProfile('${u.id}','${role}')">
                        <div class="avatar">${u.avatar_url ? `<img src="${u.avatar_url}" />` : Helpers.initials(u.name)}</div>
                        <div>
                          <div style="font-weight:600;color:var(--primary);text-decoration:underline dotted">${u.name}</div>
                          ${u.is_first_login ? '<div style="font-size:0.72rem;color:var(--warning)">⚠ First login pending</div>' : ''}
                        </div>
                      </div>
                    </td>
                    <td style="font-size:0.82rem;color:var(--text-muted)">
                      ${u.email ? `<div>${u.email}</div>` : ''}
                      ${u.phone ? `<div>${u.phone}</div>` : ''}
                    </td>
                    <td>
                      <span style="padding:3px 8px;border-radius:20px;font-size:0.72rem;font-weight:600;background:${u.is_active ? '#dcfce7' : '#fee2e2'};color:${u.is_active ? '#15803d' : '#dc2626'}">
                        ${u.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    ${isStudent ? `
                    <td style="font-size:0.82rem">
                      ${allocs.length ? allocs.map(a => {
                        const rem = a.total_classes - a.used_classes;
                        const color = rem > 0 ? (a.stream?.color || 'var(--primary)') : '#dc2626';
                        return `<span style="display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:20px;background:#f1f5f9;margin:2px;font-size:0.75rem;white-space:nowrap">
                          ${a.stream?.icon || '🎵'} <strong style="color:${color}">${rem}</strong>&nbsp;left / ${a.total_classes} &middot; ${a.stream?.name}
                        </span>`;
                      }).join('') : '<span style="color:var(--text-muted);font-size:0.78rem">No allocations</span>'}
                      <button class="btn btn-sm btn-ghost" style="margin-top:4px;display:block" onclick="AdminView.openAllocate('${u.id}','${safeName}')">+ Add Classes</button>
                    </td>` : ''}
                    <td>
                      <div style="display:flex;gap:4px;flex-wrap:wrap">
                        <button class="btn btn-sm btn-outline" onclick="AdminView.toggleActive('${u.id}',${u.is_active})">${u.is_active ? 'Deactivate' : 'Activate'}</button>
                        <button class="btn btn-sm btn-outline" onclick="AdminView.resetPassword('${u.id}','${safeName}')">Reset PW</button>
                      </div>
                    </td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>`}`;
    } catch (err) {
      container.innerHTML = `<div class="empty-state"><p style="color:var(--danger)">${err.message}</p></div>`;
    }
  },

  openAddUser(role) {
    document.getElementById('add-user-modal-title').textContent =
      `Register ${role === 'student' ? 'Student' : 'Teacher'}`;
    document.getElementById('new-user-role').value = role;
    document.getElementById('new-user-name').value = '';
    document.getElementById('new-user-email').value = '';
    document.getElementById('new-user-phone').value = '';
    Modal.open('add-user-modal');
  },

  async submitUser(e) {
    e.preventDefault();
    const name  = document.getElementById('new-user-name').value.trim();
    const email = document.getElementById('new-user-email').value.trim();
    const phone = document.getElementById('new-user-phone').value.trim();
    const role  = document.getElementById('new-user-role').value;

    if (!email && !phone) { Toast.error('Provide at least email or phone'); return; }

    try {
      const { user, temp_password } = await API.users.create({ name, email, phone, role });
      Modal.close('add-user-modal');

      // Show the temp password to admin — one-time display
      document.getElementById('booking-modal-title').textContent = '✅ User Registered!';
      document.getElementById('booking-modal-content').innerHTML = `
        <p>Share these credentials with <strong>${user.name}</strong>:</p>
        <div style="background:#f1f5f9;border-radius:10px;padding:16px;margin:12px 0;font-family:monospace">
          <div><strong>Login:</strong> ${email || phone}</div>
          <div><strong>Temp Password:</strong> <span style="color:var(--primary);font-size:1.1rem">${temp_password}</span></div>
        </div>
        <p style="font-size:0.82rem;color:var(--text-muted)">The user must change this password on first login. A welcome email/SMS has also been sent.</p>`;
      document.getElementById('booking-confirm-btn').style.display = 'none';
      Modal.open('booking-modal');

      this.loadUsers(role);
    } catch (err) {
      Toast.error(err.message);
    }
  },

  openAllocate(studentId, studentName) {
    this._selectedStudentId = studentId;
    this._selectedStudentName = studentName;
    document.getElementById('allocate-student-name').textContent = `Allocating to: ${studentName}`;
    document.getElementById('alloc-student-id').value = studentId;
    document.getElementById('alloc-count').value = '';
    document.getElementById('alloc-expires').value = '';

    // Populate stream dropdown
    const sel = document.getElementById('alloc-stream');
    sel.innerHTML = '<option value="">Select stream…</option>' +
      State.streams.map(s => `<option value="${s.id}">${s.icon} ${s.name}</option>`).join('');

    Modal.open('allocate-modal');
  },

  async submitAllocation(e) {
    e.preventDefault();
    const studentId = document.getElementById('alloc-student-id').value;
    const streamId  = document.getElementById('alloc-stream').value;
    const count     = document.getElementById('alloc-count').value;
    const expires   = document.getElementById('alloc-expires').value;

    try {
      await API.users.allocate(studentId, {
        stream_id: streamId,
        total_classes: parseInt(count),
        expires_at: expires || null,
      });
      Modal.close('allocate-modal');
      Toast.success(`${count} classes allocated to ${this._selectedStudentName} ✓`);
    } catch (err) {
      Toast.error(err.message);
    }
  },

  async toggleActive(userId, isCurrentlyActive) {
    try {
      await API.users.update(userId, { is_active: !isCurrentlyActive });
      Toast.info(`User ${isCurrentlyActive ? 'deactivated' : 'activated'}`);
      this.renderCurrentTab();
    } catch (err) {
      Toast.error(err.message);
    }
  },

  async resetPassword(userId, userName) {
    Modal.confirm(
      'Reset Password',
      `Reset ${userName}'s password? A new temporary password will be generated.`,
      async () => {
        try {
          const { temp_password } = await API.users.resetPassword(userId);

          document.getElementById('booking-modal-title').textContent = '🔑 Password Reset';
          document.getElementById('booking-modal-content').innerHTML = `
            <p>New temporary password for <strong>${userName}</strong>:</p>
            <div style="background:#f1f5f9;border-radius:10px;padding:16px;margin:12px 0;text-align:center">
              <span style="font-family:monospace;font-size:1.4rem;font-weight:700;color:var(--primary);letter-spacing:3px">${temp_password}</span>
            </div>
            <p style="font-size:0.82rem;color:var(--text-muted)">Share this with the user. They must change it on next login.</p>`;
          document.getElementById('booking-confirm-btn').style.display = 'none';
          Modal.open('booking-modal');
        } catch (err) {
          Toast.error(err.message);
        }
      },
      'Reset Password'
    );
  },

  async loadStreams() {
    const container = document.getElementById('admin-content');
    container.innerHTML = '<div class="spinner"></div>';
    try {
      const { streams } = await API.streams.list();
      container.innerHTML = `
        <div style="display:flex;justify-content:flex-end;margin-bottom:12px">
          <button class="btn btn-primary btn-sm" onclick="AdminView.openAddStream()">+ Add Stream</button>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px">
          ${streams.map(s => `
            <div class="card">
              <div class="card-body" style="padding:16px">
                <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px">
                  <span style="font-size:2rem">${s.icon}</span>
                  <div>
                    <div style="font-weight:700">${s.name}</div>
                    <div style="width:12px;height:12px;border-radius:50%;background:${s.color};display:inline-block"></div>
                  </div>
                </div>
                <div style="font-size:0.82rem;color:var(--text-muted)">
                  ${s.teachers?.length || 0} teacher(s)
                </div>
                <div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap">
                  ${(s.teachers || []).map(t => `
                    <span style="padding:2px 8px;background:var(--primary-light);color:var(--primary);border-radius:20px;font-size:0.72rem;font-weight:600">${t.name.split(' ')[0]}</span>
                  `).join('')}
                </div>
              </div>
            </div>`).join('')}
        </div>`;
    } catch (err) {
      container.innerHTML = `<div class="empty-state"><p style="color:var(--danger)">${err.message}</p></div>`;
    }
  },

  openAddStream() {
    const name = prompt('Stream name (e.g. Guitar, Sitar, Tabla):');
    if (!name) return;
    const icon = prompt('Icon emoji (e.g. 🎸):', '🎵');
    const color = prompt('Hex color (e.g. #f59e0b):', '#6366f1');
    API.streams.create({ name, icon, color }).then(() => {
      Toast.success('Stream created!');
      this.loadStreams();
    }).catch(err => Toast.error(err.message));
  },

  async loadAllBookings() {
    const container = document.getElementById('admin-content');
    container.innerHTML = '<div class="spinner"></div>';
    try {
      const today = new Date().toISOString().split('T')[0];
      const { bookings } = await API.bookings.list({ from: today, limit: 50 });
      if (!bookings.length) {
        container.innerHTML = `<div class="empty-state"><div class="empty-icon">📋</div><h3>No upcoming bookings</h3></div>`;
        return;
      }
      container.innerHTML = `
        <div class="table-wrap">
          <table>
            <thead><tr><th>Student</th><th>Stream</th><th>Teacher</th><th>Date & Time</th><th>Status</th><th></th></tr></thead>
            <tbody>
              ${bookings.map(b => `
                <tr>
                  <td>${b.student?.name || '—'}</td>
                  <td>${b.slot?.stream?.icon} ${b.slot?.stream?.name}</td>
                  <td>${b.slot?.teacher?.name || '—'}</td>
                  <td style="font-size:0.82rem">${Helpers.formatDate(b.slot?.slot_date)}<br>${Helpers.formatTime(b.slot?.start_time)}</td>
                  <td><span style="padding:3px 8px;border-radius:20px;font-size:0.72rem;font-weight:600;background:#dcfce7;color:#15803d">${b.status}</span></td>
                  <td>
                    ${b.status === 'confirmed' ? `<button class="btn btn-sm" style="color:var(--danger)" onclick="AdminView.cancelBookingAdmin('${b.id}')">Cancel</button>` : ''}
                    ${b.status === 'confirmed' && !b.attendance ? `<button class="btn btn-sm btn-ghost" onclick="AdminView.markAttendanceAdmin('${b.id}', true)">✓ Present</button>` : ''}
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>`;
    } catch (err) {
      container.innerHTML = `<div class="empty-state"><p style="color:var(--danger)">${err.message}</p></div>`;
    }
  },

  async cancelBookingAdmin(id) {
    Modal.confirm('Cancel Booking', 'Cancel this booking? Credit will be refunded.', async () => {
      try {
        await API.bookings.cancel(id, 'Cancelled by admin');
        Toast.info('Booking cancelled');
        this.loadAllBookings();
      } catch (err) { Toast.error(err.message); }
    });
  },

  async markAttendanceAdmin(bookingId, attended) {
    try {
      await API.bookings.attendance(bookingId, attended);
      Toast.success('Attendance marked');
      this.loadAllBookings();
    } catch (err) { Toast.error(err.message); }
  },

  async loadSettings() {
    const container = document.getElementById('admin-content');
    container.innerHTML = '<div class="spinner"></div>';
    try {
      const { tenant } = await API.tenants.mySchool();
      const s = tenant.settings || {};
      container.innerHTML = `
        <div class="card">
          <div class="card-header">School Settings</div>
          <div class="card-body">
            <form onsubmit="AdminView.saveSettings(event, '${tenant.id}')">
              <div class="form-group">
                <label class="form-label">School Name</label>
                <input class="form-input" type="text" id="setting-name" value="${tenant.name || ''}" required />
              </div>
              <div class="form-group">
                <label class="form-label">Address</label>
                <input class="form-input" type="text" id="setting-address" value="${tenant.address || ''}" />
              </div>
              <div class="form-group">
                <label class="form-label">Contact Phone</label>
                <input class="form-input" type="tel" id="setting-phone" value="${tenant.phone || ''}" />
              </div>
              <div class="form-group">
                <label class="form-label">Contact Email</label>
                <input class="form-input" type="email" id="setting-email" value="${tenant.email || ''}" />
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
                <div class="form-group">
                  <label class="form-label">Cancellation Window (hours)</label>
                  <input class="form-input" type="number" id="setting-cancel-hours" value="${s.cancellation_hours || 2}" min="0" max="72" />
                </div>
                <div class="form-group">
                  <label class="form-label">Advance Booking Days</label>
                  <input class="form-input" type="number" id="setting-advance-days" value="${s.advance_booking_days || 30}" min="1" max="90" />
                </div>
              </div>
              <div class="form-group">
                <label class="form-label">Theme Color</label>
                <input class="form-input" type="color" id="setting-color" value="${s.theme_color || '#6366f1'}" style="height:44px;padding:4px" />
              </div>
              <button class="btn btn-primary" type="submit">Save Settings</button>
            </form>
          </div>
        </div>`;
    } catch (err) {
      container.innerHTML = `<div class="empty-state"><p style="color:var(--danger)">${err.message}</p></div>`;
    }
  },

  // ── User Profile Modal ────────────────────────────────────────
  async openUserProfile(userId, role) {
    const el = document.getElementById('user-profile-content');
    el.innerHTML = '<div style="padding:40px;text-align:center"><div class="spinner"></div></div>';
    Modal.open('user-profile-modal');

    try {
      // Fetch user details and (for students) their allocations in parallel
      const [{ user }, allocData] = await Promise.all([
        API.users.get(userId),
        role === 'student'
          ? API.users.allocations(userId)
          : Promise.resolve({ allocations: [] }),
      ]);
      const allocations = allocData.allocations || [];

      const joinedDate = user.created_at
        ? new Date(user.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
        : '—';

      const roleLabel = { student: 'Student', teacher: 'Teacher', school_admin: 'Admin', super_admin: 'Super Admin' }[user.role] || user.role;

      // Build allocations section (students only)
      let allocSection = '';
      if (role === 'student') {
        if (!allocations.length) {
          allocSection = `
            <div style="text-align:center;padding:16px 0;color:var(--text-muted);font-size:0.875rem">
              No class allocations yet.<br>
              <button class="btn btn-sm btn-ghost" style="margin-top:8px" onclick="Modal.close('user-profile-modal');AdminView.openAllocate('${user.id}','${user.name.replace(/'/g, "\\'")}')">+ Allocate Classes</button>
            </div>`;
        } else {
          allocSection = `
            <div style="display:flex;flex-direction:column;gap:10px;margin-top:4px">
              ${allocations.map(a => {
                const rem  = a.total_classes - a.used_classes;
                const pct  = a.total_classes > 0 ? Math.round((a.used_classes / a.total_classes) * 100) : 0;
                const col  = rem > 0 ? (a.stream?.color || 'var(--primary)') : '#dc2626';
                const exp  = a.expires_at
                  ? `<div style="font-size:0.72rem;color:var(--text-muted);margin-top:2px">Expires ${new Date(a.expires_at).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}</div>`
                  : '';
                return `
                <div style="background:var(--bg-alt,#f8fafc);border-radius:12px;padding:12px 14px;border:1px solid var(--border)">
                  <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
                    <div style="display:flex;align-items:center;gap:8px">
                      <span style="font-size:1.4rem">${a.stream?.icon || '🎵'}</span>
                      <div>
                        <div style="font-weight:600;font-size:0.9rem">${a.stream?.name || 'Unknown'}</div>
                        ${exp}
                      </div>
                    </div>
                    <div style="text-align:right">
                      <div style="font-size:1.6rem;font-weight:800;line-height:1;color:${col}">${rem}</div>
                      <div style="font-size:0.68rem;color:var(--text-muted)">left of ${a.total_classes}</div>
                    </div>
                  </div>
                  <div style="background:var(--border);border-radius:4px;height:5px;overflow:hidden">
                    <div style="height:100%;background:${col};width:${pct}%;border-radius:4px;transition:width 0.4s"></div>
                  </div>
                  <div style="font-size:0.72rem;color:var(--text-muted);text-align:right;margin-top:4px">${a.used_classes} used</div>
                </div>`;
              }).join('')}
            </div>
            <button class="btn btn-sm btn-ghost" style="margin-top:10px;width:100%" onclick="Modal.close('user-profile-modal');AdminView.openAllocate('${user.id}','${user.name.replace(/'/g, "\\'")}')">+ Add More Classes</button>`;
        }
      }

      el.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:20px">
          <div style="display:flex;align-items:center;gap:14px">
            <div class="avatar" style="width:52px;height:52px;font-size:1.3rem;flex-shrink:0">
              ${user.avatar_url ? `<img src="${user.avatar_url}" style="width:100%;height:100%;object-fit:cover;border-radius:50%" />` : Helpers.initials(user.name)}
            </div>
            <div>
              <div style="font-size:1.1rem;font-weight:700">${user.name}</div>
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:4px">
                <span style="padding:2px 8px;border-radius:20px;font-size:0.72rem;font-weight:600;background:var(--primary-light);color:var(--primary)">${roleLabel}</span>
                <span style="padding:2px 8px;border-radius:20px;font-size:0.72rem;font-weight:600;background:${user.is_active ? '#dcfce7' : '#fee2e2'};color:${user.is_active ? '#15803d' : '#dc2626'}">${user.is_active ? 'Active' : 'Inactive'}</span>
                ${user.is_first_login ? '<span style="padding:2px 8px;border-radius:20px;font-size:0.72rem;font-weight:600;background:#fef3c7;color:#92400e">⚠ Awaiting first login</span>' : ''}
              </div>
            </div>
          </div>
          <button class="btn btn-sm btn-ghost" onclick="Modal.close('user-profile-modal')" style="padding:4px 8px;font-size:1.1rem;line-height:1">✕</button>
        </div>

        <div style="display:flex;flex-direction:column;gap:6px;font-size:0.875rem;color:var(--text-muted);margin-bottom:18px;padding:14px;background:var(--bg-alt,#f8fafc);border-radius:10px;border:1px solid var(--border)">
          ${user.email ? `<div style="display:flex;gap:8px"><span>📧</span><span>${user.email}</span></div>` : ''}
          ${user.phone ? `<div style="display:flex;gap:8px"><span>📱</span><span>${user.phone}</span></div>` : ''}
          <div style="display:flex;gap:8px"><span>🗓</span><span>Joined ${joinedDate}</span></div>
        </div>

        ${role === 'student' ? `
        <div style="font-weight:600;font-size:0.875rem;margin-bottom:10px">Class Balance</div>
        ${allocSection}
        ` : `
        <div style="padding:14px;background:var(--bg-alt,#f8fafc);border-radius:10px;border:1px solid var(--border);font-size:0.875rem;color:var(--text-muted)">
          Manage this teacher's availability and schedule in the Teacher Panel.
        </div>
        `}

        <div style="display:flex;gap:8px;margin-top:20px;flex-wrap:wrap">
          <button class="btn btn-outline btn-sm" onclick="AdminView.toggleActive('${user.id}',${user.is_active});Modal.close('user-profile-modal')">${user.is_active ? 'Deactivate' : 'Activate'} Account</button>
          <button class="btn btn-outline btn-sm" onclick="Modal.close('user-profile-modal');AdminView.resetPassword('${user.id}','${user.name.replace(/'/g, "\\'")}')">Reset Password</button>
        </div>`;
    } catch (err) {
      el.innerHTML = `<p style="color:var(--danger);padding:20px;text-align:center">${err.message}</p>`;
    }
  },

  async saveSettings(e, tenantId) {
    e.preventDefault();
    try {
      await API.tenants.update(tenantId, {
        name: document.getElementById('setting-name').value,
        address: document.getElementById('setting-address').value,
        phone: document.getElementById('setting-phone').value,
        email: document.getElementById('setting-email').value,
        settings: {
          cancellation_hours: parseInt(document.getElementById('setting-cancel-hours').value),
          advance_booking_days: parseInt(document.getElementById('setting-advance-days').value),
          theme_color: document.getElementById('setting-color').value,
        },
      });
      Toast.success('Settings saved!');
      // Update school name in nav
      document.getElementById('school-name-nav').textContent = document.getElementById('setting-name').value;
    } catch (err) {
      Toast.error(err.message);
    }
  },
};
