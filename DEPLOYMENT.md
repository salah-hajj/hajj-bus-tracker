# Hajj Bus System — Deployment Guide

## Architecture
```
Frontend (Vercel)  →  Backend API (Render)  →  PostgreSQL (Render)
     ↑ SSE real-time updates
```

---

## Step 1: Push to GitHub

```bash
git init && git add . && git commit -m "hajj system"
git remote add origin https://github.com/YOUR/hajj-system.git
git push -u origin main
```

---

## Step 2: Deploy Backend on Render (free tier)

1. Go to **render.com** → New → **PostgreSQL**
   - Name: `hajj-db`
   - Plan: Free
   - Copy the **External Database URL**

2. New → **Web Service**
   - Connect your GitHub repo
   - Settings:
     ```
     Root Directory : backend
     Build Command  : npm install
     Start Command  : node src/index.js
     ```
   - Environment Variables:
     ```
     DATABASE_URL   = [paste from step above]
     JWT_SECRET     = [run: node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"]
     NODE_ENV       = production
     FRONTEND_URLS  = https://hajj-app.vercel.app   ← update after step 3
     PORT           = 3001
     ```
   - Deploy → wait for green

3. Open Render Shell and run:
   ```bash
   node src/db/setup.js
   ```
   ✅ You'll see: `Database ready. Login: admin / admin123`

4. Your API URL: `https://hajj-backend.onrender.com`

---

## Step 3: Deploy Frontend on Vercel

1. Go to **vercel.com** → Add New Project → Import GitHub repo
2. Settings:
   ```
   Root Directory : frontend/hajj-frontend
   Framework      : Vite
   Build Command  : npm run build
   Output Dir     : dist
   ```
3. Environment Variables:
   ```
   VITE_API_URL = https://hajj-backend.onrender.com/api
   ```
4. Deploy → copy your URL: `https://hajj-app.vercel.app`

5. Go back to Render → Environment → update `FRONTEND_URLS`:
   ```
   FRONTEND_URLS = https://hajj-app.vercel.app
   ```
   → Redeploy

---

## Step 4: First Login & Setup

Open `https://hajj-app.vercel.app`

**Supervisor login:**
- Username: `admin`
- Password: `admin123`

**Change admin password immediately:**
> Currently via DB — add self-service later if needed

---

## Step 5: Add Coordinators

### Option A — Excel Import (recommended for bulk)
1. In the Supervisor Dashboard → **Coordinators** tab
2. Click **Template** to download the Excel template
3. Fill in: `name | username | password | bus_number`
4. Click **Import Excel** and upload

### Option B — Add one by one
1. Click **+ Add Coordinator**
2. Fill name, username, password, bus number
3. Save — coordinator can log in immediately

### Option C — Direct DB insert (fastest for large batches)
```sql
-- Run in Render's PostgreSQL console
INSERT INTO buses (bus_number) VALUES ('B01'),('B02'),('B03');

-- After inserting users manually or via API
```

---

## Coordinator Login Flow

1. Coordinator opens `https://hajj-app.vercel.app` on their phone
2. Enters username + password
3. Sees their name and assigned bus number
4. Three buttons: **Depart / Waiting / Arrive**
5. Each tap is saved instantly with timestamp
6. Supervisor sees update in real-time on dashboard

---

## API Reference

```
POST  /api/auth/login               — login (both roles)
POST  /api/events                   — coordinator: log event
GET   /api/supervisor/stream        — SSE live updates (supervisor)
GET   /api/supervisor/dashboard     — all buses + status
GET   /api/supervisor/bus/:id/history — event log per bus
GET   /api/coordinators             — list all coordinators
POST  /api/coordinators             — add one
PUT   /api/coordinators/:id         — edit
PATCH /api/coordinators/:id/toggle  — enable/disable
DELETE/api/coordinators/:id         — delete
POST  /api/coordinators/import      — Excel import
GET   /api/coordinators/export      — Excel download
GET   /api/health                   — health check
```

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| CORS error | Add Vercel URL to `FRONTEND_URLS` in Render, redeploy |
| DB connection failed | Check `DATABASE_URL` has `?sslmode=require` or SSL is off in dev |
| SSE not working | Render free tier sleeps after 15 min — upgrade to $7/mo for Hajj |
| Login fails | Check `JWT_SECRET` is set in Render env vars |

---

## For Production Hajj Use

- **Upgrade Render to Starter ($7/mo)** — no sleep, always on
- Set a custom domain: `hajj.yourdomain.com`
- Change default admin password immediately
- Test with 2-3 coordinators before deployment day
