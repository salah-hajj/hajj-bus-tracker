# 🕌 نظام تتبع حافلات الحج

## هيكل المشروع

```
hajj-bus-tracker/
├── backend/                    ← Node.js API
│   ├── src/
│   │   ├── index.js            ← نقطة الدخول
│   │   ├── db/
│   │   │   ├── pool.js         ← PostgreSQL + Redis
│   │   │   ├── migrate.js      ← إنشاء الجداول
│   │   │   ├── seed.js         ← بيانات Pilot
│   │   │   ├── reset.js        ← إعادة الضبط
│   │   │   └── mockGenerator.js← توليد بيانات تجريبية
│   │   ├── middleware/auth.js  ← JWT
│   │   ├── routes/
│   │   │   ├── auth.js         ← تسجيل الدخول
│   │   │   ├── events.js       ← أحداث المفوّج
│   │   │   ├── supervisor.js   ← لوحة المشرف + SSE
│   │   │   ├── reports.js      ← التقارير + CSV
│   │   │   └── admin.js        ← الإعدادات
│   │   └── services/
│   │       ├── sse.js          ← Server-Sent Events
│   │       └── alertsEngine.js ← محرك التنبيهات
│   └── .env.example
├── frontend-coordinator/       ← React PWA للمفوّج  (port 5173)
├── frontend-supervisor/        ← React للمشرف       (port 5174)
└── infra/docker-compose.yml
```

---

## المتطلبات

- Node.js 18+
- PostgreSQL 14+
- Redis 6+ (اختياري — يعمل بدونه)

---

## خطوات التشغيل

### 1. تجهيز قاعدة البيانات

```bash
# أنشئ قاعدة البيانات في PostgreSQL
psql -U postgres -c "CREATE DATABASE hajj_tracker;"
psql -U postgres -c "CREATE USER hajj_user WITH PASSWORD 'your_password';"
psql -U postgres -c "GRANT ALL PRIVILEGES ON DATABASE hajj_tracker TO hajj_user;"
```

### 2. إعداد Backend

```bash
cd backend

# انسخ ملف الإعدادات
cp .env.example .env

# عدّل .env بقيمك الصحيحة:
#   DATABASE_URL=postgresql://hajj_user:your_password@localhost:5432/hajj_tracker
#   JWT_SECRET=any_long_random_string_here
#   REDIS_URL=redis://localhost:6379  (اختياري)

# ثبّت التبعيات
npm install

# أنشئ الجداول
npm run db:migrate

# أدخل البيانات الأولية (3 مواقع + admin)
npm run db:seed
# أو بعدد محدد:
SEED_BUS_COUNT=30 npm run db:seed

# (اختياري) توليد بيانات تجريبية
npm run db:mock      # 20 حافلة افتراضياً
npm run db:mock50    # 50 حافلة
node src/db/mockGenerator.js 60  # 60 حافلة

# تشغيل الخادم
npm run dev         # وضع التطوير
npm start           # وضع الإنتاج
```

الخادم يعمل على: **http://localhost:3001**
Health check: http://localhost:3001/api/health

### 3. إعداد واجهة المفوّج

```bash
cd ../frontend-coordinator

# تأكد أن .env يحتوي:
# VITE_API_URL=http://localhost:3001/api

npm install
npm run dev
```

تفتح على: **http://localhost:5173**

بيانات دخول مفوّج:
- `pilot01` / `pilot01`  ← حافلة B01
- `pilot02` / `pilot02`  ← حافلة B02
- ... إلخ

### 4. إعداد لوحة المشرف

```bash
cd ../frontend-supervisor
npm install
npm run dev
```

تفتح على: **http://localhost:5174**

بيانات دخول المشرف:
- `admin` / `admin123`

---

## خطوات التشغيل السريع (كل شيء دفعة واحدة)

