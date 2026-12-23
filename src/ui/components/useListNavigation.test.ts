import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { indexWithin, steppedIndex } from './useListNavigation.ts'

describe('list navigation', () => {
  it('goes round at either end', () => {
    assert.equal(steppedIndex(0, -1, 3), 2)
    assert.equal(steppedIndex(2, 1, 3), 0)
  })

  it('stays at a valid index when the list is empty or has shrunk', () => {
    assert.equal(steppedIndex(0, 1, 0), 0)
    assert.equal(indexWithin(5, 2), 1)
    assert.equal(steppedIndex(5, -1, 2), 0)
    assert.equal(indexWithin(-1, 4), 0)
    assert.equal(indexWithin(0, 0), 0)
  })
})
