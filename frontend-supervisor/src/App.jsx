/**
 * supervisor/src/App.jsx
 * لوحة المشرف الكاملة:
 *   - KPIs
 *   - تنبيهات
 *   - جدول مع pagination
 *   - تفاصيل حافلة
 *   - تقارير + تصدير CSV
 *   - لوحة الإعدادات
 */
import { useState, useEffect, useCallback } from 'react';

const API = import.meta.env.VITE_API_URL || 'http://localhost:3001/api';

// ─── الثوابت ──────────────────────────────────────────────────
const STATUS_CONFIG = {
  delayed:    { label: 'متأخرة',     bg: '#FCEBEB', color: '#A32D2D', dot: '#E24B4A', priority: 0 },
  waiting:    { label: 'انتظار',     bg: '#FAEEDA', color: '#633806', dot: '#BA7517', priority: 1 },
  in_transit: { label: 'في الطريق', bg: '#E6F1FB', color: '#0C447C', dot: '#378ADD', priority: 2 },
  arrived:    { label: 'وصلت',      bg: '#EAF3DE', color: '#27500A', dot: '#639922', priority: 3 },
  idle:       { label: 'لم تنطلق',  bg: '#F1EFE8', color: '#5F5E5A', dot: '#B4B2A9', priority: 4 },
};

const PAGE_SIZE = 20;

