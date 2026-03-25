const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const passport = require('../config/passport');
const { User } = require('../models');
const { createOTP, verifyOTP } = require('../services/otp');
const { sendOTPEmail, sendWelcomeEmail } = require('../services/email');
const { sendOTP } = require('../services/sms');
const { generateToken, authenticate } = require('../middleware/auth');
const { body, validationResult } = require('express-validator');
require('dotenv').config();

// ── Helper ───────────────────────────────────────────────────
function sendTokenResponse(res, user) {
  const token = generateToken(user.id);
  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      tenant_id: user.tenant_id,
      avatar_url: user.avatar_url,
      is_first_login: user.is_first_login,
    },
  });
}

// ── Password Login ───────────────────────────────────────────
router.post('/login',
  body('identifier').notEmpty().withMessage('Email or phone required'),
  body('password').notEmpty().withMessage('Password required'),
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

      const { identifier, password } = req.body;

      // Find by email or phone
      const user = await User.findOne({
        where: identifier.includes('@')
          ? { email: identifier }
          : { phone: identifier },
      });

      if (!user || !user.is_active) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      // Check temp password (first-time login set by admin)
      if (user.is_first_login && user.temp_password) {
        const tempMatch = await bcrypt.compare(password, user.temp_password);
        if (tempMatch) {
          await user.update({ last_login_at: new Date() });
          // Signal frontend that password change is required
          return res.json({
            token: generateToken(user.id),
            user: { ...user.toProfile(), is_first_login: true },
            require_password_change: true,
          });
        }
      }

      // Check regular password
      const valid = await user.verifyPassword(password);
      if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

      await user.update({ last_login_at: new Date() });
      sendTokenResponse(res, user);
    } catch (err) {
      next(err);
    }
  }
);

// ── Request OTP (email or phone) ─────────────────────────────
router.post('/otp/request',
  body('identifier').notEmpty().withMessage('Email or phone required'),
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

      const { identifier } = req.body;
      const isEmail = identifier.includes('@');

      const user = await User.findOne({
        where: isEmail ? { email: identifier } : { phone: identifier },
      });

      // Always respond OK (don't leak user existence)
      if (!user || !user.is_active) {
        return res.json({ message: 'If account exists, OTP has been sent.' });
      }

      const otp = await createOTP(identifier, 'login');

      if (isEmail) {
        await sendOTPEmail(identifier, otp, 'Music School');
      } else {
        await sendOTP(identifier, otp);
      }

      res.json({ message: 'OTP sent successfully.' });
    } catch (err) {
      next(err);
    }
  }
);

// ── Verify OTP and Login ──────────────────────────────────────
router.post('/otp/verify',
  body('identifier').notEmpty(),
  body('otp').isLength({ min: 6, max: 6 }).withMessage('OTP must be 6 digits'),
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

      const { identifier, otp } = req.body;
      const result = await verifyOTP(identifier, otp, 'login');

      if (!result.valid) {
        return res.status(400).json({ error: result.reason });
      }

      const isEmail = identifier.includes('@');
      const user = await User.findOne({
        where: isEmail ? { email: identifier } : { phone: identifier },
      });

      if (!user || !user.is_active) {
        return res.status(401).json({ error: 'Account not found or inactive' });
      }

      await user.update({ last_login_at: new Date() });
      sendTokenResponse(res, user);
    } catch (err) {
      next(err);
    }
  }
);

// ── Change Password ───────────────────────────────────────────
router.post('/change-password',
  authenticate,
  body('new_password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

      const { current_password, new_password } = req.body;
      const user = await User.findByPk(req.user.id);

      // Skip current password check on first login (temp password flow)
      if (!user.is_first_login) {
        const valid = await user.verifyPassword(current_password);
        if (!valid) return res.status(400).json({ error: 'Current password is incorrect' });
      }

      await user.update({
        password_hash: new_password, // hashed by model hook
        temp_password: null,
        is_first_login: false,
      });

      // Reload updated user and return a fresh token so the frontend can
      // boot directly without a round-trip to /auth/me or a page reload.
      const updatedUser = await User.findByPk(req.user.id);
      const newToken = generateToken(updatedUser.id);

      res.json({
        message: 'Password changed successfully',
        token: newToken,
        user: updatedUser.toProfile(),
      });
    } catch (err) {
      next(err);
    }
  }
);

// ── Password Reset Request ────────────────────────────────────
router.post('/reset-password/request',
  body('identifier').notEmpty(),
  async (req, res, next) => {
    try {
      const { identifier } = req.body;
      const isEmail = identifier.includes('@');
      const user = await User.findOne({
        where: isEmail ? { email: identifier } : { phone: identifier },
      });

      if (user && user.is_active) {
        const otp = await createOTP(identifier, 'password_reset');
        if (isEmail) {
          await sendOTPEmail(identifier, otp, 'Music School');
        } else {
          await sendOTP(identifier, otp);
        }
      }

      res.json({ message: 'If account exists, a reset code has been sent.' });
    } catch (err) {
      next(err);
    }
  }
);

// ── Password Reset Verify + Set ───────────────────────────────
router.post('/reset-password/confirm',
  body('identifier').notEmpty(),
  body('otp').isLength({ min: 6, max: 6 }),
  body('new_password').isLength({ min: 8 }),
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

      const { identifier, otp, new_password } = req.body;
      const result = await verifyOTP(identifier, otp, 'password_reset');
      if (!result.valid) return res.status(400).json({ error: result.reason });

      const isEmail = identifier.includes('@');
      const user = await User.findOne({
        where: isEmail ? { email: identifier } : { phone: identifier },
      });

      if (!user) return res.status(404).json({ error: 'User not found' });

      await user.update({
        password_hash: new_password,
        temp_password: null,
        is_first_login: false,
      });

      res.json({ message: 'Password reset successful. You can now log in.' });
    } catch (err) {
      next(err);
    }
  }
);

// ── Google OAuth ──────────────────────────────────────────────
router.get('/google',
  passport.authenticate('google', { scope: ['profile', 'email'] })
);

router.get('/google/callback',
  passport.authenticate('google', { session: false, failureRedirect: '/login?error=google_failed' }),
  (req, res) => {
    const user = req.user;
    if (!user) return res.redirect('/login?error=no_account');

    if (!user.tenant_id || !user.is_active) {
      return res.redirect('/login?error=pending_activation');
    }

    const token = generateToken(user.id);
    // Redirect to SPA with token in fragment (never in query string)
    res.redirect(`/#/auth/callback?token=${token}&first=${user.is_first_login}`);
  }
);

// ── Get Current User ──────────────────────────────────────────
router.get('/me', authenticate, async (req, res) => {
  res.json({ user: req.user.toProfile() });
});

// ── Update Profile ────────────────────────────────────────────
router.put('/profile', authenticate,
  body('name').optional().notEmpty(),
  body('phone').optional(),
  async (req, res, next) => {
    try {
      const { name, phone, avatar_url } = req.body;
      const updates = {};
      if (name) updates.name = name;
      if (phone) updates.phone = phone;
      if (avatar_url) updates.avatar_url = avatar_url;

      await req.user.update(updates);
      const updated = await User.findByPk(req.user.id);
      res.json({ user: updated.toProfile() });
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
