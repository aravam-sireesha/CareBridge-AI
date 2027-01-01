// All backend calls live here. In development the browser calls /api/... on the Vite
// origin and Vite proxies it to FastAPI (see vite.config.js), so there is no CORS problem.
// Set VITE_API_URL only if the API is hosted somewhere else.
import { createSseParser } from '../lib/sse.js'

const BASE_URL = import.meta.env.VITE_API_URL || '/api'

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export const tokenStore = {
  get: () => localStorage.getItem('cb_token'),
  set: (t) => localStorage.setItem('cb_token', t),
  clear: () => { localStorage.removeItem('cb_token'); localStorage.removeItem('cb_user') }
}

function describeDetail(detail, status) {
  if (typeof detail === 'string') return detail
  if (detail && typeof detail === 'object' && !Array.isArray(detail) && typeof detail.message === 'string') return detail.message
  if (Array.isArray(detail)) {
    // FastAPI validation errors -> "field: message"
    return detail
      .map((e) => {
        const field = Array.isArray(e.loc) ? e.loc.filter((p) => p !== 'body').join('.') : ''
        const msg = String(e.msg || 'Invalid value').replace(/^Value error, /, '')
        return field ? `${field}: ${msg}` : msg
      })
      .join(' · ')
  }
  if (status >= 500) return 'The server hit an error. Check the backend terminal for the traceback.'
  return `Request failed (${status})`
}

async function request(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const token = tokenStore.get()
  if (auth && token) headers.Authorization = `Bearer ${token}`

  let res
  try {
    res = await fetch(`${BASE_URL}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined })
  } catch {
    throw new ApiError('Cannot reach the CareBridge API. Make sure the backend is running (uvicorn app.main:app --reload) and try again.', 0)
  }

  let data = null
  const text = await res.text()
  if (text) {
    try { data = JSON.parse(text) } catch { data = { detail: text.slice(0, 200) } }
  }

  if (res.status === 401 && auth && token) {
    window.dispatchEvent(new CustomEvent('cb:unauthorized'))
    throw new ApiError('Your session has expired. Please sign in again.', 401)
  }
  if (!res.ok) throw new ApiError(describeDetail(data?.detail ?? data?.message, res.status), res.status)
  return data
}

/** Download a file with the signed-in token and hand it to the browser. */
export async function downloadFile(path, fallbackName = 'download') {
  const token = tokenStore.get()
  let res
  try { res = await fetch(`${BASE_URL}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }) }
  catch { throw new ApiError('Cannot reach the CareBridge API.', 0) }
  if (!res.ok) {
    let msg = `Download failed (${res.status})`
    try { msg = describeDetail((await res.json())?.detail, res.status) } catch { /* keep default */ }
    throw new ApiError(msg, res.status)
  }
  const match = /filename="?([^";]+)"?/i.exec(res.headers.get('Content-Disposition') || '')
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url; a.download = match ? match[1] : fallbackName
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** POST and read a Server-Sent Events response, calling onEvent(name, data) as each event arrives. Resolves when the stream ends.
 *  Pass an AbortSignal to cancel (the promise then rejects with the browser's AbortError). */
export async function streamPost(path, body, { onEvent, signal } = {}) {
  const headers = { 'Content-Type': 'application/json', Accept: 'text/event-stream' }
  const token = tokenStore.get()
  if (token) headers.Authorization = `Bearer ${token}`
  let res
  try {
    res = await fetch(`${BASE_URL}${path}`, { method: 'POST', headers, body: JSON.stringify(body ?? {}), signal })
  } catch (e) {
    if (e?.name === 'AbortError') throw e
    throw new ApiError('Cannot reach the CareBridge API. Make sure the backend is running and try again.', 0)
  }
  if (!res.ok) {
    if (res.status === 401 && token) window.dispatchEvent(new CustomEvent('cb:unauthorized'))
    let data = null
    try { data = JSON.parse(await res.text()) } catch { /* not JSON */ }
    throw new ApiError(res.status === 401 ? 'Your session has expired. Please sign in again.' : describeDetail(data?.detail, res.status), res.status)
  }
  if (!res.body?.getReader) throw new ApiError('This browser cannot read streamed responses.', 0)
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  const parser = createSseParser((name, data) => onEvent?.(name, data))
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parser.push(decoder.decode(value, { stream: true }))
  }
  parser.push(decoder.decode())
}