// ─── Auth helpers ─────────────────────────────────────────────
const getToken  = () => localStorage.getItem('hajj_token');
const getUser   = () => JSON.parse(localStorage.getItem('hajj_user') || 'null');
const authHdr   = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` });

// ═══════════════════════════════════════════════════════════════
//  LOGIN
// ═══════════════════════════════════════════════════════════════
function Login({ onLogin }) {
  const [u, setU] = useState('admin');
  const [p, setP] = useState('');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault(); setErr(''); setLoading(true);
    try {
      const r = await fetch(`${API}/auth/login`, {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ username: u, password: p }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      if (d.user.role !== 'supervisor') throw new Error('هذه الواجهة للمشرف فقط');
      localStorage.setItem('hajj_token', d.token);
      localStorage.setItem('hajj_user',  JSON.stringify(d.user));
      onLogin(d.user);
    } catch (e) { setErr(e.message); }
    finally { setLoading(false); }
  }

  return (
    <div style={{direction:'rtl',minHeight:'100vh',background:'#f9f9f7',display:'flex',alignItems:'center',justifyContent:'center',fontFamily:'system-ui'}}>
      <div style={{background:'#fff',borderRadius:16,padding:'32px 28px',width:360,boxShadow:'0 2px 16px rgba(0,0,0,.1)'}}>
        <div style={{textAlign:'center',marginBottom:20}}>
          <div style={{fontSize:40}}>🕌</div>
          <h1 style={{fontSize:20,fontWeight:600,margin:'6px 0 2px'}}>نظام تتبع الحجاج</h1>
          <p style={{color:'#888',fontSize:13}}>لوحة تحكم المشرف</p>
        </div>
        <form onSubmit={submit}>
          <input style={IS.input} placeholder="اسم المستخدم" value={u} onChange={e=>setU(e.target.value)} required />
          <input style={IS.input} type="password" placeholder="كلمة المرور" value={p} onChange={e=>setP(e.target.value)} required />
          {err && <div style={{background:'#FCEBEB',color:'#791F1F',borderRadius:8,padding:'7px 12px',fontSize:13,marginBottom:8}}>{err}</div>}
          <button style={{...IS.btn, opacity:loading?.6:1}} disabled={loading}>{loading?'جارٍ الدخول...':'دخول'}</button>
        </form>
      </div>
    </div>
  );
}

const IS = {
  input: {width:'100%',padding:'10px 13px',borderRadius:9,border:'1px solid #ddd',fontSize:14,marginBottom:10,textAlign:'right',background:'#fafafa',outline:'none',boxSizing:'border-box'},
  btn:   {width:'100%',padding:12,borderRadius:9,border:'none',background:'#1a3a6b',color:'#fff',fontSize:15,fontWeight:600,cursor:'pointer'},
};

// ═══════════════════════════════════════════════════════════════
//  DASHBOARD
// ═══════════════════════════════════════════════════════════════
function Dashboard({ user, onLogout }) {
  const [buses, setBuses]         = useState([]);
  const [kpis, setKpis]           = useState({});
  const [alerts, setAlerts]       = useState([]);
  const [tab, setTab]             = useState('live');       // live | reports | settings
  const [filter, setFilter]       = useState('all');
  const [page, setPage]           = useState(1);
  const [selectedBus, setSelected] = useState(null);
  const [busDetail, setBusDetail] = useState(null);
  const [loading, setLoading]     = useState(true);
  const [lastUpdate, setLastUpdate] = useState(null);

  // ── حضر البيانات ──────────────────────────────────────────
  const fetchLive = useCallback(async () => {
    try {
      const r = await fetch(`${API}/supervisor/live`, { headers: authHdr() });
      if (!r.ok) return;
      const d = await r.json();
      setBuses(d.buses || []);
      setKpis(d.kpis || {});
      setLastUpdate(new Date());
    } catch (_) {}
    finally { setLoading(false); }
  }, []);

  const fetchAlerts = useCallback(async () => {
    try {
      const r = await fetch(`${API}/supervisor/alerts`, { headers: authHdr() });
      if (r.ok) setAlerts(await r.json());
    } catch (_) {}
  }, []);

  useEffect(() => {
    fetchLive();
    fetchAlerts();

    // SSE للتحديثات الفورية
    const es = new EventSource(`${API}/supervisor/stream?token=${getToken()}`);
    es.addEventListener('bus_update', () => { fetchLive(); });
    es.addEventListener('new_alert',  (e) => {
      const a = JSON.parse(e.data);
      setAlerts(prev => [a, ...prev.filter(x => x.id !== a.id)]);
    });
    es.onerror = () => es.close();

    // Fallback polling كل 30 ثانية
    const poll = setInterval(fetchLive, 30000);
    return () => { es.close(); clearInterval(poll); };
  }, [fetchLive, fetchAlerts]);

  async function resolveAlert(id) {
    await fetch(`${API}/supervisor/alerts/${id}/resolve`, { method:'PATCH', headers: authHdr() });
    setAlerts(prev => prev.filter(a => a.id !== id));
  }

  async function loadBusDetail(bus) {
    setSelected(bus.id);
    try {
      const r = await fetch(`${API}/supervisor/bus/${bus.id}`, { headers: authHdr() });
      if (r.ok) setBusDetail({ bus, events: await r.json() });
    } catch (_) { setBusDetail({ bus, events: [] }); }
  }

  // ── فلترة وترتيب ─────────────────────────────────────────
  const filtered = buses
    .filter(b => filter === 'all' || b.status === filter || (!b.status && filter === 'idle'))
    .sort((a, b) => {
      const pa = STATUS_CONFIG[a.status]?.priority ?? 5;
      const pb = STATUS_CONFIG[b.status]?.priority ?? 5;
      return pa !== pb ? pa - pb : (a.last_event_at < b.last_event_at ? 1 : -1);
    });

  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const paginated  = filtered.slice((page-1)*PAGE_SIZE, page*PAGE_SIZE);

  return (
    <div style={{direction:'rtl',minHeight:'100vh',background:'#f9f9f7',fontFamily:'system-ui',color:'#1a1a1a'}}>

      {/* ── Navbar ── */}
      <div style={{background:'#fff',borderBottom:'1px solid #eee',padding:'0 20px',display:'flex',alignItems:'center',justifyContent:'space-between',height:52,position:'sticky',top:0,zIndex:10}}>
        <div style={{display:'flex',alignItems:'center',gap:12}}>
          <span style={{fontSize:22}}>🕌</span>
          <span style={{fontWeight:600,fontSize:15}}>نظام تتبع الحجاج</span>
          {lastUpdate && <span style={{fontSize:11,color:'#aaa',marginRight:8}}>آخر تحديث: {lastUpdate.toLocaleTimeString('ar-SA')}</span>}
        </div>
        <div style={{display:'flex',gap:4}}>
          {[['live','لوحة التحكم'],['reports','التقارير'],['settings','الإعدادات']].map(([t,l]) => (
            <button key={t} onClick={()=>setTab(t)}
              style={{padding:'6px 14px',borderRadius:8,border:'none',cursor:'pointer',fontSize:13,
                background: tab===t ? '#1a3a6b' : 'transparent',
                color: tab===t ? '#fff' : '#555', fontWeight: tab===t ? 500 : 400}}>
              {l}
            </button>
          ))}
          <button onClick={onLogout} style={{padding:'6px 12px',borderRadius:8,border:'1px solid #eee',background:'transparent',color:'#999',fontSize:12,cursor:'pointer',marginRight:8}}>خروج</button>
        </div>
      </div>

      <div style={{maxWidth:1100,margin:'0 auto',padding:'16px 16px'}}>

        {tab === 'live' && (
          <>
            {/* ── KPIs ── */}
            <div style={{display:'grid',gridTemplateColumns:'repeat(5,minmax(0,1fr))',gap:8,marginBottom:12}}>
              {[
                { key:'delayed',  label:'متأخرة',     color:'#A32D2D', bg:'#FCEBEB' },
                { key:'waiting',  label:'انتظار',     color:'#633806', bg:'#FAEEDA' },
                { key:'transit',  label:'في الطريق',  color:'#0C447C', bg:'#E6F1FB' },
                { key:'arrived',  label:'وصلت',       color:'#27500A', bg:'#EAF3DE' },
                { key:'total',    label:'الإجمالي',   color:'#1a1a1a', bg:'#f5f5f5' },
              ].map(({key,label,color,bg}) => (
                <div key={key} style={{background:bg,borderRadius:10,padding:'10px 14px',cursor:key!=='total'?'pointer':'default'}}
                  onClick={()=>key!=='total' && setFilter(key==='transit'?'in_transit':key)}>
                  <div style={{fontSize:11,color,marginBottom:3}}>{label}</div>
                  <div style={{fontSize:26,fontWeight:600,color}}>
                    {loading ? '—' : kpis[key] ?? 0}
                  </div>
                </div>
              ))}
            </div>

            {/* ── تنبيهات ── */}
            {alerts.length > 0 && (
              <div style={{background:'#FCEBEB',border:'1px solid #F09595',borderRadius:10,padding:'10px 14px',marginBottom:12}}>
                <div style={{fontWeight:500,color:'#791F1F',fontSize:13,marginBottom:8}}>⚠ تنبيهات نشطة ({alerts.length})</div>
                {alerts.map(a => (
                  <div key={a.id} style={{display:'flex',alignItems:'center',gap:8,padding:'5px 0',borderBottom:'1px solid #F9C9C9',fontSize:12,color:'#791F1F'}}>
                    <span style={{flex:1}}>{a.message}</span>
                    <span style={{fontSize:11,color:'#C57070'}}>{new Date(a.created_at).toLocaleTimeString('ar-SA')}</span>
                    <button onClick={()=>resolveAlert(a.id)} style={{padding:'2px 8px',borderRadius:6,border:'1px solid #F09595',background:'#fff',color:'#791F1F',fontSize:11,cursor:'pointer'}}>تم</button>
                  </div>
                ))}
              </div>
            )}

            {/* ── فلاتر ── */}
            <div style={{display:'flex',gap:6,marginBottom:8,flexWrap:'wrap'}}>
              {[['all','الكل'],['delayed','متأخرة'],['waiting','انتظار'],['in_transit','في الطريق'],['arrived','وصلت'],['idle','لم تنطلق']].map(([v,l]) => {
                const cnt = v==='all' ? buses.length : buses.filter(b=>(b.status||'idle')===v).length;
                const cfg = STATUS_CONFIG[v] || STATUS_CONFIG.idle;
                return (
                  <button key={v} onClick={()=>{setFilter(v);setPage(1);}}
                    style={{padding:'4px 12px',borderRadius:20,border:`1px solid ${filter===v?cfg.dot:'#ddd'}`,
                      background: filter===v ? cfg.bg : 'transparent',
                      color: filter===v ? cfg.color : '#888',
                      fontWeight: filter===v ? 500 : 400, fontSize:12, cursor:'pointer'}}>
                    {l} ({cnt})
                  </button>
                );
              })}
            </div>

            {/* ── جدول ── */}
            <div style={{background:'#fff',borderRadius:12,border:'1px solid #eee',overflow:'hidden',marginBottom:8}}>
              <table style={{width:'100%',borderCollapse:'collapse',fontSize:13}}>
                <thead>
                  <tr style={{background:'#fafafa',borderBottom:'1px solid #eee'}}>
                    {['الحافلة','المفوّج','الحالة','الموقع الحالي','المدة','التأخير','آخر تحديث'].map(h => (
                      <th key={h} style={{padding:'9px 12px',textAlign:'right',fontWeight:500,color:'#888',fontSize:12,whiteSpace:'nowrap'}}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {paginated.map(b => {
                    const st  = b.status || 'idle';
                    const cfg = STATUS_CONFIG[st] || STATUS_CONFIG.idle;
                    const elapsed   = b.elapsed_min ? `${b.elapsed_min}د` : '—';
                    const delay     = b.delay_minutes > 0 ? <span style={{color:'#A32D2D',fontWeight:500}}>+{b.delay_minutes}د</span> : (b.elapsed_min ? <span style={{color:'#888'}}>في الوقت</span> : '—');
                    const silentMin = parseInt(b.silent_min);
                    const updColor  = silentMin > 20 ? '#A32D2D' : silentMin > 10 ? '#633806' : '#888';
                    return (
                      <tr key={b.id} onClick={()=>loadBusDetail(b)}
                        style={{borderBottom:'1px solid #f5f5f5',cursor:'pointer',background:selectedBus===b.id?'#f0f7ff':'',
                          ...(st==='delayed'?{background:'#FFF8F8'}:st==='waiting'?{background:'#FFFBF4'}:{})}}>
                        <td style={{padding:'9px 12px',fontWeight:600}}>{b.bus_number}</td>
                        <td style={{padding:'9px 12px',color:'#555'}}>{b.coordinator_name||'—'}</td>
                        <td style={{padding:'9px 12px'}}>
                          <span style={{...Sb.pill, background:cfg.bg, color:cfg.color}}>
                            <span style={{width:7,height:7,borderRadius:'50%',background:cfg.dot,display:'inline-block',marginLeft:5}} />
                            {cfg.label}
                          </span>
                        </td>
                        <td style={{padding:'9px 12px',color:'#666',fontSize:12}}>{b.current_location||'—'}</td>
                        <td style={{padding:'9px 12px',color:'#666'}}>{elapsed}</td>
                        <td style={{padding:'9px 12px'}}>{delay}</td>
                        <td style={{padding:'9px 12px',color:updColor,fontSize:12}}>{silentMin>0?`${silentMin}د`:'الآن'}</td>
                      </tr>
                    );
                  })}
                  {paginated.length === 0 && (
                    <tr><td colSpan={7} style={{padding:20,textAlign:'center',color:'#aaa'}}>لا توجد حافلات بهذا الفلتر</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* ── Pagination ── */}
            {totalPages > 1 && (
              <div style={{display:'flex',gap:6,justifyContent:'center',marginBottom:12}}>
                <button disabled={page<=1} onClick={()=>setPage(p=>p-1)} style={Sb.pgBtn}>السابق</button>
                <span style={{padding:'4px 10px',fontSize:13,color:'#666'}}>{page} / {totalPages}</span>
                <button disabled={page>=totalPages} onClick={()=>setPage(p=>p+1)} style={Sb.pgBtn}>التالي</button>
              </div>
            )}

            {/* ── تفاصيل الحافلة ── */}
            {busDetail && (
              <BusDetail detail={busDetail} onClose={()=>{setSelected(null);setBusDetail(null);}} />
            )}
          </>
        )}

        {tab === 'reports' && <ReportsPanel />}
        {tab === 'settings' && <SettingsPanel />}
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  BUS DETAIL PANEL
// ═══════════════════════════════════════════════════════════════
function BusDetail({ detail, onClose }) {
  const { bus, events } = detail;
  const typeLabel = { depart:'انطلاق', arrive:'وصول', waiting:'انتظار', gps_update:'GPS' };
  const typeDot   = { depart:'#639922', arrive:'#378ADD', waiting:'#BA7517', gps_update:'#aaa' };
  return (
    <div style={{background:'#fff',borderRadius:12,border:'1px solid #eee',padding:'14px 16px',marginBottom:12}}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:12}}>
        <div style={{fontWeight:600,fontSize:14}}>حافلة {bus.bus_number} — {bus.driver_name || '—'}</div>
        <button onClick={onClose} style={{background:'none',border:'1px solid #eee',borderRadius:6,cursor:'pointer',padding:'3px 10px',fontSize:12,color:'#888'}}>إغلاق</button>
      </div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:8,marginBottom:12}}>
        {[
          ['المفوّج', bus.coordinator_name],
          ['المجموعة', bus.group_leader],
          ['آخر موقع', bus.current_location || '—'],
        ].map(([l,v]) => (
          <div key={l} style={{background:'#f9f9f7',borderRadius:8,padding:'8px 10px'}}>
            <div style={{fontSize:11,color:'#aaa',marginBottom:3}}>{l}</div>
            <div style={{fontSize:13,fontWeight:500}}>{v||'—'}</div>
          </div>
        ))}
      </div>
      <div style={{fontSize:12,color:'#888',marginBottom:6}}>Timeline</div>
      {events.length === 0
        ? <div style={{color:'#ccc',fontSize:12,textAlign:'center',padding:8}}>لا أحداث مسجّلة</div>
        : events.map((e,i) => (
          <div key={i} style={{display:'flex',alignItems:'center',gap:8,padding:'5px 0',borderBottom:'1px solid #f5f5f5',fontSize:12}}>
            <span style={{width:8,height:8,borderRadius:'50%',background:typeDot[e.type]||'#ccc',flexShrink:0}} />
            <span style={{minWidth:55,fontWeight:500}}>{typeLabel[e.type]||e.type}</span>
            <span style={{color:'#777',flex:1}}>{e.location_name||''}</span>
            <span style={{color:'#aaa'}}>{new Date(e.recorded_at).toLocaleString('ar-SA')}</span>
            <span style={{width:6,height:6,borderRadius:'50%',background:e.synced?'#639922':'#BA7517',flexShrink:0}} title={e.synced?'مزامن':'أوفلاين'} />
          </div>
        ))
      }
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  REPORTS PANEL
// ═══════════════════════════════════════════════════════════════
function ReportsPanel() {
  const [trips, setTrips]         = useState([]);
  const [delays, setDelays]       = useState([]);
  const [compliance, setCompliance] = useState([]);
  const [reportTab, setReportTab] = useState('trips');
  const [loading, setLoading]     = useState(false);

  async function load(type) {
    setReportTab(type); setLoading(true);
    try {
      const r = await fetch(`${API}/reports/${type}`, { headers: authHdr() });
      const d = await r.json();
      if (type === 'trips')      setTrips(Array.isArray(d) ? d : d.data || []);
      if (type === 'delays')     setDelays(d);
      if (type === 'compliance') setCompliance(d);
    } catch (_) {}
    finally { setLoading(false); }
  }

  useEffect(() => { load('trips'); }, []);

  return (
    <div>
      <div style={{display:'flex',gap:6,marginBottom:12,flexWrap:'wrap',alignItems:'center'}}>
        {[['trips','تقرير الرحلات'],['delays','تقرير التأخير'],['compliance','الالتزام']].map(([t,l]) => (
          <button key={t} onClick={()=>load(t)}
            style={{padding:'5px 14px',borderRadius:8,border:'none',cursor:'pointer',fontSize:13,
              background:reportTab===t?'#1a3a6b':'#f0f0f0',
              color:reportTab===t?'#fff':'#555'}}>
            {l}
          </button>
        ))}
        <a href={`${API}/reports/export/trips.csv`} target="_blank"
          style={{marginRight:'auto',padding:'5px 14px',borderRadius:8,background:'#EAF3DE',color:'#27500A',fontSize:13,textDecoration:'none',border:'1px solid #97C459'}}>
          ⬇ تصدير Excel
        </a>
      </div>

      {loading && <div style={{color:'#aaa',textAlign:'center',padding:20}}>جارٍ التحميل...</div>}

      {!loading && reportTab === 'trips' && (
        <div style={{background:'#fff',borderRadius:12,border:'1px solid #eee',overflow:'auto'}}>
          <table style={{width:'100%',borderCollapse:'collapse',fontSize:12}}>
            <thead>
              <tr style={{background:'#fafafa',borderBottom:'1px solid #eee'}}>
                {['الحافلة','المفوّج','يوم الحج','من','إلى','انطلاق','وصول','مخطط','فعلي','تأخير'].map(h => (
                  <th key={h} style={{padding:'8px 10px',textAlign:'right',fontWeight:500,color:'#888',whiteSpace:'nowrap'}}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {trips.map((t,i) => (
                <tr key={i} style={{borderBottom:'1px solid #f5f5f5',background:t.delay_minutes>0?'#FFF8F8':''}}>
                  <td style={{padding:'7px 10px',fontWeight:600}}>{t['رقم الحافلة']||t.bus_number}</td>
                  <td style={{padding:'7px 10px',color:'#666'}}>{t['المفوّج']||t.coordinator}</td>
                  <td style={{padding:'7px 10px',color:'#888',textAlign:'center'}}>{t['يوم الحج']||t.hajj_day}</td>
                  <td style={{padding:'7px 10px',color:'#666'}}>{t['من']||t.from_location}</td>
                  <td style={{padding:'7px 10px',color:'#666'}}>{t['إلى']||t.to_location}</td>
                  <td style={{padding:'7px 10px',color:'#888',fontSize:11}}>{t['وقت الانطلاق']||t.started_at||'—'}</td>
                  <td style={{padding:'7px 10px',color:'#888',fontSize:11}}>{t['وقت الوصول']||t.arrived_at||'—'}</td>
                  <td style={{padding:'7px 10px',textAlign:'center'}}>{t['الزمن المخطط (د)']||t.expected_minutes||'—'}</td>
                  <td style={{padding:'7px 10px',textAlign:'center'}}>{t['الزمن الفعلي (د)']||t.actual_minutes||'—'}</td>
                  <td style={{padding:'7px 10px',textAlign:'center',color:t.delay_minutes>0?'#A32D2D':'#27500A',fontWeight:t.delay_minutes>0?600:400}}>
                    {t.delay_minutes > 0 ? `+${t.delay_minutes}د` : t.delay_minutes <= 0 && t.delay_minutes !== null ? 'في الوقت' : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && reportTab === 'delays' && (
        <div style={{background:'#fff',borderRadius:12,border:'1px solid #eee',overflow:'auto'}}>
          <table style={{width:'100%',borderCollapse:'collapse',fontSize:13}}>
            <thead>
              <tr style={{background:'#fafafa',borderBottom:'1px solid #eee'}}>
                {['الحافلة','إجمالي الرحلات','رحلات متأخرة','متوسط التأخير','أعلى تأخير'].map(h => (
                  <th key={h} style={{padding:'9px 12px',textAlign:'right',fontWeight:500,color:'#888'}}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {delays.map((d,i) => (
                <tr key={i} style={{borderBottom:'1px solid #f5f5f5'}}>
                  <td style={{padding:'9px 12px',fontWeight:600}}>{d.bus_number}</td>
                  <td style={{padding:'9px 12px',color:'#555'}}>{d.total_trips}</td>
                  <td style={{padding:'9px 12px',color:d.delayed_trips>0?'#A32D2D':'#27500A',fontWeight:500}}>{d.delayed_trips}</td>
                  <td style={{padding:'9px 12px',color:'#555'}}>{d.avg_delay_min ? `${d.avg_delay_min}د` : '—'}</td>
                  <td style={{padding:'9px 12px',color:d.max_delay_min>0?'#A32D2D':'#555'}}>{d.max_delay_min ? `${d.max_delay_min}د` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loading && reportTab === 'compliance' && (
        <div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:12}}>
          {compliance.map((c,i) => (
            <div key={i} style={{background:'#fff',borderRadius:12,border:'1px solid #eee',padding:'16px 18px'}}>
              <div style={{fontWeight:600,marginBottom:10}}>يوم {c.hajj_day} ذو الحجة</div>
              {[
                ['الرحلات الكلية', c.total_trips, '#555'],
                ['في الوقت', c.on_time, '#27500A'],
                ['متأخرة', c.delayed, '#A32D2D'],
                ['نسبة الالتزام', `${c.compliance_pct}%`, c.compliance_pct >= 80 ? '#27500A' : '#A32D2D'],
              ].map(([l,v,col]) => (
                <div key={l} style={{display:'flex',justifyContent:'space-between',padding:'5px 0',borderBottom:'1px solid #f5f5f5',fontSize:13}}>
                  <span style={{color:'#888'}}>{l}</span>
                  <span style={{fontWeight:500,color:col}}>{v}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
//  SETTINGS PANEL (مبسط)
// ═══════════════════════════════════════════════════════════════
function SettingsPanel() {
  const [locs, setLocs]   = useState([]);
  const [buses, setBuses] = useState([]);
  const [stab, setStab]   = useState('locations');

  useEffect(() => {
    fetch(`${API}/admin/locations`, { headers: authHdr() }).then(r=>r.json()).then(setLocs).catch(()=>{});
    fetch(`${API}/admin/buses`,     { headers: authHdr() }).then(r=>r.json()).then(setBuses).catch(()=>{});
  }, []);

  async function doReset() {
    if (!window.confirm('هل أنت متأكد من إعادة ضبط جميع الرحلات؟\nالإعدادات والمستخدمون يبقون.')) return;
    const r = await fetch(`${API}/supervisor/reset`, { method:'POST', headers: authHdr() });
    const d = await r.json();
    alert(d.message || d.error);
  }

  const typeLabel = { assembly:'نقطة تجمع', parking:'موقف', camp:'مخيم' };

  return (
    <div>
      <div style={{display:'flex',gap:6,marginBottom:14}}>
        {[['locations','المواقع'],['buses','الحافلات'],['reset','إعادة الضبط']].map(([t,l]) => (
          <button key={t} onClick={()=>setStab(t)}
            style={{padding:'5px 14px',borderRadius:8,border:'none',cursor:'pointer',fontSize:13,
              background:stab===t?(t==='reset'?'#A32D2D':'#1a3a6b'):'#f0f0f0',
              color:stab===t?'#fff':'#555'}}>
            {l}
          </button>
        ))}
      </div>

      {stab === 'locations' && (
        <div style={{background:'#fff',borderRadius:12,border:'1px solid #eee',overflow:'hidden'}}>
          <table style={{width:'100%',borderCollapse:'collapse',fontSize:13}}>
            <thead>
              <tr style={{background:'#fafafa',borderBottom:'1px solid #eee'}}>
                {['الاسم','النوع','الحالة'].map(h=><th key={h} style={{padding:'9px 12px',textAlign:'right',fontWeight:500,color:'#888'}}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {locs.map(l => (
                <tr key={l.id} style={{borderBottom:'1px solid #f5f5f5'}}>
                  <td style={{padding:'9px 12px',fontWeight:500}}>{l.name}</td>
                  <td style={{padding:'9px 12px',color:'#666'}}>{typeLabel[l.type]||l.type}</td>
                  <td style={{padding:'9px 12px'}}>
                    <span style={{fontSize:11,padding:'2px 8px',borderRadius:20,background:l.is_active?'#EAF3DE':'#f5f5f5',color:l.is_active?'#27500A':'#aaa'}}>
                      {l.is_active ? 'نشط' : 'معطّل'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {stab === 'buses' && (
        <div style={{background:'#fff',borderRadius:12,border:'1px solid #eee',overflow:'hidden'}}>
          <table style={{width:'100%',borderCollapse:'collapse',fontSize:13}}>
            <thead>
              <tr style={{background:'#fafafa',borderBottom:'1px solid #eee'}}>
                {['رقم الحافلة','السائق','المفوّج','قائد المجموعة'].map(h=><th key={h} style={{padding:'9px 12px',textAlign:'right',fontWeight:500,color:'#888'}}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {buses.map(b => (
                <tr key={b.id} style={{borderBottom:'1px solid #f5f5f5'}}>
                  <td style={{padding:'9px 12px',fontWeight:600}}>{b.bus_number}</td>
                  <td style={{padding:'9px 12px',color:'#666'}}>{b.driver_name||'—'}</td>
                  <td style={{padding:'9px 12px',color:'#666'}}>{b.coordinator_name||'—'}</td>
                  <td style={{padding:'9px 12px',color:'#666'}}>{b.group_leader||'—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {stab === 'reset' && (
        <div style={{background:'#fff',borderRadius:12,border:'1px solid #eee',padding:24,maxWidth:420}}>
          <div style={{fontWeight:600,marginBottom:8,fontSize:15}}>⚠ إعادة ضبط النظام</div>
          <p style={{fontSize:13,color:'#666',marginBottom:16,lineHeight:1.6}}>
            يحذف هذا الإجراء جميع بيانات الرحلات والأحداث والتنبيهات.<br/>
            <strong>الإعدادات والمستخدمون والمواقع تبقى كما هي.</strong>
          </p>
          <button onClick={doReset}
            style={{padding:'10px 20px',borderRadius:10,background:'#FCEBEB',color:'#A32D2D',border:'1px solid #F09595',fontSize:13,fontWeight:500,cursor:'pointer'}}>
            🔄 إعادة ضبط الرحلات
          </button>
        </div>
      )}
    </div>
  );
}

// ─── shared styles ────────────────────────────────────────────
const Sb = {
  pill:  { display:'inline-flex', alignItems:'center', borderRadius:20, padding:'3px 9px', fontSize:11, fontWeight:500, whiteSpace:'nowrap' },
  pgBtn: { padding:'5px 14px', borderRadius:8, border:'1px solid #eee', background:'#fff', fontSize:13, cursor:'pointer', color:'#555' },
};

// ═══════════════════════════════════════════════════════════════
//  APP ROOT
// ═══════════════════════════════════════════════════════════════
export default function App() {
  const saved = getUser();
  const [user, setUser] = useState(saved?.role === 'supervisor' ? saved : null);

  function logout() {
    localStorage.removeItem('hajj_token');
    localStorage.removeItem('hajj_user');
    setUser(null);
  }

  return user ? <Dashboard user={user} onLogout={logout} /> : <Login onLogin={setUser} />;
}
