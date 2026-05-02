const router = require('express').Router();
const pool   = require('../db/pool');
const { auth, supervisor } = require('../middleware/auth');
const { subscribe }        = require('../services/sse');

router.use(auth, supervisor);

// GET /api/supervisor/stream  — SSE for real-time updates
router.get('/stream', (req, res) => subscribe(res));

// GET /api/supervisor/dashboard  — all buses with latest status
router.get('/dashboard', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT
        b.id          AS bus_id,
        b.bus_number,
        u.id          AS coordinator_id,
        u.name        AS coordinator_name,
        u.username    AS coordinator_username,
        u.is_active   AS coordinator_active,
        latest.event_type AS status,
        latest.recorded_at AS last_event_at
      FROM buses b
      LEFT JOIN coordinator_bus cb ON cb.bus_id = b.id
      LEFT JOIN users u ON u.id = cb.user_id
      LEFT JOIN LATERAL (
        SELECT event_type, recorded_at
        FROM   events
        WHERE  bus_id = b.id
        ORDER  BY recorded_at DESC
        LIMIT  1
      ) latest ON true
      WHERE b.is_active = true
      ORDER BY b.bus_number
    `);
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/supervisor/bus/:busId/history
router.get('/bus/:busId/history', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT e.id, e.event_type, e.recorded_at,
             u.name AS coordinator_name
      FROM   events e
      JOIN   users  u ON u.id = e.user_id
      WHERE  e.bus_id = $1
      ORDER  BY e.recorded_at DESC
      LIMIT  100
    `, [req.params.busId]);
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
