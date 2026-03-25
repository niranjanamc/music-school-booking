/**
 * API Client — wraps all fetch calls to the backend.
 * Automatically attaches JWT token and handles errors.
 */
const API = (() => {
  const BASE = '/api';

  async function request(method, path, body, opts = {}) {
    const token = localStorage.getItem('msb_token');
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      ...opts,
    });

    const data = await res.json().catch(() => ({ error: 'Invalid response from server' }));

    if (res.status === 401) {
      // Token expired or invalid — log out
      App.logout();
      throw new Error('Session expired. Please log in again.');
    }

    if (!res.ok) {
      const msg = data.error || data.errors?.[0]?.msg || `Request failed (${res.status})`;
      throw new Error(msg);
    }

    return data;
  }

  return {
    get:    (p)     => request('GET', p),
    post:   (p, b)  => request('POST', p, b),
    put:    (p, b)  => request('PUT', p, b),
    delete: (p)     => request('DELETE', p),
    patch:  (p, b)  => request('PATCH', p, b),

    // ── Auth ──
    auth: {
      login:          (id, pw)  => request('POST', '/auth/login', { identifier: id, password: pw }),
      requestOtp:     (id)      => request('POST', '/auth/otp/request', { identifier: id }),
      verifyOtp:      (id, otp) => request('POST', '/auth/otp/verify', { identifier: id, otp }),
      changePassword: (cur, nw) => request('POST', '/auth/change-password', { current_password: cur, new_password: nw }),
      resetRequest:   (id)      => request('POST', '/auth/reset-password/request', { identifier: id }),
      resetConfirm:   (id, otp, pw) => request('POST', '/auth/reset-password/confirm', { identifier: id, otp, new_password: pw }),
      me:             ()        => request('GET', '/auth/me'),
      updateProfile:  (data)    => request('PUT', '/auth/profile', data),
    },

    // ── Streams ──
    streams: {
      list: ()                      => request('GET', '/streams'),
      create: (data)                => request('POST', '/streams', data),
      update: (id, data)            => request('PUT', `/streams/${id}`, data),
      assignTeacher: (id, teacherId) => request('POST', `/streams/${id}/teachers`, { teacher_id: teacherId }),
    },

    // ── Availability ──
    slots: {
      list:   (params = {}) => {
        const q = new URLSearchParams(params).toString();
        return request('GET', `/availability?${q}`);
      },
      create:  (data)  => request('POST', '/availability', data),
      bulkCreate: (slots) => request('POST', '/availability/bulk', { slots }),
      get:     (id)    => request('GET', `/availability/${id}`),
      cancel:  (id, reason) => request('POST', `/availability/${id}/cancel`, { cancel_reason: reason }),
      delete:  (id)    => request('DELETE', `/availability/${id}`),
    },

    // ── Bookings ──
    bookings: {
      list:       (params = {}) => {
        const q = new URLSearchParams(params).toString();
        return request('GET', `/bookings?${q}`);
      },
      create:     (slotId)  => request('POST', '/bookings', { slot_id: slotId }),
      cancel:     (id, reason) => request('POST', `/bookings/${id}/cancel`, { cancel_reason: reason }),
      attendance: (id, attended, notes) => request('POST', `/bookings/${id}/attendance`, { attended, notes }),
    },

    // ── Users ──
    users: {
      list:         (params = {}) => {
        const q = new URLSearchParams(params).toString();
        return request('GET', `/users?${q}`);
      },
      get:          (id)  => request('GET', `/users/${id}`),
      create:       (data) => request('POST', '/users', data),
      update:       (id, data) => request('PUT', `/users/${id}`, data),
      allocations:  (id)  => request('GET', `/users/${id}/allocations`),
      allocate:     (id, data) => request('POST', `/users/${id}/allocations`, data),
      resetPassword: (id) => request('POST', `/users/${id}/reset-password`),
    },

    // ── Tenants ──
    tenants: {
      mySchool: () => request('GET', '/tenants/me/school'),
      update:   (id, data) => request('PUT', `/tenants/${id}`, data),
    },

    // ── Health ──
    health: () => request('GET', '/health'),
  };
})();
