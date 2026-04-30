/**
 * coordinator/src/App.jsx
 * واجهة المفوّج — React PWA
 * بسيطة جداً: تسجيل دخول + 3 أزرار + مزامنة أوفلاين
 */
import { useState, useEffect, useRef } from 'react';

const API = import.meta.env.VITE_API_URL || 'http://localhost:3001/api';

// ── أنواع الأحداث ─────────────────────────────────────────────
const ACTIONS = {
  depart:  { label: 'انطلاق',  emoji: '🚌', color: '#27500A', bg: '#EAF3DE', border: '#97C459' },
  waiting: { label: 'انتظار',  emoji: '⏳', color: '#633806', bg: '#FAEEDA', border: '#EF9F27' },
  arrive:  { label: 'وصول',    emoji: '✅', color: '#0C447C', bg: '#E6F1FB', border: '#85B7EB' },
};

// ── IndexedDB helpers للأوفلاين ──────────────────────────────
const DB_NAME = 'hajj_offline';
const DB_VER  = 1;

function openDB() {
  return new Promise((res, rej) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = e => {
      e.target.result.createObjectStore('pending', { keyPath: 'id', autoIncrement: true });
    };
    req.onsuccess = e => res(e.target.result);
    req.onerror   = () => rej(req.error);
  });
}

async function savePending(event) {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx  = db.transaction('pending', 'readwrite');
    const req = tx.objectStore('pending').add(event);
    req.onsuccess = () => res(req.result);
    req.onerror   = () => rej(req.error);
  });
}

async function getPending() {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx  = db.transaction('pending', 'readonly');
    const req = tx.objectStore('pending').getAll();
    req.onsuccess = () => res(req.result);
    req.onerror   = () => rej(req.error);
  });
}

async function clearPending() {
  const db = await openDB();
  return new Promise((res, rej) => {
    const tx  = db.transaction('pending', 'readwrite');
    const req = tx.objectStore('pending').clear();
    req.onsuccess = () => res();
    req.onerror   = () => rej(req.error);
  });
}

