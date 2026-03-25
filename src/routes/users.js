const express = require('express');
const router = express.Router();
const { User, StudentAllocation, Stream, Booking } = require('../models');
const { Op } = require('sequelize');
const { authenticate, requireAdmin, requireTeacherOrAdmin } = require('../middleware/auth');
const { body, validationResult } = require('express-validator');
const { sendWelcomeEmail } = require('../services/email');
const { sendSMS } = require('../services/sms');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');

// ── List users in tenant ──────────────────────────────────────
router.get('/', authenticate, requireTeacherOrAdmin, async (req, res, next) => {
  try {
    const { role, search, page = 1, limit = 20 } = req.query;
    const where = { tenant_id: req.user.tenant_id };

    if (role) where.role = role;
    if (search) {
      where[Op.or] = [
        { name: { [Op.iLike]: `%${search}%` } },
        { email: { [Op.iLike]: `%${search}%` } },
        { phone: { [Op.iLike]: `%${search}%` } },
      ];
    }

    const { count, rows } = await User.findAndCountAll({
      where,
      attributes: { exclude: ['password_hash', 'temp_password'] },
      order: [['name', 'ASC']],
      limit: parseInt(limit),
      offset: (parseInt(page) - 1) * parseInt(limit),
    });

    res.json({ users: rows, total: count, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) { next(err); }
});

// ── Register new user (admin action) ─────────────────────────
router.post('/',
  authenticate, requireAdmin,
  body('name').notEmpty().withMessage('Name required'),
  body('role').isIn(['teacher', 'student', 'school_admin']).withMessage('Invalid role'),
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

      const { name, email, phone, role } = req.body;

      if (!email && !phone) {
        return res.status(400).json({ error: 'Email or phone is required' });
      }

      // Check for duplicates within tenant
      if (email) {
        const exists = await User.findOne({ where: { email, tenant_id: req.user.tenant_id } });
        if (exists) return res.status(409).json({ error: 'Email already registered in this school' });
      }

      // Generate a temporary password
      const rawTempPassword = `MS${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
      const hashedTemp = await bcrypt.hash(rawTempPassword, 12);

      const user = await User.create({
        tenant_id: req.user.tenant_id,
        name,
        email: email || null,
        phone: phone || null,
        role,
        temp_password: hashedTemp,
        password_hash: hashedTemp, // initial password = temp password
        is_first_login: true,
        is_active: true,
      });

      // Send welcome email/SMS
      const school = req.user.tenant_id;
      const appUrl = process.env.APP_URL || 'http://localhost:3000';

      if (email) {
        // Get school name for email
        const { Tenant } = require('../models');
        const tenant = await Tenant.findByPk(req.user.tenant_id);
        await sendWelcomeEmail(email, name, rawTempPassword, appUrl, tenant?.name || 'Music School');
      } else if (phone) {
        await sendSMS(phone, `Welcome to Music School! Your login: ${phone}, Temp Password: ${rawTempPassword}. Visit ${appUrl}`);
      }

      res.status(201).json({
        user: user.toProfile(),
        temp_password: rawTempPassword, // shown once in response for admin to note
      });
    } catch (err) { next(err); }
  }
);

// ── Get user by ID ────────────────────────────────────────────
router.get('/:id', authenticate, async (req, res, next) => {
  try {
    const user = await User.findOne({
      where: {
        id: req.params.id,
        ...(req.user.role !== 'super_admin' ? { tenant_id: req.user.tenant_id } : {}),
      },
      attributes: { exclude: ['password_hash', 'temp_password'] },
    });

    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ user });
  } catch (err) { next(err); }
});

// ── Update user (admin) ───────────────────────────────────────
router.put('/:id', authenticate, requireAdmin, async (req, res, next) => {
  try {
    const user = await User.findOne({
      where: { id: req.params.id, tenant_id: req.user.tenant_id },
    });
    if (!user) return res.status(404).json({ error: 'User not found' });

    const { name, phone, is_active } = req.body;
    const updates = {};
    if (name) updates.name = name;
    if (phone !== undefined) updates.phone = phone;
    if (is_active !== undefined) updates.is_active = is_active;

    await user.update(updates);
    res.json({ user: user.toProfile() });
  } catch (err) { next(err); }
});

// ── Allocate classes to student ───────────────────────────────
router.post('/:id/allocations',
  authenticate, requireAdmin,
  body('stream_id').isUUID().withMessage('Valid stream ID required'),
  body('total_classes').isInt({ min: 1 }).withMessage('total_classes must be a positive integer'),
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

      const student = await User.findOne({
        where: { id: req.params.id, tenant_id: req.user.tenant_id, role: 'student' },
      });
      if (!student) return res.status(404).json({ error: 'Student not found' });

      const { stream_id, total_classes, expires_at, notes } = req.body;

      // Upsert allocation
      const [allocation, created] = await StudentAllocation.findOrCreate({
        where: {
          student_id: student.id,
          stream_id,
          tenant_id: req.user.tenant_id,
        },
        defaults: {
          total_classes,
          used_classes: 0,
          expires_at: expires_at || null,
          notes,
        },
      });

      if (!created) {
        // Add to existing allocation
        await allocation.update({
          total_classes: allocation.total_classes + parseInt(total_classes),
          expires_at: expires_at || allocation.expires_at,
          notes: notes || allocation.notes,
        });
      }

      res.status(created ? 201 : 200).json({ allocation });
    } catch (err) { next(err); }
  }
);

// ── Get student's allocations ─────────────────────────────────
router.get('/:id/allocations', authenticate, async (req, res, next) => {
  try {
    // Students can only see their own; admins/teachers can see anyone in their tenant
    const userId = req.params.id;
    if (req.user.role === 'student' && req.user.id !== userId) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const allocations = await StudentAllocation.findAll({
      where: { student_id: userId, tenant_id: req.user.tenant_id },
      include: [{ model: Stream, as: 'stream', attributes: ['id', 'name', 'icon', 'color'] }],
    });

    res.json({ allocations });
  } catch (err) { next(err); }
});

// ── Reset user password (admin sets new temp password) ────────
router.post('/:id/reset-password', authenticate, requireAdmin, async (req, res, next) => {
  try {
    const user = await User.findOne({
      where: { id: req.params.id, tenant_id: req.user.tenant_id },
    });
    if (!user) return res.status(404).json({ error: 'User not found' });

    const rawTempPassword = `MS${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const hashedTemp = await bcrypt.hash(rawTempPassword, 12);

    await user.update({
      temp_password: hashedTemp,
      password_hash: hashedTemp,
      is_first_login: true,
    });

    res.json({
      message: 'Password reset. Share the new temp password with the user.',
      temp_password: rawTempPassword,
    });
  } catch (err) { next(err); }
});

module.exports = router;
