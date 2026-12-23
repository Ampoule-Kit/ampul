import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { runtimeKeyOutcome } from './runtimeKey.ts'

describe('the runtime key', () => {
  it('stops a running runtime on the second press only', () => {
    assert.equal(runtimeKeyOutcome('running', false, true), 'arm')
    assert.equal(runtimeKeyOutcome('running', true, true), 'stop')
  })

  it('starts a stopped runtime on the first press, when ampul can', () => {
    assert.equal(runtimeKeyOutcome('stopped', false, true), 'start')
    assert.equal(runtimeKeyOutcome('stopped', false, false), 'ignore')
  })

  it('leaves a starting runtime alone', () => {
    assert.equal(runtimeKeyOutcome('starting', true, true), 'ignore')
  })
})
