const router = require('express').Router();
const pool   = require('../db/pool');
const { auth } = require('../middleware/auth');
const { broadcast } = require('../services/sse');

// POST /api/events  — coordinator logs an action
router.post('/', auth, async (req, res) => {
  const { event_type } = req.body;
  const { id: userId, busId, busNumber, name } = req.user;

  if (!['depart','waiting','arrive'].includes(event_type))
    return res.status(400).json({ error: 'Invalid event type' });
  if (!busId)
    return res.status(400).json({ error: 'No bus assigned to your account' });

  try {
    const { rows } = await pool.query(`
      INSERT INTO events (user_id, bus_id, event_type)
      VALUES ($1, $2, $3) RETURNING *
    `, [userId, busId, event_type]);

    const ev = rows[0];

    // Broadcast to all supervisors watching the SSE stream
    broadcast('bus_update', {
      eventId:    ev.id,
      busId,
      busNumber,
      coordinator: name,
      eventType:  event_type,
      recordedAt: ev.recorded_at,
    });

    res.json({ success: true, event: ev });
  } catch (e) {
    console.error('[events]', e.message);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