const qs = (params = {}) => {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''))
  const s = q.toString()
  return s ? `?${s}` : ''
}

const get = (p) => request(p)
const post = (p, body) => request(p, { method: 'POST', body: body ?? {} })

export const api = {
  ping: () => request('/', { auth: false }),

  // --- Auth ---
  login: (email, password) => request('/auth/login', { method: 'POST', body: { email, password }, auth: false }),
  register: (payload) => request('/auth/register', { method: 'POST', body: payload, auth: false }),
  requestPasswordReset: (email) => request('/auth/password-reset/request', { method: 'POST', body: { email }, auth: false }),
  completePasswordReset: (token, new_password) => request('/auth/password-reset/complete', { method: 'POST', body: { token, new_password }, auth: false }),
  me: () => get('/auth/me'),
  listUsers: () => get('/auth/users'),
  setUserRole: (id, role) => request(`/auth/users/${id}/role`, { method: 'PATCH', body: { role } }),
  issueResetCode: (id) => post(`/auth/users/${id}/reset-code`),

  matchingCenter: (needId) => get(`/matching/center/${needId}`),

  // --- Deliveries (backend/app/routers/deliveries.py) ---
  listDeliveries: () => get('/deliveries/'),
  getDelivery: (id) => get(`/deliveries/${id}`),
  deliveryImpact: () => get('/deliveries/impact'),
  deliveryCandidates: (needId) => get(`/deliveries/candidates/${needId}`),
  proposeDelivery: (body) => post('/deliveries/', body),
  deliveryAction: (id, action, body = {}) => post(`/deliveries/${id}/actions/${action}`, body),
  // body: { retain_history: boolean }, a separate, explicit consent to keep a movement trail. Omit it for "latest position only".
  deliveryTrackingStart: (id, body) => post(`/deliveries/${id}/tracking/start`, body),
  deliveryTrackingPause: (id) => post(`/deliveries/${id}/tracking/pause`),
  deliveryTrackingResume: (id) => post(`/deliveries/${id}/tracking/resume`),
  deliveryTrackingStop: (id) => post(`/deliveries/${id}/tracking/stop`),
  deliveryLocationHistory: (id, limit = 500) => get(`/deliveries/${id}/history?limit=${limit}`),   // administrators only; every read is audited
  sendDeliveryLocation: (id, body) => request(`/deliveries/${id}/location`, { method: 'PUT', body }),
  getDeliveryLocation: (id) => get(`/deliveries/${id}/location`),

  getAvailability: () => get('/availability/me'),
  saveAvailability: (body) => request('/availability/me', { method: 'PUT', body }),
  suggestAvailability: () => get('/availability/suggest'),

  verificationConfig: () => request('/auth/verification/config', { auth: false }),
  phoneVerificationConfig: () => request('/auth/phone-verification/config', { auth: false }),
  requestPhoneVerification: (email) => request('/auth/verify-phone/request', { method: 'POST', body: { email }, auth: false }),
  confirmPhoneVerification: (email, code) => request('/auth/verify-phone/confirm', { method: 'POST', body: { email, code }, auth: false }),
  requestEmailVerification: (email) => request('/auth/verify-email/request', { method: 'POST', body: { email }, auth: false }),
  confirmEmailVerification: (email, code) => request('/auth/verify-email/confirm', { method: 'POST', body: { email, code }, auth: false }),

  // --- Account-recovery codes (backend/app/routers/otp.py) ---
  requestOtp: (email) => request('/auth/otp/request', { method: 'POST', body: { email }, auth: false }),
  verifyOtp: (email, code) => request('/auth/otp/verify', { method: 'POST', body: { email, code }, auth: false }),

  // --- Verification documents and delivery proof (private storage; backend/app/routers/documents.py). Uploaded is NOT verified: an administrator reviews. ---
  documentsList: (ownerType, ownerId) => get(`/documents${qs({ owner_type: ownerType, owner_id: ownerId })}`),
  documentUpload: (body) => post('/documents', body),
  documentUrl: (id) => get(`/documents/${id}/url`),                                   // short-lived signed download link
  documentDelete: (id) => request(`/documents/${id}`, { method: 'DELETE' }),
  documentReview: (id, decision, note) => post(`/documents/${id}/review`, { decision, note }),
  // --- Web Push (backend/app/routers/push.py). A subscription is created only after the browser's own permission prompt. ---
  pushConfig: () => get('/push/config'),
  pushSubscribe: (subscription) => post('/push/subscribe', subscription),
  pushUnsubscribe: (endpoint) => request('/push/subscribe', { method: 'DELETE', body: { endpoint } }),
  pushDevices: () => get('/push/subscriptions'),
  pushEvents: () => get('/push/events'),
  pushTest: () => post('/push/test'),
  // --- Map services (backend/app/routers/maps.py). Road routes and address search need server-side Google keys; each says so when off. ---
  mapsConfig: () => get('/maps/config'),
  mapsAutocomplete: (q, { session, lat, lon } = {}) => get(`/maps/autocomplete${qs({ q, session, lat, lon })}`),
  mapsPlace: (placeId, session) => get(`/maps/place/${encodeURIComponent(placeId)}${qs({ session })}`),
  mapsGeocode: (address) => get(`/maps/geocode${qs({ address })}`),
  // leg: 'pickup' | 'delivery'; mode: 'drive' | 'two_wheeler' | 'walk'. A volunteer may pass their own lat/lon; others never need to.
  mapsRoute: (deliveryId, { leg = 'delivery', mode = 'drive', lat, lon } = {}) => get(`/maps/route${qs({ delivery_id: deliveryId, leg, mode, lat, lon })}`),
  // --- Location (opt-in; see backend/app/routers/locations.py) ---
  getMyLocation: () => get('/locations/me'),
  saveMyLocation: (body) => request('/locations/me', { method: 'PUT', body }),
  clearMyLocation: (clearLabel = false) => request(`/locations/me${clearLabel ? '?clear_label=true' : ''}`, { method: 'DELETE' }),
  nearbyNeeds: (radiusKm) => get(`/locations/nearby-needs${radiusKm ? `?radius_km=${encodeURIComponent(radiusKm)}` : ''}`),
  helpersNearNeed: (needId, radiusKm) => get(`/locations/needs/${needId}/nearby${radiusKm ? `?radius_km=${encodeURIComponent(radiusKm)}` : ''}`),

  // --- Administration ---
  adminLogin: (email, password) => request('/admin/login', { method: 'POST', body: { email, password }, auth: false }),
  adminSetupStatus: () => request('/admin/setup-status', { auth: false }),
  adminSetup: (body) => request('/admin/setup', { method: 'POST', body, auth: false }),
  adminLogout: () => post('/admin/logout'),
  adminOverview: () => get('/admin/overview'),
  adminNeeds: (query = '') => get(`/admin/needs${query}`),
  adminOrganizations: () => get('/admin/organizations'),
  adminModel: () => get('/admin/model'),
  adminSuggestDonors: (needId, topN = 5) => post(`/admin/needs/${needId}/suggest-donors?top_n=${topN}`),
  adminGenerateSuggestions: () => post('/admin/suggestions/generate'),
  adminSuggestions: (status) => get(`/admin/suggestions${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  adminDonors: (orgId) => get(`/admin/donors${orgId ? `?organization_id=${orgId}` : ''}`),
  adminDonor: (id) => get(`/admin/donors/${id}`),
  adminCreateDonor: (body) => post('/admin/donors', body),
  adminUpdateDonor: (id, body) => request(`/admin/donors/${id}`, { method: 'PATCH', body }),
  adminDeleteDonor: (id) => request(`/admin/donors/${id}`, { method: 'DELETE' }),
  adminUploadProfilePhoto: (type, id, body) => post(`/admin/${type}/${id}/photo`, body),
  adminRemoveProfilePhoto: (type, id) => request(`/admin/${type}/${id}/photo`, { method: 'DELETE' }),
  adminDeleteNeed: (id) => request(`/admin/needs/${id}`, { method: 'DELETE' }),
  adminTeam: () => get('/admin/administrators'),
  adminAddAdmin: (body) => post('/admin/administrators', body),
  adminSetActive: (id, is_active) => request(`/admin/administrators/${id}`, { method: 'PATCH', body: { is_active } }),
  adminLoginVerify: (mfa_token, code) => request('/admin/login/verify', { method: 'POST', body: { mfa_token, code }, auth: false }),
  adminWorkflow: () => get('/admin/workflow'),
  adminRunScans: () => post('/admin/workflow/run-scans'),
  adminReviewQueue: (type) => get(`/admin/review-queue${type ? `?type=${encodeURIComponent(type)}` : ''}`),
  adminDecide: (type, id, decision) => post(`/admin/review-queue/${type}/${id}`, { decision }),
  adminAllocations: (status) => get(`/admin/allocations${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  adminSuggestResources: (needId) => post(`/admin/needs/${needId}/suggest-resources`),
  adminCreateAllocation: (body) => post('/admin/allocations', body),
  adminReviewAllocation: (id, decision) => post(`/admin/allocations/${id}/review`, { decision }),
  adminAudit: (query = '') => get(`/admin/audit${query}`),
  resources: () => get('/resources/'),
  createResource: (body) => post('/resources/', body),
  updateResource: (id, body) => request(`/resources/${id}`, { method: 'PATCH', body }),
  deleteResource: (id) => request(`/resources/${id}`, { method: 'DELETE' }),
  changePassword: (current_password, new_password) => post('/auth/change-password', { current_password, new_password }),
  logoutAll: () => post('/auth/logout-all'),
  twoFaStatus: () => get('/admin/2fa/status'),
  twoFaSetup: () => post('/admin/2fa/setup'),
  twoFaEnable: (code) => post('/admin/2fa/enable', { code }),
  twoFaDisable: (password, code) => post('/admin/2fa/disable', { password, code }),
  twoFaRecoveryCodes: (password) => post('/admin/2fa/recovery-codes', { password }),
  adminEntities: () => get('/admin/entities'),
  adminRecommend: (entity, id, topN = 5) => get(`/admin/recommend?entity=${entity}&id=${id}&top_n=${topN}`),
  adminForecast: () => get('/admin/forecast'),
  adminModels: () => get('/admin/models'),
  adminSuggestVolunteers: (needId, topN = 5) => post(`/admin/needs/${needId}/suggest-volunteers?top_n=${topN}`),
  adminVolunteers: (orgId) => get(`/admin/volunteers${orgId ? `?organization_id=${orgId}` : ''}`),
  adminVolunteer: (id) => get(`/admin/volunteers/${id}`),
  adminCreateVolunteer: (body) => post('/admin/volunteers', body),
  adminUpdateVolunteer: (id, body) => request(`/admin/volunteers/${id}`, { method: 'PATCH', body }),
  adminDeleteVolunteer: (id) => request(`/admin/volunteers/${id}`, { method: 'DELETE' }),
  seedKnowledge: () => post('/assistant/knowledge/seed-defaults'),
  knowledgeGaps: () => get('/assistant/gaps'),
  agentRun: (question, createProposals = false) => post('/agent/run', { question, create_proposals: createProposals }),
  agentTools: () => get('/agent/tools'),
  advancedAnswer: (question) => post('/assistant/answer', { question }),
  aiDataQuality: () => get('/admin/ai/data-quality'),
  aiRepair: (fixes) => post('/admin/ai/data-quality/repair', { fixes }),
  aiModels: () => get('/admin/ai/models'),
  aiTrain: () => post('/admin/ai/models/train'),
  aiPredict: (id) => get(`/admin/ai/predict/${id}`),
  aiForecast: () => get('/admin/ai/forecast'),
  aiAnomalies: () => get('/admin/ai/anomalies'),
  aiSegments: () => get('/admin/ai/segments'),
  aiOptimizeAllocation: (body) => post('/admin/ai/optimize/allocation', body),
  aiOptimizeMatching: (body) => post('/admin/ai/optimize/matching', body),
  aiReport: () => get('/admin/ai/report'),
  adminReviewSuggestion: (id, decision) => post(`/admin/suggestions/${id}/review`, { decision }),

  // --- Admin: verification, users, KPIs, anomalies ---
  verifications: (params) => get(`/admin/verifications/${qs(params)}`),
  verificationDetail: (id) => get(`/admin/verifications/${id}`),
  decideVerification: (id, body) => post(`/admin/verifications/${id}/decision`, body),
  adminUsers: (params) => get(`/admin/users/${qs(params)}`),
  adminSetUserActive: (id, is_active, reason) => request(`/admin/users/${id}/status`, { method: 'PATCH', body: { is_active, reason: reason || null } }),
  adminUserAudit: (id) => get(`/admin/users/${id}/audit`),
  adminKpis: () => get('/admin/kpis'),
  adminMap: (radiusKm) => get(`/admin/map${radiusKm ? `?radius_km=${encodeURIComponent(radiusKm)}` : ''}`),
  anomalies: (params) => get(`/admin/anomalies/${qs(params)}`),

  // --- Notifications ---
  notifications: (params) => get(`/notifications/${qs(params)}`),
  unreadCount: () => get('/notifications/unread-count'),
  markNotificationRead: (id) => post(`/notifications/${id}/read`),
  markAllNotificationsRead: () => post('/notifications/read-all'),
  notificationPrefs: () => get('/notifications/preferences'),
  saveNotificationPrefs: (body) => request('/notifications/preferences', { method: 'PUT', body }),

  // --- Reports, bulk upload, public landing data ---
  reportTypes: () => get('/reports/types'),
  getReport: (type, params) => get(`/reports/${type}${qs(params)}`),
  downloadNeedTemplate: () => downloadFile('/needs/bulk/template', 'carebridge-needs-template.csv'),
  validateBulkNeeds: (body) => post('/needs/bulk/validate', body),
  importBulkNeeds: (body) => post('/needs/bulk/import', body),
  publicStats: () => request('/public/stats', { auth: false }),
  publicNeeds: () => request('/public/needs', { auth: false }),
  publicOrganizations: () => request('/public/organizations', { auth: false }),
  listChildrenSummary: (filters) => get(`/children/${qs({ ...filters, view: 'summary' })}`),

  // --- Dashboard + health ---
  dashboard: () => get('/dashboard/summary'),
  health: () => get('/health/db'),

  // --- Organizations ---
  listOrganizations: () => get('/organizations/'),
  updateOrganization: (id, body) => request(`/organizations/${id}`, { method: 'PUT', body }),
  verifyOrganization: (id, verified) => request(`/organizations/${id}/verification`, { method: 'PATCH', body: { verified } }),

  // --- Children + career guidance ---
  listChildren: (filters) => get(`/children/${qs(filters)}`),
  getChild: (id) => get(`/children/${id}`),
  createChild: (body) => post('/children/', body),
  updateChild: (id, body) => request(`/children/${id}`, { method: 'PUT', body }),
  deleteChild: (id) => request(`/children/${id}`, { method: 'DELETE' }),
  listChildPhotos: (id) => get(`/documents${qs({ owner_type: 'child', owner_id: id })}`),
  uploadDocument: (body) => post('/documents', body),
  getDocumentUrl: (id) => get(`/documents/${id}/url`),
  getCareerProfile: (childId) => get(`/career/profiles/${childId}`),
  saveCareerProfile: (childId, body) => post(`/career/profiles/${childId}`, body),
  listRecommendations: (childId) => get(`/career/recommendations/${childId}`),
  recommendCareer: (childId) => post(`/career/recommend/${childId}`),
  careerFeedback: (recId, body) => post(`/career/${recId}/feedback`, body),

  // --- Organization Career Guidance ---
  listCareerCatalog: () => get('/career-guidance/catalog'),
  listCareerAssessments: (childId) => get(`/career-guidance/children/${childId}/assessments`),
  createCareerAssessment: (childId, body) => post(`/career-guidance/children/${childId}/assessments`, body),
  listCareerPathwayRecommendations: (childId) => get(`/career-guidance/children/${childId}/recommendations`),
  generateCareerRecommendations: (childId) => post(`/career-guidance/children/${childId}/recommendations/generate`),
  reviewCareerRecommendation: (id, body) => request(`/career-guidance/recommendations/${id}/review`, { method: 'PATCH', body }),
  createCareerRecommendationGoals: (id) => post(`/career-guidance/recommendations/${id}/goals`),
  listCareerProgress: (childId) => get(`/career-guidance/children/${childId}/progress`),
  createCareerProgress: (childId, body) => post(`/career-guidance/children/${childId}/progress`, body),
  updateCareerProgress: (id, body) => request(`/career-guidance/progress/${id}`, { method: 'PATCH', body }),
  getCareerMentor: (childId) => get(`/career-guidance/children/${childId}/mentor`),
  assignCareerMentor: (childId, volunteerId) => request(`/career-guidance/children/${childId}/mentor`, { method: 'PUT', body: { volunteer_id: volunteerId } }),
  listCareerSessions: (childId) => get(`/career-guidance/children/${childId}/sessions`),
  createCareerSession: (childId, body) => post(`/career-guidance/children/${childId}/sessions`, body),
  updateCareerSession: (id, body) => request(`/career-guidance/sessions/${id}`, { method: 'PATCH', body }),
  listCareerResources: () => get('/career-guidance/resources'),
  createCareerResource: (body) => post('/career-guidance/resources', body),

  // --- Needs + alerts ---
  listNeeds: () => get('/needs/'),
  createNeed: (body) => post('/needs/', body),
  updateNeed: (id, body) => request(`/needs/${id}`, { method: 'PATCH', body }),
  listNeedAlerts: () => get('/needs/alerts'),
  scanNeeds: () => post('/needs/scan'),
  reviewNeedAlert: (id, decision) => post(`/needs/alerts/${id}/review`, { decision }),

  // --- Donors, volunteers, donations ---
  listDonors: () => get('/donors/'),
  createDonor: (body) => post('/donors/', body),
  listVolunteers: () => get('/volunteers/'),
  createVolunteer: (body) => post('/volunteers/', body),
  listDonations: () => get('/donations/'),
  createDonation: (body) => post('/donations/', body),
  upiDonationOptions: () => get('/payments/upi/options'),
  organizationUpiSettings: () => get('/payments/upi/settings'),
  submitUpiSettings: (body) => request('/payments/upi/settings', { method: 'PUT', body }),
  uploadUpiQrImage: (body) => post('/payments/upi/settings/qr-image', body),
  deleteUpiQrImage: () => request('/payments/upi/settings/qr-image', { method: 'DELETE' }),
  adminUpiSettings: (params = {}) => get(`/payments/upi/admin/settings${qs(params)}`),
  reviewUpiSettings: (organizationId, body) => post(`/payments/upi/admin/settings/${organizationId}/review`, body),
  createUpiDonation: (body) => post('/payments/upi/donations', body),
  upiDonationQr: (id) => get(`/payments/upi/donations/${id}/qr`),
  upiDonationAudit: (id) => get(`/payments/upi/donations/${id}/audit`),
  submitUpiReference: (id, body) => post(`/payments/upi/donations/${id}/reference`, body),
  myUpiDonations: () => get('/payments/upi/my'),
  upiImpact: () => get('/payments/upi/impact'),
  organizationUpiDonations: () => get('/payments/upi/organization'),
  reconcileUpiDonation: (id, body) => post(`/payments/upi/donations/${id}/reconcile`, body),
  createUpiAllocation: (id, body) => post(`/payments/upi/donations/${id}/allocations`, body),
  adminUpiDonations: (params = {}) => get(`/payments/upi/admin/donations${qs(params)}`),
  expireStaleUpiDonations: (params = {}) => post(`/payments/upi/admin/expire-stale${qs(params)}`, {}),
  duplicateUpiReferences: () => get('/payments/upi/admin/duplicates'),
  upiAuditHistory: () => get('/payments/upi/audit'),
  upiReceipt: (id) => get(`/payments/upi/donations/${id}/receipt`),
  fetchProtectedBlobUrl: async (path) => {
    const token = tokenStore.get()
    const res = await fetch(`${BASE_URL}${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    })
    if (!res.ok) throw new ApiError(`Could not load image (${res.status})`, res.status)
    return URL.createObjectURL(await res.blob())
  },
  submitPaymentOnboarding: (id, body) => request(`/organizations/${id}/payment-onboarding`, { method: 'PUT', body }),
  controlOrganizationPayment: (id, body) => request(`/organizations/${id}/payment`, { method: 'PATCH', body }),

  // --- Fraud ---
  listFraudFlags: () => get('/fraud/flags'),
  scanDonations: () => post('/fraud/scan'),
  reviewFraudFlag: (id, decision) => post(`/fraud/flags/${id}/review?decision=${encodeURIComponent(decision)}`),

  // --- Matching ---
  listMatches: () => get('/matching/'),
  suggestMatches: (needId) => post(`/matching/suggest/${needId}`),
  reviewMatch: (id, status) => post(`/matching/${id}/review`, { status }),

  // --- RAG assistant ---
  askAssistant: (question) => post('/assistant/ask', { question }),

  // --- Chat (streaming) and agent workspace ---
  chatStatus: () => get('/chat/status'),
  chatConversations: (q) => get(`/chat/conversations${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  chatConversation: (id) => get(`/chat/conversations/${id}`),
  chatRename: (id, title) => request(`/chat/conversations/${id}`, { method: 'PATCH', body: { title } }),
  chatDelete: (id) => request(`/chat/conversations/${id}`, { method: 'DELETE' }),
  chatFeedback: (messageId, value) => post(`/chat/messages/${messageId}/feedback`, { value }),
  adminForecastDashboard: () => get('/admin/forecast-dashboard'),
  needAssist: (text) => post('/need-assist', { text }),
  adminAlerts: () => get('/admin/alerts'),
  adminLlmStatus: () => get('/admin/llm/status'),
  adminLlmTest: () => post('/admin/llm/test'),
  agentExamples: () => get('/agent/examples'),
  agentPlan: (goal) => post('/agent/runs', { goal }),
  agentRuns: () => get('/agent/runs'),
  agentGetRun: (id) => get(`/agent/runs/${encodeURIComponent(id)}`),
  agentReject: (id) => post(`/agent/runs/${id}/reject`),
  assistantHistory: () => get('/assistant/history'),
  assistantStatus: () => get('/assistant/status'),
  assistantInsights: () => get('/assistant/insights'),
  reindexKnowledge: () => post('/assistant/reindex'),
  listKnowledge: () => get('/assistant/knowledge'),
  addKnowledge: (body) => post('/assistant/knowledge', body),
  updateKnowledge: (id, body) => request(`/assistant/knowledge/${id}`, { method: 'PATCH', body }),
  uploadKnowledge: (body) => post('/assistant/knowledge/upload', body)
}
