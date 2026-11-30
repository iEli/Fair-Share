import {
  activeHousehold, clearPendingInvite, householdRequest, householdSession,
  pendingInvite, savePendingInvite, selectHousehold,
} from './household-context.mjs'

const status = document.querySelector('#household-status')
const controls = document.querySelector('#household-controls')
const invitePanel = document.querySelector('#pending-invite')
const joinPanel = document.querySelector('#join-household')
const authPanel = document.querySelector('#household-auth')
const picker = document.querySelector('#household-picker')
const selection = document.querySelector('#household-selection')
const inviteForm = document.querySelector('#invite-roommate')
const inviteResult = document.querySelector('#invite-result')
const inviteLink = document.querySelector('#invite-link')
let session
let households = []

function showStatus(message = '') {
  status.textContent = message
  status.hidden = message === ''
}

function openHousehold(household) {
  selectHousehold(session, household)
  window.location.assign('dashboard.html')
}

function renderInvite() {
  const pending = Boolean(pendingInvite())
  invitePanel.hidden = !session || !pending
  joinPanel.hidden = pending
  if (!invitePanel.hidden) {
    document.querySelector('#invite-account').textContent = `Signed in as ${session.user.email ?? 'your account'}.`
  }
}

function handle(form, action) {
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const values = new FormData(form)
    run(form.querySelector('button[type="submit"]'), () => action(values))
  })
}

async function run(button, action) {
  if (button.disabled) return
  button.disabled = true
  showStatus()
  try {
    await action()
  } catch (error) {
    showStatus(error.status === 401 ? 'Your session expired. Please log in again.' : error.message)
  } finally {
    button.disabled = false
  }
}

handle(document.querySelector('#switch-household'), (values) => {
  const household = households.find(({ id }) => id === values.get('household'))
  if (household) openHousehold(household)
})

handle(document.querySelector('#create-household'), async (values) => {
  const name = values.get('name').trim()
  if (!name) throw new Error('Enter a household name.')
  const household = await householdRequest(session, '/api/households', { method: 'POST', body: { name } })
  openHousehold(household)
})

handle(document.querySelector('#enter-invite'), (values) => {
  const value = values.get('invite').trim()
  const code = value.includes('#') ? new URLSearchParams(value.split('#')[1]).get('invite') : value
  if (!savePendingInvite(code)) throw new Error('Enter a valid FairShare invitation link or code.')
  renderInvite()
  document.querySelector('#accept-invite').focus()
})

handle(document.querySelector('#create-invite'), async (values) => {
  inviteResult.hidden = true
  inviteLink.value = ''
  const household = activeHousehold(session, households)
  try {
    const invited = await householdRequest(session, `/api/households/${household.id}/invites`, {
      method: 'POST', body: { email: values.get('email').trim() },
    })
    inviteLink.value = new URL(`households.html#invite=${invited.code}`, window.location.href).href
    inviteResult.hidden = false
    inviteLink.select()
  } catch (error) {
    if (error.status === 409) throw new Error('An active invitation already exists. Share the original link.')
    throw error
  }
})

document.querySelector('#copy-invite').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(inviteLink.value)
    showStatus('Invitation link copied.')
  } catch {
    inviteLink.select()
    showStatus('Copy the selected invitation link.')
  }
})

const dismissInvite = document.querySelector('#dismiss-invite')
dismissInvite.addEventListener('click', () => {
  clearPendingInvite()
  renderInvite()
  showStatus('Invitation dismissed.')
})

const acceptInvite = document.querySelector('#accept-invite')
acceptInvite.addEventListener('click', () => run(acceptInvite, async () => {
  dismissInvite.disabled = true
  try {
    const household = await householdRequest(session, '/api/households/invites/accept', {
      method: 'POST', body: { code: pendingInvite() },
    })
    clearPendingInvite()
    openHousehold(household)
  } catch (error) {
    if (error.status === 403) throw new Error('Confirm your email, then sign in again to accept the invitation.')
    if (error.status === 404) throw new Error('This invitation is unavailable for your account. Check the invited email or ask for a new link.')
    if (error.status === 410) throw new Error('This invitation expired. Ask your roommate for a new link.')
    throw error
  } finally {
    dismissInvite.disabled = false
  }
}))

async function initialize() {
  try {
    const code = new URLSearchParams(window.location.hash.slice(1)).get('invite')
    if (code !== null) {
      const saved = savePendingInvite(code)
      history.replaceState(null, '', window.location.pathname + window.location.search)
      if (!saved) throw new Error('This invitation link is invalid.')
    }
    session = await householdSession()
    if (!session) {
      if (pendingInvite()) document.querySelector('#household-auth-title').textContent = 'Sign in to accept your invitation'
      authPanel.hidden = false
      showStatus()
      return
    }
    if (pendingInvite()) renderInvite()
    households = await householdRequest(session, '/api/households')
    const household = activeHousehold(session, households)
    if (household) {
      for (const { id, name } of households) {
        selection.add(new Option(name, id, false, id === household.id))
      }
      picker.hidden = false
      if (household.ownerUserId === session.user.id) {
        inviteForm.hidden = false
        document.querySelector('#invite-household-name').textContent = household.name
      }
    }
    controls.hidden = false
    renderInvite()
    showStatus()
  } catch (error) {
    authPanel.hidden = Boolean(session)
    showStatus(error.message)
  }
}

initialize()
