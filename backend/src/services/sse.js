const clients = new Set();

function subscribe(res) {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
  const hb = setInterval(() => res.write(': ping\n\n'), 25000);
  clients.add(res);
  res.on('close', () => { clearInterval(hb); clients.delete(res); });
}

function broadcast(event, data) {
  const msg = `event:${event}\ndata:${JSON.stringify(data)}\n\n`;
  clients.forEach(c => { try { c.write(msg); } catch { clients.delete(c); } });
}

module.exports = { subscribe, broadcast };
