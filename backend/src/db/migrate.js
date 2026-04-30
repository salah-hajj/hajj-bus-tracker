require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function migrate() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    console.log('🚀 بدء إنشاء قاعدة البيانات...');

    // ── 1. المستخدمون ──────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name         VARCHAR(100) NOT NULL,
        username     VARCHAR(50)  UNIQUE NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        role         VARCHAR(20)  NOT NULL CHECK (role IN ('supervisor','coordinator')),
        is_active    BOOLEAN DEFAULT true,
        created_at   TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // ── 2. المواقع (ID ثابت — الاسم قابل للتعديل) ──────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS locations (
        id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name       VARCHAR(100) NOT NULL,
        type       VARCHAR(20)  NOT NULL CHECK (type IN ('assembly','parking','camp')),
        is_active  BOOLEAN DEFAULT true,
        sort_order SMALLINT DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // ── 3. الحافلات ─────────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS buses (
        id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        bus_number       VARCHAR(20) UNIQUE NOT NULL,
        driver_name      VARCHAR(100),
        coordinator_id   UUID REFERENCES users(id) ON DELETE SET NULL,
        group_leader     VARCHAR(100),
        is_active        BOOLEAN DEFAULT true,
        created_at       TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // ── 4. إعدادات الانتظار ─────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS wait_settings (
        id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        location_id    UUID NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
        hajj_day       SMALLINT NOT NULL CHECK (hajj_day IN (7,12)),
        max_wait_min   INT,
        alert_enabled  BOOLEAN DEFAULT true,
        UNIQUE(location_id, hajj_day)
      )
    `);

    // ── 5. المسارات ─────────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS routes (
        id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name               VARCHAR(150),
        from_location_id   UUID NOT NULL REFERENCES locations(id),
        to_location_id     UUID NOT NULL REFERENCES locations(id),
        hajj_day           SMALLINT NOT NULL CHECK (hajj_day IN (7,12)),
        expected_minutes   INT NOT NULL DEFAULT 60,
        tolerance_pct      SMALLINT NOT NULL DEFAULT 20,
        is_active          BOOLEAN DEFAULT true
      )
    `);

    // ── 6. الرحلات ──────────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS trips (
        id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        bus_id               UUID NOT NULL REFERENCES buses(id),
        route_id             UUID REFERENCES routes(id),
        hajj_day             SMALLINT NOT NULL CHECK (hajj_day IN (7,12)),
        status               VARCHAR(20) NOT NULL DEFAULT 'idle'
                               CHECK (status IN ('idle','in_transit','waiting','arrived','delayed')),
        current_location_id  UUID REFERENCES locations(id),
        started_at           TIMESTAMPTZ,
        arrived_at           TIMESTAMPTZ,
        wait_started_at      TIMESTAMPTZ,
        last_event_at        TIMESTAMPTZ DEFAULT NOW(),
        lat                  DECIMAL(10,7),
        lng                  DECIMAL(10,7),
        created_at           TIMESTAMPTZ DEFAULT NOW(),
        updated_at           TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // ── 7. سجل الأحداث ──────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS events (
        id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        bus_id       UUID NOT NULL REFERENCES buses(id),
        trip_id      UUID REFERENCES trips(id),
        type         VARCHAR(20) NOT NULL
                       CHECK (type IN ('depart','arrive','waiting','gps_update','sync')),
        location_id  UUID REFERENCES locations(id),
        lat          DECIMAL(10,7),
        lng          DECIMAL(10,7),
        note         TEXT,
        recorded_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        synced       BOOLEAN DEFAULT true,
        created_at   TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // ── 8. التنبيهات ─────────────────────────────────────────────
    await client.query(`
      CREATE TABLE IF NOT EXISTS alerts (
        id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        bus_id       UUID NOT NULL REFERENCES buses(id),
        trip_id      UUID REFERENCES trips(id),
        type         VARCHAR(30) NOT NULL
                       CHECK (type IN ('delay','long_wait','silent','resolved')),
        message      TEXT NOT NULL,
        severity     VARCHAR(10) DEFAULT 'medium'
                       CHECK (severity IN ('low','medium','high')),
        resolved     BOOLEAN DEFAULT false,
        resolved_at  TIMESTAMPTZ,
        created_at   TIMESTAMPTZ DEFAULT NOW()
      )
    `);

    // ── 9. الفهارس للأداء ───────────────────────────────────────
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_trips_status    ON trips(status);
      CREATE INDEX IF NOT EXISTS idx_trips_hajj_day  ON trips(hajj_day);
      CREATE INDEX IF NOT EXISTS idx_trips_bus_id    ON trips(bus_id);
      CREATE INDEX IF NOT EXISTS idx_events_bus_id   ON events(bus_id);
      CREATE INDEX IF NOT EXISTS idx_events_recorded ON events(recorded_at DESC);
      CREATE INDEX IF NOT EXISTS idx_alerts_resolved ON alerts(resolved);
      CREATE INDEX IF NOT EXISTS idx_alerts_bus_id   ON alerts(bus_id);
    `);

    await client.query('COMMIT');
    console.log('✅ تم إنشاء جميع الجداول بنجاح');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ خطأ:', err.message);
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

migrate();
