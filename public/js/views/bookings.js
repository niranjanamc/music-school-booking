/**
 * BookingsView — My Bookings (upcoming, past, cancelled)
 */
const BookingsView = {
  _currentTab: 'upcoming',

  async init() {
    await this.loadBookings();
  },

  switchTab(tab) {
    this._currentTab = tab;
    document.querySelectorAll('#view-my-bookings .tab').forEach((t, i) => {
      const tabs = ['upcoming', 'past', 'cancelled'];
      t.classList.toggle('active', tabs[i] === tab);
    });
    this.loadBookings();
  },

  async loadBookings() {
    const container = document.getElementById('bookings-container');
    container.innerHTML = '<div class="spinner"></div>';

    try {
      const today = new Date().toISOString().split('T')[0];
      const params = {};

      if (this._currentTab === 'upcoming') {
        params.status = 'confirmed';
        params.from = today;
      } else if (this._currentTab === 'past') {
        params.to = today;
      } else if (this._currentTab === 'cancelled') {
        params.status = 'cancelled';
      }

      const { bookings } = await API.bookings.list(params);
      this.renderBookings(bookings);
    } catch (err) {
      container.innerHTML = `<div class="empty-state"><p style="color:var(--danger)">${err.message}</p></div>`;
    }
  },

  renderBookings(bookings) {
    const container = document.getElementById('bookings-container');
    if (!bookings.length) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">${this._currentTab === 'upcoming' ? '📅' : this._currentTab === 'past' ? '✅' : '❌'}</div>
          <h3>No ${this._currentTab} bookings</h3>
          <p>${this._currentTab === 'upcoming' ? 'Go to the Book tab to schedule your next class!' : 'Your booking history will appear here.'}</p>
          ${this._currentTab === 'upcoming' ? `<button class="btn btn-primary" style="margin-top:16px" onclick="App.navigate('dashboard')">Book a Class</button>` : ''}
        </div>`;
      return;
    }

    container.innerHTML = bookings.map(b => this.renderBookingCard(b)).join('');
  },

  renderBookingCard(b) {
    const slot = b.slot;
    const stream = slot?.stream;
    const teacher = slot?.teacher;
    const isUpcoming = b.status === 'confirmed' && !Helpers.isPast(slot?.slot_date, slot?.start_time);
    const att = b.attendance;

    let attBadge = '';
    if (att) {
      attBadge = att.attended
        ? `<span class="attendance-chip att-present">✓ Attended</span>`
        : `<span class="attendance-chip att-absent">✗ Absent</span>`;
    } else if (b.status === 'completed' || Helpers.isPast(slot?.slot_date, slot?.start_time)) {
      attBadge = `<span class="attendance-chip att-pending">Attendance pending</span>`;
    }

    const statusColors = {
      confirmed: '#dcfce7',
      cancelled: '#fee2e2',
      completed: '#e0e7ff',
      no_show: '#fff7ed',
    };

    return `
      <div class="card" style="margin-bottom:12px">
        <div class="card-body" style="padding:16px">
          <div style="display:flex;gap:12px">
            <div style="width:50px;text-align:center;flex-shrink:0">
              <div style="font-size:1.8rem">${stream?.icon || '🎵'}</div>
              <div style="font-size:0.7rem;color:var(--text-muted);margin-top:2px">${stream?.name || ''}</div>
            </div>
            <div style="flex:1">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:6px">
                <div>
                  <div style="font-weight:700">${Helpers.formatDate(slot?.slot_date)}</div>
                  <div style="font-size:0.9rem;color:var(--text-muted)">${Helpers.formatTime(slot?.start_time)} – ${Helpers.formatTime(slot?.end_time)}</div>
                  <div style="font-size:0.82rem;color:var(--text-muted);margin-top:4px">with ${teacher?.name || 'Teacher'}</div>
                </div>
                <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">
                  <span style="padding:3px 10px;border-radius:20px;font-size:0.75rem;font-weight:600;background:${statusColors[b.status] || '#f1f5f9'}">
                    ${b.status.replace('_', ' ')}
                  </span>
                  ${attBadge}
                </div>
              </div>

              ${isUpcoming ? `
                <div style="margin-top:10px;display:flex;gap:8px">
                  <button class="btn btn-sm" style="background:#fee2e2;color:var(--danger)" onclick="BookingsView.cancelBooking('${b.id}')">
                    Cancel
                  </button>
                </div>` : ''}
            </div>
          </div>
        </div>
      </div>`;
  },

  cancelBooking(bookingId) {
    Modal.confirm(
      'Cancel Booking',
      'Are you sure? Your class credit will be returned if cancelled within the allowed window.',
      async () => {
        try {
          await API.bookings.cancel(bookingId, 'Cancelled by student');
          Toast.info('Booking cancelled. Class credit returned.');
          this.loadBookings();
        } catch (err) {
          Toast.error(err.message);
        }
      },
      'Yes, Cancel'
    );
  },
};
