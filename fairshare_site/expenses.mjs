import {
  householdMemberName, householdSession, loadActiveHousehold, loadHouseholdMemberNames, showHouseholdNavigation,
} from './household-context.mjs'

const guestKey = 'fairshare.guest-expenses'
const pageSize = 20
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const apiBase = document.querySelector('meta[name="fairshare-api-base"]').content.replace(/\/$/, '')

const message = document.querySelector('#expense-message')
const list = document.querySelector('#expense-list')
const search = document.querySelector('#expense-search')
const filters = document.querySelectorAll('[data-expense-filter]')
const addButton = document.querySelector('#add-expense-button')
const loadButton = document.querySelector('#load-expenses')
const dialog = document.querySelector('#add-expense-dialog')
const form = document.querySelector('#add-expense-form')
const formError = document.querySelector('#expense-form-error')
const cancelButton = document.querySelector('#cancel-expense')
const saveButton = form.querySelector('button[type="submit"]')
const participantFields = document.querySelector('#expense-participants')
const roommateList = document.querySelector('#expense-roommates')
const weightNote = document.querySelector('#expense-weight-note')

const expenses = new Map()
const openShares = new Set()
const pendingPayments = new Map()
let memberNames = new Map()
let session
let expensesPath
let household
let guestMode = false
let offset = 0
let filter = 'all'

function showMessage(text, link) {
  message.textContent = text
  if (link) {
    const action = document.createElement('a')
    action.href = link.href
    action.textContent = link.label
    message.append(' ', action)
  }
  message.hidden = !text
}

