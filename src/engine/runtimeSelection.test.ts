import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { RuntimeName } from './runtimeNames.ts'
import { runtimeRunsHere } from './runtimeNames.ts'
import {
  automaticRuntime,
  automaticRuntimeOrder,
  type ExecutableFinder,
} from './runtimeSelection.ts'

function installed(...names: RuntimeName[]): ExecutableFinder {
  return (name) => (names.includes(name) ? `/usr/local/bin/${name}` : undefined)
}

describe('automatic runtime', () => {
  it('prefers Apple container, then Podman, then Docker on macOS', () => {
    assert.deepEqual(automaticRuntimeOrder(true), ['apple', 'podman', 'docker'])
    assert.equal(automaticRuntime(installed('apple', 'podman', 'docker'), true)?.name, 'apple')
    assert.equal(automaticRuntime(installed('podman', 'docker'), true)?.name, 'podman')
    assert.equal(automaticRuntime(installed('docker'), true)?.name, 'docker')
    assert.equal(automaticRuntime(installed(), true), undefined)
  })

  it('never picks Apple container off macOS', () => {
    assert.deepEqual(automaticRuntimeOrder(false), ['podman', 'docker'])
    assert.equal(automaticRuntime(installed('apple', 'docker'), false)?.name, 'docker')
    assert.equal(automaticRuntime(installed('apple'), false), undefined)
    assert.equal(runtimeRunsHere('apple', false), false)
    assert.equal(runtimeRunsHere('apple', true), true)
    assert.equal(runtimeRunsHere('podman', false), true)
  })

  it('keeps the reasons Podman and Docker always gave', () => {
    assert.equal(
      automaticRuntime(installed('podman', 'docker'), false)?.reason,
      'Podman and Docker are both installed; ampul prefers Podman.',
    )
    assert.equal(
      automaticRuntime(installed('docker'), false)?.reason,
      'Docker is installed; Podman is not.',
    )
  })
})
