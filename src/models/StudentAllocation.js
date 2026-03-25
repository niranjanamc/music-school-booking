const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// Admin allocates N classes to a student for a specific stream
const StudentAllocation = sequelize.define('StudentAllocation', {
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
  stream_id: {
    type: DataTypes.UUID,
    allowNull: false,
    references: { model: 'streams', key: 'id' },
  },
  total_classes: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
    validate: { min: 0 },
  },
  used_classes: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
    validate: { min: 0 },
  },
  expires_at: {
    type: DataTypes.DATE,
    allowNull: true, // null = never expires
  },
  notes: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  is_active: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
  },
}, {
  tableName: 'student_allocations',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  indexes: [
    { unique: true, fields: ['student_id', 'stream_id', 'tenant_id'] },
    { fields: ['tenant_id'] },
  ],
});

// Virtual: remaining classes
StudentAllocation.prototype.remainingClasses = function () {
  return this.total_classes - this.used_classes;
};

module.exports = StudentAllocation;
