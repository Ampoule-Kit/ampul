import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { containerOwnerIds } from './platform.ts'

describe('the IDs of the user in the container', () => {
  it('are those of the person running ampul', () => {
    assert.deepEqual(containerOwnerIds({ uid: 501, gid: 20 }), { uid: 501, gid: 20 })
  })

  it('are the usual ones for root, which the container already has', () => {
    assert.deepEqual(containerOwnerIds({ uid: 0, gid: 0 }), { uid: 1000, gid: 1000 })
  })

  it('are the usual ones on Windows, which has no numeric IDs', () => {
    assert.deepEqual(containerOwnerIds({ uid: -1, gid: -1 }), { uid: 1000, gid: 1000 })
  })
})
