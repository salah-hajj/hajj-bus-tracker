import { useState, useEffect, useCallback } from 'react'
import { api, getToken } from '../api.js'
import ManagementPage from './ManagementPage.jsx'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

const STATUS_CFG = {
  depart:  { label:'Departed',bg:'#DCFCE7',color:'#166534',dot:'#16A34A' },
  waiting: { label:'Waiting', bg:'#FEF9C3',color:'#713F12',dot:'#CA8A04' },
  arrive:  { label:'Arrived', bg:'#DBEAFE',color:'#1e3a8a',dot:'#2563EB' },
  null:    { label:'Idle',    bg:'#F3F4F6',color:'#6B7280',dot:'#9CA3AF' },
}

export default function SupervisorApp({ user, onLogout }) {
  const [tab,     setTab]     = useState('dashboard')
  const [buses,   setBuses]   = useState([])
  const [history, setHistory] = useState(null)  // { bus, events }
  const [loading, setLoading] = useState(true)
  const [live,    setLive]    = useState(false)  // SSE connected

  const fetchDashboard = useCallback(async () => {
    try {
      const data = await api.dashboard()
      setBuses(data)
    } catch (e) { console.error(e.message) }
    finally { setLoading(false) }
  }, [])

  useEffect(() => {
    fetchDashboard()

    // SSE real-time
    const es = new EventSource(`${API_BASE}/supervisor/stream?token=${getToken()}`)
    es.onopen  = () => setLive(true)
    es.onerror = () => setLive(false)
    es.addEventListener('bus_update', e => {
      const ev = JSON.parse(e.data)
      setBuses(prev => prev.map(b =>
        b.bus_id === ev.busId
          ? { ...b, status: ev.eventType, last_event_at: ev.recordedAt }
          : b
      ))
    })
    const poll = setInterval(fetchDashboard, 30000)
    return () => { es.close(); clearInterval(poll) }
  }, [fetchDashboard])

  async function openHistory(bus) {
    const evs = await api.busHistory(bus.bus_id).catch(() => [])
    setHistory({ bus, evs })
  }

  // Status counts
  const counts = {
    total:   buses.length,
    depart:  buses.filter(b => b.status === 'depart').length,
    waiting: buses.filter(b => b.status === 'waiting').length,
    arrive:  buses.filter(b => b.status === 'arrive').length,
    idle:    buses.filter(b => !b.status).length,
  }

  return (
    <div style={{ minHeight:'100svh', background:'#F1F5F9' }}>

      {/* ── Navbar ── */}
      <nav style={NS.nav}>
        <div style={NS.brand}>🕌 Hajj Dashboard</div>
        <div style={NS.tabs}>
          {[['dashboard','📊 Dashboard'],['management','👥 Coordinators']].map(([t,l]) => (
            <button key={t} onClick={() => setTab(t)} style={{ ...NS.tab, ...(tab===t?NS.tabActive:{}) }}>{l}</button>
          ))}
        </div>
        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
          <div style={{ ...NS.dot, background: live ? '#4ADE80' : '#F87171' }} title={live?'Live':'Reconnecting'} />
          <button onClick={onLogout} style={NS.logout}>Sign Out</button>
        </div>
      </nav>

      {tab === 'management' && <ManagementPage />}

      {tab === 'dashboard' && (
        <div style={{ maxWidth:1100, margin:'0 auto', padding:'16px 12px' }}>

          {/* KPI row */}
          <div style={DS.kpiRow}>
            {[
              { k:'total',   l:'Total Buses', color:'#1a3a6b' },
              { k:'depart',  l:'Departed',    color:'#166534' },
              { k:'waiting', l:'Waiting',     color:'#713F12' },
              { k:'arrive',  l:'Arrived',     color:'#1e3a8a' },
            ].map(({ k, l, color }) => (
              <div key={k} style={{ ...DS.kpi, borderTop:`4px solid ${color}` }}>
                <div style={{ fontSize:11, color:'#6B7280', marginBottom:4, fontWeight:600, textTransform:'uppercase' }}>{l}</div>
                <div style={{ fontSize:32, fontWeight:700, color }}>{counts[k]}</div>
              </div>
            ))}
          </div>

          {/* Bus grid */}
          {loading
            ? <div style={{ textAlign:'center', padding:40, color:'#9CA3AF' }}>Loading…</div>
            : (
              <div style={DS.grid}>
                {buses.map(b => {
                  const sc = STATUS_CFG[b.status] || STATUS_CFG.null
                  return (
                    <div key={b.bus_id} style={DS.card} onClick={() => openHistory(b)}>
                      <div style={DS.cardTop}>
                        <div style={{ fontWeight:700, fontSize:17 }}>Bus {b.bus_number}</div>
                        <span style={{ ...DS.badge, background: sc.bg, color: sc.color }}>
                          <span style={{ ...DS.dot2, background: sc.dot }} />{sc.label}
                        </span>
                      </div>
                      <div style={DS.cardCoord}>
                        👤 {b.coordinator_name || <span style={{ color:'#D1D5DB' }}>No coordinator</span>}
                      </div>
                      {b.last_event_at && (
                        <div style={DS.cardTime}>
                          🕐 {new Date(b.last_event_at).toLocaleString()}
                        </div>
                      )}
                      <div style={DS.histBtn}>View History →</div>
                    </div>
                  )
                })}
                {buses.length === 0 && (
                  <div style={{ gridColumn:'1/-1', textAlign:'center', padding:40, color:'#9CA3AF' }}>
                    No buses yet. Add coordinators from the Coordinators tab.
                  </div>
                )}
              </div>
            )
          }
        </div>
      )}

      {/* History modal */}
      {history && (
        <HistoryModal data={history} onClose={() => setHistory(null)} />
      )}
    </div>
  )
}

