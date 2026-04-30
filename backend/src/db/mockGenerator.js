/**
 * mockGenerator.js
 * يولّد بيانات تجريبية واقعية لأي عدد من الحافلات
 * الاستخدام: node src/db/mockGenerator.js [عدد الحافلات]
 * مثال:      node src/db/mockGenerator.js 50
 */
require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const COUNT = parseInt(process.argv[2] || '20');

// توزيع الحالات بشكل واقعي
const STATUS_DIST = [
  { status: 'arrived',    weight: 45 },
  { status: 'in_transit', weight: 25 },
  { status: 'waiting',    weight: 15 },
  { status: 'delayed',    weight: 10 },
  { status: 'idle',       weight:  5 },
];

function pickStatus() {
  const r = Math.random() * 100;
  let acc = 0;
  for (const s of STATUS_DIST) {
    acc += s.weight;
    if (r <= acc) return s.status;
  }
  return 'idle';
}

function minsAgo(n) {
  return new Date(Date.now() - n * 60000);
}

function randomBetween(a, b) {
  return Math.floor(Math.random() * (b - a + 1)) + a;
}

async function generate() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    console.log(`\n🎲 توليد بيانات تجريبية لـ ${COUNT} حافلة...\n`);

    // احضر الحافلات الموجودة
    const { rows: buses } = await client.query(`
      SELECT b.id AS bus_id, b.bus_number, b.coordinator_id
      FROM buses b
      WHERE b.is_active = true
      ORDER BY b.bus_number
      LIMIT $1
    `, [COUNT]);

    if (!buses.length) {
      console.error('❌ لا توجد حافلات. شغّل: npm run db:seed أولاً');
      process.exit(1);
    }

    // احضر المواقع والمسارات
    const { rows: locations } = await client.query(
      `SELECT id, name FROM locations WHERE is_active = true ORDER BY sort_order`
    );
    const { rows: routes } = await client.query(
      `SELECT * FROM routes WHERE is_active = true`
    );

    const locMap = {};
    locations.forEach(l => { locMap[l.name] = l.id; });
    const jeddaId  = locMap['جدة'];
    const mutaibId = locMap['مواقف الأمير متعب'];
    const minaId   = locMap['منى'];

    // احذف الرحلات التجريبية السابقة
    await client.query(`DELETE FROM alerts WHERE trip_id IN (SELECT id FROM trips WHERE bus_id = ANY($1))`, [buses.map(b => b.bus_id)]);
    await client.query(`DELETE FROM events  WHERE bus_id = ANY($1)`, [buses.map(b => b.bus_id)]);
    await client.query(`DELETE FROM trips   WHERE bus_id = ANY($1)`, [buses.map(b => b.bus_id)]);

    const stats = { arrived:0, in_transit:0, waiting:0, delayed:0, idle:0 };
    const hajjDay = Math.random() > 0.5 ? 7 : 12;

    for (const bus of buses) {
      const status    = pickStatus();
      stats[status]++;

      // اختار مسار مناسب
      const route = routes.find(r => r.hajj_day === hajjDay) || routes[0];

      let tripData = {
        bus_id:              bus.bus_id,
        route_id:            route?.id || null,
        hajj_day:            hajjDay,
        status,
        current_location_id: null,
        started_at:          null,
        arrived_at:          null,
        wait_started_at:     null,
        last_event_at:       null,
        lat:                 null,
        lng:                 null,
      };

      const mockEvents = [];

      // ── بناء بيانات كل حالة ───────────────────────────────
      if (status === 'arrived') {
        const startMins = randomBetween(90, 180);
        const duration  = randomBetween(45, 100);
        tripData.started_at          = minsAgo(startMins);
        tripData.arrived_at          = minsAgo(startMins - duration);
        tripData.current_location_id = hajjDay === 7 ? minaId : jeddaId;
        tripData.last_event_at       = tripData.arrived_at;

        mockEvents.push({ type:'depart', location_id: hajjDay===7 ? jeddaId : minaId,  recorded_at: tripData.started_at });
        mockEvents.push({ type:'arrive', location_id: hajjDay===7 ? minaId  : jeddaId, recorded_at: tripData.arrived_at });

      } else if (status === 'in_transit') {
        const startMins = randomBetween(20, 65);
        tripData.started_at          = minsAgo(startMins);
        tripData.current_location_id = hajjDay === 7 ? jeddaId : minaId;
        tripData.last_event_at       = minsAgo(randomBetween(1, 8));
        tripData.lat = hajjDay === 7 ? 21.3891 + (Math.random() - 0.5) * 0.2 : 21.4225 + (Math.random() - 0.5) * 0.1;
        tripData.lng = hajjDay === 7 ? 39.8579 + (Math.random() - 0.5) * 0.2 : 39.8853 + (Math.random() - 0.5) * 0.1;

        mockEvents.push({ type:'depart', location_id: hajjDay===7 ? jeddaId : minaId, recorded_at: tripData.started_at });

      } else if (status === 'waiting') {
        const startMins = randomBetween(60, 140);
        const waitMins  = randomBetween(15, 115);
        tripData.started_at          = minsAgo(startMins);
        tripData.current_location_id = mutaibId;
        tripData.wait_started_at     = minsAgo(waitMins);
        tripData.last_event_at       = minsAgo(randomBetween(2, 15));

        mockEvents.push({ type:'depart',  location_id: hajjDay===7 ? jeddaId : minaId, recorded_at: tripData.started_at });
        mockEvents.push({ type:'arrive',  location_id: mutaibId, recorded_at: minsAgo(startMins - randomBetween(40,65)) });
        mockEvents.push({ type:'waiting', location_id: mutaibId, recorded_at: tripData.wait_started_at });

      } else if (status === 'delayed') {
        const startMins = randomBetween(80, 160);
        tripData.started_at          = minsAgo(startMins);
        tripData.current_location_id = hajjDay === 7 ? jeddaId : minaId;
        tripData.last_event_at       = minsAgo(randomBetween(5, 25));
        tripData.lat = 21.4 + (Math.random() - 0.5) * 0.15;
        tripData.lng = 39.87 + (Math.random() - 0.5) * 0.15;

        mockEvents.push({ type:'depart', location_id: hajjDay===7 ? jeddaId : minaId, recorded_at: tripData.started_at });

      } else {
        // idle
        tripData.last_event_at = minsAgo(randomBetween(0, 5));
      }

      // أنشئ الرحلة
      const { rows: tripRows } = await client.query(`
        INSERT INTO trips
          (bus_id, route_id, hajj_day, status, current_location_id,
           started_at, arrived_at, wait_started_at, last_event_at, lat, lng)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
        RETURNING id
      `, [
        tripData.bus_id, tripData.route_id, tripData.hajj_day, tripData.status,
        tripData.current_location_id, tripData.started_at, tripData.arrived_at,
        tripData.wait_started_at, tripData.last_event_at,
        tripData.lat, tripData.lng,
      ]);
      const tripId = tripRows[0].id;

      // أنشئ الأحداث
      for (const ev of mockEvents) {
        await client.query(`
          INSERT INTO events (bus_id, trip_id, type, location_id, recorded_at, synced)
          VALUES ($1,$2,$3,$4,$5, true)
        `, [bus.bus_id, tripId, ev.type, ev.location_id, ev.recorded_at]);
      }

      // أنشئ تنبيهات للمتأخرة
      if (status === 'delayed' && route) {
        const elapsed = (Date.now() - new Date(tripData.started_at)) / 60000;
        const limit   = route.expected_minutes * (1 + route.tolerance_pct / 100);
        const over    = Math.round(elapsed - limit);
        if (over > 0) {
          await client.query(`
            INSERT INTO alerts (bus_id, trip_id, type, message, severity)
            VALUES ($1,$2,'delay',$3,$4)
          `, [bus.bus_id, tripId,
              `حافلة ${bus.bus_number} متأخرة ${over} دقيقة عن المسار`,
              over > 30 ? 'high' : 'medium']);
        }
      }

      // تنبيهات انتظار طويل
      if (status === 'waiting' && tripData.wait_started_at) {
        const waitMins = (Date.now() - new Date(tripData.wait_started_at)) / 60000;
        if (hajjDay === 12 && waitMins > 120) {
          await client.query(`
            INSERT INTO alerts (bus_id, trip_id, type, message, severity)
            VALUES ($1,$2,'long_wait',$3,'high')
          `, [bus.bus_id, tripId,
              `حافلة ${bus.bus_number} تنتظر ${Math.round(waitMins)} دقيقة في مواقف الأمير متعب`]);
        }
      }
    }

    await client.query('COMMIT');

    // طباعة الملخص
    console.log('═══════════════════════════════════════════');
    console.log(`✅ تم توليد بيانات ${buses.length} حافلة (يوم ${hajjDay})\n`);
    console.log('  التوزيع:');
    Object.entries(stats).forEach(([s, n]) => {
      if (n > 0) {
        const bar = '█'.repeat(Math.round(n / buses.length * 20));
        const labels = { arrived:'وصلت', in_transit:'في الطريق', waiting:'انتظار', delayed:'متأخرة', idle:'لم تنطلق' };
        console.log(`  ${labels[s]||s}: ${String(n).padStart(3)} ${bar}`);
      }
    });
    console.log('═══════════════════════════════════════════\n');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ خطأ:', err.message);
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

generate();
