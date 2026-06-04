import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// On 401 (expired JWT), clear the token so ProtectedRoute redirects on the
// next navigation. Avoid a hard window.location redirect mid-operation (e.g.
// while the chatbot is mid-loop) which discards UI state and looks like a crash.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status
    const url = error.config?.url ?? ''
    if (status === 401 && !url.includes('/auth/token')) {
      localStorage.removeItem('token')
    }
    return Promise.reject(error)
  },
)

export async function login(email: string, password: string): Promise<string> {
  const form = new URLSearchParams()
  form.append('username', email)
  form.append('password', password)

  const { data } = await api.post<{ access_token: string }>('/auth/token', form, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  })

  localStorage.setItem('token', data.access_token)
  return data.access_token
}

export function logout() {
  localStorage.removeItem('token')
}

export default api
