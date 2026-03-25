const express = require('express');
const router = express.Router();
const { Booking, AvailabilitySlot, StudentAllocation, User, Stream, Attendance } = require('../models');
const { Op } = require('sequelize');
const { authenticate, requireAdmin, requireTeacherOrAdmin } = require('../middleware/auth');
const { body, validationResult } = require('express-validator');
const { sendBookingConfirmationEmail } = require('../services/email');

// ── Create booking (student books a slot) ────────────────────
router.post('/',
  authenticate,
  body('slot_id').isUUID().withMessage('Valid slot ID required'),
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

      const { slot_id } = req.body;
      const studentId = req.user.id;
      const tenantId = req.user.tenant_id;

      // Load the slot with bookings
      const slot = await AvailabilitySlot.findOne({
        where: { id: slot_id, tenant_id: tenantId, is_cancelled: false },
        include: [
          { model: Booking, as: 'bookings', where: { status: 'confirmed' }, required: false },
          { model: Stream, as: 'stream' },
          { model: User, as: 'teacher', attributes: ['id', 'name'] },
        ],
      });

      if (!slot) return res.status(404).json({ error: 'Slot not found or cancelled' });

      // Check slot is in the future
      const slotDateTime = new Date(`${slot.slot_date}T${slot.start_time}`);
      if (slotDateTime < new Date()) {
        return res.status(400).json({ error: 'Cannot book a past slot' });
      }

      // Check slot is within the 2-week advance booking window
      const todayStr = new Date().toISOString().split('T')[0];
      const twoWeeksLater = new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0];
      if (slot.slot_date > twoWeeksLater) {
        return res.status(400).json({ error: 'Bookings are only allowed within a 2-week window from today' });
      }

      // Check not already full
      const currentBookings = slot.bookings?.length || 0;
      if (currentBookings >= slot.max_students) {
        return res.status(409).json({ error: 'Slot is fully booked' });
      }

      // Check student has not already booked this slot
      const existingBooking = await Booking.findOne({
        where: { student_id: studentId, slot_id, status: { [Op.in]: ['confirmed'] } },
      });
      if (existingBooking) return res.status(409).json({ error: 'You have already booked this slot' });

      // Check 1 class per stream per day rule
      const sameDayBooking = await Booking.findOne({
        where: {
          student_id: studentId,
          tenant_id: tenantId,
          status: 'confirmed',
        },
        include: [{
          model: AvailabilitySlot,
          as: 'slot',
          where: { slot_date: slot.slot_date, stream_id: slot.stream_id },
          required: true,
        }],
      });
      if (sameDayBooking) {
        return res.status(409).json({ error: 'You already have a class in this stream on this day' });
      }

      // Check max 3 advance bookings per stream (future confirmed bookings)
      // Step 1: get all future non-cancelled slot IDs for this stream
      const futureStreamSlots = await AvailabilitySlot.findAll({
        where: {
          stream_id: slot.stream_id,
          slot_date: { [Op.gte]: todayStr },
          is_cancelled: false,
        },
        attributes: ['id'],
      });
      const futureSlotIds = futureStreamSlots.map(s => s.id);

      // Step 2: count how many of those the student has confirmed bookings for
      const advanceBookingCount = futureSlotIds.length === 0 ? 0 : await Booking.count({
        where: {
          student_id: studentId,
          tenant_id: tenantId,
          status: 'confirmed',
          slot_id: { [Op.in]: futureSlotIds },
        },
      });

      if (advanceBookingCount >= 3) {
        return res.status(409).json({ error: 'You have reached the maximum of 3 advance bookings for this stream. Attend or cancel an existing booking first.' });
      }

      // Check student allocation
      const allocation = await StudentAllocation.findOne({
        where: {
          student_id: studentId,
          stream_id: slot.stream_id,
          tenant_id: tenantId,
          is_active: true,
        },
      });

      if (!allocation) {
        return res.status(403).json({ error: 'No classes allocated for this stream. Please contact admin.' });
      }

      const remaining = allocation.total_classes - allocation.used_classes;
      if (remaining <= 0) {
        return res.status(403).json({ error: 'No remaining classes in this stream. Please purchase more.' });
      }

      if (allocation.expires_at && new Date(allocation.expires_at) < new Date()) {
        return res.status(403).json({ error: 'Your class allocation has expired. Please contact admin.' });
      }

      // Create booking
      const booking = await Booking.create({
        tenant_id: tenantId,
        student_id: studentId,
        slot_id,
        allocation_id: allocation.id,
        status: 'confirmed',
        booked_at: new Date(),
      });

      // Increment used classes
      await allocation.increment('used_classes');

      // Send confirmation email
      if (req.user.email) {
        await sendBookingConfirmationEmail(req.user.email, req.user.name, {
          streamName: slot.stream?.name,
          teacherName: slot.teacher?.name,
          date: slot.slot_date,
          startTime: slot.start_time.substring(0, 5),
          endTime: slot.end_time.substring(0, 5),
        });
      }

      const fullBooking = await Booking.findByPk(booking.id, {
        include: [{
          model: AvailabilitySlot,
          as: 'slot',
          include: [
            { model: Stream, as: 'stream' },
            { model: User, as: 'teacher', attributes: ['id', 'name'] },
          ],
        }],
      });

      res.status(201).json({ booking: fullBooking });
    } catch (err) { next(err); }
  }
);

