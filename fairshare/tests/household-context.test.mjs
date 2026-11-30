import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import {
  activeHousehold, clearPendingInvite, pendingInvite, savePendingInvite, selectHousehold,
} from '../../fairshare_site/household-context.mjs'

beforeEach(() => {
  const data = new Map()
  globalThis.localStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  }
})

test('joining switches the selected household without replacing the old membership', () => {
  const roommate = { user: { id: 'roommate' } }
  const otherAccount = { user: { id: 'owner' } }
  const original = { id: 'original', name: 'Theoretical House' }
  const shared = { id: 'shared', name: 'Our Apartment' }
  const memberships = [original, shared]

  assert.equal(activeHousehold(roommate, memberships), original)
  selectHousehold(roommate, shared)
  assert.equal(activeHousehold(roommate, memberships), shared)
  assert.equal(activeHousehold(otherAccount, memberships), original)
  assert.equal(activeHousehold(roommate, [original]), original)
  assert.equal(activeHousehold(roommate, []), undefined)
})

test('a pending invite persists until accepted or dismissed', () => {
  const code = 'a'.repeat(43)
  assert.equal(pendingInvite(), null)
  assert.equal(savePendingInvite(code), true)
  assert.equal(savePendingInvite('invalid'), false)
  assert.equal(pendingInvite(), code)
  clearPendingInvite()
  assert.equal(pendingInvite(), null)
})
