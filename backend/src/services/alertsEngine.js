/**
 * alertsEngine.js
 * يعمل كل دقيقة ويفحص 3 أنواع من التنبيهات:
 *   1. تأخير في المسار (+tolerance_pct %)
 *   2. انتظار طويل في موقف
 *   3. حافلة صامتة (لا تحديث > 20 دقيقة)
 */
const { pool } = require('../db/pool');
const { broadcast, Events } = require('./sse');

const SILENT_THRESHOLD_MIN = 20;

async function runAlertChecks() {
  try {
    await checkDelays();
    await checkLongWaits();
    await checkSilentBuses();
  } catch (err) {
    console.error('[Alerts] خطأ:', err.message);
  }
}

// ── 1. تأخير المسار ───────────────────────────────────────────
async function checkDelays() {
  const { rows } = await pool.query(`
    SELECT
      t.id AS trip_id, t.bus_id, t.started_at, t.route_id,
      r.expected_minutes, r.tolerance_pct,
      b.bus_number,
      EXTRACT(EPOCH FROM (NOW() - t.started_at))/60 AS elapsed_min
    FROM trips t
    JOIN routes  r ON r.id = t.route_id
    JOIN buses   b ON b.id = t.bus_id
    WHERE t.status = 'in_transit'
      AND t.route_id IS NOT NULL
  `);

  for (const trip of rows) {
    const limit = trip.expected_minutes * (1 + trip.tolerance_pct / 100);
    if (trip.elapsed_min <= limit) continue;

    // تحديث الحالة إلى delayed
    await pool.query(
      `UPDATE trips SET status = 'delayed', updated_at = NOW() WHERE id = $1`,
      [trip.trip_id]
    );

    const overMin = Math.round(trip.elapsed_min - limit);
    await createAlert({
      busId:    trip.bus_id,
      tripId:   trip.trip_id,
      type:     'delay',
      message:  `حافلة ${trip.bus_number} متأخرة ${overMin} دقيقة عن المسار`,
      severity: overMin > 30 ? 'high' : 'medium',
    });

    broadcast(Events.BUS_UPDATE, {
      busId:  trip.bus_id,
      status: 'delayed',
      elapsedMin: Math.round(trip.elapsed_min),
    });
  }
}

// ── 2. انتظار طويل ────────────────────────────────────────────
async function checkLongWaits() {
  const { rows } = await pool.query(`
    SELECT
      t.id AS trip_id, t.bus_id, t.wait_started_at, t.hajj_day,
      t.current_location_id,
      b.bus_number,
      ws.max_wait_min,
      EXTRACT(EPOCH FROM (NOW() - t.wait_started_at))/60 AS wait_min
    FROM trips t
    JOIN buses         b  ON b.id  = t.bus_id
    JOIN wait_settings ws ON ws.location_id = t.current_location_id
                          AND ws.hajj_day   = t.hajj_day
    WHERE t.status = 'waiting'
      AND ws.alert_enabled = true
      AND ws.max_wait_min IS NOT NULL
      AND t.wait_started_at IS NOT NULL
  `);

  for (const trip of rows) {
    if (trip.wait_min <= trip.max_wait_min) continue;

    const extraMin = Math.round(trip.wait_min - trip.max_wait_min);
    await createAlert({
      busId:    trip.bus_id,
      tripId:   trip.trip_id,
      type:     'long_wait',
      message:  `حافلة ${trip.bus_number} تنتظر ${Math.round(trip.wait_min)} دقيقة (الحد: ${trip.max_wait_min}د)`,
      severity: extraMin > 30 ? 'high' : 'medium',
    });
  }
}

// ── 3. حافلات صامتة ───────────────────────────────────────────
async function checkSilentBuses() {
  const { rows } = await pool.query(`
    SELECT t.id AS trip_id, t.bus_id, b.bus_number,
           EXTRACT(EPOCH FROM (NOW() - t.last_event_at))/60 AS silent_min
    FROM trips t
    JOIN buses b ON b.id = t.bus_id
    WHERE t.status NOT IN ('arrived','idle')
      AND t.last_event_at < NOW() - INTERVAL '${SILENT_THRESHOLD_MIN} minutes'
  `);

  for (const trip of rows) {
    await createAlert({
      busId:    trip.bus_id,
      tripId:   trip.trip_id,
      type:     'silent',
      message:  `حافلة ${trip.bus_number} لم ترسل تحديثاً منذ ${Math.round(trip.silent_min)} دقيقة`,
      severity: trip.silent_min > 40 ? 'high' : 'medium',
    });
  }
}

// ── helper: إنشاء تنبيه (يتجنب التكرار) ─────────────────────
async function createAlert({ busId, tripId, type, message, severity = 'medium' }) {
  // تجنب تكرار نفس التنبيه خلال آخر ساعة
  const { rows } = await pool.query(`
    SELECT id FROM alerts
    WHERE bus_id = $1 AND type = $2 AND resolved = false
      AND created_at > NOW() - INTERVAL '1 hour'
    LIMIT 1
  `, [busId, type]);
  if (rows.length) return; // موجود مسبقاً

  const { rows: inserted } = await pool.query(`
    INSERT INTO alerts (bus_id, trip_id, type, message, severity)
    VALUES ($1, $2, $3, $4, $5)
    RETURNING *
  `, [busId, tripId || null, type, message, severity]);

  broadcast(Events.NEW_ALERT, inserted[0]);
}

// ── تشغيل الفحص دورياً ───────────────────────────────────────
function startAlertEngine() {
  console.log('[Alerts] ✓ محرك التنبيهات يعمل (كل 60 ثانية)');
  runAlertChecks(); // تشغيل فوري
  setInterval(runAlertChecks, 60 * 1000);
}

module.exports = { startAlertEngine, createAlert };
