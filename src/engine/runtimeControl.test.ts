import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { runtimeKeyOutcome } from '../ui/screens/runtimeKey.ts'
import { dockerProvider, machineStatus, stepText } from './runtimeControl.ts'

describe('dockerProvider', () => {
  it('knows Colima by its context or socket, with its profile', () => {
    assert.deepEqual(
      dockerProvider('colima', 'unix:///Users/me/.colima/default/docker.sock', false),
      {
        kind: 'colima',
        profile: undefined,
      },
    )
    assert.deepEqual(dockerProvider('colima-work', '', false), { kind: 'colima', profile: 'work' })
    assert.deepEqual(dockerProvider('default', 'unix:///Users/me/.colima/dev/docker.sock', false), {
      kind: 'colima',
      profile: 'dev',
    })
  })

  it('knows OrbStack, Rancher Desktop and Docker Desktop', () => {
    assert.equal(dockerProvider('orbstack', '', false).kind, 'orbstack')
    assert.equal(dockerProvider('rancher-desktop', '', false).kind, 'rancher')
    assert.equal(
      dockerProvider('desktop-linux', 'unix:///Users/me/.docker/run/docker.sock', false).kind,
      'desktop',
    )
    assert.equal(
      dockerProvider('desktop-linux', 'unix:///home/me/.docker/desktop/docker.sock', true).kind,
      'desktop',
    )
    assert.equal(
      dockerProvider('default', 'npipe:////./pipe/dockerDesktopLinuxEngine', false).kind,
      'desktop',
    )
  })

  it('takes the default socket for Docker Desktop on macOS and Windows', () => {
    assert.equal(dockerProvider('default', 'unix:///var/run/docker.sock', false).kind, 'desktop')
  })

  it('takes the default socket for the Docker service on Linux, and knows rootless Docker', () => {
    assert.equal(dockerProvider('default', 'unix:///var/run/docker.sock', true).kind, 'service')
    assert.equal(
      dockerProvider('rootless', 'unix:///run/user/1000/docker.sock', true).kind,
      'rootless',
    )
  })

  it('says when it does not know', () => {
    assert.deepEqual(dockerProvider('remote', 'tcp://10.0.0.5:2376', true), {
      kind: 'unknown',
      context: 'remote',
    })
  })
})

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
