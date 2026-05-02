require('dotenv').config();
const { Pool } = require('pg');

const isProd = process.env.NODE_ENV === 'production';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // SSL is required by Render, Railway, Neon, Supabase
  ssl: isProd ? { rejectUnauthorized: false } : false,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

pool.on('error', err => console.error('[DB pool error]', err.message));

// Test connection on startup
pool.query('SELECT 1').then(() => {
  console.log('[DB] ✓ PostgreSQL connected');
}).catch(err => {
  console.error('[DB] ✗ Connection failed:', err.message);
});

module.exports = pool;