// ═════════════════════════════════════════════════════════════
//  Login Screen
// ═════════════════════════════════════════════════════════════
function LoginScreen({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading(true); setError('');
    try {
      const r = await fetch(`${API}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      localStorage.setItem('hajj_token', data.token);
      localStorage.setItem('hajj_user',  JSON.stringify(data.user));
      onLogin(data.user);
    } catch (err) {
      setError(err.message || 'خطأ في الاتصال');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={S.page}>
      <div style={S.loginCard}>
        <div style={{ fontSize: 40, marginBottom: 8 }}>🕌</div>
        <h1 style={S.title}>نظام تتبع الحجاج</h1>
        <p style={S.subtitle}>تسجيل دخول المفوّج</p>
        <form onSubmit={handleSubmit} style={{ width: '100%' }}>
          <input
            style={S.input} placeholder="اسم المستخدم"
            value={username} onChange={e => setUsername(e.target.value)}
            autoComplete="username" required
          />
          <input
            style={S.input} type="password" placeholder="كلمة المرور"
            value={password} onChange={e => setPassword(e.target.value)}
            autoComplete="current-password" required
          />
          {error && <div style={S.errorBox}>{error}</div>}
          <button style={{ ...S.submitBtn, opacity: loading ? .6 : 1 }} disabled={loading}>
            {loading ? 'جارٍ الدخول...' : 'دخول'}
          </button>
        </form>
      </div>
    </div>
  );
}

// ═════════════════════════════════════════════════════════════
//  Main Coordinator Screen
// ═════════════════════════════════════════════════════════════
function CoordinatorScreen({ user, onLogout }) {
  const [status, setStatus]         = useState('idle');
  const [log, setLog]               = useState([]);
  const [pendingCount, setPending]  = useState(0);
  const [online, setOnline]         = useState(navigator.onLine);
  const [timer, setTimer]           = useState('');
  const [locations, setLocations]   = useState([]);
  const [selectedLoc, setSelectedLoc] = useState('');
  const departRef = useRef(null);
  const timerRef  = useRef(null);

  const token = localStorage.getItem('hajj_token');
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

  // ── التهيئة ───────────────────────────────────────────────
  useEffect(() => {
    fetchLocations();
    syncPending();
    const pending = setInterval(() => { if (navigator.onLine) syncPending(); }, 30000);
    window.addEventListener('online',  () => { setOnline(true); syncPending(); });
    window.addEventListener('offline', () => setOnline(false));
    return () => clearInterval(pending);
  }, []);

  async function fetchLocations() {
    try {
      const r = await fetch(`${API}/admin/locations`, { headers });
      if (r.ok) setLocations(await r.json());
    } catch (_) {}
  }

  // ── إرسال حدث ─────────────────────────────────────────────
  async function handleAction(type) {
    const event = {
      type, locationId: selectedLoc || undefined,
      recordedAt: new Date().toISOString(),
    };

    // تحديث الواجهة فوراً
    const timeStr = new Date().toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' });
    setStatus(type === 'depart' ? 'in_transit' : type === 'arrive' ? 'arrived' : 'waiting');
    setLog(prev => [{ ...event, timeStr, synced: false }, ...prev]);

    if (type === 'depart') {
      departRef.current = Date.now();
      timerRef.current  = setInterval(() => {
        const s = Math.floor((Date.now() - departRef.current) / 1000);
        setTimer(`${Math.floor(s/60)}د ${s%60}ث`);
      }, 1000);
    }
    if (type === 'arrive') {
      clearInterval(timerRef.current);
      setTimer('');
    }

    // إرسال للخادم أو حفظ أوفلاين
    try {
      const r = await fetch(`${API}/events`, {
        method: 'POST', headers, body: JSON.stringify(event),
      });
      if (!r.ok) throw new Error('server error');
      setLog(prev => prev.map((e, i) => i === 0 ? { ...e, synced: true } : e));
    } catch {
      await savePending(event);
      setPending(p => p + 1);
    }
  }

  // ── مزامنة الأوفلاين ──────────────────────────────────────
  async function syncPending() {
    if (!navigator.onLine) return;
    const pending = await getPending();
    if (!pending.length) return;
    try {
      const r = await fetch(`${API}/events/batch`, {
        method: 'POST', headers,
        body: JSON.stringify({ events: pending }),
      });
      if (r.ok) { await clearPending(); setPending(0); }
    } catch (_) {}
  }

  // ── تحديد الأزرار المتاحة ─────────────────────────────────
  const allowed = {
    idle:       ['depart'],
    in_transit: ['waiting', 'arrive'],
    waiting:    ['depart', 'arrive'],
    arrived:    ['depart'],
    delayed:    ['waiting', 'arrive'],
  }[status] || ['depart'];

  const locName = locations.find(l => l.id === selectedLoc)?.name || '';

  return (
    <div style={S.page}>
      {/* رأس الصفحة */}
      <div style={S.header}>
        <div>
          <div style={{ fontWeight: 600, fontSize: 16 }}>{user.name}</div>
          <div style={{ fontSize: 12, color: '#888', marginTop: 2 }}>مفوّج الحافلة</div>
        </div>
        <div style={{ textAlign: 'left' }}>
          <div style={S.busBadge}>🚌 {user.busNumber || 'حافلة'}</div>
          {timer && <div style={{ fontSize: 12, color: '#888', marginTop: 4 }}>{timer}</div>}
        </div>
      </div>

      {/* شريط الأوفلاين */}
      {(!online || pendingCount > 0) && (
        <div style={S.offlineBar}>
          {!online ? '📵 بدون إنترنت — الأحداث محفوظة' : `🔄 ${pendingCount} حدث في انتظار المزامنة`}
        </div>
      )}

      {/* اختيار الموقع (اختياري) */}
      <select
        style={S.locSelect}
        value={selectedLoc}
        onChange={e => setSelectedLoc(e.target.value)}
      >
        <option value="">الموقع الحالي (اختياري)</option>
        {locations.map(l => (
          <option key={l.id} value={l.id}>{l.name}</option>
        ))}
      </select>

      {/* الحالة الحالية */}
      <div style={{ ...S.statusPill, ...statusStyle(status) }}>
        {statusLabel(status)}
        {locName && ` — ${locName}`}
      </div>

      {/* الأزرار الرئيسية */}
      <div style={{ width: '100%', marginBottom: 8 }}>
        {['depart', 'waiting', 'arrive'].map(action => {
          const a   = ACTIONS[action];
          const on  = allowed.includes(action);
          return (
            <button
              key={action}
              style={{
                ...S.actionBtn,
                background: on ? a.bg : '#f5f5f5',
                color:      on ? a.color : '#bbb',
                borderColor: on ? a.border : '#e0e0e0',
                cursor: on ? 'pointer' : 'not-allowed',
              }}
              disabled={!on}
              onClick={() => on && handleAction(action)}
            >
              <span style={{ fontSize: 22 }}>{a.emoji}</span>
              {a.label}
            </button>
          );
        })}
      </div>

      {/* السجل */}
      <div style={S.logBox}>
        <div style={S.logTitle}>
          السجل
          {pendingCount > 0 && (
            <span style={S.pendingBadge}>{pendingCount} غير مزامن</span>
          )}
        </div>
        {log.length === 0
          ? <div style={{ color: '#aaa', fontSize: 12, textAlign: 'center', padding: 12 }}>لا أحداث بعد</div>
          : log.map((e, i) => (
            <div key={i} style={S.logItem}>
              <span style={{ ...S.logDot, background: ACTIONS[e.type]?.border || '#ccc' }} />
              <span style={{ flex: 1 }}>{ACTIONS[e.type]?.label}</span>
              {e.locationId && <span style={{ fontSize: 11, color: '#888' }}>
                {locations.find(l => l.id === e.locationId)?.name || ''}
              </span>}
              <span style={{ color: '#999', fontSize: 11 }}>{e.timeStr}</span>
              <span style={{
                width: 7, height: 7, borderRadius: '50%', flexShrink: 0,
                background: e.synced ? '#639922' : '#BA7517',
              }} title={e.synced ? 'مزامن' : 'أوفلاين'} />
            </div>
          ))
        }
      </div>

      <button onClick={onLogout} style={S.logoutBtn}>تسجيل الخروج</button>
    </div>
  );
}

// ── helpers ───────────────────────────────────────────────────
function statusLabel(s) {
  return { idle:'في الانتظار', in_transit:'في الطريق', waiting:'انتظار', arrived:'وصل', delayed:'متأخر' }[s] || s;
}

function statusStyle(s) {
  return {
    idle:       { background: '#f5f5f5', color: '#888' },
    in_transit: { background: '#E6F1FB', color: '#0C447C' },
    waiting:    { background: '#FAEEDA', color: '#633806' },
    arrived:    { background: '#EAF3DE', color: '#27500A' },
    delayed:    { background: '#FCEBEB', color: '#A32D2D' },
  }[s] || {};
}

// ═════════════════════════════════════════════════════════════
//  App Root
// ═════════════════════════════════════════════════════════════
export default function App() {
  const saved = JSON.parse(localStorage.getItem('hajj_user') || 'null');
  const [user, setUser] = useState(saved);

  function handleLogout() {
    localStorage.removeItem('hajj_token');
    localStorage.removeItem('hajj_user');
    setUser(null);
  }

  if (!user) return <LoginScreen onLogin={setUser} />;
  return <CoordinatorScreen user={user} onLogout={handleLogout} />;
}

// ═════════════════════════════════════════════════════════════
//  Styles
// ═════════════════════════════════════════════════════════════
const S = {
  page:       { direction:'rtl', minHeight:'100vh', background:'#f9f9f7', display:'flex', flexDirection:'column', alignItems:'center', padding:'16px', fontFamily:'system-ui,sans-serif' },
  loginCard:  { background:'#fff', borderRadius:16, padding:'28px 24px', width:'100%', maxWidth:340, boxShadow:'0 2px 12px rgba(0,0,0,.08)', display:'flex', flexDirection:'column', alignItems:'center', gap:4 },
  title:      { fontSize:20, fontWeight:600, margin:0 },
  subtitle:   { fontSize:13, color:'#888', margin:'2px 0 16px' },
  input:      { width:'100%', padding:'11px 14px', borderRadius:10, border:'1px solid #ddd', fontSize:14, marginBottom:10, textAlign:'right', background:'#fafafa', outline:'none' },
  submitBtn:  { width:'100%', padding:13, borderRadius:10, border:'none', background:'#27500A', color:'#fff', fontSize:15, fontWeight:600, cursor:'pointer', marginTop:4 },
  errorBox:   { background:'#FCEBEB', color:'#791F1F', borderRadius:8, padding:'8px 12px', fontSize:13, marginBottom:8, width:'100%', textAlign:'center' },
  header:     { width:'100%', maxWidth:380, background:'#fff', borderRadius:12, padding:'12px 16px', display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:10, boxShadow:'0 1px 4px rgba(0,0,0,.06)' },
  busBadge:   { background:'#E6F1FB', color:'#0C447C', borderRadius:8, padding:'4px 10px', fontSize:12, fontWeight:500 },
  offlineBar: { width:'100%', maxWidth:380, background:'#FAEEDA', color:'#633806', borderRadius:8, padding:'7px 12px', fontSize:12, textAlign:'center', marginBottom:8 },
  locSelect:  { width:'100%', maxWidth:380, padding:'9px 12px', borderRadius:10, border:'1px solid #ddd', fontSize:13, marginBottom:8, textAlign:'right', background:'#fff', color:'#333' },
  statusPill: { borderRadius:20, padding:'5px 16px', fontSize:13, fontWeight:500, marginBottom:12, width:'100%', maxWidth:380, textAlign:'center' },
  actionBtn:  { width:'100%', maxWidth:380, padding:18, borderRadius:12, border:'1.5px solid', fontSize:18, fontWeight:500, marginBottom:9, display:'flex', alignItems:'center', justifyContent:'center', gap:10, transition:'transform .1s' },
  logBox:     { width:'100%', maxWidth:380, background:'#fff', borderRadius:12, padding:'10px 14px', boxShadow:'0 1px 4px rgba(0,0,0,.06)', marginTop:4, flexShrink:0 },
  logTitle:   { fontSize:11, color:'#aaa', marginBottom:8, display:'flex', justifyContent:'space-between' },
  logItem:    { display:'flex', alignItems:'center', gap:7, padding:'6px 0', borderBottom:'1px solid #f0f0f0', fontSize:13 },
  logDot:     { width:7, height:7, borderRadius:'50%', flexShrink:0 },
  pendingBadge: { background:'#FAEEDA', color:'#633806', borderRadius:10, padding:'1px 8px', fontSize:11 },
  logoutBtn:  { marginTop:14, background:'transparent', border:'none', color:'#aaa', fontSize:12, cursor:'pointer' },
};
