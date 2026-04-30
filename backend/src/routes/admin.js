const express = require('express');
const { pool } = require('../db/pool');
const { authMiddleware, requireSupervisor } = require('../middleware/auth');
const bcrypt = require('bcryptjs');

const router = express.Router();
router.use(authMiddleware, requireSupervisor);

// ═══════════════════════════════════════════════════════
//  المواقع
// ═══════════════════════════════════════════════════════
router.get('/locations', async (req, res) => {
  const { rows } = await pool.query(`SELECT * FROM locations ORDER BY sort_order, name`);
  res.json(rows);
});

router.post('/locations', async (req, res) => {
  const { name, type, sort_order = 0 } = req.body;
  if (!name || !type) return res.status(400).json({ error: 'الاسم والنوع مطلوبان' });
  const { rows } = await pool.query(
    `INSERT INTO locations (name, type, sort_order) VALUES ($1,$2,$3) RETURNING *`,
    [name.trim(), type, sort_order]
  );
  res.json(rows[0]);
});

router.put('/locations/:id', async (req, res) => {
  const { name, type, is_active, sort_order } = req.body;
  const { rows } = await pool.query(`
    UPDATE locations
    SET name = COALESCE($2,name),
        type = COALESCE($3,type),
        is_active = COALESCE($4,is_active),
        sort_order = COALESCE($5,sort_order)
    WHERE id = $1 RETURNING *
  `, [req.params.id, name, type, is_active, sort_order]);
  res.json(rows[0]);
});

router.delete('/locations/:id', async (req, res) => {
  // تحقق من عدم وجود مسارات مرتبطة
  const { rows } = await pool.query(
    `SELECT COUNT(*) AS cnt FROM routes
     WHERE from_location_id = $1 OR to_location_id = $1`, [req.params.id]
  );
  if (parseInt(rows[0].cnt) > 0) {
    return res.status(400).json({ error: 'لا يمكن الحذف — يوجد مسارات مرتبطة بهذا الموقع' });
  }
  await pool.query(`DELETE FROM locations WHERE id = $1`, [req.params.id]);
  res.json({ success: true });
});

// ═══════════════════════════════════════════════════════
//  المسارات
// ═══════════════════════════════════════════════════════
router.get('/routes', async (req, res) => {
  const { rows } = await pool.query(`
    SELECT r.*, lf.name AS from_name, lt.name AS to_name
    FROM routes r
    JOIN locations lf ON lf.id = r.from_location_id
    JOIN locations lt ON lt.id = r.to_location_id
    ORDER BY r.hajj_day, lf.sort_order
  `);
  res.json(rows);
});

router.post('/routes', async (req, res) => {
  const { from_location_id, to_location_id, hajj_day, expected_minutes, tolerance_pct = 20 } = req.body;
  const { rows } = await pool.query(`
    INSERT INTO routes (from_location_id, to_location_id, hajj_day, expected_minutes, tolerance_pct)
    VALUES ($1,$2,$3,$4,$5) RETURNING *
  `, [from_location_id, to_location_id, hajj_day, expected_minutes, tolerance_pct]);
  res.json(rows[0]);
});

router.put('/routes/:id', async (req, res) => {
  const { expected_minutes, tolerance_pct, is_active } = req.body;
  const { rows } = await pool.query(`
    UPDATE routes SET
      expected_minutes = COALESCE($2, expected_minutes),
      tolerance_pct    = COALESCE($3, tolerance_pct),
      is_active        = COALESCE($4, is_active)
    WHERE id = $1 RETURNING *
  `, [req.params.id, expected_minutes, tolerance_pct, is_active]);
  res.json(rows[0]);
});

// ═══════════════════════════════════════════════════════
//  الحافلات
// ═══════════════════════════════════════════════════════
router.get('/buses', async (req, res) => {
  const { rows } = await pool.query(`
    SELECT b.*, u.name AS coordinator_name, u.username
    FROM buses b
    LEFT JOIN users u ON u.id = b.coordinator_id
    WHERE b.is_active = true
    ORDER BY b.bus_number
  `);
  res.json(rows);
});

router.post('/buses', async (req, res) => {
  const { bus_number, driver_name, group_leader, coordinator_name, coordinator_username, coordinator_password } = req.body;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let coordId = null;
    if (coordinator_username && coordinator_password) {
      const hash = await bcrypt.hash(coordinator_password, 10);
      const { rows } = await client.query(`
        INSERT INTO users (name, username, password_hash, role)
        VALUES ($1,$2,$3,'coordinator')
        ON CONFLICT (username) DO UPDATE SET name = EXCLUDED.name
        RETURNING id
      `, [coordinator_name || coordinator_username, coordinator_username, hash]);
      coordId = rows[0].id;
    }
    const { rows } = await client.query(`
      INSERT INTO buses (bus_number, driver_name, coordinator_id, group_leader)
      VALUES ($1,$2,$3,$4) RETURNING *
    `, [bus_number, driver_name, coordId, group_leader]);
    await client.query('COMMIT');
    res.json(rows[0]);
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(400).json({ error: err.message });
  } finally { client.release(); }
});

router.put('/buses/:id', async (req, res) => {
  const { bus_number, driver_name, group_leader } = req.body;
  const { rows } = await pool.query(`
    UPDATE buses SET
      bus_number   = COALESCE($2, bus_number),
      driver_name  = COALESCE($3, driver_name),
      group_leader = COALESCE($4, group_leader)
    WHERE id = $1 RETURNING *
  `, [req.params.id, bus_number, driver_name, group_leader]);
  res.json(rows[0]);
});

router.delete('/buses/:id', async (req, res) => {
  await pool.query(`UPDATE buses SET is_active = false WHERE id = $1`, [req.params.id]);
  res.json({ success: true });
});

// ═══════════════════════════════════════════════════════
//  إعدادات الانتظار
// ═══════════════════════════════════════════════════════
router.get('/wait-settings', async (req, res) => {
  const { rows } = await pool.query(`
    SELECT ws.*, l.name AS location_name
    FROM wait_settings ws JOIN locations l ON l.id = ws.location_id
    ORDER BY ws.hajj_day, l.sort_order
  `);
  res.json(rows);
});

router.put('/wait-settings/:id', async (req, res) => {
  const { max_wait_min, alert_enabled } = req.body;
  const { rows } = await pool.query(`
    UPDATE wait_settings
    SET max_wait_min = $2, alert_enabled = $3
    WHERE id = $1 RETURNING *
  `, [req.params.id, max_wait_min, alert_enabled]);
  res.json(rows[0]);
});

module.exports = router;
