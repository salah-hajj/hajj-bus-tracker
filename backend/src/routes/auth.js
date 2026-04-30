const express = require('express');
const bcrypt  = require('bcryptjs');
const jwt     = require('jsonwebtoken');
const { pool } = require('../db/pool');

const router = express.Router();

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'أدخل اسم المستخدم وكلمة المرور' });
  }

  try {
    const { rows } = await pool.query(`
      SELECT u.*, b.id AS bus_id, b.bus_number
      FROM users u
      LEFT JOIN buses b ON b.coordinator_id = u.id
      WHERE u.username = $1 AND u.is_active = true
    `, [username.trim()]);

    const user = rows[0];
    if (!user) return res.status(401).json({ error: 'بيانات الدخول غير صحيحة' });

    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) return res.status(401).json({ error: 'بيانات الدخول غير صحيحة' });

    const token = jwt.sign(
      { id: user.id, role: user.role, name: user.name,
        busId: user.bus_id, busNumber: user.bus_number },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
    );

    res.json({
      token,
      user: {
        id: user.id, name: user.name, role: user.role,
        busId: user.bus_id, busNumber: user.bus_number,
      }
    });
  } catch (err) {
    console.error('[Auth] خطأ:', err.message);
    res.status(500).json({ error: 'خطأ في الخادم' });
  }
});

module.exports = router;
