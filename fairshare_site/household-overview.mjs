import {
  householdRequest, householdSession, loadActiveHousehold, loadHouseholdMemberNames,
  pendingInvite, showHouseholdNavigation,
} from './household-context.mjs'

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const dashboard = document.querySelector('#live-dashboard')
const status = document.querySelector('#overview-status')

function balanceSummary(balance) {
  return `Owes ${money.format(balance.owes)} · Is owed ${money.format(balance.owed)}`
}

function renderBalances(balances, userId, names) {
  const own = balances.find((balance) => balance.userId === userId)
  if (!own) throw new Error('Could not find your balance.')
  document.querySelector('#member-net').textContent = money.format(own.net)
  document.querySelector('#member-summary').textContent = balanceSummary(own)
  document.querySelector('#live-balances').hidden = false

  const list = document.querySelector('#roommate-balances')
  for (const balance of balances) {
    if (balance.userId === userId) continue
    const card = document.createElement('article')
    card.className = 'simple-card balance-card'
    const copy = document.createElement('div')
    copy.className = 'simple-card-copy'
    const name = document.createElement('h2')
    name.textContent = names.get(balance.userId)?.trim() || 'Name unavailable'
    const summary = document.createElement('p')
    summary.textContent = balanceSummary(balance)
    copy.append(name, summary)
    const net = document.createElement('strong')
    net.textContent = money.format(balance.net)
    card.append(copy, net)
    list.append(card)
  }
}

async function initialize() {
  try {
    if (dashboard && pendingInvite()) {
      window.location.replace('households.html')
      return
    }
    const session = await householdSession()
    if (!session) {
      for (const element of document.querySelectorAll('[data-demo-household]')) element.hidden = false
      return
    }

    document.querySelector('.house-name').textContent = 'Your household'
    const eyebrow = document.querySelector('.simple-page-eyebrow')
    if (eyebrow) eyebrow.textContent = ''
    status.textContent = 'Loading household…'
    const household = await loadActiveHousehold(session)
    if (!household) {
      window.location.replace('households.html')
      return
    }
    showHouseholdNavigation(household)
    document.querySelector('.house-name').textContent = household.name
    if (eyebrow) eyebrow.textContent = household.name
    if (dashboard) {
      document.querySelector('#dashboard-household').textContent = household.name
      const count = household.memberUserIds.length
      document.querySelector('#dashboard-members').textContent = `${count} household ${count === 1 ? 'member' : 'members'}`
      dashboard.hidden = false
    }

    const [balances, names] = await Promise.all([
      householdRequest(session, `/api/households/${household.id}/balances`),
      dashboard ? undefined : loadHouseholdMemberNames(session, household),
    ])
    if (dashboard) {
      const own = balances.find((balance) => balance.userId === session.user.id)
      document.querySelector('#dashboard-balance').textContent = own ? `Your net balance is ${money.format(own.net)}.` : ''
    } else {
      renderBalances(balances, session.user.id, names)
    }
    status.textContent = ''
  } catch (error) {
    status.textContent = error.status === 401 ? 'Your session expired. Please log in again.' : error.message
  }
}

initialize()