// ── List bookings ─────────────────────────────────────────────
router.get('/', authenticate, async (req, res, next) => {
  try {
    const { status, from, to, page = 1, limit = 20, student_id } = req.query;
    const tenantId = req.user.tenant_id;

    // Students see own bookings; admins/teachers can filter by student
    const studentFilter = req.user.role === 'student'
      ? req.user.id
      : (student_id || undefined);

    const where = { tenant_id: tenantId };
    if (studentFilter) where.student_id = studentFilter;
    if (status) where.status = status;

    const slotWhere = {};
    if (from) slotWhere.slot_date = { ...(slotWhere.slot_date || {}), [Op.gte]: from };
    if (to) slotWhere.slot_date = { ...(slotWhere.slot_date || {}), [Op.lte]: to };

    const { count, rows } = await Booking.findAndCountAll({
      where,
      include: [{
        model: AvailabilitySlot,
        as: 'slot',
        where: Object.keys(slotWhere).length ? slotWhere : undefined,
        include: [
          { model: Stream, as: 'stream', attributes: ['id', 'name', 'icon', 'color'] },
          { model: User, as: 'teacher', attributes: ['id', 'name', 'avatar_url'] },
        ],
      },
      { model: User, as: 'student', attributes: ['id', 'name', 'phone', 'email'] },
      { model: Attendance, as: 'attendance', required: false },
    ],
      order: [['slot', 'slot_date', 'DESC'], ['slot', 'start_time', 'DESC']],
      limit: parseInt(limit),
      offset: (parseInt(page) - 1) * parseInt(limit),
    });

    res.json({ bookings: rows, total: count, page: parseInt(page), limit: parseInt(limit) });
  } catch (err) { next(err); }
});

// ── Cancel booking ────────────────────────────────────────────
router.post('/:id/cancel', authenticate, async (req, res, next) => {
  try {
    const booking = await Booking.findOne({
      where: {
        id: req.params.id,
        tenant_id: req.user.tenant_id,
        ...(req.user.role === 'student' ? { student_id: req.user.id } : {}),
        status: 'confirmed',
      },
      include: [{
        model: AvailabilitySlot,
        as: 'slot',
      }],
    });

    if (!booking) return res.status(404).json({ error: 'Booking not found or already cancelled' });

    // Check cancellation window (default 2 hours before class)
    const { Tenant } = require('../models');
    const tenant = await Tenant.findByPk(req.user.tenant_id);
    const cancellationHours = tenant?.settings?.cancellation_hours ?? 2;

    const slotTime = new Date(`${booking.slot.slot_date}T${booking.slot.start_time}`);
    const now = new Date();
    const hoursUntilClass = (slotTime - now) / (1000 * 60 * 60);

    // Admins and teachers can always cancel; students have a window
    if (req.user.role === 'student' && hoursUntilClass < cancellationHours) {
      return res.status(400).json({
        error: `Cancellation not allowed within ${cancellationHours} hours of class time`,
      });
    }

    await booking.update({
      status: 'cancelled',
      cancelled_at: new Date(),
      cancel_reason: req.body.cancel_reason || null,
      cancelled_by: req.user.id,
    });

    // Refund allocation
    if (booking.allocation_id) {
      await StudentAllocation.decrement('used_classes', {
        where: { id: booking.allocation_id },
      });
    }

    res.json({ message: 'Booking cancelled', booking });
  } catch (err) { next(err); }
});

// ── Mark attendance ───────────────────────────────────────────
router.post('/:id/attendance', authenticate, requireTeacherOrAdmin, async (req, res, next) => {
  try {
    const booking = await Booking.findOne({
      where: { id: req.params.id, tenant_id: req.user.tenant_id },
      include: [{ model: AvailabilitySlot, as: 'slot' }],
    });
    if (!booking) return res.status(404).json({ error: 'Booking not found' });

    const { attended, notes } = req.body;

    const [attendance, created] = await Attendance.findOrCreate({
      where: { booking_id: booking.id },
      defaults: {
        tenant_id: req.user.tenant_id,
        student_id: booking.student_id,
        slot_id: booking.slot_id,
        attended: attended ?? true,
        marked_by: req.user.id,
        notes,
      },
    });

    if (!created) {
      await attendance.update({ attended: attended ?? true, notes, marked_by: req.user.id, marked_at: new Date() });
    }

    // If attended, mark booking as completed
    if (attended) {
      await booking.update({ status: 'completed' });
    } else {
      await booking.update({ status: 'no_show' });

      // no_show: do NOT refund the class allocation (class was missed)
    }

    res.json({ attendance });
  } catch (err) { next(err); }
});

module.exports = router;
