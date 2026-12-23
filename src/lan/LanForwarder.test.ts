import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { GvproxyClient, GvproxyListener, GvproxyOutcome } from './gvproxy.ts'
import { LanForwarder } from './LanForwarder.ts'
import type { PortKey } from './portKeys.ts'

function keyText(listener: GvproxyListener): string {
  return `${listener.local.split(':')[1]}/${listener.protocol}`
}

function fakeGvproxy(busy: Set<string> = new Set(), stuck: Set<string> = new Set()) {
  const calls: string[] = []
  const answer = (listeners: GvproxyListener[]): GvproxyOutcome[] =>
    listeners.map((listener) => {
      const failed = busy.has(keyText(listener))
      return { succeeded: !failed, message: failed ? 'address already in use' : '' }
    })
  const client: GvproxyClient = {
    expose: (forwards) => {
      const remoteHosts = new Set(forwards.map((forward) => forward.remote.split(':')[0]))
      calls.push(`expose ${forwards.map(keyText).join(' ')} to ${[...remoteHosts].join(' ')}`)
      return Promise.resolve(answer(forwards))
    },
    unexpose: (listeners) => {
      calls.push(`unexpose ${listeners.map(keyText).join(' ')}`)
      return Promise.resolve(
        listeners.map((listener) => ({
          succeeded: !stuck.has(keyText(listener)),
          message: 'gvproxy did not answer',
        })),
      )
    },
    forwards: () => Promise.resolve([]),
  }
  return { client, calls }
}

const tcp9100: PortKey = { port: 9100, protocol: 'tcp' }
const udp5683: PortKey = { port: 5683, protocol: 'udp' }

describe('LanForwarder', () => {
  it('opens wanted ports once and closes them when no longer wanted', async () => {
    const gvproxy = fakeGvproxy()
    const lan = new LanForwarder({ gvproxy: gvproxy.client, log: () => {} })
    await lan.openWanted([tcp9100, udp5683], '192.168.127.100')
    await lan.openWanted([tcp9100, udp5683], '192.168.127.100')
    assert.deepEqual(lan.report(), { open: ['5683/udp', '9100/tcp'], unavailable: [] })

    await lan.closeUnwanted([udp5683], '192.168.127.100')
    assert.deepEqual(lan.report(), { open: ['5683/udp'], unavailable: [] })
    assert.deepEqual(gvproxy.calls, [
      'expose 9100/tcp 5683/udp to 192.168.127.100',
      'unexpose 9100/tcp',
    ])
  })

  it('reports ports this machine already uses, and retries them', async () => {
    const busy = new Set(['9100/tcp'])
    const gvproxy = fakeGvproxy(busy)
    const lan = new LanForwarder({ gvproxy: gvproxy.client, log: () => {} })
    await lan.openWanted([tcp9100], '192.168.127.100')
    assert.equal(lan.needsRetry, true)
    assert.deepEqual(lan.report(), { open: [], unavailable: ['9100/tcp'] })

    busy.clear()
    await lan.openWanted([tcp9100], '192.168.127.100')
    assert.deepEqual(lan.report(), { open: ['9100/tcp'], unavailable: [] })
  })

  it('reopens every port when the container gets a new address', async () => {
    const gvproxy = fakeGvproxy()
    const lan = new LanForwarder({ gvproxy: gvproxy.client, log: () => {} })
    await lan.openWanted([tcp9100], '192.168.127.100')
    await lan.closeUnwanted([tcp9100], '192.168.127.101')
    await lan.openWanted([tcp9100], '192.168.127.101')
    assert.deepEqual(gvproxy.calls, [
      'expose 9100/tcp to 192.168.127.100',
      'unexpose 9100/tcp',
      'expose 9100/tcp to 192.168.127.101',
    ])
  })

  it('goes on reporting a port it could not close, until it closes', async () => {
    const stuck = new Set(['9100/tcp'])
    const gvproxy = fakeGvproxy(new Set(), stuck)
    const lan = new LanForwarder({ gvproxy: gvproxy.client, log: () => {} })
    await lan.openWanted([tcp9100], '192.168.127.100')
    await lan.closeUnwanted([], '192.168.127.100')
    assert.deepEqual(lan.report(), { open: ['9100/tcp'], unavailable: [] })
    assert.equal(lan.needsRetry, true)

    stuck.clear()
    await lan.closeUnwanted([], '192.168.127.100')
    assert.deepEqual(lan.report(), { open: [], unavailable: [] })
    assert.equal(lan.needsRetry, false)
  })

  it('closes everything at the end', async () => {
    const gvproxy = fakeGvproxy()
    const lan = new LanForwarder({ gvproxy: gvproxy.client, log: () => {} })
    await lan.openWanted([tcp9100, udp5683], '192.168.127.100')
    await lan.closeAll()
    assert.deepEqual(lan.report(), { open: [], unavailable: [] })
    assert.equal(gvproxy.calls.at(-1), 'unexpose 9100/tcp 5683/udp')
  })
})
