import { householdRequest } from './household-context.mjs'

const guestKey = 'fairshare.shopping-items'

export function shoppingPath(household) {
  return `/api/households/${encodeURIComponent(household.id)}/shopping`
}

export function loadGuestShoppingItems(storage = localStorage) {
  const saved = JSON.parse(storage.getItem(guestKey) ?? '[]')
  if (!Array.isArray(saved)) throw new Error('Could not read this browser’s shopping list.')
  return saved.flatMap((entry, index) => {
    const item = typeof entry === 'string' ? { name: entry } : entry
    if (typeof item?.name !== 'string' || !item.name.trim()) return []
    return [{
      id: item.id ?? `legacy-${index}`,
      name: item.name,
      category: item.category,
      addedBy: item.addedBy,
      checked: item.checked === true,
    }]
  })
}

export async function addShoppingItem(session, household, item, storage = localStorage) {
  if (session) return householdRequest(session, shoppingPath(household), { method: 'POST', body: item })

  const items = loadGuestShoppingItems(storage)
  const existing = items.find(({ id }) => id === item.id)
  if (existing) return existing
  const added = { ...item, addedBy: 'You', checked: false }
  storage.setItem(guestKey, JSON.stringify([added, ...items]))
  return added
}

export async function setShoppingItemChecked(session, household, itemId, checked, storage = localStorage) {
  if (session) {
    return householdRequest(session, `${shoppingPath(household)}/${encodeURIComponent(itemId)}`,
      { method: 'PATCH', body: { checked } })
  }

  const items = loadGuestShoppingItems(storage)
  const item = items.find(({ id }) => id === itemId)
  if (!item) throw new Error('Could not find this shopping item.')
  item.checked = checked
  storage.setItem(guestKey, JSON.stringify(items))
  return item
}