function HistoryModal({ data, onClose }) {
  const { bus, evs } = data
  const sc = STATUS_CFG[bus.status] || STATUS_CFG.null
  const TYPE = { depart:'🚌 Departed', waiting:'⏳ Waiting', arrive:'✅ Arrived' }

  return (
    <div style={M.overlay} onClick={onClose}>
      <div style={M.modal} onClick={e => e.stopPropagation()}>
        <div style={M.header}>
          <div>
            <div style={{ fontWeight:700, fontSize:18 }}>Bus {bus.bus_number}</div>
            <div style={{ color:'#6B7280', fontSize:14, marginTop:2 }}>
              {bus.coordinator_name || 'No coordinator'}
            </div>
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:12 }}>
            <span style={{ ...M.badge, background:sc.bg, color:sc.color }}>{sc.label}</span>
            <button onClick={onClose} style={M.close}>✕</button>
          </div>
        </div>
        <div style={M.body}>
          {evs.length === 0
            ? <div style={{ textAlign:'center', color:'#9CA3AF', padding:24 }}>No events recorded</div>
            : evs.map((e, i) => (
              <div key={i} style={M.row}>
                <span style={{ fontSize:20 }}>{TYPE[e.event_type]?.split(' ')[0]}</span>
                <div style={{ flex:1 }}>
                  <div style={{ fontWeight:600 }}>{TYPE[e.event_type] || e.event_type}</div>
                  <div style={{ fontSize:12, color:'#9CA3AF' }}>{e.coordinator_name}</div>
                </div>
                <div style={{ color:'#6B7280', fontSize:13 }}>
                  {new Date(e.recorded_at).toLocaleString([], { month:'short', day:'numeric', hour:'2-digit', minute:'2-digit' })}
                </div>
              </div>
            ))
          }
        </div>
      </div>
    </div>
  )
}

// ── Styles ──────────────────────────────────────────────────
const NS = {
  nav:    { background:'#1a3a6b', padding:'0 16px', display:'flex', alignItems:'center', justifyContent:'space-between', height:54, gap:8, flexWrap:'wrap', position:'sticky', top:0, zIndex:20 },
  brand:  { color:'#fff', fontWeight:700, fontSize:16, whiteSpace:'nowrap' },
  tabs:   { display:'flex', gap:4 },
  tab:    { padding:'6px 14px', borderRadius:8, border:'none', background:'transparent', color:'rgba(255,255,255,.7)', cursor:'pointer', fontSize:13 },
  tabActive: { background:'rgba(255,255,255,.18)', color:'#fff', fontWeight:600 },
  dot:    { width:9, height:9, borderRadius:'50%' },
  logout: { background:'transparent', border:'1px solid rgba(255,255,255,.3)', color:'#CBD5E1', borderRadius:8, padding:'5px 12px', fontSize:12, cursor:'pointer' },
}

const DS = {
  kpiRow: { display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:10, marginBottom:16 },
  kpi:    { background:'#fff', borderRadius:10, padding:'12px 16px', boxShadow:'0 1px 3px rgba(0,0,0,.06)' },
  grid:   { display:'grid', gridTemplateColumns:'repeat(auto-fill,minmax(240px,1fr))', gap:12 },
  card:   { background:'#fff', borderRadius:14, padding:'16px', cursor:'pointer', boxShadow:'0 1px 4px rgba(0,0,0,.07)', transition:'box-shadow .2s, transform .1s', ':hover':{ boxShadow:'0 4px 12px rgba(0,0,0,.12)' } },
  cardTop:    { display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8 },
  badge:      { display:'inline-flex', alignItems:'center', gap:5, borderRadius:20, padding:'3px 10px', fontSize:12, fontWeight:600 },
  dot2:       { width:7, height:7, borderRadius:'50%' },
  cardCoord:  { fontSize:14, color:'#374151', marginBottom:4 },
  cardTime:   { fontSize:12, color:'#9CA3AF', marginBottom:6 },
  histBtn:    { fontSize:12, color:'#2563EB', fontWeight:500 },
}

const M = {
  overlay: { position:'fixed', inset:0, background:'rgba(0,0,0,.5)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:50, padding:16 },
  modal:   { background:'#fff', borderRadius:16, width:'100%', maxWidth:500, maxHeight:'80svh', display:'flex', flexDirection:'column', overflow:'hidden' },
  header:  { padding:'18px 20px', display:'flex', justifyContent:'space-between', alignItems:'center', borderBottom:'1px solid #F3F4F6' },
  badge:   { borderRadius:20, padding:'3px 12px', fontSize:13, fontWeight:600 },
  close:   { background:'#F3F4F6', border:'none', borderRadius:8, width:32, height:32, cursor:'pointer', fontSize:16, display:'flex', alignItems:'center', justifyContent:'center' },
  body:    { overflowY:'auto', padding:'12px 20px' },
  row:     { display:'flex', alignItems:'center', gap:12, padding:'10px 0', borderBottom:'1px solid #F9FAFB', fontSize:15 },
}
