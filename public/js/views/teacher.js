/**
 * TeacherView — Teacher panel: upcoming classes, manage availability, add slots
 * Admins see a teacher selector and manage availability on behalf of any teacher.
 */
const TeacherView = {
  _currentTab: 'upcoming',
  _teacherStreams: [],
  _allTeachers: [],           // populated for admin/super_admin
  _selectedTeacherId: null,   // admin operates on this teacher; null = self

  async init() {
    const isAdmin = State.user.role === 'school_admin' || State.user.role === 'super_admin';

    if (isAdmin) {
      await this.loadAllTeachers();
    }

    await this.loadTeacherStreams();
    this.renderTeacherSelector();
    await this.switchTab('upcoming');
  },

  /** Returns the teacher ID to use for API calls */
  effectiveTeacherId() {
    const isAdmin = State.user.role === 'school_admin' || State.user.role === 'super_admin';
    return (isAdmin && this._selectedTeacherId) ? this._selectedTeacherId : State.user.id;
  },

  async loadAllTeachers() {
    try {
      const { users } = await API.users.list({ role: 'teacher' });
      this._allTeachers = users || [];
      // Default to first teacher if none selected yet
      if (!this._selectedTeacherId && this._allTeachers.length) {
        this._selectedTeacherId = this._allTeachers[0].id;
      }
    } catch (err) {
      this._allTeachers = [];
    }
  },

  renderTeacherSelector() {
    const isAdmin = State.user.role === 'school_admin' || State.user.role === 'super_admin';
    const container = document.getElementById('teacher-selector-wrap');
    if (!container) return;

    if (!isAdmin || !this._allTeachers.length) {
      container.innerHTML = '';
      return;
    }

    container.innerHTML = `
      <div style="background:var(--card);border:1px solid var(--border);border-radius:12px;padding:12px 16px;margin-bottom:16px;display:flex;align-items:center;gap:12px">
        <span style="font-size:1.2rem">👤</span>
        <label style="font-weight:600;font-size:0.875rem;white-space:nowrap">Managing availability for:</label>
        <select id="admin-teacher-select" class="form-input" style="max-width:280px;margin:0"
          onchange="TeacherView.selectTeacher(this.value)">
          ${this._allTeachers.map(t =>
            `<option value="${t.id}" ${t.id === this._selectedTeacherId ? 'selected' : ''}>${t.name}</option>`
          ).join('')}
        </select>
      </div>`;
  },

  async selectTeacher(teacherId) {
    this._selectedTeacherId = teacherId;
    // Reload streams for the newly selected teacher
    await this.loadTeacherStreams();
    await this.renderCurrentTab();
  },

  async loadTeacherStreams() {
    try {
      const { streams } = await API.streams.list();
      const isAdmin = State.user.role === 'school_admin' || State.user.role === 'super_admin';
      if (isAdmin) {
        // Admin sees all streams; when managing a specific teacher filter to their assigned streams
        const targetId = this.effectiveTeacherId();
        const filtered = streams.filter(s => s.teachers?.some(t => t.id === targetId));
        this._teacherStreams = filtered.length ? filtered : streams;
      } else {
        // Teacher sees only their assigned streams
        this._teacherStreams = streams.filter(s =>
          s.teachers?.some(t => t.id === State.user.id)
        );
        if (!this._teacherStreams.length) this._teacherStreams = streams;
      }
    } catch {}
  },

  switchTab(tab) {
    this._currentTab = tab;
    document.querySelectorAll('#view-teacher .tab').forEach((t, i) => {
      const tabs = ['upcoming', 'availability', 'add-slots'];
      t.classList.toggle('active', tabs[i] === tab);
    });
    this.renderCurrentTab();
  },

  renderCurrentTab() {
    switch (this._currentTab) {
      case 'upcoming':     return this.loadUpcoming();
      case 'availability': return this.loadAvailability();
      case 'add-slots':    return this.showAddSlots();
    }
  },

  async loadUpcoming() {
    const container = document.getElementById('teacher-content');
    container.innerHTML = '<div class="spinner"></div>';
    try {
      const today = new Date().toISOString().split('T')[0];
      const params = {
        from: today,
        teacher_id: this.effectiveTeacherId(),
      };
      const { slots } = await API.slots.list(params);

      if (!slots.length) {
        container.innerHTML = `<div class="empty-state"><div class="empty-icon">📋</div><h3>No upcoming classes</h3><p>Your published slots with bookings will appear here.</p></div>`;
        return;
      }

      // Filter to slots with at least one booking
      const bookedSlots = slots.filter(s => s.booked_count > 0 && !s.is_cancelled);

      if (!bookedSlots.length) {
        container.innerHTML = `<div class="empty-state"><div class="empty-icon">📋</div><h3>No upcoming bookings</h3><p>Students haven't booked any of your open slots yet.</p></div>`;
        return;
      }

      container.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:12px">
          ${bookedSlots.map(slot => `
            <div class="card">
              <div class="card-body" style="padding:16px">
                <div style="display:flex;gap:12px;align-items:flex-start">
                  <div style="text-align:center;flex-shrink:0;width:50px">
                    <div style="font-size:1.8rem">${slot.stream?.icon || '🎵'}</div>
                    <div style="font-size:0.7rem;color:var(--text-muted)">${slot.stream?.name}</div>
                  </div>
                  <div style="flex:1">
                    <div style="font-weight:700">${Helpers.formatDate(slot.slot_date)}</div>
                    <div style="color:var(--text-muted);font-size:0.9rem">${Helpers.formatTime(slot.start_time)} – ${Helpers.formatTime(slot.end_time)}</div>
                    <div style="margin-top:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                      <span style="font-size:0.82rem;color:var(--text-muted)">${slot.booked_count}/${slot.max_students} students booked</span>
                      <button class="btn btn-sm" onclick="TeacherView.viewBookings('${slot.id}')">View Students</button>
                      <button class="btn btn-sm" style="background:#fee2e2;color:var(--danger)" onclick="TeacherView.cancelSlot('${slot.id}')">Cancel Slot</button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          `).join('')}
        </div>`;
    } catch (err) {
      container.innerHTML = `<div class="empty-state"><p style="color:var(--danger)">${err.message}</p></div>`;
    }
  },

  async viewBookings(slotId) {
    try {
      const { slot } = await API.slots.get(slotId);
      const bookings = slot.bookings || [];

      const html = `
        <h4 style="margin:0 0 12px">${slot.stream?.name} — ${Helpers.formatDate(slot.slot_date)} ${Helpers.formatTime(slot.start_time)}</h4>
        ${!bookings.length ? '<p style="color:var(--text-muted)">No bookings yet.</p>' : `
          <div class="table-wrap">
            <table>
              <thead><tr><th>Student</th><th>Contact</th><th>Attendance</th></tr></thead>
              <tbody>
                ${bookings.map(b => `
                  <tr>
                    <td>
                      <div style="display:flex;align-items:center;gap:8px">
                        <div class="avatar">${Helpers.initials(b.student?.name || '?')}</div>
                        ${b.student?.name || '—'}
                      </div>
                    </td>
                    <td style="font-size:0.82rem;color:var(--text-muted)">${b.student?.phone || b.student?.email || '—'}</td>
                    <td>
                      <button class="btn btn-sm" style="background:#dcfce7;color:#15803d" onclick="TeacherView.markAttendance('${b.id}', true)">✓ Present</button>
                      <button class="btn btn-sm" style="background:#fee2e2;color:#dc2626;margin-left:4px" onclick="TeacherView.markAttendance('${b.id}', false)">✗ Absent</button>
                    </td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>`}`;

      document.getElementById('booking-modal-title').textContent = 'Booked Students';
      document.getElementById('booking-modal-content').innerHTML = html;
      document.getElementById('booking-confirm-btn').style.display = 'none';
      Modal.open('booking-modal');
    } catch (err) {
      Toast.error(err.message);
    }
  },

  async markAttendance(bookingId, attended) {
    try {
      await API.bookings.attendance(bookingId, attended);
      Toast.success(attended ? 'Marked as present ✓' : 'Marked as absent');
      Modal.close('booking-modal');
    } catch (err) {
      Toast.error(err.message);
    }
  },

  cancelSlot(slotId) {
    Modal.confirm(
      'Cancel Slot',
      'This will cancel the slot and refund class credits to all booked students.',
      async () => {
        try {
          await API.slots.cancel(slotId, 'Cancelled by teacher');
          Toast.info('Slot cancelled and students notified.');
          this.loadUpcoming();
        } catch (err) {
          Toast.error(err.message);
        }
      },
      'Cancel Slot'
    );
  },

  async loadAvailability() {
    const container = document.getElementById('teacher-content');
    container.innerHTML = '<div class="spinner"></div>';
    try {
      const today = new Date().toISOString().split('T')[0];
      const future = new Date(Date.now() + 35 * 86400000).toISOString().split('T')[0];
      const { slots } = await API.slots.list({
        teacher_id: this.effectiveTeacherId(),
        from: today,
        to: future,
      });

      container.innerHTML = `
        <div style="display:flex;justify-content:flex-end;margin-bottom:12px">
          <button class="btn btn-primary btn-sm" onclick="TeacherView.switchTab('add-slots')">+ Add Slots</button>
        </div>
        ${!slots.length ? `<div class="empty-state"><div class="empty-icon">📅</div><h3>No slots published</h3><p>Add your availability to let students book classes.</p></div>` : `
          <div class="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Stream</th><th>Time</th><th>Capacity</th><th>Status</th><th></th></tr></thead>
              <tbody>
                ${slots.map(s => `
                  <tr>
                    <td>${Helpers.formatDate(s.slot_date)}</td>
                    <td><span>${s.stream?.icon}</span> ${s.stream?.name}</td>
                    <td>${Helpers.formatTime(s.start_time)} – ${Helpers.formatTime(s.end_time)}</td>
                    <td>${s.booked_count}/${s.max_students}</td>
                    <td>${s.is_cancelled ? '<span class="slot-badge badge-cancelled">Cancelled</span>' : s.is_full ? '<span class="slot-badge badge-full">Full</span>' : '<span class="slot-badge badge-available">Open</span>'}</td>
                    <td>
                      ${!s.is_cancelled ? `<button class="btn btn-sm" style="color:var(--danger)" onclick="TeacherView.cancelSlot('${s.id}')">Cancel</button>` : ''}
                    </td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>`}`;
    } catch (err) {
      container.innerHTML = `<div class="empty-state"><p style="color:var(--danger)">${err.message}</p></div>`;
    }
  },

  showAddSlots() {
    const container = document.getElementById('teacher-content');
    const streams = this._teacherStreams;
    const today = new Date().toISOString().split('T')[0];
    // Default repeat end = today + 4 weeks
    const fourWeeks = new Date(Date.now() + 28 * 86400000).toISOString().split('T')[0];

    container.innerHTML = `
      <div class="card" style="margin-bottom:20px">
        <div class="card-body">
          <h3 style="margin:0 0 4px">Add Availability — Single Day</h3>
          <p style="color:var(--text-muted);font-size:0.875rem;margin:0 0 16px">
            Set your available window for one date. The system will auto-split it into individual class sessions.
          </p>
          <form onsubmit="TeacherView.submitSlot(event)">
            <div class="form-group">
              <label class="form-label" for="inline-slot-stream">Stream</label>
              <select class="form-input" id="inline-slot-stream" name="inline-slot-stream" required>
                <option value="">Select stream…</option>
                ${streams.map(s => `<option value="${s.id}">${s.icon} ${s.name}</option>`).join('')}
              </select>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
              <div class="form-group">
                <label class="form-label" for="inline-slot-date">Date</label>
                <input class="form-input" type="date" id="inline-slot-date" name="inline-slot-date" min="${today}" required />
              </div>
              <div class="form-group">
                <label class="form-label" for="inline-slot-max">Max Students per Session</label>
                <input class="form-input" type="number" id="inline-slot-max" name="inline-slot-max" value="1" min="1" max="20" required />
              </div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
              <div class="form-group">
                <label class="form-label" for="inline-slot-start">Availability Start</label>
                <input class="form-input" type="time" id="inline-slot-start" name="inline-slot-start"
                  onchange="TeacherView.updateSlotPreview()" required />
              </div>
              <div class="form-group">
                <label class="form-label" for="inline-slot-end">Availability End</label>
                <input class="form-input" type="time" id="inline-slot-end" name="inline-slot-end"
                  onchange="TeacherView.updateSlotPreview()" required />
              </div>
            </div>
            <!-- Live preview of how many sessions will be generated -->
            <div id="slot-split-preview" style="display:none;background:var(--primary-light,#eff6ff);border:1px solid #bfdbfe;border-radius:8px;padding:10px 14px;margin-bottom:12px;font-size:0.875rem;color:#1d4ed8"></div>
            <div class="form-group">
              <label class="form-label" for="inline-slot-notes">Notes (optional)</label>
              <input class="form-input" type="text" id="inline-slot-notes" name="inline-slot-notes" placeholder="E.g. Bring your own instrument" />
            </div>
            <button class="btn btn-primary" type="submit">Publish Sessions</button>
          </form>
        </div>
      </div>

      <div class="card">
        <div class="card-body">
          <h3 style="margin:0 0 4px">Recurring Availability</h3>
          <p style="color:var(--text-muted);font-size:0.875rem;margin:0 0 16px">
            Pick a date range, select which days of the week, and set the time window — sessions auto-split per day.
          </p>
          <form onsubmit="TeacherView.submitRepeatSlots(event)">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
              <div class="form-group">
                <label class="form-label" for="repeat-stream">Stream</label>
                <select class="form-input" id="repeat-stream" name="repeat-stream" required>
                  <option value="">Select…</option>
                  ${streams.map(s => `<option value="${s.id}">${s.icon} ${s.name}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label" for="repeat-max">Max Students per Session</label>
                <input class="form-input" type="number" id="repeat-max" name="repeat-max" value="1" min="1" max="20" required />
              </div>
            </div>

            <div class="form-group">
              <label class="form-label">Days of Week</label>
              <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px">
                ${[['1','Mon'],['2','Tue'],['3','Wed'],['4','Thu'],['5','Fri'],['6','Sat'],['0','Sun']].map(([v, label]) => `
                  <label style="display:flex;align-items:center;gap:6px;cursor:pointer;
                    background:var(--card);border:1px solid var(--border);border-radius:8px;
                    padding:6px 12px;font-size:0.875rem;user-select:none">
                    <input type="checkbox" name="repeat-dow" value="${v}" style="accent-color:var(--primary)" />
                    ${label}
                  </label>`).join('')}
              </div>
            </div>

            <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
              <div class="form-group">
                <label class="form-label" for="repeat-from">From Date</label>
                <input class="form-input" type="date" id="repeat-from" name="repeat-from" min="${today}" value="${today}" required />
              </div>
              <div class="form-group">
                <label class="form-label" for="repeat-to">To Date</label>
                <input class="form-input" type="date" id="repeat-to" name="repeat-to" min="${today}" value="${fourWeeks}" required />
              </div>
            </div>

            <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
              <div class="form-group">
                <label class="form-label" for="repeat-start">Availability Start</label>
                <input class="form-input" type="time" id="repeat-start" name="repeat-start" required />
              </div>
              <div class="form-group">
                <label class="form-label" for="repeat-end">Availability End</label>
                <input class="form-input" type="time" id="repeat-end" name="repeat-end" required />
              </div>
            </div>

            <div class="form-group">
              <label class="form-label" for="repeat-notes">Notes (optional)</label>
              <input class="form-input" type="text" id="repeat-notes" name="repeat-notes" placeholder="E.g. Beginner batch" />
            </div>

            <button class="btn btn-outline" type="submit">Generate Recurring Sessions</button>
          </form>
        </div>
      </div>`;
  },

  /** Live preview: show how many sessions will be created from the time range */
  updateSlotPreview() {
    const startEl = document.getElementById('inline-slot-start');
    const endEl   = document.getElementById('inline-slot-end');
    const preview = document.getElementById('slot-split-preview');
    if (!startEl || !endEl || !preview) return;

    const start = startEl.value;
    const end   = endEl.value;
    if (!start || !end) { preview.style.display = 'none'; return; }

    const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
    const startMin = toMin(start);
    const endMin   = toMin(end);
    const duration = 60; // default shown; actual split uses server tenant setting

    if (endMin <= startMin) { preview.style.display = 'none'; return; }

    const totalMin = endMin - startMin;
    const count    = Math.floor(totalMin / duration);

    if (count < 1) { preview.style.display = 'none'; return; }

    const fmtTime = t => {
      const [h, m] = t.split(':').map(Number);
      const ampm = h >= 12 ? 'PM' : 'AM';
      const h12  = h % 12 || 12;
      return `${h12}:${String(m).padStart(2,'0')} ${ampm}`;
    };
    const toHHMM = mins => `${String(Math.floor(mins/60)).padStart(2,'0')}:${String(mins%60).padStart(2,'0')}`;

    const slots = [];
    for (let t = startMin; t + duration <= endMin; t += duration) {
      slots.push(`${fmtTime(toHHMM(t))} – ${fmtTime(toHHMM(t + duration))}`);
    }

    preview.style.display = 'block';
    preview.innerHTML = `📅 <strong>${count} session${count !== 1 ? 's' : ''} will be created:</strong> ${slots.join(', ')}`;
  },

  async submitSlot(e) {
    e.preventDefault();
    const streamId   = document.getElementById('inline-slot-stream')?.value || document.getElementById('slot-stream')?.value;
    const date       = document.getElementById('inline-slot-date')?.value   || document.getElementById('slot-date')?.value;
    const startTime  = document.getElementById('inline-slot-start')?.value  || document.getElementById('slot-start')?.value;
    const endTime    = document.getElementById('inline-slot-end')?.value    || document.getElementById('slot-end')?.value;
    const max        = document.getElementById('inline-slot-max')?.value    || document.getElementById('slot-max')?.value || 1;
    const notes      = document.getElementById('inline-slot-notes')?.value  || document.getElementById('slot-notes')?.value || '';

    const isAdmin = State.user.role === 'school_admin' || State.user.role === 'super_admin';
    const payload = {
      stream_id: streamId,
      slot_date: date,
      start_time: startTime,
      end_time: endTime,
      max_students: parseInt(max),
      notes,
    };
    // Admins pass teacher_id so the backend creates the slot on the right teacher's behalf
    if (isAdmin && this._selectedTeacherId) {
      payload.teacher_id = this._selectedTeacherId;
    }

    try {
      const result = await API.slots.create(payload);
      const count = result.created ?? 1;
      const failed = result.failed?.length ?? 0;
      Toast.success(`${count} slot${count !== 1 ? 's' : ''} published!${failed ? ` (${failed} skipped — overlap)` : ''}`);
      Modal.close('add-slot-modal');
      this.switchTab('availability');
    } catch (err) {
      Toast.error(err.message);
    }
  },

  async submitRepeatSlots(e) {
    e.preventDefault();
    const streamId  = document.getElementById('repeat-stream').value;
    const startTime = document.getElementById('repeat-start').value;
    const endTime   = document.getElementById('repeat-end').value;
    const fromDate  = document.getElementById('repeat-from').value;
    const toDate    = document.getElementById('repeat-to').value;
    const maxStudents = parseInt(document.getElementById('repeat-max').value) || 1;
    const notes     = document.getElementById('repeat-notes').value || '';

    // Collect checked days of week (0=Sun … 6=Sat)
    const selectedDows = Array.from(
      document.querySelectorAll('input[name="repeat-dow"]:checked')
    ).map(cb => parseInt(cb.value));

    if (!selectedDows.length) {
      Toast.error('Please select at least one day of the week');
      return;
    }
    if (!streamId) { Toast.error('Please select a stream'); return; }
    if (!startTime || !endTime) { Toast.error('Please set start and end time'); return; }
    if (fromDate > toDate) { Toast.error('From date must be before To date'); return; }

    // Walk every date in the range and include dates whose day-of-week is selected
    const slots = [];
    const cursor = new Date(fromDate + 'T00:00:00');
    const end    = new Date(toDate   + 'T00:00:00');
    while (cursor <= end) {
      if (selectedDows.includes(cursor.getDay())) {
        slots.push({
          stream_id: streamId,
          slot_date: cursor.toISOString().split('T')[0],
          start_time: startTime,
          end_time: endTime,
          max_students: maxStudents,
          notes,
        });
      }
      cursor.setDate(cursor.getDate() + 1);
    }

    if (!slots.length) {
      Toast.error('No matching dates found in the selected range');
      return;
    }

    const isAdmin = State.user.role === 'school_admin' || State.user.role === 'super_admin';
    if (isAdmin && this._selectedTeacherId) {
      slots.forEach(s => { s.teacher_id = this._selectedTeacherId; });
    }

    try {
      const { created, failed } = await API.slots.bulkCreate(slots);
      // Each "slot" in the array may expand to multiple sessions after auto-split
      Toast.success(`✅ ${created} session${created !== 1 ? 's' : ''} published across ${slots.length} day${slots.length !== 1 ? 's' : ''}${failed.length ? ` (${failed.length} skipped — overlap)` : ''}`);
      this.switchTab('availability');
    } catch (err) {
      Toast.error(err.message);
    }
  },
};
