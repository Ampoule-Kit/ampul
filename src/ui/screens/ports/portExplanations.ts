import type { PortsReport } from '../../../forwarding/forwarderFiles.ts'
import { type PortRow, rowPortsText } from '../../../lan/portRows.ts'
import type { LanSettings } from '../../../projects/ProjectSettings.ts'

function its(row: PortRow): string {
  return row.first === row.last ? 'it' : 'them'
}

export function portsPhrase(row: PortRow): string {
  return `${row.first === row.last ? 'port' : 'ports'} ${rowPortsText(row)}/${row.protocol}`
}

function toShareIt(row: PortRow, lan: LanSettings, lanAvailable: boolean): string {
  const listen = 'have your app listen on all addresses (0.0.0.0)'
  if (!lanAvailable) return ''
  return lan.enabled
    ? `To let devices on your network reach ${its(row)}, ${listen}.`
    : `To let devices on your network reach ${its(row)}, ${listen} and turn on LAN access with l.`
}

function sharedNetworkExplanation(row: PortRow, address: string): string {
  const ports = portsPhrase(row)
  if (row.reach === 'network') {
    return `Your app shares this machine’s network, so devices on your network reach ${ports} at ${address}, and this machine at localhost. Your app sees the IP address of each device that connects. To keep ${its(row)} to this machine, have your app listen on localhost (127.0.0.1), or block ${its(row)} in this machine’s firewall.`
  }
  return `Your app listens on ${ports} at localhost (127.0.0.1) only, so only this machine reaches ${its(row)}. To let devices on your network reach ${its(row)}, have your app listen on all addresses (0.0.0.0).`
}

export function rowExplanation(
  row: PortRow,
  lan: LanSettings,
  address: string,
  report: PortsReport | undefined,
  lanAvailable: boolean,
): string {
  if (report?.lan.shared) return sharedNetworkExplanation(row, address)
  const ports = portsPhrase(row)
  switch (row.reach) {
    case 'network':
      return `Devices on your network reach ${ports} at ${address}, and this machine at localhost. Your app sees the IP address of each device that connects. Space closes ${its(row)} to your network.`
    case 'opening':
      return `ampul is opening ${ports} to your network.`
    case 'closing':
      return `ampul is closing ${ports} to your network.`
    case 'busy':
      return `Another program on this machine uses ${ports}, so ampul cannot forward ${its(row)}. Stop that program, and ampul tries again within seconds.`
    case 'idle':
      return `You closed ${ports} to your network, and nothing listens on ${its(row)} right now. Space removes the rule, so ${its(row)} open as soon as an app listens.`
    case 'machine':
    case 'container':
      break
  }
  const reachedBy =
    row.reach === 'machine' ? 'only this machine reaches' : 'only the container reaches'
  if (row.closedToNetwork) {
    return `You closed ${ports} to your network, so ${reachedBy} ${its(row)}. Space opens ${its(row)} to your network again.`
  }
  if (row.listensOn === 'loopback') {
    return `Your app listens on ${ports} at localhost (127.0.0.1) only, so ${reachedBy} ${its(row)}. ${toShareIt(row, lan, lanAvailable)}`.trim()
  }
  if (row.reach === 'container' && row.protocol === 'tcp') {
    return `Ports below 1024 and those in ignoredPorts stay inside the container. ${lan.enabled || !lanAvailable ? '' : 'Turn on LAN access with l to let devices on your network reach them.'}`.trim()
  }
  if (row.protocol === 'udp') {
    return lanAvailable
      ? `UDP ports are only shared with your network. Turn on LAN access with l to let devices on your network reach ${ports}.`
      : `UDP ports are only shared with your network, which needs LAN access, so only the container reaches ${ports}.`
  }
  return lanAvailable
    ? `This machine reaches ${ports} at localhost. Turn on LAN access with l to let devices on your network reach ${its(row)} too.`
    : `This machine reaches ${ports} at localhost.`
}
