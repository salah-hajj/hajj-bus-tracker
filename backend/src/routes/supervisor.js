const express = require('express');
const { pool } = require('../db/pool');
const { authMiddleware, requireSupervisor } = require('../middleware/auth');
const { addClient } = require('../services/sse');
const { reset } = require('../db/reset');

const router = express.Router();
router.use(authMiddleware);

// ── SSE Stream للمشرف ─────────────────────────────────────────
router.get('/stream', (req, res) => {
  addClient(res);
});

// ── KPIs + حالة جميع الحافلات ────────────────────────────────
router.get('/live', async (req, res) => {
  try {
    const { rows: buses } = await pool.query(`
      SELECT
        b.id, b.bus_number, b.driver_name, b.group_leader,
        u.name AS coordinator_name,
        t.id   AS trip_id,
        t.status,
        t.started_at, t.arrived_at, t.wait_started_at, t.last_event_at,
        t.lat, t.lng,
        lc.name AS current_location,
        ROUND(EXTRACT(EPOCH FROM (NOW() - t.started_at))/60)  AS elapsed_min,
        ROUND(EXTRACT(EPOCH FROM (NOW() - t.last_event_at))/60) AS silent_min,
        ROUND(EXTRACT(EPOCH FROM (NOW() - t.wait_started_at))/60) AS wait_min,
        r.expected_minutes, r.tolerance_pct,
        lf.name AS from_location, lt.name AS to_location
      FROM buses b
      LEFT JOIN users u ON u.id = b.coordinator_id
      LEFT JOIN trips t ON t.bus_id = b.id
                        AND t.status NOT IN ('arrived')
                        AND t.id = (
                          SELECT id FROM trips t2
                          WHERE t2.bus_id = b.id
                          ORDER BY created_at DESC LIMIT 1
                        )
      LEFT JOIN locations lc ON lc.id = t.current_location_id
      LEFT JOIN routes    r  ON r.id  = t.route_id
      LEFT JOIN locations lf ON lf.id = r.from_location_id
      LEFT JOIN locations lt ON lt.id = r.to_location_id
      WHERE b.is_active = true
      ORDER BY
        CASE t.status
          WHEN 'delayed'    THEN 0
          WHEN 'waiting'    THEN 1
          WHEN 'in_transit' THEN 2
          ELSE 3
        END,
        t.last_event_at ASC NULLS LAST
    `);

    // KPIs
    const kpis = {
      total:    buses.length,
      delayed:  buses.filter(b => b.status === 'delayed').length,
      waiting:  buses.filter(b => b.status === 'waiting').length,
      transit:  buses.filter(b => b.status === 'in_transit').length,
      arrived:  buses.filter(b => b.status === 'arrived').length,
      idle:     buses.filter(b => !b.status || b.status === 'idle').length,
      alertCount: 0, // يُحدّث أدناه
    };

    const { rows: alertRows } = await pool.query(
      `SELECT COUNT(*) AS cnt FROM alerts WHERE resolved = false`
    );
    kpis.alertCount = parseInt(alertRows[0].cnt);

    res.json({ kpis, buses });
  } catch (err) {
    console.error('[Live] خطأ:', err.message);
    res.status(500).json({ error: 'خطأ في الخادم' });
  }
});

// ── تفاصيل حافلة محددة ───────────────────────────────────────
router.get('/bus/:busId', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT
        e.type, e.recorded_at, e.lat, e.lng, e.synced,
        l.name AS location_name
      FROM events e
      LEFT JOIN locations l ON l.id = e.location_id
      WHERE e.bus_id = $1
      ORDER BY e.recorded_at DESC
      LIMIT 50
    `, [req.params.busId]);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'خطأ في الخادم' });
  }
});

// ── التنبيهات ─────────────────────────────────────────────────
router.get('/alerts', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT a.*, b.bus_number
      FROM alerts a
      JOIN buses b ON b.id = a.bus_id
      WHERE a.resolved = false
      ORDER BY
        CASE a.severity WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
        a.created_at DESC
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'خطأ في الخادم' });
  }
});

router.patch('/alerts/:id/resolve', requireSupervisor, async (req, res) => {
  await pool.query(
    `UPDATE alerts SET resolved = true, resolved_at = NOW() WHERE id = $1`,
    [req.params.id]
  );
  res.json({ success: true });
});

// ── Reset النظام (مشرف فقط) ──────────────────────────────────
router.post('/reset', requireSupervisor, async (req, res) => {
  try {
    await reset(true); // confirmed=true، بدون prompt
    res.json({ success: true, message: 'تم إعادة ضبط بيانات الرحلات' });
  } catch (err) {
    res.status(500).json({ error: 'خطأ أثناء إعادة الضبط' });
  }
});

module.exports = router;
