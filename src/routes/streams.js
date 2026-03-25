const express = require('express');
const router = express.Router();
const { Stream, User, TeacherStream } = require('../models');
const { authenticate, requireAdmin } = require('../middleware/auth');
const { body, validationResult } = require('express-validator');

// ── List streams for current tenant ──────────────────────────
router.get('/', authenticate, async (req, res, next) => {
  try {
    const streams = await Stream.findAll({
      where: { tenant_id: req.user.tenant_id, is_active: true },
      order: [['sort_order', 'ASC'], ['name', 'ASC']],
      include: [{
        model: User,
        as: 'teachers',
        attributes: ['id', 'name', 'avatar_url'],
        through: { where: { is_active: true }, attributes: [] },
      }],
    });
    res.json({ streams });
  } catch (err) { next(err); }
});

// ── Create stream ─────────────────────────────────────────────
router.post('/',
  authenticate, requireAdmin,
  body('name').notEmpty().withMessage('Stream name required'),
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

      const { name, description, icon, color, sort_order } = req.body;

      // super_admin has no tenant_id — require it explicitly in the body
      const tenantId = req.user.role === 'super_admin'
        ? (req.body.tenant_id || req.user.tenant_id)
        : req.user.tenant_id;
      if (!tenantId) {
        return res.status(400).json({ error: 'tenant_id is required when creating a stream as super_admin' });
      }

      const stream = await Stream.create({
        tenant_id: tenantId,
        name, description,
        icon: icon || '🎵',
        color: color || '#6366f1',
        sort_order: sort_order || 0,
      });
      res.status(201).json({ stream });
    } catch (err) { next(err); }
  }
);

// ── Update stream ─────────────────────────────────────────────
router.put('/:id', authenticate, requireAdmin, async (req, res, next) => {
  try {
    const stream = await Stream.findOne({
      where: { id: req.params.id, tenant_id: req.user.tenant_id },
    });
    if (!stream) return res.status(404).json({ error: 'Stream not found' });

    const { name, description, icon, color, is_active, sort_order } = req.body;
    const updates = {};
    if (name) updates.name = name;
    if (description !== undefined) updates.description = description;
    if (icon) updates.icon = icon;
    if (color) updates.color = color;
    if (is_active !== undefined) updates.is_active = is_active;
    if (sort_order !== undefined) updates.sort_order = sort_order;

    await stream.update(updates);
    res.json({ stream });
  } catch (err) { next(err); }
});

// ── Assign teacher to stream ──────────────────────────────────
router.post('/:id/teachers',
  authenticate, requireAdmin,
  body('teacher_id').isUUID(),
  async (req, res, next) => {
    try {
      const { teacher_id } = req.body;
      const stream = await Stream.findOne({
        where: { id: req.params.id, tenant_id: req.user.tenant_id },
      });
      if (!stream) return res.status(404).json({ error: 'Stream not found' });

      const teacher = await User.findOne({
        where: { id: teacher_id, tenant_id: req.user.tenant_id, role: 'teacher' },
      });
      if (!teacher) return res.status(404).json({ error: 'Teacher not found' });

      const [ts, created] = await TeacherStream.findOrCreate({
        where: { teacher_id, stream_id: stream.id },
        defaults: { tenant_id: req.user.tenant_id, is_active: true },
      });

      if (!created) await ts.update({ is_active: true });

      res.status(201).json({ message: 'Teacher assigned to stream' });
    } catch (err) { next(err); }
  }
);

// ── Remove teacher from stream ────────────────────────────────
router.delete('/:id/teachers/:teacherId', authenticate, requireAdmin, async (req, res, next) => {
  try {
    await TeacherStream.update(
      { is_active: false },
      { where: { stream_id: req.params.id, teacher_id: req.params.teacherId } }
    );
    res.json({ message: 'Teacher removed from stream' });
  } catch (err) { next(err); }
});

module.exports = router;
