import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { PortsReport } from '../forwarding/forwarderFiles.ts'
import { sharedNetworkReport } from '../forwarding/sharedNetwork.ts'
import { portRows, rowPortsText, toggledClosedPorts } from './portRows.ts'

function report(overrides: Partial<PortsReport> = {}): PortsReport {
  return {
    forwarded: [],
    unavailable: [],
    sockets: [],
    lan: { enabled: true, shared: false, open: [], unavailable: [] },
    ...overrides,
  }
}

const lanOn = { enabled: true, closedPorts: [] }

function summary(rows: ReturnType<typeof portRows>): string[] {
  return rows.map(
    (row) =>
      `${rowPortsText(row)}/${row.protocol} ${row.listensOn} ${row.reach}${row.closedToNetwork ? ' closed' : ''}`,
  )
}

describe('portRows', () => {
  it('shows what can reach each port', () => {
    const rows = portRows(
      report({
        forwarded: [3000],
        sockets: [
          { address: '0.0.0.0', port: 9100, protocol: 'tcp' },
          { address: '::', port: 9100, protocol: 'tcp' },
          { address: '127.0.0.1', port: 3000, protocol: 'tcp' },
          { address: '0.0.0.0', port: 5683, protocol: 'udp' },
          { address: '127.0.0.1', port: 5684, protocol: 'udp' },
        ],
        lan: { enabled: true, shared: false, open: ['9100/tcp'], unavailable: ['5683/udp'] },
      }),
      lanOn,
    )
    assert.deepEqual(summary(rows), [
      '3000/tcp loopback machine',
      '9100/tcp all network',
      '5683/udp all busy',
      '5684/udp loopback container',
    ])
  })

  it('shows ports between a change and the forwarder applying it', () => {
    const sockets: PortsReport['sockets'] = [
      { address: '0.0.0.0', port: 9100, protocol: 'tcp' },
      { address: '0.0.0.0', port: 9200, protocol: 'tcp' },
    ]
    const rows = portRows(
      report({
        sockets,
        lan: { enabled: true, shared: false, open: ['9200/tcp'], unavailable: [] },
      }),
      { enabled: true, closedPorts: ['9200/tcp'] },
    )
    assert.deepEqual(summary(rows), ['9100/tcp all opening', '9200/tcp all closing closed'])
  })

  it('groups consecutive ports that behave the same into ranges', () => {
    const sockets: PortsReport['sockets'] = [40_000, 40_001, 40_002, 40_004].map((port) => ({
      address: '0.0.0.0',
      port,
      protocol: 'udp',
    }))
    const rows = portRows(
      report({
        sockets,
        lan: {
          enabled: true,
          shared: false,
          open: ['40000/udp', '40001/udp', '40002/udp', '40004/udp'],
          unavailable: [],
        },
      }),
      lanOn,
    )
    assert.deepEqual(summary(rows), ['40000-40002/udp all network', '40004/udp all network'])
  })

  it('keeps closed ports that nothing listens on, so they can be opened again', () => {
    const rows = portRows(report(), { enabled: true, closedPorts: ['9100/tcp'] })
    assert.deepEqual(summary(rows), ['9100/tcp nothing idle closed'])
    assert.equal(rows[0]?.canChange, true)
  })

  it('shows localhost forwarding when LAN access is off', () => {
    const rows = portRows(
      report({
        forwarded: [9100],
        sockets: [{ address: '0.0.0.0', port: 9100, protocol: 'tcp' }],
        lan: { enabled: false, shared: false, open: [], unavailable: [] },
      }),
      { enabled: false, closedPorts: [] },
    )
    assert.deepEqual(summary(rows), ['9100/tcp all machine'])
  })
})

describe('portRows on a network shared with this machine', () => {
  it('shows ports at all addresses on the network and the rest on this machine, all fixed', () => {
    const rows = portRows(
      sharedNetworkReport([
        { address: '0.0.0.0', port: 9100, protocol: 'tcp' },
        { address: '127.0.0.1', port: 3000, protocol: 'tcp' },
        { address: '0.0.0.0', port: 5683, protocol: 'udp' },
        { address: '127.0.0.1', port: 5684, protocol: 'udp' },
      ]),
      { enabled: true, closedPorts: ['9100/tcp', '7000/tcp'] },
    )
    assert.deepEqual(summary(rows), [
      '3000/tcp loopback machine',
      '9100/tcp all network',
      '5683/udp all network',
      '5684/udp loopback machine',
    ])
    assert.ok(rows.every((row) => !row.canChange))
  })
})

describe('toggledClosedPorts', () => {
  it('closes every port of a row, and opens them all again', () => {
    const [row] = portRows(
      report({
        sockets: [40_000, 40_001].map((port) => ({ address: '0.0.0.0', port, protocol: 'udp' })),
      }),
      lanOn,
    )
    assert.ok(row)
    const closed = toggledClosedPorts(['9100/tcp'], row)
    assert.deepEqual(closed, ['9100/tcp', '40000/udp', '40001/udp'])

    const closedRow = portRows(
      report({
        sockets: [40_000, 40_001].map((port) => ({ address: '0.0.0.0', port, protocol: 'udp' })),
      }),
      { enabled: true, closedPorts: closed },
    ).find((candidate) => candidate.protocol === 'udp')
    assert.ok(closedRow)
    assert.deepEqual(toggledClosedPorts(closed, closedRow), ['9100/tcp'])
  })

  it('cannot change ports that only listen on loopback', () => {
    const [row] = portRows(
      report({ sockets: [{ address: '127.0.0.1', port: 3000, protocol: 'tcp' }] }),
      lanOn,
    )
    assert.ok(row)
    assert.equal(row.canChange, false)
  })
})
