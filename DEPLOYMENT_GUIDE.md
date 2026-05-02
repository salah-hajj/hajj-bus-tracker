# دليل النشر الكامل — نظام تتبع حافلات الحج

## نظرة عامة على البنية

```
المفوّجون (موبايل)          المشرف (موبايل/كمبيوتر)
       ↓                            ↓
  Vercel Frontend  ←──────────────────
       ↓  HTTPS
  Render Backend API
       ↓
  PostgreSQL Database (Render)
```

**الروابط النهائية:**
- المفوّج والمشرف: `https://hajj-app.vercel.app`
- API: `https://hajj-api.onrender.com/api`

---

## الخطوة 0 — المتطلبات المسبقة

أنشئ حسابات مجانية في:
- [github.com](https://github.com) — لاستضافة الكود
- [render.com](https://render.com) — للـ Backend وقاعدة البيانات
- [vercel.com](https://vercel.com) — للـ Frontend

---

## الخطوة 1 — رفع الكود على GitHub

```bash
cd hajj-system
git init
git add .
git commit -m "initial commit"

# أنشئ repository جديد على github.com ثم:
git remote add origin https://github.com/USERNAME/hajj-system.git
git branch -M main
git push -u origin main
```

---

## الخطوة 2 — إنشاء قاعدة البيانات على Render

1. اذهب إلى **render.com** → سجّل دخول
2. اضغط **New +** → اختر **PostgreSQL**
3. اضبط الإعدادات:
   ```
   Name:   hajj-db
   Region: Frankfurt (EU Central) — الأقرب للسعودية
   Plan:   Free
   ```
4. اضغط **Create Database**
5. انتظر 1-2 دقيقة حتى يصبح الاتصال جاهزاً
6. افتح قاعدة البيانات → ابحث عن **External Database URL**
   - يبدو هكذا: `postgresql://hajj_db_user:XXXX@dpg-XXXX.frankfurt-postgres.render.com/hajj_db`
7. **انسخ هذا الرابط** — ستحتاجه في الخطوة التالية

---

## الخطوة 3 — نشر Backend على Render

1. اضغط **New +** → اختر **Web Service**
2. اضغط **Connect a repository** → اختر `hajj-system`
3. اضبط الإعدادات:
   ```
   Name:             hajj-api
   Region:           Frankfurt (EU Central)
   Branch:           main
   Root Directory:   backend
   Runtime:          Node
   Build Command:    npm install
   Start Command:    npm start
   Plan:             Free
   ```
4. اضغط **Advanced** → ثم **Add Environment Variable** وأضف:

   | Key | Value |
   |-----|-------|
   | `NODE_ENV` | `production` |
   | `DATABASE_URL` | (الرابط من الخطوة 2) |
   | `JWT_SECRET` | (شغّل الأمر أدناه لتوليده) |
   | `FRONTEND_URLS` | (ستضيفه بعد الخطوة 5) |
   | `PORT` | `3001` |

   **لتوليد JWT_SECRET** — شغّل في terminal:
   ```bash
   node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
   ```
   انسخ الناتج (128 حرف) والصقه في `JWT_SECRET`

5. اضغط **Create Web Service**
6. انتظر حتى يظهر ✅ **Deploy succeeded**
7. **انسخ رابط الـ API** — يبدو هكذا: `https://hajj-api.onrender.com`

### تشغيل قاعدة البيانات (مرة واحدة فقط)

بعد اكتمال النشر:
1. اضغط على الـ Web Service → **Shell**
2. شغّل:
   ```bash
   npm run db:setup
   ```
3. يجب أن ترى:
   ```
   ✓ PostgreSQL connected
   ✅ Database ready.
      Login: admin / admin123
   ```

---

## الخطوة 4 — نشر Frontend على Vercel

1. اذهب إلى **vercel.com** → سجّل دخول
2. اضغط **Add New Project**
3. اختر **Import Git Repository** → اختر `hajj-system`
4. اضبط الإعدادات:
   ```
   Framework Preset:  Vite
   Root Directory:    frontend/hajj-frontend
   Build Command:     npm run build
   Output Directory:  dist
   ```
5. اضغط **Environment Variables** وأضف:

   | Key | Value |
   |-----|-------|
   | `VITE_API_URL` | `https://hajj-api.onrender.com/api` |

6. اضغط **Deploy**
7. انتظر 1-2 دقيقة → **انسخ رابط الموقع**
   - يبدو هكذا: `https://hajj-app.vercel.app`

---

## الخطوة 5 — ربط CORS (مهم جداً)

ارجع إلى Render → hajj-api → **Environment**  
عدّل متغير `FRONTEND_URLS`:
```
FRONTEND_URLS=https://hajj-app.vercel.app
```
اضغط **Save Changes** → اضغط **Manual Deploy** → **Deploy latest commit**

---

## الخطوة 6 — اختبار النشر

```bash
# اختبر الـ API
curl https://hajj-api.onrender.com/api/health

# النتيجة المتوقعة:
{"ok":true,"env":"production","ts":"2025-..."}
```

افتح `https://hajj-app.vercel.app` في المتصفح:
- سجّل دخول بـ `admin` / `admin123`
- يجب أن ترى لوحة المشرف

---

## الخطوة 7 — إضافة المفوّجين

### الطريقة السريعة (Excel)
1. في لوحة المشرف → **إدارة المفوّجين** → **نموذج**
2. حمّل نموذج Excel، عبّئه:
   ```
   name        | username  | password | bus_number
   أحمد المطيري | ahmed01   | pilot01  | ح01
   خالد القحطاني| khalid02  | pilot02  | ح02
   ```
3. ارفع الملف بـ **استيراد Excel**
4. يتم إنشاء جميع الحسابات فوراً

### إرسال بيانات الدخول للمفوّجين
أرسل لكل مفوّج:
```
رابط النظام: https://hajj-app.vercel.app
اسم المستخدم: ahmed01
كلمة المرور: pilot01
```

---

## ملخص الروابط والبيانات

| | الرابط | بيانات الدخول |
|--|--------|---------------|
| **المشرف** | `https://hajj-app.vercel.app` | admin / admin123 |
| **المفوّج** | `https://hajj-app.vercel.app` | pilot01 / pilot01 |
| **API Health** | `https://hajj-api.onrender.com/api/health` | — |

---

## استكشاف الأخطاء

| المشكلة | الحل |
|---------|------|
| CORS Error في المتصفح | تأكد من إضافة رابط Vercel في `FRONTEND_URLS` في Render وأعد النشر |
| `DATABASE_URL` error | تأكد من نسخ الـ External URL وليس الـ Internal URL |
| الـ API ينام بعد 15 دقيقة | هذا طبيعي في الخطة المجانية. للحج الفعلي: رقّ للخطة المدفوعة ($7/شهر) |
| Login يعطي 401 | شغّل `npm run db:setup` مرة أخرى من Shell في Render |
| SSE لا يعمل | Render Free لا يدعم connections طويلة — يعمل polling كـ fallback تلقائياً |

---

## للحج الفعلي — ترقية مهمة

الخطة المجانية في Render:
- ✅ تعمل للاختبار
- ❌ تنام بعد 15 دقيقة من عدم النشاط
- ❌ تبدأ ببطء (30-60 ثانية)

**للحج الفعلي** (يوم 7 و12):
- رقّ إلى **Render Starter Plan ($7/شهر)**
- يضمن: لا نوم، استجابة فورية، SSL تلقائي

---

## النشر بنطاق مخصص (اختياري)

في Vercel → Settings → Domains:
```
hajj.yourorganization.com
```
في Render → Settings → Custom Domains:
```
api.yourorganization.com
```
ثم حدّث `VITE_API_URL` و `FRONTEND_URLS` بالنطاقات الجديدة.
