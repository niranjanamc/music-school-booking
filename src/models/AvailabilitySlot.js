const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// Teacher publishes available time slots for a stream
const AvailabilitySlot = sequelize.define('AvailabilitySlot', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  tenant_id: {
    type: DataTypes.UUID,
    allowNull: false,
    references: { model: 'tenants', key: 'id' },
  },
  teacher_id: {
    type: DataTypes.UUID,
    allowNull: false,
    references: { model: 'users', key: 'id' },
  },
  stream_id: {
    type: DataTypes.UUID,
    allowNull: false,
    references: { model: 'streams', key: 'id' },
  },
  slot_date: {
    type: DataTypes.DATEONLY, // e.g., 2025-04-15
    allowNull: false,
  },
  start_time: {
    type: DataTypes.TIME, // e.g., 09:00:00
    allowNull: false,
  },
  end_time: {
    type: DataTypes.TIME, // e.g., 10:00:00
    allowNull: false,
  },
  max_students: {
    type: DataTypes.INTEGER,
    defaultValue: 1, // 1-on-1 by default; can be >1 for group classes
    validate: { min: 1, max: 30 },
  },
  is_cancelled: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  },
  cancel_reason: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  notes: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  // Virtual: computed booked count — populated via query
  booked_count: {
    type: DataTypes.VIRTUAL,
    defaultValue: 0,
  },
}, {
  tableName: 'availability_slots',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  indexes: [
    { fields: ['tenant_id', 'slot_date'] },
    { fields: ['teacher_id', 'slot_date'] },
    { fields: ['stream_id', 'slot_date'] },
  ],
});

module.exports = AvailabilitySlot;
