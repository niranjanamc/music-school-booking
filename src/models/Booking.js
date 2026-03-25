const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Booking = sequelize.define('Booking', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  tenant_id: {
    type: DataTypes.UUID,
    allowNull: false,
  },
  student_id: {
    type: DataTypes.UUID,
    allowNull: false,
    references: { model: 'users', key: 'id' },
  },
  slot_id: {
    type: DataTypes.UUID,
    allowNull: false,
    references: { model: 'availability_slots', key: 'id' },
  },
  allocation_id: {
    type: DataTypes.UUID,
    allowNull: true, // linked to StudentAllocation
    references: { model: 'student_allocations', key: 'id' },
  },
  status: {
    type: DataTypes.ENUM('confirmed', 'cancelled', 'completed', 'no_show'),
    defaultValue: 'confirmed',
    allowNull: false,
  },
  booked_at: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW,
  },
  cancelled_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  cancel_reason: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  cancelled_by: {
    type: DataTypes.UUID,
    allowNull: true, // user id who cancelled
  },
  notes: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
}, {
  tableName: 'bookings',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  indexes: [
    { fields: ['student_id', 'slot_id'] },
    { fields: ['tenant_id', 'status'] },
    { fields: ['slot_id'] },
  ],
});

module.exports = Booking;
