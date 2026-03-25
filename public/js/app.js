/**
 * App — SPA router, auth state, global utilities
 */

// ── State ────────────────────────────────────────────────────
const State = {
  user: null,
  school: null,
  streams: [],
  currentView: null,
};

// ── Toast ────────────────────────────────────────────────────
const Toast = {
  show(message, type = 'info', duration = 3500) {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    const icons = { success: '✅', error: '❌', info: 'ℹ️' };
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `<span>${icons[type] || ''}</span><span>${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(20px)';
      toast.style.transition = 'all 0.3s';
      setTimeout(() => toast.remove(), 300);
    }, duration);
  },
  success: (m) => Toast.show(m, 'success'),
  error:   (m) => Toast.show(m, 'error'),
  info:    (m) => Toast.show(m, 'info'),
};

// ── Modal ────────────────────────────────────────────────────
const Modal = {
  open(id) {
    document.getElementById(id)?.classList.add('open');
    document.body.style.overflow = 'hidden';
  },
  close(id) {
    document.getElementById(id)?.classList.remove('open');
    document.body.style.overflow = '';
  },
  closeOnOverlay(e) {
    if (e.target === e.currentTarget) {
      e.currentTarget.classList.remove('open');
      document.body.style.overflow = '';
    }
  },
  confirm(title, body, onConfirm, btnLabel = 'Confirm') {
    document.getElementById('confirm-modal-title').textContent = title;
    document.getElementById('confirm-modal-body').textContent = body;
    const btn = document.getElementById('confirm-modal-ok');
    btn.textContent = btnLabel;
    btn.onclick = () => { Modal.close('confirm-modal'); onConfirm(); };
    Modal.open('confirm-modal');
  },
};

// ── Helpers ──────────────────────────────────────────────────
const Helpers = {
  formatDate(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr + 'T00:00:00');
    return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  },
  formatTime(timeStr) {
    if (!timeStr) return '';
    const [h, m] = timeStr.split(':');
    const hour = parseInt(h);
    const ampm = hour >= 12 ? 'PM' : 'AM';
    const hr = hour % 12 || 12;
    return `${hr}:${m} ${ampm}`;
  },
  initials(name) {
    return name?.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2) || '?';
  },
  isToday(dateStr) {
    return dateStr === new Date().toISOString().split('T')[0];
  },
  isPast(dateStr, timeStr) {
    const dt = new Date(`${dateStr}T${timeStr || '23:59:59'}`);
    return dt < new Date();
  },
  getNext30Days() {
    const days = [];
    for (let i = 0; i < 30; i++) {
      const d = new Date();
      d.setDate(d.getDate() + i);
      days.push(d.toISOString().split('T')[0]);
    }
    return days;
  },
};

// ── Router ───────────────────────────────────────────────────
const App = {
  async init() {
    // Handle Google OAuth callback token in hash
    const hash = window.location.hash;
    if (hash.includes('/auth/callback')) {
      const params = new URLSearchParams(hash.split('?')[1]);
      const token = params.get('token');
      const firstLogin = params.get('first') === 'true';
      if (token) {
        localStorage.setItem('msb_token', token);
        window.location.hash = '';
        if (firstLogin) {
          App.showView('change-password');
          App.hideLoadingScreen();
          if (typeof ChangePasswordView !== 'undefined') ChangePasswordView.init();
          return;
        }
        // Boot directly with the OAuth token — no reload needed
        await App.boot();
        return;
      }
    }

    // Check stored token
    const token = localStorage.getItem('msb_token');
    if (!token) {
      App.showLoginPage();
      return;
    }

    await App.boot();
  },

  /**
   * Boot the app: fetch user (or use prefetched data), load school/streams, show the UI.
   * Called after login and on page load. Never does location.reload().
   * @param {object|null} prefetched - { user } from a successful login response, to skip the /auth/me call.
   */
  async boot(prefetched = null) {
    try {
      let user;
      if (prefetched?.user) {
        user = prefetched.user;
      } else {
        const result = await API.auth.me();
        user = result.user;
      }
      State.user = user;

      // Load school info
      try {
        const { tenant } = await API.tenants.mySchool();
        State.school = tenant;
        document.getElementById('school-name-nav').textContent = tenant.name;
        document.getElementById('login-school-name').textContent = tenant.name;
      } catch {}

      // Load streams
      try {
        const { streams } = await API.streams.list();
        State.streams = streams;
      } catch {}

      App.showApp();

      // Navigate to the right default view for this role, or restore hash
      const hashView = window.location.hash.replace('#/', '');
      const defaultForRole = {
        teacher:     'teacher',
        school_admin: 'admin',
        super_admin:  'admin',
        student:     'dashboard',
      };
      const target = hashView || defaultForRole[user.role] || 'dashboard';
      App.navigate(target);
    } catch (err) {
      // Token invalid or network error — return to login
      localStorage.removeItem('msb_token');
      App.showLoginPage();
    }
  },

  showLoginPage() {
    document.getElementById('loading-screen').style.display = 'none';
    document.getElementById('app-shell').style.display = 'block';
    App.showView('login');
    App.hideNav();
    // Wire up login form listeners now that the view is visible
    if (typeof LoginView !== 'undefined') LoginView.init();
  },

  showApp() {
    document.getElementById('loading-screen').style.display = 'none';
    document.getElementById('app-shell').style.display = 'block';
    document.getElementById('main-layout').style.display = 'block';
    App.showNav();
    App.renderNav();
    App.hideLoadingScreen();
  },

  hideLoadingScreen() {
    document.getElementById('loading-screen').style.display = 'none';
    document.getElementById('app-shell').style.display = 'block';
  },

  showNav() {
    document.getElementById('main-nav').style.display = 'flex';
  },

  hideNav() {
    document.getElementById('main-nav').style.display = 'none';
    document.getElementById('main-layout').style.display = 'none';
  },

  renderNav() {
    const user = State.user;
    if (!user) return;

    // Update avatar
    const avatar = document.getElementById('nav-avatar');
    if (user.avatar_url) {
      avatar.innerHTML = `<img src="${user.avatar_url}" alt="${user.name}" />`;
    } else {
      avatar.textContent = Helpers.initials(user.name);
    }

    // Role-based nav links
    const role = user.role;
    const navItems = App.getNavItems(role);

    // Desktop nav
    const navMenu = document.getElementById('nav-menu');
    navMenu.innerHTML = navItems.map(item =>
      `<button class="nav-link" onclick="App.navigate('${item.view}')" id="nav-${item.view}">${item.icon} ${item.label}</button>`
    ).join('') + `<button class="nav-link" onclick="App.logout()" style="color:var(--danger)">Sign Out</button>`;

    // Mobile bottom nav
    const bottomItems = document.getElementById('bottom-nav-items');
    bottomItems.innerHTML = navItems.map(item =>
      `<button class="bottom-nav-item" onclick="App.navigate('${item.view}')" id="bnav-${item.view}">
        <span class="nav-icon">${item.icon}</span>
        <span>${item.label}</span>
      </button>`
    ).join('');
  },

  getNavItems(role) {
    const studentItems = [
      { view: 'dashboard', icon: '🎵', label: 'Book' },
      { view: 'my-bookings', icon: '📅', label: 'Bookings' },
      { view: 'my-allocations', icon: '📊', label: 'Balance' },
      { view: 'profile', icon: '👤', label: 'Profile' },
    ];
    const teacherItems = [
      { view: 'teacher', icon: '📋', label: 'Classes' },
      { view: 'profile', icon: '👤', label: 'Profile' },
    ];
    const adminItems = [
      { view: 'dashboard', icon: '🎵', label: 'Book' },
      { view: 'admin', icon: '⚙️', label: 'Admin' },
      { view: 'teacher', icon: '📋', label: 'Schedule' },
      { view: 'profile', icon: '👤', label: 'Profile' },
    ];
    if (role === 'teacher') return teacherItems;
    if (role === 'school_admin' || role === 'super_admin') return adminItems;
    return studentItems;
  },

  _navigating: false,   // guard: prevent hashchange from double-mounting when navigate() called

  navigate(view) {
    // Map hash path to view name
    const viewMap = {
      'dashboard': 'dashboard',
      'my-bookings': 'my-bookings',
      'my-allocations': 'my-allocations',
      'teacher': 'teacher',
      'admin': 'admin',
      'profile': 'profile',
      'login': 'login',
      'forgot-password': 'forgot-password',
      'change-password': 'change-password',
    };

    const target = viewMap[view] || 'dashboard';

    // Set flag BEFORE changing hash so the hashchange listener skips this navigation
    App._navigating = true;
    window.location.hash = `/${target}`;
    // Reset flag asynchronously (hashchange fires after current call stack)
    setTimeout(() => { App._navigating = false; }, 0);

    State.currentView = target;

    // Show/hide correct view
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    const viewEl = document.getElementById(`view-${target}`);
    if (viewEl) viewEl.classList.add('active');

    // Update nav active state
    document.querySelectorAll('.nav-link, .bottom-nav-item').forEach(el => el.classList.remove('active'));
    document.getElementById(`nav-${target}`)?.classList.add('active');
    document.getElementById(`bnav-${target}`)?.classList.add('active');

    // Mount view
    App.mountView(target);
  },

  mountView(view) {
    switch (view) {
      case 'dashboard':        DashView.init(); break;
      case 'my-bookings':      BookingsView.init(); break;
      case 'my-allocations':   AllocationsView.init(); break;
      case 'teacher':          TeacherView.init(); break;
      case 'admin':            AdminView.init(); break;
      case 'profile':          ProfileView.init(); break;
      case 'login':            LoginView.init(); break;
      case 'forgot-password':  if (typeof ForgotView !== 'undefined') ForgotView.init(); break;
      case 'change-password':  if (typeof ChangePasswordView !== 'undefined') ChangePasswordView.init(); break;
    }
  },

  logout() {
    localStorage.removeItem('msb_token');
    State.user = null;
    State.school = null;
    window.location.hash = '';
    location.reload();
  },
};

// ── Init ─────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => App.init());
window.addEventListener('hashchange', () => {
  // Skip if App.navigate() already handled this hash change
  if (App._navigating) return;
  if (State.user) {
    const view = window.location.hash.replace('#/', '') || 'dashboard';
    State.currentView = view;
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    const viewEl = document.getElementById(`view-${view}`);
    if (viewEl) viewEl.classList.add('active');
    App.mountView(view);
  }
});