```bash
# Terminal 1 — Redis (اختياري)
redis-server

# Terminal 2 — Backend
cd backend && npm install && npm run setup && npm run db:mock50 && npm run dev

# Terminal 3 — واجهة المفوّج
cd frontend-coordinator && npm install && npm run dev

# Terminal 4 — لوحة المشرف
cd frontend-supervisor && npm install && npm run dev
```

---

## API Endpoints

### Auth
| Method | Endpoint | الوصف |
|--------|----------|-------|
| POST | `/api/auth/login` | تسجيل الدخول |

### أحداث المفوّج
| Method | Endpoint | الوصف |
|--------|----------|-------|
| POST | `/api/events` | تسجيل حدث (depart/arrive/waiting) |
| POST | `/api/events/batch` | مزامنة أوفلاين |

### لوحة المشرف
| Method | Endpoint | الوصف |
|--------|----------|-------|
| GET | `/api/supervisor/stream` | SSE — تحديثات فورية |
| GET | `/api/supervisor/live` | KPIs + جميع الحافلات |
| GET | `/api/supervisor/bus/:id` | تفاصيل + Timeline حافلة |
| GET | `/api/supervisor/alerts` | التنبيهات النشطة |
| PATCH | `/api/supervisor/alerts/:id/resolve` | حل تنبيه |
| POST | `/api/supervisor/reset` | إعادة ضبط الرحلات |

### التقارير
| Method | Endpoint | الوصف |
|--------|----------|-------|
| GET | `/api/reports/trips?page=1&limit=50` | تقرير الرحلات |
| GET | `/api/reports/delays` | تقرير التأخير |
| GET | `/api/reports/compliance` | نسبة الالتزام |
| GET | `/api/reports/timeline/:busId` | Timeline حافلة |
| GET | `/api/reports/export/trips.csv` | تصدير CSV |

### الإعدادات (مشرف فقط)
| Method | Endpoint | الوصف |
|--------|----------|-------|
| GET/POST/PUT/DELETE | `/api/admin/locations` | المواقع |
| GET/POST/PUT/DELETE | `/api/admin/routes` | المسارات |
| GET/POST/PUT/DELETE | `/api/admin/buses` | الحافلات |
| GET/PUT | `/api/admin/wait-settings` | إعدادات الانتظار |

---

## منطق الحالات

```
idle  →  depart  →  in_transit
                         ↓          ↓
                      waiting    arrive
                         ↓          ↓
                      depart     arrived
                         ↓
                      in_transit
                         ↓
                      arrive → arrived
```

**التحول التلقائي للـ delayed:**
- `in_transit` + elapsed > expected_minutes × 1.2  →  `delayed`

**التنبيهات التلقائية (كل 60 ثانية):**
1. تأخير المسار (+20%)
2. انتظار طويل في مواقف الأمير متعب (يوم 12: حد 120 دقيقة)
3. حافلة صامتة (لا تحديث > 20 دقيقة)

---

## إعادة الضبط للموسم القادم

```bash
# من سطر الأوامر
npm run db:reset

# أو من واجهة المشرف:
# الإعدادات → إعادة الضبط → تأكيد
```

---

## النشر على VPS

```bash
# انسخ المشروع
git clone <repo> && cd hajj-bus-tracker

# عدّل infra/.env بقيم الإنتاج
cp infra/.env.example infra/.env

# شغّل بـ Docker
cd infra
docker compose up -d

# نفّذ الـ migrations داخل الـ container
docker compose exec api npm run db:migrate
docker compose exec api npm run db:seed
```

---

## ملاحظات مهمة

- **"مواقف الأمير متعب"** موحّد في كل الكود والقاعدة بدون استثناء
- المواقع تُعرَّف بـ **UUID ثابت** — تغيير الاسم لا يكسر البيانات
- Pagination افتراضي 20 صف/صفحة، قابل للتغيير بـ `?limit=100`
- Redis اختياري — النظام يعمل بدونه بكفاءة كافية لـ 60+ حافلة
- IndexedDB في المتصفح يحفظ الأحداث عند انقطاع الإنترنت تلقائياً
