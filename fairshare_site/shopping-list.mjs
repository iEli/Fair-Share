import {
  householdMemberName, householdRequest, householdSession, loadActiveHousehold,
  loadHouseholdMemberNames, showHouseholdNavigation,
} from './household-context.mjs'
import {
  addShoppingItem, loadGuestShoppingItems, setShoppingItemChecked, shoppingPath,
} from './shopping-store.mjs'

const form = document.querySelector('#shopping-add-form')
const submit = form.querySelector('button')
const list = document.querySelector('.shopping-todo-list')
const count = document.querySelector('#shopping-count')
const empty = document.querySelector('#shopping-empty')
const template = document.querySelector('#shopping-item-template')
const status = document.querySelector('#shopping-status')
const pendingChecks = new Set()
let session
let household
let names
let items = []
let pendingAdd

function showStatus(message = '', link) {
  status.textContent = message
  if (link) {
    const action = document.createElement('a')
    action.href = link.href
    action.textContent = link.label
    status.append(' ', action)
  }
  status.hidden = !message
}

function showError(error) {
  if (error.status === 401) {
    showStatus('Your session expired.', { href: 'login.html', label: 'Log in again' })
  } else {
    showStatus(error.message)
  }
}

function addedBy(item) {
  if (!session) return item.addedBy
  if (!item.addedByUserId) return null
  return item.addedByUserId === session.user.id ? 'You' : householdMemberName(household, names, item.addedByUserId)
}

function render(focusItemId) {
  const fragment = document.createDocumentFragment()
  let focusItem
  const ordered = [...items].sort((left, right) => Number(left.checked) - Number(right.checked))
  for (const item of ordered) {
    const row = template.content.cloneNode(true)
    row.querySelector('.shopping-item-name').textContent = item.name
    const name = addedBy(item)
    const details = row.querySelector('small')
    details.textContent = [item.category, name && `Added by ${name}`].filter(Boolean).join(' · ')
    if (!details.textContent) details.remove()
    const checkbox = row.querySelector('input')
    checkbox.dataset.itemId = item.id
    checkbox.checked = item.checked
    checkbox.disabled = pendingChecks.has(item.id)
    if (item.id === focusItemId) focusItem = checkbox
    fragment.append(row)
  }
  list.replaceChildren(fragment)
  if (focusItem) focusItem.focus({ preventScroll: true })
  const remaining = items.filter(({ checked }) => !checked).length
  count.textContent = `${remaining} ${remaining === 1 ? 'item' : 'items'}`
  empty.hidden = items.length > 0
}

form.addEventListener('submit', async (event) => {
  event.preventDefault()
  if (submit.disabled) return
  const name = form.elements.name.value.trim()
  const category = form.elements.category.value.trim()
  if (!name) {
    showStatus('Enter an item name.')
    return
  }

  if (pendingAdd?.name !== name || pendingAdd.category !== category) {
    pendingAdd = { id: crypto.randomUUID(), name, category }
  }
  submit.disabled = true
  try {
    const item = await addShoppingItem(session, household, pendingAdd)
    pendingAdd = undefined
    items = [item, ...items.filter(({ id }) => id !== item.id)]
    form.reset()
    form.elements.name.focus()
    render()
    showStatus(`${item.name} added.`)
  } catch (error) {
    showError(error)
  } finally {
    submit.disabled = false
  }
})

list.addEventListener('change', async (event) => {
  const checkbox = event.target
  const id = checkbox.dataset.itemId
  if (!id || pendingChecks.has(id)) return
  pendingChecks.add(id)
  checkbox.disabled = true
  try {
    const item = await setShoppingItemChecked(session, household, id, checkbox.checked)
    items = items.map((existing) => existing.id === id ? item : existing)
    showStatus(item.checked ? `${item.name} checked off.` : `${item.name} moved back to To pick up.`)
  } catch (error) {
    showError(error)
  } finally {
    pendingChecks.delete(id)
    const focused = document.activeElement
    render(focused === document.body ? id : focused?.dataset.itemId)
  }
})

async function initialize() {
  try {
    session = await householdSession()
    if (session) {
      household = await loadActiveHousehold(session)
      if (!household) {
        showStatus('Create or join a household to start a shared list.', { href: 'households.html', label: 'Manage households' })
        return
      }
      showHouseholdNavigation(household)
      document.querySelector('.house-name').textContent = household.name
      const label = document.querySelector('.simple-page-eyebrow')
      label.textContent = household.name
      label.hidden = false
      const [sharedItems, memberNames] = await Promise.all([
        householdRequest(session, shoppingPath(household)), loadHouseholdMemberNames(session, household),
      ])
      if (!Array.isArray(sharedItems)) throw new Error('FairShare returned an unexpected shopping list.')
      items = sharedItems
      names = memberNames
      showStatus()
    } else {
      items = loadGuestShoppingItems()
      document.querySelector('.house-name').textContent = 'Guest shopping list'
      showStatus('Guest list saved in this browser.', { href: 'login.html', label: 'Log in for a shared list' })
    }
    render()
    document.querySelector('.shopping-list-panel').hidden = false
  } catch (error) {
    showError(error)
  }
}

initialize()
