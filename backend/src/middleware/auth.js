const jwt = require('jsonwebtoken');

function auth(req, res, next) {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) return res.status(401).json({ error: 'Login required' });
  try {
    req.user = jwt.verify(h.slice(7), process.env.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Session expired' });
  }
}

function supervisor(req, res, next) {
  if (req.user?.role !== 'supervisor') return res.status(403).json({ error: 'Supervisor only' });
  next();
}

module.exports = { auth, supervisor };
