/**
 * LoginView — handles all login / OTP / auth flows
 */
const LoginView = {
  _currentTab: 'password',
  _otpIdentifier: '',

  init() {
    // Wire up event listeners (safer than inline onsubmit)
    const pwForm = document.getElementById('login-form-password');
    if (pwForm && !pwForm._bound) {
      pwForm.addEventListener('submit', (e) => LoginView.submitPassword(e));
      pwForm._bound = true;
    }
    const otpForm = document.getElementById('login-form-otp');
    if (otpForm && !otpForm._bound) {
      otpForm.addEventListener('submit', (e) => LoginView.requestOtp(e));
      otpForm._bound = true;
    }
    const otpVerifyForm = document.getElementById('login-form-otp-verify');
    if (otpVerifyForm && !otpVerifyForm._bound) {
      otpVerifyForm.addEventListener('submit', (e) => LoginView.verifyOtp(e));
      otpVerifyForm._bound = true;
    }
  },

  switchTab(tab) {
    this._currentTab = tab;
    document.querySelectorAll('#view-login .tab').forEach((t, i) => {
      t.classList.toggle('active', (i === 0 && tab === 'password') || (i === 1 && tab === 'otp'));
    });
    document.getElementById('login-form-password').style.display    = tab === 'password' ? 'block' : 'none';
    document.getElementById('login-form-otp').style.display         = tab === 'otp'      ? 'block' : 'none';
    document.getElementById('login-form-otp-verify').style.display  = 'none';
  },

  async submitPassword(e) {
    e.preventDefault();
    const identifier = document.getElementById('login-identifier').value.trim();
    const password   = document.getElementById('login-password').value;
    const btn        = document.getElementById('login-btn');

    btn.disabled = true;
    btn.textContent = 'Signing in…';
    try {
      const data = await API.auth.login(identifier, password);
      localStorage.setItem('msb_token', data.token);

      if (data.require_password_change) {
        State.user = data.user;
        App.hideNav();
        document.getElementById('main-layout').style.display = 'none';
        App.showView('change-password');
        ChangePasswordView.init();   // bind the submit listener
        return;
      }

      // Boot the app directly — no location.reload() needed.
      // Passing prefetched login data avoids a redundant GET /auth/me round-trip.
      await App.boot({ user: data.user });
    } catch (err) {
      Toast.error(err.message);
      btn.disabled = false;
      btn.textContent = 'Sign In';
    }
  },

  async requestOtp(e) {
    e.preventDefault();
    const identifier = document.getElementById('otp-identifier').value.trim();
    const btn = document.getElementById('otp-request-btn');
    btn.disabled = true;
    btn.textContent = 'Sending…';
    try {
      await API.auth.requestOtp(identifier);
      this._otpIdentifier = identifier;
      document.getElementById('otp-sent-to').textContent = identifier;
      document.getElementById('login-form-otp').style.display = 'none';
      document.getElementById('login-form-otp-verify').style.display = 'block';
      Toast.success('OTP sent! Check your email or SMS.');
      // Focus first OTP input
      document.querySelector('.otp-input')?.focus();
      LoginView.setupOtpInputs();
    } catch (err) {
      Toast.error(err.message);
      btn.disabled = false;
      btn.textContent = 'Send OTP';
    }
  },

  setupOtpInputs() {
    const inputs = document.querySelectorAll('.otp-input');
    inputs.forEach((input, idx) => {
      input.value = '';
      input.addEventListener('input', () => {
        if (input.value.length === 1 && idx < inputs.length - 1) {
          inputs[idx + 1].focus();
        }
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && !input.value && idx > 0) {
          inputs[idx - 1].focus();
        }
      });
      // Handle paste of full OTP
      input.addEventListener('paste', (e) => {
        const text = e.clipboardData.getData('text').replace(/\D/g, '');
        if (text.length === 6) {
          e.preventDefault();
          inputs.forEach((inp, i) => { inp.value = text[i] || ''; });
          inputs[5].focus();
        }
      });
    });
  },

  async verifyOtp(e) {
    e.preventDefault();
    const inputs = document.querySelectorAll('.otp-input');
    const otp = Array.from(inputs).map(i => i.value).join('');
    const btn = document.getElementById('otp-verify-btn');

    if (otp.length !== 6) {
      Toast.error('Please enter all 6 digits');
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Verifying…';
    try {
      const data = await API.auth.verifyOtp(this._otpIdentifier, otp);
      localStorage.setItem('msb_token', data.token);

      if (data.user.is_first_login) {
        State.user = data.user;
        App.hideNav();
        document.getElementById('main-layout').style.display = 'none';
        App.showView('change-password');
        return;
      }

      await App.boot({ user: data.user });
    } catch (err) {
      Toast.error(err.message);
      btn.disabled = false;
      btn.textContent = 'Verify & Sign In';
    }
  },

  async resendOtp() {
    if (!this._otpIdentifier) return;
    try {
      await API.auth.requestOtp(this._otpIdentifier);
      Toast.info('OTP resent!');
      LoginView.setupOtpInputs();
    } catch (err) {
      Toast.error(err.message);
    }
  },
};

App.showView = function (viewName) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.getElementById(`view-${viewName}`)?.classList.add('active');
};

