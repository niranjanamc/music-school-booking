const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const OtpToken = sequelize.define('OtpToken', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  // identifier can be email or phone
  identifier: {
    type: DataTypes.STRING(200),
    allowNull: false,
  },
  token: {
    type: DataTypes.STRING(10),
    allowNull: false,
  },
  type: {
    type: DataTypes.ENUM('login', 'password_reset', 'phone_verify'),
    allowNull: false,
    defaultValue: 'login',
  },
  expires_at: {
    type: DataTypes.DATE,
    allowNull: false,
  },
  used: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  },
  attempts: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
  },
}, {
  tableName: 'otp_tokens',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  indexes: [
    { fields: ['identifier', 'type'] },
  ],
});

module.exports = OtpToken;
