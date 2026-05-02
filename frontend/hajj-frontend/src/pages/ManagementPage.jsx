import { useState, useEffect, useRef } from 'react'
import { api } from '../api.js'
import * as XLSX from 'xlsx'

export default function ManagementPage() {
  const [coords,  setCoords]  = useState([])
  const [loading, setLoading] = useState(true)
  const [modal,   setModal]   = useState(null)   // null | 'add' | {coord}
  const [search,  setSearch]  = useState('')
  const [toast,   setToast]   = useState('')
  const [importResult, setImportResult] = useState(null)
  const fileRef = useRef()

  async function load() {
    setLoading(true)
    try { setCoords(await api.coordinators()) } catch (e) { showToast('Error: ' + e.message) }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])

  function showToast(msg) { setToast(msg); setTimeout(() => setToast(''), 3000) }

  async function handleToggle(id) {
    try {
      const r = await api.toggleCoord(id)
      setCoords(p => p.map(c => c.id === id ? { ...c, is_active: r.is_active } : c))
      showToast('Status updated')
    } catch (e) { showToast(e.message) }
  }

  async function handleDelete(coord) {
    if (!confirm(`Delete ${coord.name}? This cannot be undone.`)) return
    try {
      await api.deleteCoord(coord.id)
      setCoords(p => p.filter(c => c.id !== coord.id))
      showToast('Coordinator deleted')
    } catch (e) { showToast(e.message) }
  }

  function handleExport() {
    const data = coords.map(c => ({
      Name:        c.name,
      Username:    c.username,
      Password:    '(hidden)',
      'Bus Number': c.bus_number || '',
      Status:       c.is_active ? 'Active' : 'Disabled',
    }))
    const ws = XLSX.utils.json_to_sheet(data)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Coordinators')
    XLSX.writeFile(wb, 'coordinators.xlsx')
  }

  function handleDownloadTemplate() {
    const ws = XLSX.utils.json_to_sheet([
      { name: 'Ahmed Ali', username: 'ahmed01', password: 'pass123', bus_number: 'B01' },
      { name: 'Khalid Omar', username: 'khalid02', password: 'pass456', bus_number: 'B02' },
    ])
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Template')
    XLSX.writeFile(wb, 'import_template.xlsx')
  }

  async function handleImport(e) {
    const file = e.target.files[0]
    if (!file) return
    const fd = new FormData()
    fd.append('file', file)
    setImportResult(null)
    try {
      const r = await api.importCoord(fd)
      setImportResult(r)
      showToast(`Imported ${r.created} coordinators`)
      load()
    } catch (err) { showToast('Import failed: ' + err.message) }
    e.target.value = ''
  }

  const filtered = coords.filter(c =>
    c.name.toLowerCase().includes(search.toLowerCase()) ||
    c.username.toLowerCase().includes(search.toLowerCase()) ||
    (c.bus_number||'').toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div style={{ maxWidth:1100, margin:'0 auto', padding:'16px 12px' }}>

      {/* Toolbar */}
      <div style={P.toolbar}>
        <h2 style={P.heading}>Coordinator & Bus Management</h2>
        <div style={P.toolActions}>
          <input
            style={P.search}
            placeholder="Search name / username / bus…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <button onClick={handleDownloadTemplate} style={P.btnSecondary}>📄 Template</button>
          <button onClick={() => fileRef.current.click()} style={P.btnSecondary}>⬆ Import Excel</button>
          <input ref={fileRef} type="file" accept=".xlsx,.xls" onChange={handleImport} style={{ display:'none' }} />
          <button onClick={handleExport} style={P.btnSecondary}>⬇ Export Excel</button>
          <button onClick={() => setModal('add')} style={P.btnPrimary}>+ Add Coordinator</button>
        </div>
      </div>

      {/* Import result */}
      {importResult && (
        <div style={{ background:'#F0FDF4', border:'1px solid #86EFAC', borderRadius:10, padding:'10px 16px', marginBottom:12, fontSize:14 }}>
          ✅ Import complete — Created: <b>{importResult.created}</b> · Skipped: <b>{importResult.skipped}</b>
          {importResult.errors?.length > 0 && (
            <div style={{ marginTop:6, color:'#B91C1C', fontSize:12 }}>
              {importResult.errors.slice(0,5).map((e,i) => <div key={i}>{e}</div>)}
            </div>
          )}
        </div>
      )}

      {/* Stats */}
      <div style={P.statsRow}>
        {[
          { label:'Total', value: coords.length, color:'#1a3a6b' },
          { label:'Active', value: coords.filter(c=>c.is_active).length, color:'#166534' },
          { label:'Disabled', value: coords.filter(c=>!c.is_active).length, color:'#B91C1C' },
        ].map(s => (
          <div key={s.label} style={P.statCard}>
            <div style={{ fontSize:11, color:'#6B7280', fontWeight:600, textTransform:'uppercase' }}>{s.label}</div>
            <div style={{ fontSize:28, fontWeight:700, color:s.color }}>{s.value}</div>
          </div>
        ))}
      </div>

      {/* Table */}
      <div style={P.tableWrap}>
        {loading
          ? <div style={P.empty}>Loading…</div>
          : filtered.length === 0
          ? <div style={P.empty}>No coordinators found.</div>
          : (
            <table style={P.table}>
              <thead>
                <tr>
                  {['Name','Username','Bus','Status','Actions'].map(h => (
                    <th key={h} style={P.th}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map(c => (
                  <tr key={c.id} style={{ borderBottom:'1px solid #F1F5F9' }}>
                    <td style={P.td}><div style={{ fontWeight:600 }}>{c.name}</div></td>
                    <td style={P.td}><code style={{ background:'#F1F5F9', padding:'2px 7px', borderRadius:5, fontSize:13 }}>{c.username}</code></td>
                    <td style={P.td}>
                      {c.bus_number
                        ? <span style={{ background:'#DBEAFE', color:'#1e3a8a', borderRadius:8, padding:'3px 10px', fontWeight:600, fontSize:13 }}>🚌 {c.bus_number}</span>
                        : <span style={{ color:'#D1D5DB' }}>—</span>}
                    </td>
                    <td style={P.td}>
                      <span style={{ background: c.is_active?'#DCFCE7':'#FEE2E2', color: c.is_active?'#166534':'#B91C1C', borderRadius:20, padding:'3px 10px', fontSize:12, fontWeight:600 }}>
                        {c.is_active ? '● Active' : '○ Disabled'}
                      </span>
                    </td>
                    <td style={{ ...P.td, whiteSpace:'nowrap' }}>
                      <button onClick={() => setModal(c)}          style={P.actionBtn}>✏ Edit</button>
                      <button onClick={() => handleToggle(c.id)}   style={{ ...P.actionBtn, color: c.is_active?'#B45309':'#166534' }}>
                        {c.is_active ? '⏸ Disable' : '▶ Enable'}
                      </button>
                      <button onClick={() => handleDelete(c)}      style={{ ...P.actionBtn, color:'#B91C1C' }}>🗑 Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        }
      </div>

      {/* Add / Edit modal */}
      {modal && (
        <CoordModal
          coord={modal === 'add' ? null : modal}
          onClose={() => setModal(null)}
          onSave={async (data) => {
            try {
              if (modal === 'add') {
                const r = await api.addCoord(data)
                setCoords(p => [...p, r])
                showToast('Coordinator added ✓')
              } else {
                const r = await api.editCoord(modal.id, data)
                setCoords(p => p.map(c => c.id === modal.id ? { ...c, ...r } : c))
                showToast('Updated ✓')
              }
              setModal(null)
            } catch (e) {
              return e.message  // return error to modal
            }
          }}
        />
      )}

      {/* Toast */}
      {toast && <div style={P.toast}>{toast}</div>}
    </div>
  )
}

// ── Add / Edit Modal ─────────────────────────────────────────
function CoordModal({ coord, onClose, onSave }) {
  const [name,       setName]       = useState(coord?.name       || '')
  const [username,   setUsername]   = useState(coord?.username   || '')
  const [password,   setPassword]   = useState('')
  const [busNumber,  setBusNumber]  = useState(coord?.bus_number || '')
  const [error,      setError]      = useState('')
  const [saving,     setSaving]     = useState(false)
  const isEdit = !!coord

  async function submit(e) {
    e.preventDefault()
    if (!isEdit && !password) return setError('Password is required for new coordinators')
    const data = { name, username, bus_number: busNumber }
    if (password) data.password = password
    setSaving(true)
    const err = await onSave(data)
    if (err) { setError(err); setSaving(false) }
  }

  return (
    <div style={F.overlay} onClick={onClose}>
      <div style={F.modal} onClick={e => e.stopPropagation()}>
        <div style={F.header}>
          <h3 style={F.title}>{isEdit ? 'Edit Coordinator' : 'Add Coordinator'}</h3>
          <button onClick={onClose} style={F.close}>✕</button>
        </div>
        <form onSubmit={submit} style={F.body}>
          <label style={F.label}>Full Name *
            <input style={F.input} value={name} onChange={e=>setName(e.target.value)} placeholder="Ahmed Al-Mutairi" required />
          </label>
          <label style={F.label}>Username *
            <input style={F.input} value={username} onChange={e=>setUsername(e.target.value)} placeholder="ahmed01" autoCapitalize="none" required />
          </label>
          <label style={F.label}>Password {isEdit && <span style={{ color:'#9CA3AF', fontWeight:400 }}>(leave blank to keep current)</span>}
            <input style={F.input} type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder={isEdit ? 'New password…' : 'Password'} />
          </label>
          <label style={F.label}>Bus Number *
            <input style={F.input} value={busNumber} onChange={e=>setBusNumber(e.target.value)} placeholder="B01" required />
          </label>
          {error && <div style={F.error}>{error}</div>}
          <div style={{ display:'flex', gap:10, marginTop:4 }}>
            <button type="button" onClick={onClose} style={F.cancelBtn}>Cancel</button>
            <button type="submit" style={{ ...F.saveBtn, opacity:saving?.6:1 }} disabled={saving}>
              {saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Add Coordinator'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ── Styles ────────────────────────────────────────────────────
const P = {
  toolbar:      { display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:12, marginBottom:14, flexWrap:'wrap' },
  heading:      { fontSize:20, fontWeight:700, color:'#1a3a6b', whiteSpace:'nowrap', margin:0 },
  toolActions:  { display:'flex', gap:8, flexWrap:'wrap', alignItems:'center' },
  search:       { padding:'8px 14px', borderRadius:10, border:'1.5px solid #E2E8F0', fontSize:14, width:220, outline:'none' },
  btnPrimary:   { padding:'8px 16px', borderRadius:10, border:'none', background:'#1a3a6b', color:'#fff', fontSize:13, fontWeight:600, cursor:'pointer', whiteSpace:'nowrap' },
  btnSecondary: { padding:'8px 14px', borderRadius:10, border:'1.5px solid #CBD5E1', background:'#fff', color:'#374151', fontSize:13, cursor:'pointer', whiteSpace:'nowrap' },
  statsRow:     { display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:10, marginBottom:14 },
  statCard:     { background:'#fff', borderRadius:10, padding:'12px 16px', boxShadow:'0 1px 3px rgba(0,0,0,.06)' },
  tableWrap:    { background:'#fff', borderRadius:14, overflow:'hidden', boxShadow:'0 1px 4px rgba(0,0,0,.07)', overflowX:'auto' },
  table:        { width:'100%', borderCollapse:'collapse', fontSize:14 },
  th:           { padding:'11px 16px', textAlign:'left', fontWeight:600, color:'#6B7280', background:'#F8FAFC', fontSize:12, textTransform:'uppercase', letterSpacing:.4, whiteSpace:'nowrap' },
  td:           { padding:'12px 16px', color:'#1F2937', verticalAlign:'middle' },
  empty:        { textAlign:'center', padding:40, color:'#9CA3AF' },
  actionBtn:    { background:'none', border:'none', cursor:'pointer', fontSize:13, fontWeight:500, color:'#374151', padding:'3px 8px', marginLeft:2, borderRadius:6 },
  toast:        { position:'fixed', bottom:24, left:'50%', transform:'translateX(-50%)', background:'#111827', color:'#fff', padding:'10px 24px', borderRadius:24, fontSize:15, fontWeight:500, zIndex:100, whiteSpace:'nowrap', boxShadow:'0 4px 20px rgba(0,0,0,.3)' },
}

const F = {
  overlay:   { position:'fixed', inset:0, background:'rgba(0,0,0,.5)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:50, padding:16 },
  modal:     { background:'#fff', borderRadius:16, width:'100%', maxWidth:440, overflow:'hidden' },
  header:    { padding:'18px 22px', display:'flex', justifyContent:'space-between', alignItems:'center', borderBottom:'1px solid #F1F5F9' },
  title:     { margin:0, fontSize:17, fontWeight:700, color:'#1a3a6b' },
  close:     { background:'#F1F5F9', border:'none', borderRadius:8, width:32, height:32, cursor:'pointer', fontSize:16 },
  body:      { padding:'20px 22px', display:'flex', flexDirection:'column', gap:14 },
  label:     { display:'flex', flexDirection:'column', gap:5, fontSize:13, fontWeight:600, color:'#374151' },
  input:     { padding:'11px 14px', borderRadius:10, border:'1.5px solid #E2E8F0', fontSize:15, outline:'none', marginTop:2 },
  error:     { background:'#FEE2E2', color:'#B91C1C', borderRadius:8, padding:'9px 14px', fontSize:13 },
  cancelBtn: { flex:1, padding:12, borderRadius:10, border:'1.5px solid #E2E8F0', background:'#fff', fontSize:14, cursor:'pointer', color:'#374151' },
  saveBtn:   { flex:2, padding:12, borderRadius:10, border:'none', background:'#1a3a6b', color:'#fff', fontSize:14, fontWeight:600, cursor:'pointer' },
}
