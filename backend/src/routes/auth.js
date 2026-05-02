const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt    = require('jsonwebtoken');
const pool   = require('../db/pool');

router.post('/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'Username and password required' });
  try {
    const { rows } = await pool.query(`
      SELECT u.id, u.name, u.username, u.password_hash, u.role, u.is_active,
             b.id AS bus_id, b.bus_number
      FROM   users u
      LEFT   JOIN coordinator_bus cb ON cb.user_id = u.id
      LEFT   JOIN buses b ON b.id = cb.bus_id AND b.is_active = true
      WHERE  u.username = $1
    `, [username.trim().toLowerCase()]);

    const u = rows[0];
    if (!u || !u.is_active)               return res.status(401).json({ error: 'Invalid credentials' });
    if (!await bcrypt.compare(password, u.password_hash))
                                           return res.status(401).json({ error: 'Invalid credentials' });

    const token = jwt.sign(
      { id: u.id, role: u.role, name: u.name, busId: u.bus_id, busNumber: u.bus_number },
      process.env.JWT_SECRET, { expiresIn: '12h' }
    );
    res.json({ token, user: { id: u.id, name: u.name, role: u.role, busId: u.bus_id, busNumber: u.bus_number } });
  } catch (e) {
    console.error('[login]', e.message);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
