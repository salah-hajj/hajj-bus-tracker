require('dotenv').config();
const { Pool } = require('pg');
const { createClient } = require('redis');

// ── PostgreSQL ────────────────────────────────────────────────
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 15,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 3000,
});

pool.on('error', (err) => {
  console.error('[DB] خطأ في الاتصال:', err.message);
});

// ── Redis ─────────────────────────────────────────────────────
const redis = createClient({ url: process.env.REDIS_URL || 'redis://localhost:6379' });
redis.on('error', (err) => console.error('[Redis] خطأ:', err.message));

let redisReady = false;

async function connectRedis() {
  try {
    await redis.connect();
    redisReady = true;
    console.log('[Redis] ✓ متصل');
  } catch (err) {
    console.warn('[Redis] ⚠ يعمل بدون Redis:', err.message);
  }
}

// حالة الحافلة في Redis (قراءة سريعة للـ Dashboard)
async function setBusStatus(busId, data) {
  if (!redisReady) return;
  try { await redis.setEx(`bus:${busId}`, 7200, JSON.stringify(data)); } catch (_) {}
}

async function getBusStatus(busId) {
  if (!redisReady) return null;
  try {
    const raw = await redis.get(`bus:${busId}`);
    return raw ? JSON.parse(raw) : null;
  } catch (_) { return null; }
}

async function getAllBusStatuses() {
  if (!redisReady) return [];
  try {
    const keys = await redis.keys('bus:*');
    if (!keys.length) return [];
    const vals = await redis.mGet(keys);
    return vals.filter(Boolean).map(v => JSON.parse(v));
  } catch (_) { return []; }
}

module.exports = { pool, redis, connectRedis, setBusStatus, getBusStatus, getAllBusStatuses };
