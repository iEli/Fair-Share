import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addShoppingItem, loadGuestShoppingItems, setShoppingItemChecked,
} from '../../fairshare_site/shopping-store.mjs'

test('guest lists start empty and preserve items from the old browser storage format', async () => {
  const data = new Map()
  const storage = {
    getItem: (key) => data.get(key),
    setItem: (key, value) => data.set(key, value),
  }
  assert.deepEqual(loadGuestShoppingItems(storage), [])
  data.set('fairshare.shopping-items', JSON.stringify(['Rice', { name: 'Bread', addedBy: 'Pat' }]))
  const [rice, bread] = loadGuestShoppingItems(storage)
  assert.equal(rice.name, 'Rice')
  assert.equal(bread.addedBy, 'Pat')

  const newItem = { id: 'new-item', name: 'Oats', category: 'Grocery' }
  await addShoppingItem(null, null, newItem, storage)
  await addShoppingItem(null, null, newItem, storage)
  await setShoppingItemChecked(null, null, bread.id, true, storage)
  const reloaded = loadGuestShoppingItems(storage)
  assert.deepEqual(reloaded.map(({ name, checked }) => [name, checked]),
    [['Oats', false], ['Rice', false], ['Bread', true]])
})
