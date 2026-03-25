const express = require('express');
const router = express.Router();
const { Tenant, User, Stream } = require('../models');
const { authenticate, requireSuperAdmin, requireAdmin, generateToken } = require('../middleware/auth');
const { body, validationResult } = require('express-validator');
const bcrypt = require('bcryptjs');
const { sendWelcomeEmail } = require('../services/email');

// ── List all tenants (super admin only) ──────────────────────
router.get('/', authenticate, requireSuperAdmin, async (req, res, next) => {
  try {
    const tenants = await Tenant.findAll({
      order: [['created_at', 'DESC']],
    });
    res.json({ tenants });
  } catch (err) { next(err); }
});

// ── Create new tenant/school ──────────────────────────────────
router.post('/',
  authenticate, requireSuperAdmin,
  body('name').notEmpty().withMessage('School name required'),
  body('subdomain').matches(/^[a-z0-9-]+$/).withMessage('Subdomain must be lowercase alphanumeric with hyphens'),
  body('admin_name').notEmpty().withMessage('Admin name required'),
  body('admin_email').isEmail().withMessage('Valid admin email required'),
  body('admin_password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

      const { name, subdomain, admin_name, admin_email, admin_password, address, phone, email } = req.body;

      // Check subdomain uniqueness
      const existing = await Tenant.findOne({ where: { subdomain } });
      if (existing) return res.status(409).json({ error: 'Subdomain already taken' });

      // Create tenant
      const tenant = await Tenant.create({ name, subdomain, address, phone, email });

      // Create school admin
      const admin = await User.create({
        tenant_id: tenant.id,
        name: admin_name,
        email: admin_email,
        role: 'school_admin',
        password_hash: admin_password,
        is_first_login: false,
        is_active: true,
      });

      // Seed default streams
      const defaultStreams = [
        { name: 'Guitar', icon: '🎸', color: '#f59e0b', sort_order: 1 },
        { name: 'Drums', icon: '🥁', color: '#ef4444', sort_order: 2 },
        { name: 'Violin', icon: '🎻', color: '#8b5cf6', sort_order: 3 },
        { name: 'Keyboard', icon: '🎹', color: '#06b6d4', sort_order: 4 },
        { name: 'Vocals', icon: '🎤', color: '#ec4899', sort_order: 5 },
        { name: 'Flute', icon: '🎵', color: '#10b981', sort_order: 6 },
      ];
      await Stream.bulkCreate(
        defaultStreams.map(s => ({ ...s, tenant_id: tenant.id }))
      );

      res.status(201).json({ tenant, admin: admin.toProfile() });
    } catch (err) { next(err); }
  }
);

// ── Get tenant by ID ──────────────────────────────────────────
router.get('/:id', authenticate, async (req, res, next) => {
  try {
    // Only super admin can see any tenant; others see their own
    const tenantId = req.user.role === 'super_admin' ? req.params.id : req.user.tenant_id;
    const tenant = await Tenant.findByPk(tenantId);
    if (!tenant) return res.status(404).json({ error: 'School not found' });
    res.json({ tenant });
  } catch (err) { next(err); }
});

// ── Update tenant settings ────────────────────────────────────
router.put('/:id', authenticate, requireAdmin, async (req, res, next) => {
  try {
    const tenantId = req.user.role === 'super_admin' ? req.params.id : req.user.tenant_id;
    const tenant = await Tenant.findByPk(tenantId);
    if (!tenant) return res.status(404).json({ error: 'School not found' });

    const { name, logo_url, address, phone, email, settings } = req.body;
    const updates = {};
    if (name) updates.name = name;
    if (logo_url !== undefined) updates.logo_url = logo_url;
    if (address !== undefined) updates.address = address;
    if (phone !== undefined) updates.phone = phone;
    if (email !== undefined) updates.email = email;
    if (settings) updates.settings = { ...tenant.settings, ...settings };

    await tenant.update(updates);
    res.json({ tenant });
  } catch (err) { next(err); }
});

// ── Get my school ─────────────────────────────────────────────
router.get('/me/school', authenticate, async (req, res, next) => {
  try {
    if (!req.user.tenant_id) return res.status(404).json({ error: 'No school assigned' });
    const tenant = await Tenant.findByPk(req.user.tenant_id);
    res.json({ tenant });
  } catch (err) { next(err); }
});

module.exports = router;
