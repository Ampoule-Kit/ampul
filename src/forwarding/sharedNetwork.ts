import { portKeyText } from '../lan/portKeys.ts'
import type { PortsReport } from './forwarderFiles.ts'
import { type ListeningSocket, lanCandidates } from './listeningSockets.ts'

// What a container on this machine's network offers: ports its apps listen on at all addresses
// are open to the network as they are, and the others are this machine's localhost ports.
export function sharedNetworkReport(sockets: ListeningSocket[]): PortsReport {
  return {
    forwarded: [],
    unavailable: [],
    sockets,
    lan: {
      enabled: true,
      shared: true,
      open: lanCandidates(sockets, new Set()).map(portKeyText),
      unavailable: [],
    },
  }
}
