const express = require('express');
const router = express.Router();
const { AvailabilitySlot, User, Stream, Booking, TeacherStream } = require('../models');
const { Op, fn, col, literal } = require('sequelize');
const { authenticate, requireTeacherOrAdmin, requireAdmin } = require('../middleware/auth');
const { body, query, validationResult } = require('express-validator');

// ── Get available slots (student view: date range, stream, etc.) ──
router.get('/', authenticate, async (req, res, next) => {
  try {
    const { stream_id, teacher_id, from, to } = req.query;
    const tenantId = req.user.tenant_id;

    const today = new Date().toISOString().split('T')[0];
    const endDate = to || new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0];
    const startDate = from || today;

    const where = {
      tenant_id: tenantId,
      slot_date: { [Op.between]: [startDate, endDate] },
      is_cancelled: false,
    };

    if (stream_id) where.stream_id = stream_id;
    if (teacher_id) where.teacher_id = teacher_id;

    const slots = await AvailabilitySlot.findAll({
      where,
      include: [
        {
          model: User,
          as: 'teacher',
          attributes: ['id', 'name', 'avatar_url'],
        },
        {
          model: Stream,
          as: 'stream',
          attributes: ['id', 'name', 'icon', 'color'],
        },
        {
          model: Booking,
          as: 'bookings',
          where: { status: { [Op.in]: ['confirmed'] } },
          required: false,
          attributes: ['id', 'student_id', 'status'],
        },
      ],
      order: [['slot_date', 'ASC'], ['start_time', 'ASC']],
    });

    // Annotate with booking info (for student: is this booked by me?)
    const studentId = req.user.id;
    const result = slots.map(slot => {
      const s = slot.toJSON();
      s.booked_count = s.bookings?.length || 0;
      s.is_full = s.booked_count >= s.max_students;
      s.my_booking = s.bookings?.find(b => b.student_id === studentId) || null;
      delete s.bookings; // don't expose all bookings to student
      return s;
    });

    res.json({ slots: result });
  } catch (err) { next(err); }
});

