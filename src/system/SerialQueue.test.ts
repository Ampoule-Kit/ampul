import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { setTimeout } from 'node:timers/promises'
import { SerialQueue } from './SerialQueue.ts'

describe('SerialQueue', () => {
  it('runs work in order, and goes on after a failure', async () => {
    const events: string[] = []
    const queue = new SerialQueue((error) => {
      events.push(String(error))
    })
    void queue.add(async () => {
      await setTimeout(5)
      events.push('first')
    })
    void queue.add(() => Promise.reject(new Error('broken')))
    await queue.add(() => {
      events.push('last')
      return Promise.resolve()
    })
    assert.deepEqual(events, ['first', 'Error: broken', 'last'])
  })
})
