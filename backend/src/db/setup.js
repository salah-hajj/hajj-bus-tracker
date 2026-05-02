require('dotenv').config();
const { Pool } = require('pg');
const bcrypt   = require('bcryptjs');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
});

async function setup() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id            SERIAL PRIMARY KEY,
        name          VARCHAR(100) NOT NULL,
        username      VARCHAR(50)  UNIQUE NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        role          VARCHAR(20)  NOT NULL CHECK (role IN ('supervisor','coordinator')),
        is_active     BOOLEAN DEFAULT true,
        created_at    TIMESTAMPTZ DEFAULT NOW()
      )`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS buses (
        id          SERIAL PRIMARY KEY,
        bus_number  VARCHAR(30) UNIQUE NOT NULL,
        is_active   BOOLEAN DEFAULT true,
        created_at  TIMESTAMPTZ DEFAULT NOW()
      )`);

    // One coordinator ↔ one bus
    await client.query(`
      CREATE TABLE IF NOT EXISTS coordinator_bus (
        user_id     INTEGER UNIQUE REFERENCES users(id)  ON DELETE CASCADE,
        bus_id      INTEGER UNIQUE REFERENCES buses(id)  ON DELETE CASCADE
      )`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS events (
        id            SERIAL PRIMARY KEY,
        user_id       INTEGER REFERENCES users(id),
        bus_id        INTEGER REFERENCES buses(id),
        event_type    VARCHAR(20) NOT NULL CHECK (event_type IN ('depart','waiting','arrive')),
        recorded_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`);

    await client.query(`CREATE INDEX IF NOT EXISTS idx_ev_bus ON events(bus_id)`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_ev_time ON events(recorded_at DESC)`);

    // Default supervisor
    const hash = await bcrypt.hash('admin123', 10);
    await client.query(`
      INSERT INTO users (name,username,password_hash,role)
      VALUES ('System Admin','admin',$1,'supervisor')
      ON CONFLICT (username) DO NOTHING`, [hash]);

    await client.query('COMMIT');
    console.log('✅ Database ready.\n   Login: admin / admin123');
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('❌', e.message);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

setup();