// ── Teacher publishes availability slots (auto-splits range into sub-slots) ──
router.post('/',
  authenticate, requireTeacherOrAdmin,
  body('stream_id').isUUID().withMessage('Stream ID required'),
  body('slot_date').isDate().withMessage('Valid date required (YYYY-MM-DD)'),
  body('start_time').matches(/^\d{2}:\d{2}$/).withMessage('Time format HH:MM required'),
  body('end_time').matches(/^\d{2}:\d{2}$/).withMessage('Time format HH:MM required'),
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

      const {
        stream_id, slot_date, start_time, end_time,
        max_students = 1, notes, teacher_id
      } = req.body;

      // Admins can create slots on behalf of teachers
      const effectiveTeacherId = (req.user.role !== 'teacher') && teacher_id
        ? teacher_id
        : req.user.id;

      // Validate: teacher must be assigned to this stream
      if (req.user.role === 'teacher') {
        const assigned = await TeacherStream.findOne({
          where: { teacher_id: req.user.id, stream_id, is_active: true },
        });
        if (!assigned) return res.status(403).json({ error: 'Not assigned to this stream' });
      }

      // Validate date is not in the past
      if (slot_date < new Date().toISOString().split('T')[0]) {
        return res.status(400).json({ error: 'Cannot create slots in the past' });
      }

      // Get tenant slot duration (default 60 min)
      const { Tenant } = require('../models');
      const tenant = await Tenant.findByPk(req.user.tenant_id);
      const slotDurationMinutes = tenant?.settings?.slot_duration_minutes ?? 60;

      // Split the given time range into sub-slots of slotDurationMinutes each
      const toMinutes = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
      const toHHMM = mins => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

      const rangeStart = toMinutes(start_time);
      const rangeEnd   = toMinutes(end_time);

      if (rangeEnd <= rangeStart) {
        return res.status(400).json({ error: 'End time must be after start time' });
      }

      // Build sub-slot boundaries
      const subSlotTimes = [];
      for (let t = rangeStart; t + slotDurationMinutes <= rangeEnd; t += slotDurationMinutes) {
        subSlotTimes.push({ start: toHHMM(t), end: toHHMM(t + slotDurationMinutes) });
      }

      if (!subSlotTimes.length) {
        return res.status(400).json({ error: `Time range is shorter than slot duration (${slotDurationMinutes} min)` });
      }

      // Create each sub-slot, checking for overlaps
      const createdSlots = [];
      const failedSlots = [];

      for (const times of subSlotTimes) {
        // Check for overlapping slots for this teacher on this date
        const overlap = await AvailabilitySlot.findOne({
          where: {
            teacher_id: effectiveTeacherId,
            slot_date,
            is_cancelled: false,
            [Op.or]: [{
              start_time: { [Op.lt]: `${times.end}:00` },
              end_time:   { [Op.gt]: `${times.start}:00` },
            }],
          },
        });

        if (overlap) {
          failedSlots.push({ start_time: times.start, end_time: times.end, reason: 'Overlapping slot exists' });
          continue;
        }

        try {
          const slot = await AvailabilitySlot.create({
            tenant_id: req.user.tenant_id,
            teacher_id: effectiveTeacherId,
            stream_id,
            slot_date,
            start_time: `${times.start}:00`,
            end_time:   `${times.end}:00`,
            max_students: parseInt(max_students),
            notes,
          });
          createdSlots.push(slot.id);
        } catch (e) {
          failedSlots.push({ start_time: times.start, end_time: times.end, reason: e.message });
        }
      }

      // Fetch full details for created slots
      const fullSlots = await AvailabilitySlot.findAll({
        where: { id: createdSlots },
        include: [
          { model: User,   as: 'teacher', attributes: ['id', 'name'] },
          { model: Stream, as: 'stream',  attributes: ['id', 'name', 'icon', 'color'] },
        ],
        order: [['start_time', 'ASC']],
      });

      res.status(201).json({
        slots: fullSlots,
        created: fullSlots.length,
        failed: failedSlots,
        slot_duration_minutes: slotDurationMinutes,
      });
    } catch (err) { next(err); }
  }
);

// ── Bulk create slots — each entry treated as an availability range, auto-split ──
router.post('/bulk', authenticate, requireTeacherOrAdmin,
  body('slots').isArray({ min: 1 }).withMessage('slots array required'),
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

      const { slots } = req.body;
      const created = [];
      const failed  = [];

      // Get tenant slot duration once (default 60 min)
      const { Tenant } = require('../models');
      const tenant = await Tenant.findByPk(req.user.tenant_id);
      const slotDurationMinutes = tenant?.settings?.slot_duration_minutes ?? 60;

      const toMinutes = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
      const toHHMM = mins => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

      for (const s of slots) {
        const effectiveTeacherId = req.user.role === 'teacher' ? req.user.id : (s.teacher_id || req.user.id);
        const rawStart = s.start_time.length === 5 ? s.start_time : s.start_time.slice(0, 5);
        const rawEnd   = s.end_time.length   === 5 ? s.end_time   : s.end_time.slice(0, 5);

        const rangeStart = toMinutes(rawStart);
        const rangeEnd   = toMinutes(rawEnd);

        // Split range into sub-slots
        const subSlotTimes = [];
        for (let t = rangeStart; t + slotDurationMinutes <= rangeEnd; t += slotDurationMinutes) {
          subSlotTimes.push({ start: toHHMM(t), end: toHHMM(t + slotDurationMinutes) });
        }

        // If range is exactly 1 duration or no split needed, create as-is
        if (!subSlotTimes.length) {
          subSlotTimes.push({ start: rawStart, end: rawEnd });
        }

        for (const times of subSlotTimes) {
          // Overlap check
          const overlap = await AvailabilitySlot.findOne({
            where: {
              teacher_id: effectiveTeacherId,
              slot_date: s.slot_date,
              is_cancelled: false,
              [Op.or]: [{
                start_time: { [Op.lt]: `${times.end}:00` },
                end_time:   { [Op.gt]: `${times.start}:00` },
              }],
            },
          });

          if (overlap) {
            failed.push({ slot: s, start_time: times.start, end_time: times.end, reason: 'Overlapping slot exists' });
            continue;
          }

          try {
            const slot = await AvailabilitySlot.create({
              tenant_id: req.user.tenant_id,
              teacher_id: effectiveTeacherId,
              stream_id: s.stream_id,
              slot_date: s.slot_date,
              start_time: `${times.start}:00`,
              end_time:   `${times.end}:00`,
              max_students: s.max_students || 1,
              notes: s.notes || null,
            });
            created.push(slot.id);
          } catch (e) {
            failed.push({ slot: s, start_time: times.start, end_time: times.end, reason: e.message });
          }
        }
      }

      res.status(201).json({ created: created.length, failed });
    } catch (err) { next(err); }
  }
);

