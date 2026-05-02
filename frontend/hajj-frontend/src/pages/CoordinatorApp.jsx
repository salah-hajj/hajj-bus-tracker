import { useState } from 'react'
import { api } from '../api.js'

const EVENTS = {
  depart:  { ar: 'انطلاق',  en: 'Depart',  icon: '🚌', bg: '#166534', active: '#14532d' },
  waiting: { ar: 'انتظار', en: 'Waiting', icon: '⏳', bg: '#92400e', active: '#78350f' },
  arrive:  { ar: 'وصول',   en: 'Arrive',  icon: '✅', bg: '#1e3a8a', active: '#1e2d6b' },
}

const STATUS_STYLE = {
  depart:  { bg: '#DCFCE7', color: '#166534', label: 'Departed — في الطريق' },
  waiting: { bg: '#FEF9C3', color: '#713F12', label: 'Waiting — انتظار' },
  arrive:  { bg: '#DBEAFE', color: '#1e3a8a', label: 'Arrived — وصل' },
  null:    { bg: '#F3F4F6', color: '#6B7280', label: 'Not started yet' },
}

export default function CoordinatorApp({ user, onLogout }) {
  const [status,  setStatus]  = useState(null)   // last event type
  const [log,     setLog]     = useState([])
  const [sending, setSending] = useState(null)
  const [toast,   setToast]   = useState('')

  async function send(eventType) {
    setSending(eventType)
    try {
      await api.postEvent({ event_type: eventType })
      const now   = new Date()
      const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      setStatus(eventType)
      setLog(prev => [{ type: eventType, time: timeStr }, ...prev])
      showToast(`${EVENTS[eventType].ar} ✓`)
    } catch (err) {
      showToast('Error: ' + err.message)
    } finally {
      setSending(null)
    }
  }

  function showToast(msg) {
    setToast(msg)
    setTimeout(() => setToast(''), 2500)
  }

  const st = STATUS_STYLE[status] || STATUS_STYLE.null

  return (
    <div style={S.page}>

      {/* Header */}
      <div style={S.header}>
        <div>
          <div style={S.headerName}>{user.name}</div>
          <div style={S.headerSub}>Coordinator / مفوّج</div>
        </div>
        <div style={{ display:'flex', flexDirection:'column', alignItems:'flex-end', gap:6 }}>
          <div style={S.busBadge}>🚌 Bus {user.busNumber || '—'}</div>
          <button onClick={onLogout} style={S.logoutBtn}>Sign Out</button>
        </div>
      </div>

      {/* Status banner */}
      <div style={{ ...S.statusBanner, background: st.bg, color: st.color }}>
        <span style={{ fontSize:18, marginLeft:8 }}>
          { status === 'depart' ? '🟢' : status === 'waiting' ? '🟡' : status === 'arrive' ? '🔵' : '⚪' }
        </span>
        {st.label}
      </div>

      {/* Action buttons */}
      <div style={S.btnGrid}>
        {Object.entries(EVENTS).map(([key, ev]) => (
          <button
            key={key}
            style={{
              ...S.actionBtn,
              background: sending === key ? ev.active : ev.bg,
              transform: sending === key ? 'scale(0.96)' : 'none',
            }}
            onClick={() => send(key)}
            disabled={!!sending}
          >
            <span style={{ fontSize: 36, display:'block', marginBottom:6 }}>{ev.icon}</span>
            <span style={{ fontSize: 22, fontWeight:700, display:'block' }}>{ev.ar}</span>
            <span style={{ fontSize: 14, opacity:.85, display:'block', marginTop:2 }}>{ev.en}</span>
          </button>
        ))}
      </div>

      {/* Event log */}
      {log.length > 0 && (
        <div style={S.logBox}>
          <div style={S.logTitle}>Recent Actions</div>
          {log.map((e, i) => {
            const ev = EVENTS[e.type]
            return (
              <div key={i} style={S.logRow}>
                <span style={{ fontSize:18 }}>{ev.icon}</span>
                <span style={{ flex:1, fontWeight:500 }}>{ev.ar} — {ev.en}</span>
                <span style={{ color:'#9CA3AF', fontSize:13 }}>{e.time}</span>
              </div>
            )
          })}
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div style={S.toast}>{toast}</div>
      )}
    </div>
  )
}

const S = {
  page:          { minHeight:'100svh', background:'#F9FAFB', display:'flex', flexDirection:'column', maxWidth:480, margin:'0 auto' },
  header:        { background:'#1a3a6b', padding:'16px 20px', display:'flex', justifyContent:'space-between', alignItems:'center' },
  headerName:    { color:'#fff', fontSize:18, fontWeight:700 },
  headerSub:     { color:'#93C5FD', fontSize:13, marginTop:3 },
  busBadge:      { background:'rgba(255,255,255,.18)', color:'#fff', borderRadius:20, padding:'4px 14px', fontSize:14, fontWeight:600 },
  logoutBtn:     { background:'transparent', border:'1px solid rgba(255,255,255,.3)', color:'#CBD5E1', borderRadius:8, padding:'3px 10px', fontSize:12, cursor:'pointer' },
  statusBanner:  { margin:'16px', borderRadius:12, padding:'14px 18px', fontSize:16, fontWeight:600, display:'flex', alignItems:'center', transition:'all .3s' },
  btnGrid:       { display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:12, padding:'4px 16px 16px' },
  actionBtn:     { border:'none', borderRadius:16, padding:'22px 8px', cursor:'pointer', color:'#fff', transition:'transform .1s, background .1s', boxShadow:'0 4px 12px rgba(0,0,0,.2)' },
  logBox:        { margin:'0 16px', background:'#fff', borderRadius:14, padding:'14px 16px', boxShadow:'0 1px 4px rgba(0,0,0,.07)' },
  logTitle:      { fontSize:12, color:'#9CA3AF', marginBottom:10, fontWeight:600, textTransform:'uppercase', letterSpacing:.5 },
  logRow:        { display:'flex', alignItems:'center', gap:10, padding:'8px 0', borderBottom:'1px solid #F3F4F6', fontSize:15 },
  toast:         { position:'fixed', bottom:28, left:'50%', transform:'translateX(-50%)', background:'#111827', color:'#fff', padding:'10px 22px', borderRadius:24, fontSize:15, fontWeight:500, boxShadow:'0 4px 20px rgba(0,0,0,.3)', zIndex:100, whiteSpace:'nowrap' },
}
