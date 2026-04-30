const jwt = require('jsonwebtoken');

function authMiddleware(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'مطلوب تسجيل الدخول' });
  }
  try {
    const token = header.split(' ')[1];
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'جلسة منتهية، أعد تسجيل الدخول' });
  }
}

function requireSupervisor(req, res, next) {
  if (req.user?.role !== 'supervisor') {
    return res.status(403).json({ error: 'هذه الصفحة للمشرف فقط' });
  }
  next();
}

module.exports = { authMiddleware, requireSupervisor };
