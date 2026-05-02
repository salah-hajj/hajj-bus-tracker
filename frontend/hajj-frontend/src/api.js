const BASE = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

export const getToken  = () => localStorage.getItem('hj_token')
export const saveToken = t  => localStorage.setItem('hj_token', t)

function headers(extra = {}) {
  const h = { 'Content-Type': 'application/json', ...extra }
  const t = getToken()
  if (t) h.Authorization = `Bearer ${t}`
  return h
}

async function request(path, options = {}) {
  const res  = await fetch(BASE + path, { ...options, headers: headers(options.headers) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
  return data
}

export const api = {
  login:       body          => request('/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  postEvent:   body          => request('/events',     { method: 'POST', body: JSON.stringify(body) }),
  dashboard:   ()            => request('/supervisor/dashboard'),
  busHistory:  busId         => request(`/supervisor/bus/${busId}/history`),
  coordinators:()            => request('/coordinators'),
  addCoord:    body          => request('/coordinators', { method: 'POST', body: JSON.stringify(body) }),
  editCoord:   (id, body)    => request(`/coordinators/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  toggleCoord: id            => request(`/coordinators/${id}/toggle`, { method: 'PATCH' }),
  deleteCoord: id            => request(`/coordinators/${id}`, { method: 'DELETE' }),
  exportUrl:   ()            => BASE + '/coordinators/export',
  importCoord: formData      => fetch(BASE + '/coordinators/import', {
                                  method: 'POST',
                                  headers: { Authorization: `Bearer ${getToken()}` },
                                  body: formData,
                                }).then(r => r.json()),
}
