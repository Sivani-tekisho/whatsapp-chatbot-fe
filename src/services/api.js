import axios from 'axios'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api/v1',
  headers: { 'Content-Type': 'application/json' },
  timeout: 30000,
})

/** Root-level routes (not under /api/v1) — proxied by Vite to backend */
const rootApi = axios.create({
  baseURL: import.meta.env.VITE_API_ROOT || '',
  headers: { 'Content-Type': 'application/json' },
  timeout: 10000,
})

/** True when Vite proxy cannot reach uvicorn on :8000 */
export function isBackendUnreachable(err) {
  const msg = err?.message || ''
  return (
    msg.includes('ECONNREFUSED') ||
    msg.includes('Network Error') ||
    err?.code === 'ECONNREFUSED'
  )
}

export const pingBackend = () => rootApi.get('/health', { timeout: 5000 })

export const getMetrics = () => api.get('/conversations/metrics')
export const getConversations = (params) => api.get('/conversations', { params })
/** Fast list for polling — avoids N+1 Supabase calls on the backend */
export const getConversationsLite = (params) =>
  api.get('/conversations', { params: { ...params, lite: true } })
export const getConversation = (id) => api.get(`/conversations/${id}`)
export const sendReply = (conversationId, message) =>
  api.post(`/conversations/${conversationId}/reply`, { message })
export const getMessagingConfig = () => api.get('/conversations/messaging-config')
/** Meta-approved welcome template for new users (e.g. welcome_messages). */
export const sendWelcomeTemplate = (phone, bodyParameters = null) =>
  api.post('/conversations/welcome-template', {
    phone,
    ...(bodyParameters?.length ? { body_parameters: bodyParameters } : {}),
  })
export const getWebhookStatus = () => rootApi.get('/webhook/status')
export const getWhatsAppHealth = () => rootApi.get('/health/whatsapp')
export const updateConversationStatus = (id, status) =>
  api.patch(`/conversations/${id}/status`, { status })

export const getDocuments = () => api.get('/documents')
export const uploadDocument = (file, onProgress) => {
  const form = new FormData()
  form.append('file', file)
  return api.post('/documents/upload', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: onProgress,
  })
}
export const ingestUrl = (url, title) => api.post('/documents/url', { url, title })
export const deleteDocument = (id) => api.delete(`/documents/${id}`)
export const clearChat = (conversationId) => api.delete(`/conversations/${conversationId}/messages`)

export const getSettings = () => api.get('/settings')
export const updateSettings = (data) => api.patch('/settings', data)

/** Human-readable message from FastAPI / axios errors */
export function formatApiError(err, fallback = 'Request failed') {
  const detail = err?.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) {
    return detail.map((d) => d.msg || d.message || JSON.stringify(d)).join('; ')
  }
  if (detail && typeof detail === 'object') return JSON.stringify(detail)
  return err?.message || fallback
}

export default api
