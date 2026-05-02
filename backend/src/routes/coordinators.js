const router  = require('express').Router();
const bcrypt  = require('bcryptjs');
const XLSX    = require('xlsx');
const multer  = require('multer');
const pool    = require('../db/pool');
const { auth, supervisor } = require('../middleware/auth');

router.use(auth, supervisor);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// ── Helper: ensure bus exists or create it ────────────────────
async function ensureBus(client, busNumber) {
  const { rows } = await client.query(
    `INSERT INTO buses (bus_number) VALUES ($1)
     ON CONFLICT (bus_number) DO UPDATE SET is_active = true
     RETURNING id`, [busNumber.trim()]
  );
  return rows[0].id;
}

// ── GET /api/coordinators  — list all ────────────────────────
router.get('/', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT u.id, u.name, u.username, u.is_active, u.created_at,
             b.id AS bus_id, b.bus_number
      FROM   users u
      LEFT   JOIN coordinator_bus cb ON cb.user_id = u.id
      LEFT   JOIN buses b ON b.id = cb.bus_id
      WHERE  u.role = 'coordinator'
      ORDER  BY u.name
    `);
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── POST /api/coordinators  — add one ────────────────────────
router.post('/', async (req, res) => {
  const { name, username, password, bus_number } = req.body;
  if (!name || !username || !password || !bus_number)
    return res.status(400).json({ error: 'name, username, password, bus_number are required' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const hash   = await bcrypt.hash(password, 10);
    const busId  = await ensureBus(client, bus_number);

    const { rows } = await client.query(`
      INSERT INTO users (name, username, password_hash, role)
      VALUES ($1, $2, $3, 'coordinator') RETURNING id, name, username, is_active
    `, [name.trim(), username.trim().toLowerCase(), hash]);

    await client.query(
      `INSERT INTO coordinator_bus (user_id, bus_id) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET bus_id = $2`,
      [rows[0].id, busId]
    );

    await client.query('COMMIT');
    res.json({ ...rows[0], bus_number });
  } catch (e) {
    await client.query('ROLLBACK');
    if (e.code === '23505') return res.status(409).json({ error: 'Username or bus number already exists' });
    res.status(500).json({ error: e.message });
  } finally { client.release(); }
});

// ── PUT /api/coordinators/:id  — edit ────────────────────────
router.put('/:id', async (req, res) => {
  const { name, username, password, bus_number } = req.body;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    if (name || username) {
      const fields = [], vals = [];
      if (name)     { fields.push(`name = $${vals.length+1}`);     vals.push(name.trim()); }
      if (username) { fields.push(`username = $${vals.length+1}`); vals.push(username.trim().toLowerCase()); }
      vals.push(req.params.id);
      await client.query(`UPDATE users SET ${fields.join(',')} WHERE id = $${vals.length}`, vals);
    }

    if (password) {
      const hash = await bcrypt.hash(password, 10);
      await client.query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [hash, req.params.id]);
    }

    if (bus_number) {
      const busId = await ensureBus(client, bus_number);
      await client.query(
        `INSERT INTO coordinator_bus (user_id, bus_id) VALUES ($1,$2)
         ON CONFLICT (user_id) DO UPDATE SET bus_id = $2`,
        [req.params.id, busId]
      );
    }

    await client.query('COMMIT');

    // Return updated record
    const { rows } = await client.query(`
      SELECT u.id, u.name, u.username, u.is_active,
             b.bus_number
      FROM users u
      LEFT JOIN coordinator_bus cb ON cb.user_id = u.id
      LEFT JOIN buses b ON b.id = cb.bus_id
      WHERE u.id = $1`, [req.params.id]);
    res.json(rows[0]);
  } catch (e) {
    await client.query('ROLLBACK');
    if (e.code === '23505') return res.status(409).json({ error: 'Username or bus number already taken' });
    res.status(500).json({ error: e.message });
  } finally { client.release(); }
});

// ── PATCH /api/coordinators/:id/toggle  — enable/disable ─────
router.patch('/:id/toggle', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `UPDATE users SET is_active = NOT is_active WHERE id = $1 AND role = 'coordinator' RETURNING id, is_active`,
      [req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    res.json(rows[0]);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── DELETE /api/coordinators/:id ─────────────────────────────
router.delete('/:id', async (req, res) => {
  try {
    await pool.query(`DELETE FROM users WHERE id = $1 AND role = 'coordinator'`, [req.params.id]);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── POST /api/coordinators/import  — Excel upload ────────────
router.post('/import', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

  try {
    const wb   = XLSX.read(req.file.buffer, { type: 'buffer' });
    const ws   = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });

    const results = { created: 0, skipped: 0, errors: [] };
    const client  = await pool.connect();

    for (const row of rows) {
      const name       = String(row.name       || row.Name       || '').trim();
      const username   = String(row.username   || row.Username   || '').trim().toLowerCase();
      const password   = String(row.password   || row.Password   || '').trim();
      const bus_number = String(row.bus_number || row['Bus Number'] || row.BusNumber || '').trim();

      if (!name || !username || !password || !bus_number) {
        results.errors.push(`Row skipped — missing fields: ${JSON.stringify(row)}`);
        results.skipped++;
        continue;
      }

      try {
        await client.query('BEGIN');
        const hash  = await bcrypt.hash(password, 10);
        const busId = await ensureBus(client, bus_number);

        const { rows: ur } = await client.query(`
          INSERT INTO users (name, username, password_hash, role)
          VALUES ($1,$2,$3,'coordinator')
          ON CONFLICT (username) DO UPDATE
            SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash
          RETURNING id
        `, [name, username, hash]);

        await client.query(
          `INSERT INTO coordinator_bus (user_id, bus_id) VALUES ($1,$2)
           ON CONFLICT (user_id) DO UPDATE SET bus_id = $2`,
          [ur[0].id, busId]
        );

        await client.query('COMMIT');
        results.created++;
      } catch (rowErr) {
        await client.query('ROLLBACK');
        results.errors.push(`${username}: ${rowErr.message}`);
        results.skipped++;
      }
    }

    client.release();
    res.json(results);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── GET /api/coordinators/export  — Excel download ───────────
router.get('/export', async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT u.name, u.username, b.bus_number,
             CASE u.is_active WHEN true THEN 'Active' ELSE 'Disabled' END AS status,
             u.created_at
      FROM   users u
      LEFT   JOIN coordinator_bus cb ON cb.user_id = u.id
      LEFT   JOIN buses b ON b.id = cb.bus_id
      WHERE  u.role = 'coordinator'
      ORDER  BY u.name
    `);

    const ws = XLSX.utils.json_to_sheet(rows.map(r => ({
      Name:        r.name,
      Username:    r.username,
      'Bus Number': r.bus_number || '',
      Status:      r.status,
      'Created At': new Date(r.created_at).toLocaleString(),
    })));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Coordinators');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Disposition', 'attachment; filename="coordinators.xlsx"');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buf);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
