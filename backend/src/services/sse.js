/**
 * SSE Manager
 * يدير اتصالات المشرفين ويبث التحديثات الفورية
 */

const clients = new Set();

function addClient(res) {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no'); // مهم مع Nginx
  res.flushHeaders();

  // heartbeat كل 25 ثانية للحفاظ على الاتصال
  const hb = setInterval(() => {
    res.write(': heartbeat\n\n');
  }, 25000);

  clients.add(res);
  console.log(`[SSE] ✓ مشرف متصل (${clients.size} إجمالي)`);

  res.on('close', () => {
    clearInterval(hb);
    clients.delete(res);
    console.log(`[SSE] مشرف قطع الاتصال (${clients.size} متبقي)`);
  });
}

function broadcast(event, data) {
  if (clients.size === 0) return;
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  clients.forEach(client => {
    try { client.write(msg); } catch (_) { clients.delete(client); }
  });
}

// أنواع البث المعتمدة
const Events = {
  BUS_UPDATE:  'bus_update',   // تحديث حالة حافلة
  NEW_ALERT:   'new_alert',    // تنبيه جديد
  ALERT_RESOLVED: 'alert_resolved',
  SYSTEM_RESET: 'system_reset',
};

module.exports = { addClient, broadcast, Events };
