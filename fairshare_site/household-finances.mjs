import {
  householdMemberName, householdRequest, householdSession, loadActiveHousehold,
  loadHouseholdMemberNames, showHouseholdNavigation,
} from './household-context.mjs'

const section = document.querySelector('[data-finance-page]')
const page = section.dataset.financePage
const isBills = page === 'bills'
const list = document.querySelector('#finance-list')
const status = document.querySelector('#finance-status')
const more = document.querySelector('#finance-more')
const moreLabel = more.textContent
const pageSize = 20
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const purchaseDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' })
const eventDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' })
let session
let household
let names
let offset = 0

function element(tag, text, className) {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (className) node.className = className
  return node
}

function showStatus(message = '', link) {
  status.textContent = message
  if (link) {
    const action = element('a', link.text)
    action.href = link.href
    status.append(' ', action)
  }
  status.hidden = !message && !link
}

function name(userId) {
  return householdMemberName(household, names, userId)
}

function expenseLink({ description, expenseId }) {
  const link = element('a', description)
  link.href = `expenses.html?expense=${encodeURIComponent(expenseId)}`
  return link
}

function billCard(bill) {
  const card = element('article', '', 'simple-card bill-card')
  const icon = element('span', '$', 'bill-icon')
  icon.setAttribute('aria-hidden', 'true')
  const copy = element('div', '', 'simple-card-copy')
  const title = element('h2')
  title.append(expenseLink(bill))
  const who = element('p', `Pay ${name(bill.payerUserId)} · ${purchaseDate.format(new Date(bill.spentOn))}`, 'bill-requester')
  copy.append(who, title)
  const cost = element('div', '', 'bill-cost')
  cost.append(element('strong', money.format(bill.outstandingAmount)),
    element('span', Number(bill.outstandingAmount) < Number(bill.shareAmount)
      ? `remaining of ${money.format(bill.shareAmount)}` : 'due'))
  card.append(icon, copy, cost)
  return card
}

function activityRow(entry) {
  const row = element('li')
  const paid = entry.kind === 'reimbursement'
  const icon = element('span', paid ? '✓' : '＋', `activity-marker ${paid ? 'paid' : 'purchase'}`)
  icon.setAttribute('aria-hidden', 'true')
  const copy = element('div')
  const headline = paid
    ? `${name(entry.actorUserId)} reimbursed ${name(entry.payerUserId)}`
    : `${name(entry.actorUserId)} added an expense`
  const description = element('p')
  description.append(expenseLink(entry))
  copy.append(element('h3', headline), description)
  const time = element('time', eventDate.format(new Date(entry.occurredAt)))
  time.dateTime = entry.occurredAt
  row.append(icon, copy, time, element('strong', money.format(entry.amount)))
  return row
}

async function loadPage() {
  more.disabled = true
  showStatus(isBills ? 'Loading bills…' : 'Loading activity…')
  try {
    const entries = await householdRequest(session,
      `/api/households/${encodeURIComponent(household.id)}/${page}?limit=${pageSize}&offset=${offset}`)
    if (!Array.isArray(entries)) throw new Error('FairShare returned an unexpected response.')
    list.append(...entries.map(isBills ? billCard : activityRow))
    offset += entries.length
    if (!isBills) list.closest('.activity-panel').hidden = offset === 0
    showStatus(offset > 0 ? '' : isBills ? 'You have no outstanding bills.' : 'No household activity yet.')
    more.textContent = moreLabel
    more.hidden = entries.length < pageSize
  } catch (error) {
    if (error.status === 401) {
      showStatus('Your session expired.', { href: 'login.html', text: 'Log in again' })
      more.hidden = true
      return
    }
    showStatus(error.message)
    more.textContent = 'Try again'
    more.hidden = false
  } finally {
    more.disabled = false
  }
}

async function initialize() {
  try {
    session = await householdSession()
    if (!session) {
      showStatus(isBills ? 'Log in to see your household bills.' : 'Log in to see household activity.',
        { href: 'login.html', text: 'Log in' })
      return
    }
    household = await loadActiveHousehold(session)
    if (!household) {
      showStatus('Create or join a household to get started.', { href: 'households.html', text: 'Manage households' })
      return
    }
    showHouseholdNavigation(household)
    document.querySelector('.house-name').textContent = household.name
    const eyebrow = section.querySelector('.simple-page-eyebrow')
    eyebrow.textContent = household.name
    eyebrow.hidden = false
    names = await loadHouseholdMemberNames(session, household)
    more.addEventListener('click', loadPage)
    await loadPage()
  } catch (error) {
    showStatus(error.message, { href: 'login.html', text: 'Log in' })
  }
}

initialize()
