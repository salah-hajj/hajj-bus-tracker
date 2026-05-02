import { useState } from 'react'
import { api, saveToken } from '../api.js'

export default function LoginPage({ onLogin }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error,    setError]    = useState('')
  const [loading,  setLoading]  = useState(false)

  async function submit(e) {
    e.preventDefault()
    setError(''); setLoading(true)
    try {
      const data = await api.login({ username: username.trim(), password })
      saveToken(data.token)
      onLogin(data.user)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={S.page}>
      <div style={S.card}>
        <div style={S.logo}>🕌</div>
        <h1 style={S.title}>Hajj Bus System</h1>
        <p style={S.sub}>نظام تتبع حافلات الحج</p>

        <form onSubmit={submit}>
          <input
            style={S.input}
            placeholder="Username"
            value={username}
            onChange={e => setUsername(e.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            required
          />
          <input
            style={S.input}
            type="password"
            placeholder="Password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            required
          />
          {error && <div style={S.error}>{error}</div>}
          <button style={{ ...S.btn, opacity: loading ? .6 : 1 }} disabled={loading}>
            {loading ? 'Signing in…' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  )
}

const S = {
  page:  { minHeight:'100svh', background:'linear-gradient(135deg,#1a3a6b,#0d2040)', display:'flex', alignItems:'center', justifyContent:'center', padding:20 },
  card:  { background:'#fff', borderRadius:20, padding:'40px 32px', width:'100%', maxWidth:380, boxShadow:'0 20px 60px rgba(0,0,0,.3)' },
  logo:  { fontSize:52, textAlign:'center', marginBottom:8 },
  title: { textAlign:'center', fontSize:22, fontWeight:700, color:'#1a3a6b', marginBottom:4 },
  sub:   { textAlign:'center', fontSize:14, color:'#888', marginBottom:28, direction:'rtl' },
  input: { display:'block', width:'100%', padding:'13px 16px', borderRadius:10, border:'1.5px solid #ddd', fontSize:16, marginBottom:12, outline:'none', transition:'border-color .2s' },
  btn:   { display:'block', width:'100%', padding:14, borderRadius:10, border:'none', background:'#1a3a6b', color:'#fff', fontSize:16, fontWeight:600, cursor:'pointer' },
  error: { background:'#FEE2E2', color:'#B91C1C', borderRadius:8, padding:'10px 14px', fontSize:14, marginBottom:12, textAlign:'center' },
}
