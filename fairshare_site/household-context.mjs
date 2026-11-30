import { SESSION_KEY, requestAuth, saveSession } from './auth-client.mjs'

const inviteKey = 'fairshare.pending-household-invite'
const inviteFormat = /^[A-Za-z0-9_-]{43}$/
let sessionRefresh

export async function householdSession() {
  const remembered = sessionStorage.getItem(SESSION_KEY) === null
  const saved = (remembered ? localStorage : sessionStorage).getItem(SESSION_KEY)
  let session
  try {
    session = JSON.parse(saved)
  } catch {
    throw new Error('Your saved session is invalid. Please log in again.')
  }
  if (!session) return null
  if (!session.access_token || !session.user?.id) throw new Error('Please log in again.')
  if (session.refresh_token && session.expires_at <= Date.now() / 1000 + 30) {
    sessionRefresh ??= requestAuth('refresh', { refresh_token: session.refresh_token }, { baseUrl: apiBase() })
      .then((renewed) => {
        saveSession(renewed, remembered)
        return renewed
      })
      .finally(() => { sessionRefresh = undefined })
    return sessionRefresh
  }
  return session
}

function apiBase() {
  return (document.querySelector('meta[name="fairshare-api-base"]')?.content ?? '').replace(/\/$/, '')
}

export async function householdRequest(session, path, { method = 'GET', body } = {}) {
  let response
  try {
    response = await fetch(apiBase() + path, {
      method,
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${session.access_token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    })
  } catch {
    throw new Error('Could not reach FairShare. Check your connection and try again.')
  }
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const error = new Error(data?.detail ?? data?.message ?? 'FairShare could not complete this request.')
    error.status = response.status
    throw error
  }
  if (data === null) throw new Error('FairShare returned an unexpected response.')
  return data
}

export function selectHousehold(session, household) {
  localStorage.setItem(`fairshare.household.${session.user.id}`, household.id)
}

export function activeHousehold(session, households) {
  const activeId = localStorage.getItem(`fairshare.household.${session.user.id}`)
  return households.find(({ id }) => id === activeId) ?? households[0]
}

export async function loadActiveHousehold(session) {
  const households = await householdRequest(session, '/api/households')
  if (!Array.isArray(households)) throw new Error('Could not load your households.')
  return activeHousehold(session, households)
}

export async function loadHouseholdMemberNames(session, household) {
  try {
    const members = await householdRequest(session, `/api/households/${encodeURIComponent(household.id)}/members`)
    return new Map(members.map(({ userId, displayName }) => [userId, displayName]))
  } catch {
    return new Map()
  }
}

export function householdMemberName(household, names, userId) {
  const name = names.get(userId)
  if (name) return name
  const index = household?.memberUserIds.indexOf(userId) ?? -1
  return index < 0 ? 'Former roommate' : `Roommate ${index + 1}`
}

export function showHouseholdNavigation(household) {
  const switcher = document.querySelector('.house-switcher')
  if (!switcher) return
  switcher.href = 'households.html'
  switcher.querySelector('strong').textContent = household.name
  switcher.querySelector('small').textContent = 'Manage households'
}

export function pendingInvite() {
  return localStorage.getItem(inviteKey)
}

export function savePendingInvite(code) {
  if (!inviteFormat.test(code)) return false
  localStorage.setItem(inviteKey, code)
  return true
}

export function clearPendingInvite() {
  localStorage.removeItem(inviteKey)
}
