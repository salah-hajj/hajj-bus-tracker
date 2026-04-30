require('dotenv').config();
const express  = require('express');
const cors     = require('cors');
const { connectRedis } = require('./db/pool');
const { startAlertEngine } = require('./services/alertsEngine');

const app = express();

// ── Middleware ────────────────────────────────────────────────
app.use(cors({
  origin: [
    'http://localhost:5173',  // coordinator dev
    'http://localhost:5174',  // supervisor dev
    process.env.FRONTEND_URL || 'http://localhost:3000',
  ].filter(Boolean),
  credentials: true,
}));
app.use(express.json());

// ── Routes ────────────────────────────────────────────────────
app.use('/api/auth',       require('./routes/auth'));
app.use('/api/events',     require('./routes/events'));
app.use('/api/supervisor', require('./routes/supervisor'));
app.use('/api/reports',    require('./routes/reports'));
app.use('/api/admin',      require('./routes/admin'));

// ── Health check ─────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// ── خطأ عام ──────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('[Server] خطأ غير متوقع:', err.message);
  res.status(500).json({ error: 'خطأ في الخادم' });
});

// ── تشغيل ────────────────────────────────────────────────────
const PORT = process.env.PORT || 3001;

async function start() {
  await connectRedis();
  startAlertEngine();
  app.listen(PORT, () => {
    console.log(`\n🕌 خادم نظام تتبع الحجاج يعمل على المنفذ ${PORT}`);
    console.log(`   Health: http://localhost:${PORT}/api/health\n`);
  });
}

start();
