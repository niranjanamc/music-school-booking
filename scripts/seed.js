/**
 * Seed script — creates a demo super admin and a sample school.
 * Run: node scripts/seed.js
 * WARNING: Only run on fresh databases.
 */
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { sequelize, Tenant, User, Stream, TeacherStream, StudentAllocation } = require('../src/models');

async function seed() {
  try {
    await sequelize.authenticate();
    await sequelize.sync({ alter: true });
    console.log('✅ Database ready\n');

    // ── Super Admin ───────────────────────────────────────────
    const [superAdmin] = await User.findOrCreate({
      where: { email: 'superadmin@musicschool.app' },
      defaults: {
        name: 'Super Admin',
        email: 'superadmin@musicschool.app',
        role: 'super_admin',
        password_hash: await bcrypt.hash('Admin@1234', 12),
        is_first_login: false,
        is_active: true,
        tenant_id: null,
      },
    });
    console.log('✅ Super admin:', superAdmin.email);

    // ── Demo School ───────────────────────────────────────────
    const [tenant] = await Tenant.findOrCreate({
      where: { subdomain: 'demo-school' },
      defaults: {
        name: 'Harmony Music Academy',
        subdomain: 'demo-school',
        address: '123 Music Lane, Chennai, India',
        phone: '+91 98765 43210',
        email: 'hello@harmonymusic.in',
        settings: {
          timezone: 'Asia/Kolkata',
          currency: 'INR',
          slot_duration_minutes: 60,
          advance_booking_days: 30,
          cancellation_hours: 2,
          theme_color: '#6366f1',
        },
      },
    });
    console.log('✅ Tenant:', tenant.name);

    // ── School Admin ──────────────────────────────────────────
    const [admin] = await User.findOrCreate({
      where: { email: 'admin@harmonymusic.in' },
      defaults: {
        tenant_id: tenant.id,
        name: 'School Admin',
        email: 'admin@harmonymusic.in',
        phone: '+919876543210',
        role: 'school_admin',
        password_hash: await bcrypt.hash('Admin@1234', 12),
        is_first_login: false,
        is_active: true,
      },
    });
    console.log('✅ School admin:', admin.email);

    // ── Streams ───────────────────────────────────────────────
    const streamDefs = [
      { name: 'Guitar', icon: '🎸', color: '#f59e0b', sort_order: 1 },
      { name: 'Drums', icon: '🥁', color: '#ef4444', sort_order: 2 },
      { name: 'Violin', icon: '🎻', color: '#8b5cf6', sort_order: 3 },
      { name: 'Keyboard', icon: '🎹', color: '#06b6d4', sort_order: 4 },
      { name: 'Vocals', icon: '🎤', color: '#ec4899', sort_order: 5 },
      { name: 'Flute', icon: '🎵', color: '#10b981', sort_order: 6 },
    ];

    const streams = {};
    for (const s of streamDefs) {
      const [stream] = await Stream.findOrCreate({
        where: { tenant_id: tenant.id, name: s.name },
        defaults: { ...s, tenant_id: tenant.id },
      });
      streams[s.name] = stream;
    }
    console.log('✅ Streams created:', Object.keys(streams).join(', '));

    // ── Teachers ──────────────────────────────────────────────
    const teacherData = [
      { name: 'Ravi Shankar', email: 'ravi@harmonymusic.in', phone: '+919876543211', streams: ['Guitar', 'Violin'] },
      { name: 'Priya Drums', email: 'priya@harmonymusic.in', phone: '+919876543212', streams: ['Drums'] },
      { name: 'Arun Keys', email: 'arun@harmonymusic.in', phone: '+919876543213', streams: ['Keyboard', 'Flute'] },
      { name: 'Meena Vocals', email: 'meena@harmonymusic.in', phone: '+919876543214', streams: ['Vocals'] },
    ];

    for (const t of teacherData) {
      const [teacher] = await User.findOrCreate({
        where: { email: t.email },
        defaults: {
          tenant_id: tenant.id,
          name: t.name,
          email: t.email,
          phone: t.phone,
          role: 'teacher',
          password_hash: await bcrypt.hash('Teacher@1234', 12),
          is_first_login: false,
          is_active: true,
        },
      });
      for (const sName of t.streams) {
        if (streams[sName]) {
          await TeacherStream.findOrCreate({
            where: { teacher_id: teacher.id, stream_id: streams[sName].id },
            defaults: { tenant_id: tenant.id, is_active: true },
          });
        }
      }
      console.log('✅ Teacher:', teacher.name);
    }

    // ── Students ──────────────────────────────────────────────
    const studentData = [
      { name: 'Arjun Sharma', email: 'arjun@example.com', phone: '+919900001111' },
      { name: 'Divya Menon', email: 'divya@example.com', phone: '+919900002222' },
      { name: 'Karthik R', email: 'karthik@example.com', phone: '+919900003333' },
    ];

    for (const s of studentData) {
      const [student] = await User.findOrCreate({
        where: { email: s.email },
        defaults: {
          tenant_id: tenant.id,
          name: s.name,
          email: s.email,
          phone: s.phone,
          role: 'student',
          password_hash: await bcrypt.hash('Student@1234', 12),
          is_first_login: false,
          is_active: true,
        },
      });

      // Allocate 12 Guitar classes and 8 Keyboard classes to each student
      if (streams['Guitar']) {
        await StudentAllocation.findOrCreate({
          where: { student_id: student.id, stream_id: streams['Guitar'].id, tenant_id: tenant.id },
          defaults: { total_classes: 12, used_classes: 0 },
        });
      }
      if (streams['Keyboard']) {
        await StudentAllocation.findOrCreate({
          where: { student_id: student.id, stream_id: streams['Keyboard'].id, tenant_id: tenant.id },
          defaults: { total_classes: 8, used_classes: 0 },
        });
      }
      console.log('✅ Student:', student.name);
    }

    console.log('\n🎵 Seed complete!\n');
    console.log('Login credentials:');
    console.log('  Super Admin : superadmin@musicschool.app / Admin@1234');
    console.log('  School Admin: admin@harmonymusic.in / Admin@1234');
    console.log('  Teacher     : ravi@harmonymusic.in / Teacher@1234');
    console.log('  Student     : arjun@example.com / Student@1234\n');

    process.exit(0);
  } catch (err) {
    console.error('❌ Seed failed:', err);
    process.exit(1);
  }
}

seed();
