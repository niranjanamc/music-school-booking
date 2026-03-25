/**
 * Database migration script.
 * Run: node scripts/migrate.js
 * For production use, prefer Sequelize CLI or proper migration tool.
 */
require('dotenv').config();
const { sequelize } = require('../src/models');

async function migrate() {
  try {
    console.log('🔄 Connecting to database...');
    await sequelize.authenticate();
    console.log('✅ Connected');

    console.log('🔄 Running migrations (sync)...');
    await sequelize.sync({ force: false, alter: true });
    console.log('✅ Database schema up to date');

    process.exit(0);
  } catch (err) {
    console.error('❌ Migration failed:', err);
    process.exit(1);
  }
}

migrate();
