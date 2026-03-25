/**
 * DashView — Cult Fit-style class booking dashboard for students (and all roles)
 */
const DashView = {
  _selectedDate: null,
  _selectedStreamId: null,
  _slots: [],
  _pendingSlotId: null,
  _initialized: false,

  async init() {
    if (!this._selectedDate) {
      this._selectedDate = new Date().toISOString().split('T')[0];
    }

    this.renderDateStrip();
    this.renderStreamPills();
    await this.loadSlots();
  },

  renderDateStrip() {
    const strip = document.getElementById('date-strip');
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const dates = Helpers.getNext30Days();

    strip.innerHTML = dates.map(dateStr => {
      const d = new Date(dateStr + 'T00:00:00');
      const isSelected = dateStr === this._selectedDate;
      return `
        <div class="date-chip ${isSelected ? 'selected' : ''}" onclick="DashView.selectDate('${dateStr}', this)">
          <div class="day-name">${days[d.getDay()]}</div>
          <div class="day-num">${d.getDate()}</div>
          <div class="month-name">${months[d.getMonth()]}</div>
        </div>`;
    }).join('');

    // Auto-scroll to selected date
    const selected = strip.querySelector('.selected');
    if (selected) selected.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  },

  renderStreamPills() {
    const pills = document.getElementById('stream-pills');
    const streams = State.streams;
    const allPill = `<button class="filter-pill ${!this._selectedStreamId ? 'active' : ''}" onclick="DashView.filterStream(null, this)">🎵 All</button>`;
    const streamPills = streams.map(s =>
      `<button class="filter-pill ${this._selectedStreamId === s.id ? 'active' : ''}" onclick="DashView.filterStream('${s.id}', this)" style="border-color:${this._selectedStreamId === s.id ? s.color : ''}">
        ${s.icon} ${s.name}
      </button>`
    ).join('');
    pills.innerHTML = allPill + streamPills;
  },

  selectDate(dateStr, el) {
    this._selectedDate = dateStr;
    document.querySelectorAll('.date-chip').forEach(c => c.classList.remove('selected'));
    el.classList.add('selected');
    this.loadSlots();
  },

  filterStream(streamId, el) {
    this._selectedStreamId = streamId;
    document.querySelectorAll('.filter-pill').forEach(p => p.classList.remove('active'));
    el.classList.add('active');
    // Always reload from server — ensures all streams are fetched when switching back to "All"
    this.loadSlots();
  },

  async loadSlots() {
    const container = document.getElementById('slots-container');
    container.innerHTML = '<div class="spinner"></div>';

    try {
      // Always fetch ALL streams for the selected date — filtering is done client-side
      // so switching between stream pills never shows stale data
      const params = {
        from: this._selectedDate,
        to: this._selectedDate,
      };

      const { slots } = await API.slots.list(params);
      this._slots = slots;
      this.renderSlots();
    } catch (err) {
      container.innerHTML = `<div class="empty-state"><p style="color:var(--danger)">${err.message}</p></div>`;
    }
  },

  renderSlots() {
    const container = document.getElementById('slots-container');
    let slots = this._slots;

    if (this._selectedStreamId) {
      slots = slots.filter(s => s.stream_id === this._selectedStreamId);
    }

    if (!slots.length) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">🎵</div>
          <h3>No classes scheduled</h3>
          <p>No slots available for this date${this._selectedStreamId ? ' and stream' : ''}.</p>
        </div>`;
      return;
    }

    const groupedByStream = {};
    slots.forEach(slot => {
      const streamName = slot.stream?.name || 'Other';
      if (!groupedByStream[streamName]) groupedByStream[streamName] = { info: slot.stream, slots: [] };
      groupedByStream[streamName].slots.push(slot);
    });

    container.innerHTML = Object.entries(groupedByStream).map(([streamName, { info, slots: sSlots }]) => `
      <div style="margin-bottom:24px">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:12px">
          <span style="font-size:1.3rem">${info?.icon || '🎵'}</span>
          <span style="font-weight:700;font-size:1rem">${streamName}</span>
          <span style="color:var(--text-muted);font-size:0.82rem">${sSlots.length} slot${sSlots.length !== 1 ? 's' : ''}</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px">
          ${sSlots.map(slot => this.renderSlotCard(slot, info)).join('')}
        </div>
      </div>
    `).join('');
  },

  renderSlotCard(slot, stream) {
    const isBooked = !!slot.my_booking;
    const isFull = slot.is_full && !isBooked;
    const isCancelled = slot.is_cancelled;
    const isPast = Helpers.isPast(slot.slot_date, slot.start_time);

    let statusBadge = `<span class="slot-badge badge-available">Available</span>`;
    if (isBooked) statusBadge = `<span class="slot-badge badge-booked">✓ Booked</span>`;
    else if (isCancelled) statusBadge = `<span class="slot-badge badge-cancelled">Cancelled</span>`;
    else if (isFull) statusBadge = `<span class="slot-badge badge-full">Full</span>`;
    else if (isPast) statusBadge = `<span class="slot-badge badge-cancelled">Past</span>`;

    const color = stream?.color || '#6366f1';
    const canBook = !isBooked && !isFull && !isCancelled && !isPast;

    return `
      <div class="slot-card ${isBooked ? 'booked' : ''} ${isFull && !isBooked ? 'full' : ''} ${isCancelled ? 'cancelled' : ''}"
           onclick="DashView.handleSlotClick('${slot.id}', ${canBook}, ${isBooked})"
           style="padding-left:20px">
        <div class="slot-card-accent" style="background:${color}"></div>
        <div style="display:flex;justify-content:space-between;align-items:flex-start">
          <div class="slot-time">${Helpers.formatTime(slot.start_time)} – ${Helpers.formatTime(slot.end_time)}</div>
          ${statusBadge}
        </div>
        <div class="slot-teacher" style="margin-top:8px">
          <div class="avatar" style="width:24px;height:24px;font-size:0.65rem">${Helpers.initials(slot.teacher?.name || '?')}</div>
          ${slot.teacher?.name || 'Teacher'}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px">
          <span style="font-size:0.78rem;color:var(--text-muted)">
            ${slot.booked_count}/${slot.max_students} booked
          </span>
          ${canBook ? `<button class="btn btn-primary btn-sm" onclick="event.stopPropagation();DashView.openBookingModal('${slot.id}')">Book</button>` : ''}
          ${isBooked ? `<button class="btn btn-sm" style="background:#fee2e2;color:var(--danger)" onclick="event.stopPropagation();DashView.cancelBooking('${slot.my_booking.id}')">Cancel</button>` : ''}
        </div>
      </div>`;
  },

  handleSlotClick(slotId, canBook, isBooked) {
    if (canBook) this.openBookingModal(slotId);
  },

  openBookingModal(slotId) {
    const slot = this._slots.find(s => s.id === slotId);
    if (!slot) return;

    this._pendingSlotId = slotId;

    // Always reset the confirm button — it may be disabled/relabelled from a previous booking
    const confirmBtn = document.getElementById('booking-confirm-btn');
    if (confirmBtn) {
      confirmBtn.disabled = false;
      confirmBtn.textContent = 'Book Now';
      confirmBtn.style.display = '';
    }

    document.getElementById('booking-modal-title').textContent = 'Confirm Booking';
    document.getElementById('booking-modal-content').innerHTML = `
      <div style="background:var(--bg);border-radius:12px;padding:16px;margin-bottom:4px">
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px">
          <span style="font-size:2rem">${slot.stream?.icon || '🎵'}</span>
          <div>
            <div style="font-weight:700;font-size:1rem">${slot.stream?.name}</div>
            <div style="font-size:0.82rem;color:var(--text-muted)">with ${slot.teacher?.name}</div>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;font-size:0.875rem">
          <div><div style="color:var(--text-muted);font-size:0.75rem">DATE</div><div style="font-weight:600">${Helpers.formatDate(slot.slot_date)}</div></div>
          <div><div style="color:var(--text-muted);font-size:0.75rem">TIME</div><div style="font-weight:600">${Helpers.formatTime(slot.start_time)} – ${Helpers.formatTime(slot.end_time)}</div></div>
        </div>
      </div>
      <p style="font-size:0.82rem;color:var(--text-muted);margin-top:12px">This will use 1 class from your ${slot.stream?.name} balance.</p>`;

    Modal.open('booking-modal');
  },

  async confirmBooking() {
    if (!this._pendingSlotId) return;
    const btn = document.getElementById('booking-confirm-btn');
    btn.disabled = true;
    btn.textContent = 'Booking…';

    try {
      await API.bookings.create(this._pendingSlotId);
      // Reset button BEFORE closing modal so it's clean for the next booking
      btn.disabled = false;
      btn.textContent = 'Book Now';
      Modal.close('booking-modal');
      Toast.success('Class booked! 🎉');
      this._pendingSlotId = null;
      await this.loadSlots();
    } catch (err) {
      Toast.error(err.message);
      btn.disabled = false;
      btn.textContent = 'Book Now';
    }
  },

  cancelBooking(bookingId) {
    Modal.confirm(
      'Cancel Booking',
      'Are you sure you want to cancel this class? Your class credit will be returned.',
      async () => {
        try {
          await API.bookings.cancel(bookingId, 'Cancelled by student');
          Toast.info('Booking cancelled. Class credit returned.');
          await this.loadSlots();
        } catch (err) {
          Toast.error(err.message);
        }
      },
      'Cancel Class'
    );
  },
};
