const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Attendance = sequelize.define('Attendance', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  tenant_id: {
    type: DataTypes.UUID,
    allowNull: false,
  },
  booking_id: {
    type: DataTypes.UUID,
    allowNull: false,
    unique: true,
    references: { model: 'bookings', key: 'id' },
  },
  student_id: {
    type: DataTypes.UUID,
    allowNull: false,
  },
  slot_id: {
    type: DataTypes.UUID,
    allowNull: false,
  },
  attended: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  marked_by: {
    type: DataTypes.UUID,
    allowNull: true, // teacher or admin user id
  },
  marked_at: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW,
  },
  notes: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
}, {
  tableName: 'attendance',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  indexes: [
    { fields: ['tenant_id'] },
    { fields: ['student_id'] },
    { fields: ['slot_id'] },
  ],
});

module.exports = Attendance;
