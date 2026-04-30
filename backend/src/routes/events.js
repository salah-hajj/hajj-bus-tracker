const express = require('express');
const { pool, setBusStatus } = require('../db/pool');
const { authMiddleware } = require('../middleware/auth');
const { broadcast, Events } = require('../services/sse');

const router = express.Router();
router.use(authMiddleware);

/**
 * POST /api/events
 * المفوّج يسجّل حدث: depart | arrive | waiting | gps_update
 *
 * body: { type, locationId?, lat?, lng?, note?, recordedAt? }
 */
router.post('/', async (req, res) => {
  const { type, locationId, lat, lng, note, recordedAt } = req.body;
  const { busId, busNumber } = req.user;

  if (!busId) return res.status(403).json({ error: 'هذا الحساب غير مرتبط بحافلة' });
  if (!['depart','arrive','waiting','gps_update'].includes(type)) {
    return res.status(400).json({ error: 'نوع الحدث غير صالح' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // ── 1. أنشئ أو استرجع الرحلة النشطة ─────────────────────
    let { rows: tripRows } = await client.query(`
      SELECT * FROM trips
      WHERE bus_id = $1 AND status NOT IN ('arrived')
      ORDER BY created_at DESC LIMIT 1
    `, [busId]);

    let trip = tripRows[0];

    if (!trip) {
      // رحلة جديدة
      const { rows } = await client.query(`
        INSERT INTO trips (bus_id, status, current_location_id, last_event_at)
        VALUES ($1, 'idle', $2, NOW())
        RETURNING *
      `, [busId, locationId || null]);
      trip = rows[0];
    }

    // ── 2. حدّث حالة الرحلة ──────────────────────────────────
    let newStatus = trip.status;
    const updates = { last_event_at: new Date(), updated_at: new Date() };

    if (type === 'depart') {
      newStatus = 'in_transit';
      updates.started_at = recordedAt ? new Date(recordedAt) : new Date();
      updates.wait_started_at = null;
      if (locationId) updates.current_location_id = locationId;
    } else if (type === 'arrive') {
      newStatus = 'arrived';
      updates.arrived_at = recordedAt ? new Date(recordedAt) : new Date();
      if (locationId) updates.current_location_id = locationId;
    } else if (type === 'waiting') {
      newStatus = 'waiting';
      updates.wait_started_at = recordedAt ? new Date(recordedAt) : new Date();
      if (locationId) updates.current_location_id = locationId;
    }

    if (lat) updates.lat = lat;
    if (lng) updates.lng = lng;
    updates.status = newStatus;

    // بناء جملة UPDATE ديناميكياً
    const setClauses = Object.keys(updates)
      .map((k, i) => `${k} = $${i + 2}`)
      .join(', ');
    await client.query(
      `UPDATE trips SET ${setClauses} WHERE id = $1`,
      [trip.id, ...Object.values(updates)]
    );

    // ── 3. سجّل الحدث ────────────────────────────────────────
    await client.query(`
      INSERT INTO events (bus_id, trip_id, type, location_id, lat, lng, note, recorded_at, synced)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)
    `, [
      busId, trip.id, type,
      locationId || null,
      lat || null, lng || null,
      note || null,
      recordedAt ? new Date(recordedAt) : new Date()
    ]);

    await client.query('COMMIT');

    // ── 4. حدّث Redis ─────────────────────────────────────────
    const busState = { busId, busNumber, status: newStatus, updatedAt: new Date() };
    if (locationId) busState.locationId = locationId;
    if (lat) busState.lat = lat;
    if (lng) busState.lng = lng;
    await setBusStatus(busId, busState);

    // ── 5. ابث للمشرف ─────────────────────────────────────────
    broadcast(Events.BUS_UPDATE, { busId, busNumber, status: newStatus,
      locationId, lat, lng, updatedAt: new Date() });

    res.json({ success: true, tripId: trip.id, status: newStatus });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[Events] خطأ:', err.message);
    res.status(500).json({ error: 'خطأ في الخادم' });
  } finally {
    client.release();
  }
});

/**
 * POST /api/events/batch
 * مزامنة أحداث الأوفلاين — مصفوفة من الأحداث مرتبة زمنياً
 */
router.post('/batch', async (req, res) => {
  const { events: offlineEvents } = req.body;
  if (!Array.isArray(offlineEvents) || !offlineEvents.length) {
    return res.status(400).json({ error: 'لا توجد أحداث للمزامنة' });
  }

  const sorted = [...offlineEvents].sort(
    (a, b) => new Date(a.recordedAt) - new Date(b.recordedAt)
  );

  const results = [];
  for (const ev of sorted) {
    // أعد استخدام نفس منطق الحدث الفردي
    req.body = { ...ev, recordedAt: ev.recordedAt };
    // معالجة مبسطة: تسجيل فقط دون broadcast لتجنب الفيضان
    const { busId } = req.user;
    try {
      await pool.query(`
        INSERT INTO events (bus_id, type, location_id, lat, lng, note, recorded_at, synced)
        VALUES ($1, $2, $3, $4, $5, $6, $7, true)
        ON CONFLICT DO NOTHING
      `, [busId, ev.type, ev.locationId || null,
          ev.lat || null, ev.lng || null, ev.note || null,
          new Date(ev.recordedAt)]);
      results.push({ recordedAt: ev.recordedAt, ok: true });
    } catch {
      results.push({ recordedAt: ev.recordedAt, ok: false });
    }
  }

  broadcast(Events.BUS_UPDATE, { busId: req.user.busId, synced: true });
  res.json({ synced: results.filter(r => r.ok).length, results });
});

module.exports = router;