// ── Get slot detail ───────────────────────────────────────────
router.get('/:id', authenticate, async (req, res, next) => {
  try {
    const slot = await AvailabilitySlot.findOne({
      where: { id: req.params.id, tenant_id: req.user.tenant_id },
      include: [
        { model: User, as: 'teacher', attributes: ['id', 'name', 'avatar_url'] },
        { model: Stream, as: 'stream' },
        {
          model: Booking,
          as: 'bookings',
          where: { status: 'confirmed' },
          required: false,
          include: [{ model: User, as: 'student', attributes: ['id', 'name', 'phone'] }],
        },
      ],
    });
    if (!slot) return res.status(404).json({ error: 'Slot not found' });
    res.json({ slot });
  } catch (err) { next(err); }
});

// ── Cancel slot (teacher or admin) ───────────────────────────
router.post('/:id/cancel', authenticate, requireTeacherOrAdmin, async (req, res, next) => {
  try {
    const slot = await AvailabilitySlot.findOne({
      where: {
        id: req.params.id,
        tenant_id: req.user.tenant_id,
        ...(req.user.role === 'teacher' ? { teacher_id: req.user.id } : {}),
      },
      include: [{ model: Booking, as: 'bookings', where: { status: 'confirmed' }, required: false }],
    });
    if (!slot) return res.status(404).json({ error: 'Slot not found' });

    const { cancel_reason } = req.body;
    await slot.update({ is_cancelled: true, cancel_reason });

    // Cancel all confirmed bookings for this slot and refund class count
    if (slot.bookings?.length > 0) {
      for (const booking of slot.bookings) {
        await booking.update({ status: 'cancelled', cancelled_at: new Date(), cancel_reason: 'Slot cancelled by teacher' });

        // Refund allocation
        if (booking.allocation_id) {
          const { StudentAllocation } = require('../models');
          await StudentAllocation.decrement('used_classes', {
            where: { id: booking.allocation_id },
          });
        }
      }
    }

    res.json({ message: 'Slot cancelled and bookings refunded' });
  } catch (err) { next(err); }
});

// ── Delete slot (only if no bookings) ────────────────────────
router.delete('/:id', authenticate, requireTeacherOrAdmin, async (req, res, next) => {
  try {
    const slot = await AvailabilitySlot.findOne({
      where: {
        id: req.params.id,
        tenant_id: req.user.tenant_id,
        ...(req.user.role === 'teacher' ? { teacher_id: req.user.id } : {}),
      },
    });
    if (!slot) return res.status(404).json({ error: 'Slot not found' });

    const bookingCount = await Booking.count({
      where: { slot_id: slot.id, status: 'confirmed' },
    });
    if (bookingCount > 0) {
      return res.status(409).json({ error: 'Cannot delete slot with active bookings. Cancel it instead.' });
    }

    await slot.destroy();
    res.json({ message: 'Slot deleted' });
  } catch (err) { next(err); }
});

module.exports = router;
