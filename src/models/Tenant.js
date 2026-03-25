const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Tenant = sequelize.define('Tenant', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  name: {
    type: DataTypes.STRING(150),
    allowNull: false,
    validate: { notEmpty: true },
  },
  subdomain: {
    type: DataTypes.STRING(80),
    allowNull: false,
    unique: true,
    validate: {
      is: /^[a-z0-9-]+$/i,
      notEmpty: true,
    },
  },
  logo_url: {
    type: DataTypes.STRING(500),
    allowNull: true,
  },
  address: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  phone: {
    type: DataTypes.STRING(20),
    allowNull: true,
  },
  email: {
    type: DataTypes.STRING(200),
    allowNull: true,
  },
  settings: {
    type: DataTypes.JSONB,
    defaultValue: {
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      slot_duration_minutes: 60,
      advance_booking_days: 30,
      cancellation_hours: 2,
      theme_color: '#6366f1',
    },
  },
  is_active: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
  },
  plan: {
    type: DataTypes.ENUM('free', 'pro', 'enterprise'),
    defaultValue: 'free',
  },
}, {
  tableName: 'tenants',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
});

module.exports = Tenant;
