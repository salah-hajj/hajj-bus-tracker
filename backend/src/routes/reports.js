const express = require('express');
const { pool } = require('../db/pool');
const { authMiddleware, requireSupervisor } = require('../middleware/auth');

const router = express.Router();
router.use(authMiddleware, requireSupervisor);

// ── 1. تقرير الرحلات ─────────────────────────────────────────
router.get('/trips', async (req, res) => {
  const { hajjDay, status, page = 1, limit = 50 } = req.query;
  const offset = (parseInt(page) - 1) * parseInt(limit);
  const conds = [];
  const vals  = [];

  if (hajjDay) { conds.push(`t.hajj_day = $${vals.length+1}`); vals.push(hajjDay); }
  if (status)  { conds.push(`t.status   = $${vals.length+1}`); vals.push(status); }

  const where = conds.length ? 'WHERE ' + conds.join(' AND ') : '';

  try {
    const { rows } = await pool.query(`
      SELECT
        b.bus_number,
        u.name              AS coordinator,
        t.hajj_day,
        t.status,
        lf.name             AS from_location,
        lt.name             AS to_location,
        t.started_at,
        t.arrived_at,
        r.expected_minutes,
        ROUND(EXTRACT(EPOCH FROM (t.arrived_at - t.started_at))/60) AS actual_minutes,
        ROUND(EXTRACT(EPOCH FROM (t.arrived_at - t.started_at))/60)
          - r.expected_minutes                                        AS delay_minutes
      FROM trips t
      JOIN buses     b  ON b.id  = t.bus_id
      LEFT JOIN users u ON u.id  = b.coordinator_id
      LEFT JOIN routes    r  ON r.id  = t.route_id
      LEFT JOIN locations lf ON lf.id = r.from_location_id
      LEFT JOIN locations lt ON lt.id = r.to_location_id
      ${where}
      ORDER BY t.started_at DESC NULLS LAST
      LIMIT ${parseInt(limit)} OFFSET ${offset}
    `, vals);

    const { rows: countRows } = await pool.query(
      `SELECT COUNT(*) AS cnt FROM trips t ${where}`, vals
    );

    res.json({ data: rows, total: parseInt(countRows[0].cnt), page: parseInt(page), limit: parseInt(limit) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── 2. تقرير التأخير ─────────────────────────────────────────
router.get('/delays', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT
        b.bus_number,
        COUNT(*)                                                     AS total_trips,
        COUNT(*) FILTER (WHERE delay_minutes > 0)                   AS delayed_trips,
        ROUND(AVG(delay_minutes) FILTER (WHERE delay_minutes > 0))  AS avg_delay_min,
        MAX(delay_minutes)                                           AS max_delay_min
      FROM (
        SELECT t.bus_id,
          ROUND(EXTRACT(EPOCH FROM (t.arrived_at - t.started_at))/60)
            - r.expected_minutes AS delay_minutes
        FROM trips t
        JOIN routes r ON r.id = t.route_id
        WHERE t.status = 'arrived' AND t.arrived_at IS NOT NULL
      ) sub
      JOIN buses b ON b.id = sub.bus_id
      GROUP BY b.bus_number
      ORDER BY avg_delay_min DESC NULLS LAST
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── 3. تقرير الالتزام ────────────────────────────────────────
router.get('/compliance', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT
        COUNT(*)                                                AS total_trips,
        COUNT(*) FILTER (WHERE delay_min <= 0)                 AS on_time,
        COUNT(*) FILTER (WHERE delay_min > 0)                  AS delayed,
        ROUND(100.0 * COUNT(*) FILTER (WHERE delay_min <= 0)
              / NULLIF(COUNT(*),0), 1)                         AS compliance_pct,
        t.hajj_day
      FROM (
        SELECT
          t2.hajj_day,
          ROUND(EXTRACT(EPOCH FROM (t2.arrived_at - t2.started_at))/60)
            - r.expected_minutes AS delay_min
        FROM trips t2
        JOIN routes r ON r.id = t2.route_id
        WHERE t2.status = 'arrived' AND t2.arrived_at IS NOT NULL
      ) t
      GROUP BY t.hajj_day
      ORDER BY t.hajj_day
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── 4. Timeline زمني لحافلة ───────────────────────────────────
router.get('/timeline/:busId', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT
        e.type, e.recorded_at, e.lat, e.lng, e.note, e.synced,
        l.name AS location_name
      FROM events e
      LEFT JOIN locations l ON l.id = e.location_id
      WHERE e.bus_id = $1
      ORDER BY e.recorded_at ASC
    `, [req.params.busId]);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── 5. تصدير CSV ─────────────────────────────────────────────
router.get('/export/trips.csv', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT
        b.bus_number        AS "رقم الحافلة",
        u.name              AS "المفوّج",
        t.hajj_day          AS "يوم الحج",
        lf.name             AS "من",
        lt.name             AS "إلى",
        TO_CHAR(t.started_at,'YYYY-MM-DD HH24:MI') AS "وقت الانطلاق",
        TO_CHAR(t.arrived_at,'YYYY-MM-DD HH24:MI') AS "وقت الوصول",
        r.expected_minutes  AS "الزمن المخطط (د)",
        ROUND(EXTRACT(EPOCH FROM (t.arrived_at - t.started_at))/60) AS "الزمن الفعلي (د)",
        ROUND(EXTRACT(EPOCH FROM (t.arrived_at - t.started_at))/60)
          - r.expected_minutes AS "التأخير (د)",
        t.status            AS "الحالة"
      FROM trips t
      JOIN buses     b  ON b.id  = t.bus_id
      LEFT JOIN users u ON u.id  = b.coordinator_id
      LEFT JOIN routes    r  ON r.id  = t.route_id
      LEFT JOIN locations lf ON lf.id = r.from_location_id
      LEFT JOIN locations lt ON lt.id = r.to_location_id
      ORDER BY t.started_at
    `);

    if (!rows.length) return res.status(404).json({ error: 'لا توجد بيانات' });

    const headers = Object.keys(rows[0]);
    const csvLines = [
      '\uFEFF' + headers.join(','),  // BOM لـ Excel
      ...rows.map(r => headers.map(h => `"${r[h] ?? ''}"`).join(','))
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="trips_report.csv"');
    res.send(csvLines.join('\r\n'));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
