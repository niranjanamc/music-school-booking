const sequelize = require('../config/database');
const Tenant = require('./Tenant');
const User = require('./User');
const Stream = require('./Stream');
const TeacherStream = require('./TeacherStream');
const AvailabilitySlot = require('./AvailabilitySlot');
const StudentAllocation = require('./StudentAllocation');
const Booking = require('./Booking');
const Attendance = require('./Attendance');
const OtpToken = require('./OtpToken');

// ── Associations ──────────────────────────────────────────────

// Tenant → Users
Tenant.hasMany(User, { foreignKey: 'tenant_id', as: 'users' });
User.belongsTo(Tenant, { foreignKey: 'tenant_id', as: 'tenant' });

// Tenant → Streams
Tenant.hasMany(Stream, { foreignKey: 'tenant_id', as: 'streams' });
Stream.belongsTo(Tenant, { foreignKey: 'tenant_id', as: 'tenant' });

// Teacher ↔ Stream (many-to-many via TeacherStream)
User.belongsToMany(Stream, {
  through: TeacherStream,
  foreignKey: 'teacher_id',
  otherKey: 'stream_id',
  as: 'teachingStreams',
});
Stream.belongsToMany(User, {
  through: TeacherStream,
  foreignKey: 'stream_id',
  otherKey: 'teacher_id',
  as: 'teachers',
});
TeacherStream.belongsTo(User, { foreignKey: 'teacher_id', as: 'teacher' });
TeacherStream.belongsTo(Stream, { foreignKey: 'stream_id', as: 'stream' });

// Teacher → AvailabilitySlots
User.hasMany(AvailabilitySlot, { foreignKey: 'teacher_id', as: 'availabilitySlots' });
AvailabilitySlot.belongsTo(User, { foreignKey: 'teacher_id', as: 'teacher' });

// Stream → AvailabilitySlots
Stream.hasMany(AvailabilitySlot, { foreignKey: 'stream_id', as: 'slots' });
AvailabilitySlot.belongsTo(Stream, { foreignKey: 'stream_id', as: 'stream' });

// Student → StudentAllocations
User.hasMany(StudentAllocation, { foreignKey: 'student_id', as: 'allocations' });
StudentAllocation.belongsTo(User, { foreignKey: 'student_id', as: 'student' });

// Stream → StudentAllocations
Stream.hasMany(StudentAllocation, { foreignKey: 'stream_id', as: 'allocations' });
StudentAllocation.belongsTo(Stream, { foreignKey: 'stream_id', as: 'stream' });

// Student → Bookings
User.hasMany(Booking, { foreignKey: 'student_id', as: 'bookings' });
Booking.belongsTo(User, { foreignKey: 'student_id', as: 'student' });

// AvailabilitySlot → Bookings
AvailabilitySlot.hasMany(Booking, { foreignKey: 'slot_id', as: 'bookings' });
Booking.belongsTo(AvailabilitySlot, { foreignKey: 'slot_id', as: 'slot' });

// Booking → Attendance
Booking.hasOne(Attendance, { foreignKey: 'booking_id', as: 'attendance' });
Attendance.belongsTo(Booking, { foreignKey: 'booking_id', as: 'booking' });

module.exports = {
  sequelize,
  Tenant,
  User,
  Stream,
  TeacherStream,
  AvailabilitySlot,
  StudentAllocation,
  Booking,
  Attendance,
  OtpToken,
};
