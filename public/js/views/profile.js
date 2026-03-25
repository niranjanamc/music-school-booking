/**
 * ProfileView — user profile, change password, view own allocation summary
 */
const ProfileView = {
  async init() {
    const container = document.getElementById('profile-content');
    container.innerHTML = '<div class="spinner"></div>';
    const user = State.user;
    if (!user) return;

    let allocationsHTML = '';
    if (user.role === 'student') {
      try {
        const { allocations } = await API.users.allocations(user.id);
        allocationsHTML = allocations.length
          ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px;margin-top:4px">
              ${allocations.map(a => {
                const rem = a.total_classes - a.used_classes;
                return `
                  <div style="background:var(--bg);border-radius:10px;padding:12px;text-align:center">
                    <div style="font-size:1.5rem">${a.stream?.icon || '🎵'}</div>
                    <div style="font-weight:600;font-size:0.875rem">${a.stream?.name}</div>
                    <div style="font-size:1.3rem;font-weight:800;color:${rem > 0 ? 'var(--primary)' : 'var(--danger)'}">${rem}</div>
                    <div style="font-size:0.72rem;color:var(--text-muted)">left of ${a.total_classes}</div>
                  </div>`;
              }).join('')}
            </div>`
          : '<p style="color:var(--text-muted);font-size:0.875rem">No classes allocated yet. Contact your school admin.</p>';
      } catch {}
    }

    container.innerHTML = `
      <div style="max-width:480px;margin:0 auto">
        <!-- Profile card -->
        <div class="card" style="margin-bottom:16px">
          <div class="card-body" style="text-align:center;padding:24px">
            <div class="avatar" style="width:72px;height:72px;font-size:1.4rem;margin:0 auto 12px">
              ${user.avatar_url ? `<img src="${user.avatar_url}" alt="${user.name}" />` : Helpers.initials(user.name)}
            </div>
            <h3 style="margin:0 0 4px">${user.name}</h3>
            <div style="font-size:0.82rem;color:var(--text-muted);text-transform:capitalize">${user.role.replace('_', ' ')}</div>
            ${user.email ? `<div style="font-size:0.875rem;margin-top:6px">${user.email}</div>` : ''}
            ${user.phone ? `<div style="font-size:0.875rem;color:var(--text-muted)">${user.phone}</div>` : ''}
          </div>
        </div>

        ${user.role === 'student' ? `
        <div class="card" style="margin-bottom:16px">
          <div class="card-header">My Class Balance</div>
          <div class="card-body">
            ${allocationsHTML}
          </div>
        </div>` : ''}

        <!-- Edit profile -->
        <div class="card" style="margin-bottom:16px">
          <div class="card-header">Edit Profile</div>
          <div class="card-body">
            <form onsubmit="ProfileView.saveProfile(event)">
              <div class="form-group">
                <label class="form-label">Full Name</label>
                <input class="form-input" type="text" id="profile-name" value="${user.name || ''}" required />
              </div>
              <div class="form-group">
                <label class="form-label">Phone</label>
                <input class="form-input" type="tel" id="profile-phone" value="${user.phone || ''}" placeholder="+91 99000 00000" />
              </div>
              <button class="btn btn-primary" type="submit">Save Changes</button>
            </form>
          </div>
        </div>

        <!-- Change password -->
        <div class="card" style="margin-bottom:16px">
          <div class="card-header">Change Password</div>
          <div class="card-body">
            <form onsubmit="ProfileView.changePassword(event)">
              <div class="form-group">
                <label class="form-label">Current Password</label>
                <input class="form-input" type="password" id="pw-current" placeholder="••••••••" required />
              </div>
              <div class="form-group">
                <label class="form-label">New Password</label>
                <input class="form-input" type="password" id="pw-new" minlength="8" placeholder="Min. 8 characters" required />
              </div>
              <div class="form-group">
                <label class="form-label">Confirm New Password</label>
                <input class="form-input" type="password" id="pw-confirm" placeholder="Re-enter new password" required />
              </div>
              <button class="btn btn-outline" type="submit">Update Password</button>
            </form>
          </div>
        </div>

        <!-- Sign out -->
        <div style="text-align:center;margin-top:24px;padding-bottom:32px">
          <button class="btn btn-outline" onclick="App.logout()" style="color:var(--danger);border-color:var(--danger)">
            Sign Out
          </button>
        </div>
      </div>`;
  },

  async saveProfile(e) {
    e.preventDefault();
    const name  = document.getElementById('profile-name').value.trim();
    const phone = document.getElementById('profile-phone').value.trim();
    try {
      const { user } = await API.auth.updateProfile({ name, phone });
      State.user = user;
      Toast.success('Profile updated!');
      // Update nav avatar
      const avatar = document.getElementById('nav-avatar');
      avatar.textContent = Helpers.initials(user.name);
    } catch (err) {
      Toast.error(err.message);
    }
  },

  async changePassword(e) {
    e.preventDefault();
    const current = document.getElementById('pw-current').value;
    const nw      = document.getElementById('pw-new').value;
    const confirm = document.getElementById('pw-confirm').value;
    if (nw !== confirm) { Toast.error('New passwords do not match'); return; }
    try {
      await API.auth.changePassword(current, nw);
      Toast.success('Password changed successfully!');
      document.getElementById('pw-current').value = '';
      document.getElementById('pw-new').value = '';
      document.getElementById('pw-confirm').value = '';
    } catch (err) {
      Toast.error(err.message);
    }
  },
};
