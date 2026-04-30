/**
 * db/seed.js
 * بيانات Pilot — مرنة: عدل BUS_COUNT لإنشاء أي عدد من الحافلات
 */
require('dotenv').config();
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// ─── اضبط العدد هنا ───────────────────────────────────────────
const BUS_COUNT = parseInt(process.env.SEED_BUS_COUNT || '5');
// ──────────────────────────────────────────────────────────────

const DRIVERS = [
  'سالم العتيبي','خالد المطيري','محمد الغامدي','فهد الزهراني',
  'عبدالله الشهري','أحمد السبيعي','ناصر الحربي','عمر العنزي',
  'يوسف الدوسري','راشد القرني','وليد الرشيدي','تركي الشمري',
  'فيصل النعيمي','بندر السلمي','مصطفى الجهني','صالح الحميدي',
  'زياد الحربي','ماجد العجمي','حسن الزيد','نادر البقمي',
];

const COORDINATORS = [
  'أحمد المطيري','محمد القحطاني','عبدالرحمن الزهراني','سعد الشهري',
  'فارس الغامدي','نواف الدوسري','سلطان الحربي','عيسى الشريف',
  'فهد الرويلي','مساعد المزروع','وائل المرواني','منصور البلوي',
  'طارق الجهني','بلال البقمي','عمار الشمري','ربيع العسيري',
  'ناصر الغامدي','حمود الحميدي','سامر الزيد','جابر العتيبي',
];

async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    console.log(`🌱 بدء إنشاء بيانات Pilot (${BUS_COUNT} حافلة)...`);

    // ── 1. المواقع الثلاثة ────────────────────────────────────
    const locResult = await client.query(`
      INSERT INTO locations (name, type, sort_order) VALUES
        ('جدة',                   'assembly', 1),
        ('مواقف الأمير متعب',     'parking',  2),
        ('منى',                   'camp',     3)
      ON CONFLICT DO NOTHING
      RETURNING id, name
    `);

    // احضر المواقع حتى لو موجودة مسبقاً
    const locsQ = await client.query(`SELECT id, name FROM locations ORDER BY sort_order`);
    const locs = {};
    locsQ.rows.forEach(r => { locs[r.name] = r.id; });
    console.log('  ✓ المواقع:', Object.keys(locs).join(' / '));

    // ── 2. المسارات ───────────────────────────────────────────
    await client.query(`
      INSERT INTO routes (name, from_location_id, to_location_id, hajj_day, expected_minutes, tolerance_pct)
      VALUES
        ('جدة إلى مواقف الأمير متعب',         $1, $2, 7,  60, 20),
        ('مواقف الأمير متعب إلى منى',          $2, $3, 7,  30, 20),
        ('منى إلى مواقف الأمير متعب',          $3, $2, 12, 45, 20),
        ('مواقف الأمير متعب إلى جدة',          $2, $1, 12, 60, 20)
      ON CONFLICT DO NOTHING
    `, [locs['جدة'], locs['مواقف الأمير متعب'], locs['منى']]);
    console.log('  ✓ المسارات: 4 مسارات (يوم 7 + يوم 12)');

    // ── 3. إعدادات الانتظار ──────────────────────────────────
    await client.query(`
      INSERT INTO wait_settings (location_id, hajj_day, max_wait_min, alert_enabled)
      VALUES
        ($1, 7,  NULL,  false),   -- يوم 7 مفتوح بدون تنبيه
        ($1, 12, 120,   true)     -- يوم 12 حد 120 دقيقة
      ON CONFLICT (location_id, hajj_day) DO NOTHING
    `, [locs['مواقف الأمير متعب']]);
    console.log('  ✓ إعدادات الانتظار: متعب يوم7=مفتوح / يوم12=120د');

    // ── 4. المشرف ─────────────────────────────────────────────
    const supHash = await bcrypt.hash('admin123', 10);
    await client.query(`
      INSERT INTO users (name, username, password_hash, role)
      VALUES ('مشرف النظام', 'admin', $1, 'supervisor')
      ON CONFLICT (username) DO NOTHING
    `, [supHash]);
    console.log('  ✓ المشرف: admin / admin123');

    // ── 5. المفوّجون والحافلات ─────────────────────────────────
    console.log(`  ⏳ إنشاء ${BUS_COUNT} حافلة ومفوّج...`);
    for (let i = 1; i <= BUS_COUNT; i++) {
      const padded     = String(i).padStart(2, '0');
      const username   = `pilot${padded}`;
      const password   = `pilot${padded}`;
      const coordName  = COORDINATORS[(i - 1) % COORDINATORS.length];
      const driverName = DRIVERS[(i - 1) % DRIVERS.length];
      const busNumber  = `B${padded}`;

      // مفوّج
      const hash = await bcrypt.hash(password, 10);
      const userRes = await client.query(`
        INSERT INTO users (name, username, password_hash, role)
        VALUES ($1, $2, $3, 'coordinator')
        ON CONFLICT (username) DO UPDATE SET name = EXCLUDED.name
        RETURNING id
      `, [coordName, username, hash]);
      const coordId = userRes.rows[0].id;

      // حافلة
      await client.query(`
        INSERT INTO buses (bus_number, driver_name, coordinator_id, group_leader)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (bus_number) DO UPDATE
          SET driver_name = EXCLUDED.driver_name,
              coordinator_id = EXCLUDED.coordinator_id
      `, [busNumber, driverName, coordId, `قائد المجموعة ${padded}`]);
    }
    console.log(`  ✓ ${BUS_COUNT} حافلة + ${BUS_COUNT} مفوّج`);
    console.log(`     أسماء الدخول: pilot01…pilot${String(BUS_COUNT).padStart(2,'0')}`);

    await client.query('COMMIT');
    console.log('\n✅ اكتمل الـ Seed بنجاح!\n');
    printSummary(BUS_COUNT);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ خطأ في Seed:', err.message);
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

function printSummary(count) {
  console.log('═══════════════════════════════════════');
  console.log('  حسابات الدخول:');
  console.log('  المشرف   → admin / admin123');
  for (let i = 1; i <= Math.min(count, 5); i++) {
    const p = String(i).padStart(2,'0');
    console.log(`  حافلة ${p}  → pilot${p} / pilot${p}`);
  }
  if (count > 5) console.log(`  ... و ${count - 5} حافلة إضافية`);
  console.log('═══════════════════════════════════════');
}

seed();