// ── Forgot/Reset password view ───────────────────────────────
const ForgotView = {
  _identifier: '',

  init() {
    const forgotForm = document.getElementById('forgot-form');
    if (forgotForm && !forgotForm._bound) {
      forgotForm.addEventListener('submit', (e) => ForgotView.requestReset(e));
      forgotForm._bound = true;
    }
    const resetConfirmForm = document.getElementById('reset-confirm-form');
    if (resetConfirmForm && !resetConfirmForm._bound) {
      resetConfirmForm.addEventListener('submit', (e) => ForgotView.confirmReset(e));
      resetConfirmForm._bound = true;
    }
  },

  async requestReset(e) {
    e.preventDefault();
    this._identifier = document.getElementById('forgot-identifier').value.trim();
    try {
      await API.auth.resetRequest(this._identifier);
      document.getElementById('forgot-form').style.display = 'none';
      document.getElementById('reset-confirm-form').style.display = 'block';
      Toast.info('Reset code sent (if account exists).');
    } catch (err) {
      Toast.error(err.message);
    }
  },

  async confirmReset(e) {
    e.preventDefault();
    const otp = document.getElementById('reset-otp').value.trim();
    const pw  = document.getElementById('reset-new-password').value;
    const pw2 = document.getElementById('reset-confirm-password').value;

    if (pw !== pw2) { Toast.error('Passwords do not match'); return; }

    try {
      await API.auth.resetConfirm(this._identifier, otp, pw);
      Toast.success('Password reset! Please log in.');
      App.navigate('login');
    } catch (err) {
      Toast.error(err.message);
    }
  },
};

// ── Change Password view (first login) ───────────────────────
const ChangePasswordView = {
  init() {
    const cpForm = document.getElementById('change-password-form');
    if (cpForm && !cpForm._bound) {
      cpForm.addEventListener('submit', (e) => ChangePasswordView.submit(e));
      cpForm._bound = true;
    }
  },

  async submit(e) {
    e.preventDefault();
    const pw   = document.getElementById('cp-new').value;
    const pw2  = document.getElementById('cp-confirm').value;
    const btn  = e.target.querySelector('button[type="submit"]');

    if (pw !== pw2) { Toast.error('Passwords do not match'); return; }

    if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    try {
      const data = await API.auth.changePassword(null, pw);

      // Store the fresh token returned by the server
      if (data.token) localStorage.setItem('msb_token', data.token);

      Toast.success('Password set! Welcome aboard 🎵');

      // Boot the app in-place — no reload needed, avoids session-expired race
      await App.boot({ user: data.user });
    } catch (err) {
      Toast.error(err.message);
      if (btn) { btn.disabled = false; btn.textContent = 'Set Password'; }
    }
  },
};

// ── Allocations view ─────────────────────────────────────────
const AllocationsView = {
  async init() {
    const container = document.getElementById('allocations-container');
    container.innerHTML = '<div class="spinner"></div>';
    try {
      const { allocations } = await API.users.allocations(State.user.id);
      if (!allocations.length) {
        container.innerHTML = `
          <div class="empty-state">
            <div class="empty-icon">📊</div>
            <h3>No class allocations yet</h3>
            <p>Contact your school admin to get classes allocated to your account.</p>
          </div>`;
        return;
      }

      container.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:16px">
          ${allocations.map(a => {
            const remaining = a.total_classes - a.used_classes;
            const pct = a.total_classes > 0 ? Math.round((a.used_classes / a.total_classes) * 100) : 0;
            return `
              <div class="card">
                <div class="card-body">
                  <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px">
                    <span style="font-size:2rem">${a.stream?.icon || '🎵'}</span>
                    <div>
                      <div style="font-weight:700">${a.stream?.name}</div>
                      <div style="font-size:0.78rem;color:var(--text-muted)">${a.is_active ? 'Active' : 'Inactive'}</div>
                    </div>
                  </div>
                  <div style="display:flex;justify-content:space-between;margin-bottom:8px">
                    <span style="font-size:0.82rem;color:var(--text-muted)">Used</span>
                    <span style="font-size:0.82rem;font-weight:600">${a.used_classes} / ${a.total_classes}</span>
                  </div>
                  <div style="background:var(--border);border-radius:4px;height:6px;overflow:hidden">
                    <div style="height:100%;background:${remaining > 0 ? a.stream?.color || 'var(--primary)' : 'var(--danger)'};width:${pct}%;border-radius:4px;transition:width 0.4s"></div>
                  </div>
                  <div style="text-align:center;margin-top:10px">
                    <span style="font-size:1.8rem;font-weight:800;color:${remaining > 0 ? 'var(--primary)' : 'var(--danger)'}">${remaining}</span>
                    <div style="font-size:0.75rem;color:var(--text-muted)">classes remaining</div>
                  </div>
                  ${a.expires_at ? `<div style="font-size:0.75rem;color:var(--text-muted);text-align:center;margin-top:6px">Expires ${Helpers.formatDate(a.expires_at.split('T')[0])}</div>` : ''}
                </div>
              </div>`;
          }).join('')}
        </div>`;
    } catch (err) {
      container.innerHTML = `<div class="empty-state"><p style="color:var(--danger)">${err.message}</p></div>`;
    }
  },
};
