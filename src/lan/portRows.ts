import type { PortsReport } from '../forwarding/forwarderFiles.ts'
import { isLoopbackAddress } from '../forwarding/listeningSockets.ts'
import type { LanSettings } from '../projects/ProjectSettings.ts'
import { type PortKey, type PortProtocol, parsePortKey, portKeyText } from './portKeys.ts'

export type ListensOn = 'all' | 'loopback' | 'nothing'

// Who can reach a port right now: devices on the network (and this machine), only this
// machine, only the container itself, or nobody because the port is taken on this machine.
// opening and closing are the moments between a change and the forwarder applying it.
export type PortReach =
  | 'network'
  | 'opening'
  | 'closing'
  | 'machine'
  | 'container'
  | 'busy'
  | 'idle'

export interface PortRow {
  protocol: PortProtocol
  first: number
  last: number
  keys: PortKey[]
  listensOn: ListensOn
  reach: PortReach
  closedToNetwork: boolean
  // False when the container shares this machine's network: its ports are this machine's own,
  // so ampul cannot open or close them.
  canChange: boolean
}

function listensOnFor(addresses: string[]): ListensOn {
  if (addresses.length === 0) return 'nothing'
  return addresses.some((address) => !isLoopbackAddress(address)) ? 'all' : 'loopback'
}

function reachFor(
  key: PortKey,
  listensOn: ListensOn,
  closed: boolean,
  report: PortsReport,
  lan: LanSettings,
): PortReach {
  const text = portKeyText(key)
  const openOnNetwork = report.lan.open.includes(text)
  if (listensOn === 'nothing') return 'idle'
  if (report.lan.shared) return listensOn === 'all' ? 'network' : 'machine'
  if (lan.enabled && listensOn === 'all' && !closed) {
    if (openOnNetwork) return 'network'
    return report.lan.unavailable.includes(text) ? 'busy' : 'opening'
  }
  if (openOnNetwork) return 'closing'
  if (key.protocol === 'udp') return 'container'
  if (report.forwarded.includes(key.port)) return 'machine'
  return report.unavailable.includes(key.port) ? 'busy' : 'container'
}

function compareForDisplay(first: PortKey, second: PortKey): number {
  return first.protocol.localeCompare(second.protocol) || first.port - second.port
}

function continuesRow(row: PortRow | undefined, next: PortRow): row is PortRow {
  return (
    row !== undefined &&
    row.protocol === next.protocol &&
    row.last + 1 === next.first &&
    row.listensOn === next.listensOn &&
    row.reach === next.reach &&
    row.closedToNetwork === next.closedToNetwork &&
    row.canChange === next.canChange
  )
}

export function portRows(report: PortsReport | undefined, lan: LanSettings): PortRow[] {
  const addressesByKey = new Map<string, { key: PortKey; addresses: string[] }>()
  for (const socket of report?.sockets ?? []) {
    const key: PortKey = { port: socket.port, protocol: socket.protocol }
    const entry = addressesByKey.get(portKeyText(key)) ?? { key, addresses: [] }
    entry.addresses.push(socket.address)
    addressesByKey.set(portKeyText(key), entry)
  }
  const shared = report?.lan.shared ?? false
  const closedPorts = shared ? [] : lan.closedPorts
  for (const text of closedPorts) {
    const key = parsePortKey(text)
    if (key && !addressesByKey.has(text)) addressesByKey.set(text, { key, addresses: [] })
  }
  const closed = new Set(closedPorts)
  // While the container runs, its forwarder says whether LAN access is in effect; the settings
  // can say otherwise for a moment, or until a rebuild on Linux.
  const effectiveLan = report ? { ...lan, enabled: report.lan.enabled } : lan
  const emptyReport: PortsReport = {
    forwarded: [],
    unavailable: [],
    sockets: [],
    lan: { enabled: false, shared: false, open: [], unavailable: [] },
  }

  const rows: PortRow[] = []
  const entries = [...addressesByKey.values()].toSorted((first, second) =>
    compareForDisplay(first.key, second.key),
  )
  for (const { key, addresses } of entries) {
    const listensOn = listensOnFor(addresses)
    const isClosed = closed.has(portKeyText(key))
    const row: PortRow = {
      protocol: key.protocol,
      first: key.port,
      last: key.port,
      keys: [key],
      listensOn,
      reach: reachFor(key, listensOn, isClosed, report ?? emptyReport, effectiveLan),
      closedToNetwork: isClosed,
      canChange: !shared && (listensOn === 'all' || isClosed),
    }
    const previous = rows.at(-1)
    if (continuesRow(previous, row)) {
      previous.last = row.last
      previous.keys.push(key)
    } else {
      rows.push(row)
    }
  }
  return rows
}

export function toggledClosedPorts(closedPorts: string[], row: PortRow): string[] {
  const texts = row.keys.map(portKeyText)
  if (row.closedToNetwork) return closedPorts.filter((text) => !texts.includes(text))
  return [...new Set([...closedPorts, ...texts])].toSorted((first, second) => {
    const firstKey = parsePortKey(first)
    const secondKey = parsePortKey(second)
    return firstKey && secondKey ? compareForDisplay(firstKey, secondKey) : 0
  })
}

export function rowPortsText(row: PortRow): string {
  return row.first === row.last ? String(row.first) : `${row.first}-${row.last}`
}
