require('dotenv').config();
const express = require('express');
const cors    = require('cors');
const app     = express();

// ── CORS: accept localhost in dev, production domains in prod ─
const allowed = (process.env.FRONTEND_URLS || '')
  .split(',')
  .map(u => u.trim())
  .filter(Boolean)
  .concat([
    'http://localhost:5173',
    'http://localhost:4173',
    'http://localhost:3000',
  ]);

app.use(cors({
  origin: (origin, cb) => {
    // Allow requests with no origin (mobile apps, curl, Postman)
    if (!origin || allowed.includes(origin)) return cb(null, true);
    console.warn('[CORS blocked]', origin);
    cb(new Error('CORS: ' + origin));
  },
  credentials: true,
  methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS'],
  allowedHeaders: ['Content-Type','Authorization'],
}));

app.use(express.json({ limit: '5mb' }));

// ── Security headers ──────────────────────────────────────────
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  next();
});

// ── Routes ────────────────────────────────────────────────────
app.use('/api/auth',         require('./routes/auth'));
app.use('/api/events',       require('./routes/events'));
app.use('/api/supervisor',   require('./routes/supervisor'));
app.use('/api/coordinators', require('./routes/coordinators'));

// ── Health check (Render/Railway ping every 30s) ──────────────
app.get('/api/health', (_, res) => {
  res.json({ ok: true, env: process.env.NODE_ENV, ts: new Date().toISOString() });
});

// ── 404 ──────────────────────────────────────────────────────
app.use((req, res) => res.status(404).json({ error: 'Route not found' }));

// ── Global error handler ──────────────────────────────────────
app.use((err, req, res, _next) => {
  console.error('[ERROR]', err.message);
  if (err.message?.startsWith('CORS')) return res.status(403).json({ error: err.message });
  res.status(500).json({ error: 'Internal server error' });
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🕌  Hajj API running on port ${PORT}`);
  console.log(`   NODE_ENV : ${process.env.NODE_ENV || 'development'}`);
  console.log(`   DB       : ${process.env.DATABASE_URL ? '✓ connected' : '✗ missing DATABASE_URL'}`);
  console.log(`   JWT      : ${process.env.JWT_SECRET   ? '✓ set'       : '✗ missing JWT_SECRET'}\n`);
});
