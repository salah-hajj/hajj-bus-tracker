import { useState } from 'react'
import LoginPage      from './pages/LoginPage.jsx'
import CoordinatorApp from './pages/CoordinatorApp.jsx'
import SupervisorApp  from './pages/SupervisorApp.jsx'

export default function App() {
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('hj_user')) } catch { return null }
  })

  function onLogin(u) {
    localStorage.setItem('hj_user', JSON.stringify(u))
    setUser(u)
  }

  function onLogout() {
    localStorage.removeItem('hj_user')
    localStorage.removeItem('hj_token')
    setUser(null)
  }

  if (!user)                       return <LoginPage onLogin={onLogin} />
  if (user.role === 'coordinator') return <CoordinatorApp user={user} onLogout={onLogout} />
  return                                  <SupervisorApp  user={user} onLogout={onLogout} />
}
