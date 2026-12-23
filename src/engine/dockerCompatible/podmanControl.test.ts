import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { stepText } from '../RuntimeControl.ts'
import { machineStatus } from './podmanControl.ts'

describe('runtime status and steps', () => {
  const machine = {
    name: 'podman-machine-default',
    isDefault: true,
    isRunning: false,
    isStarting: false,
    memoryMebibytes: 4096,
    cpus: 4,
  }

  it('reads the state of the Podman machine', () => {
    assert.equal(machineStatus(undefined), 'stopped')
    assert.equal(machineStatus(machine), 'stopped')
    assert.equal(machineStatus({ ...machine, isStarting: true }), 'starting')
    assert.equal(machineStatus({ ...machine, isRunning: true }), 'running')
  })

  it('shows steps as they would be typed', () => {
    assert.equal(
      stepText([
        { command: ['podman', 'machine', 'stop', 'm'], needsTerminal: false },
        { command: ['podman', 'machine', 'start', 'm'], needsTerminal: false },
      ]),
      'podman machine stop m && podman machine start m',
    )
  })
})