async function request(path, body) {
  let response
  try {
    response = await fetch(apiBase + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${session.access_token}`,
        ...(body && { 'Content-Type': 'application/json' }),
      },
      credentials: 'omit',
      cache: 'no-store',
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    })
  } catch {
    throw new Error('Could not reach the expense service. Check your connection and try again.')
  }
  if (response.status === 401) throw new Error('Your session expired. Please log in again.')
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(data?.detail ?? data?.message ?? `Expense request failed (${response.status}).`)
  }
  if (!data) throw new Error('The expense service returned an unexpected response.')
  return data
}

function element(tag, className, text) {
  const node = document.createElement(tag)
  node.className = className
  node.textContent = text
  return node
}

function payerName(expense) {
  return guestMode ? 'You' : memberName(expense.payerUserId)
}

function memberName(userId) {
  return userId === session?.user?.id ? 'You' : householdMemberName(household, memberNames, userId)
}

function updateWeights() {
  const weighted = form.elements.splitMethod.value === 'weighted'
  weightNote.hidden = !weighted
  for (const row of roommateList.children) {
    const checkbox = row.querySelector('input[type="checkbox"]')
    const weight = row.querySelector('input[type="number"]')
    weight.closest('label').hidden = !weighted || !checkbox.checked
    weight.disabled = !weighted || !checkbox.checked
  }
}

function showParticipants() {
  roommateList.replaceChildren()
  for (const userId of household.memberUserIds) {
    const row = element('div', 'expense-participant', '')
    const label = document.createElement('label')
    const checkbox = document.createElement('input')
    checkbox.type = 'checkbox'
    checkbox.name = 'participant'
    checkbox.value = userId
    checkbox.defaultChecked = true
    const name = memberName(userId)
    label.append(checkbox, name)

    const weightLabel = document.createElement('label')
    const weight = document.createElement('input')
    weight.type = 'number'
    weight.name = `weight-${userId}`
    weight.min = '1'
    weight.max = '1000'
    weight.step = '1'
    weight.defaultValue = '1'
    weight.required = true
    weight.setAttribute('aria-label', `Weight for ${name}`)
    weightLabel.append('Weight ', weight)
    row.append(label, weightLabel)
    roommateList.append(row)
  }
  participantFields.hidden = false
  participantFields.disabled = false
  updateWeights()
}

function paymentForm(expense, share) {
  const form = element('form', 'expense-payment-form', '')
  const label = document.createElement('label')
  const input = document.createElement('input')
  input.type = 'number'
  input.min = '0.01'
  input.max = String(share.outstandingAmount)
  input.step = '0.01'
  input.value = input.max
  input.required = true
  label.append('Reimbursement amount ($) ', input)
  const button = element('button', '', 'Record reimbursement')
  button.type = 'submit'
  const feedback = element('p', '', '')
  feedback.setAttribute('role', 'status')
  form.append(label, button, feedback)

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (button.disabled) return
    const amount = input.valueAsNumber
    const paymentPath = `${expensesPath}/${expense.id}/shares/${share.userId}/payments`
    const previous = pendingPayments.get(paymentPath)
    const payment = previous?.amount === amount ? previous : { amount, paymentId: crypto.randomUUID() }
    pendingPayments.set(paymentPath, payment)
    button.disabled = true
    input.disabled = true
    feedback.textContent = 'Recording reimbursement…'
    try {
      const updated = await request(paymentPath, payment)
      pendingPayments.delete(paymentPath)
      expenses.set(updated.id, updated)
      render()
      showMessage('Reimbursement recorded.')
    } catch (error) {
      feedback.textContent = error.message
    } finally {
      button.disabled = false
      input.disabled = false
    }
  })
  return form
}

function expenseShares(expense) {
  const details = element('details', 'expense-shares', '')
  details.open = openShares.has(expense.id)
  details.addEventListener('toggle', () => {
    if (details.open) openShares.add(expense.id)
    else openShares.delete(expense.id)
  })
  const list = document.createElement('ul')
  for (const share of expense.shares) {
    const owed = Number(share.outstandingAmount)
    const paid = Number(share.amount) - owed
    let summary = 'Nothing owed'
    if (share.userId === expense.payerUserId && paid > 0) {
      summary = 'Paid upfront'
    } else if (paid > 0) {
      summary = `${money.format(paid)} repaid`
      if (owed > 0) summary += ` · ${money.format(owed)} still owed`
    } else if (owed > 0) {
      summary = `${money.format(owed)} still owed`
    }
    const row = element('li', '', `${memberName(share.userId)} · ${money.format(share.amount)} share · ${summary}`)
    if (expense.payerUserId === session.user.id && owed > 0) row.append(paymentForm(expense, share))
    list.append(row)
  }
  details.append(element('summary', '', 'View split'), list)
  return details
}

function render() {
  const query = search.value.trim().toLocaleLowerCase()
  const visible = [...expenses.values()].filter((expense) => {
    const paid = Number(expense.outstandingAmount) === 0
    const matchesStatus = filter === 'all' || (filter === 'paid' ? paid : !paid)
    return matchesStatus && `${expense.description} ${payerName(expense)}`.toLocaleLowerCase().includes(query)
  })
  visible.sort((left, right) => right.spentOn.localeCompare(left.spentOn)
    || right.createdAt.localeCompare(left.createdAt))

  list.replaceChildren()
  if (visible.length === 0) {
    const empty = expenses.size === 0 ? 'No expenses yet.' : 'No expenses match your filters.'
    list.append(element('p', 'expense-empty', empty))
    return
  }
  for (const expense of visible) {
    const row = element('article', 'purchase-grid purchase-row', '')
    row.id = `expense-${expense.id}`
    const item = element('div', 'purchase-item', '')
    const details = document.createElement('div')
    details.append(element('h2', '', expense.description), element('p', '', expense.spentOn))
    item.append(details)

    const outstanding = Number(expense.outstandingAmount)
    const status = element('div', 'purchase-status', '')
    status.append(element('strong', '', outstanding > 0 ? 'Unpaid' : 'Paid'))
    if (outstanding > 0) status.append(element('small', '', `${money.format(outstanding)} still owed`))

    row.append(item, element('div', 'purchase-person', payerName(expense)),
      element('div', 'purchase-amount', money.format(expense.amount)), status)
    if (!guestMode && expense.shares?.length) row.append(expenseShares(expense))
    list.append(row)
  }
}

function selectFilter(value) {
  filter = value
  for (const button of filters) {
    const selected = button.dataset.expenseFilter === filter
    button.classList.toggle('active', selected)
    button.setAttribute('aria-pressed', String(selected))
  }
}

async function loadExpenses() {
  loadButton.disabled = true
  try {
    const page = await request(`${expensesPath}?limit=${pageSize}&offset=${offset}`)
    if (!Array.isArray(page)) throw new Error('The expense service returned an unexpected response.')
    for (const expense of page) expenses.set(expense.id, expense)
    offset += page.length
    loadButton.hidden = page.length < pageSize
    render()
  } finally {
    loadButton.disabled = false
  }
}

async function initialize() {
  try {
    let linkedExpenseError = false
    session = await householdSession()
    let name = 'Guest expenses'
    if (session) {
      household = await loadActiveHousehold(session)
      if (!household) {
        window.location.replace('households.html')
        return
      }
      showHouseholdNavigation(household)
      name = household.name
      expensesPath = `/api/households/${encodeURIComponent(household.id)}/expenses`
      await loadExpenses()
      memberNames = await loadHouseholdMemberNames(session, household)
      const linkedExpenseId = new URLSearchParams(window.location.search).get('expense')
      if (linkedExpenseId) {
        try {
          const expense = expenses.get(linkedExpenseId) ?? await request(`${expensesPath}/${encodeURIComponent(linkedExpenseId)}`)
          expenses.set(expense.id, expense)
          openShares.add(expense.id)
        } catch {
          linkedExpenseError = true
        }
      }
      render()
      if (linkedExpenseId && !linkedExpenseError) {
        document.getElementById(`expense-${linkedExpenseId}`)?.scrollIntoView({ block: 'nearest' })
      }
      showParticipants()
    } else {
      const savedExpenses = JSON.parse(localStorage.getItem(guestKey) ?? '[]')
      for (const expense of savedExpenses) expenses.set(expense.id, expense)
      guestMode = true
      render()
    }

    for (const label of document.querySelectorAll('[data-expense-household]')) label.textContent = name
    document.querySelector('#expense-split-note').textContent = guestMode
      ? 'Guest expenses are saved in this browser.'
      : 'You paid. Choose which roommates share the expense.'
    if (linkedExpenseError) showMessage('This expense is unavailable in the active household.')
    else showMessage(guestMode ? 'Guest mode. Expenses are saved in this browser.' : '')
    addButton.disabled = false
  } catch (error) {
    showMessage(error instanceof SyntaxError ? 'Could not read saved expense or session data.' : error.message,
      { href: 'login.html', label: 'Log in' })
  }
}

search.addEventListener('input', render)
for (const button of filters) {
  button.addEventListener('click', () => {
    selectFilter(button.dataset.expenseFilter)
    render()
  })
}

loadButton.addEventListener('click', async () => {
  showMessage('')
  try {
    await loadExpenses()
  } catch (error) {
    showMessage(error.message)
  }
})

addButton.addEventListener('click', () => {
  form.reset()
  updateWeights()
  formError.hidden = true
  const today = new Date()
  form.elements.spentOn.value = new Date(today.getTime() - today.getTimezoneOffset() * 60000)
    .toISOString().slice(0, 10)
  dialog.showModal()
})
participantFields.addEventListener('change', updateWeights)
cancelButton.addEventListener('click', () => dialog.close())
dialog.addEventListener('cancel', (event) => {
  if (saveButton.disabled) event.preventDefault()
})

form.addEventListener('submit', async (event) => {
  event.preventDefault()
  if (saveButton.disabled) return
  const fields = new FormData(form)
  const body = {
    description: fields.get('description').trim(),
    amount: Number(fields.get('amount')),
    spentOn: fields.get('spentOn'),
  }
  if (!body.description) {
    formError.textContent = 'Enter an expense description.'
    formError.hidden = false
    return
  }
  if (!guestMode) {
    const people = fields.getAll('participant')
    if (people.length === 0) {
      formError.textContent = 'Include at least one roommate.'
      formError.hidden = false
      return
    }
    const weighted = fields.get('splitMethod') === 'weighted'
    body.participants = people.map((userId) => weighted
      ? { userId, weight: Number(fields.get(`weight-${userId}`)) }
      : { userId })
  }

  saveButton.disabled = true
  cancelButton.disabled = true
  saveButton.textContent = 'Saving…'
  formError.hidden = true
  try {
    let expense
    if (guestMode) {
      expense = { ...body, id: crypto.randomUUID(), createdAt: new Date().toISOString(), outstandingAmount: 0 }
      const saved = JSON.parse(localStorage.getItem(guestKey) ?? '[]')
      localStorage.setItem(guestKey, JSON.stringify([...saved, expense]))
    } else {
      expense = await request(expensesPath, body)
    }
    expenses.set(expense.id, expense)
    search.value = ''
    selectFilter('all')
    render()
    dialog.close()
    showMessage(guestMode ? 'Expense saved in this browser.' : 'Expense added.')
  } catch (error) {
    formError.textContent = error.message
    formError.hidden = false
  } finally {
    saveButton.disabled = false
    cancelButton.disabled = false
    saveButton.textContent = 'Save expense'
  }
})

initialize()
