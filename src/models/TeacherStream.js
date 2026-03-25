const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

// Maps a teacher to one or more streams in a tenant
const TeacherStream = sequelize.define('TeacherStream', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  tenant_id: {
    type: DataTypes.UUID,
    allowNull: false,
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
  is_active: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
  },
}, {
  tableName: 'teacher_streams',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  indexes: [
    { unique: true, fields: ['teacher_id', 'stream_id'] },
    { fields: ['tenant_id'] },
  ],
});

module.exports = TeacherStream;
