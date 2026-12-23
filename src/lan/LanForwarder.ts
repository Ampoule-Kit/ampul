import { type GvproxyClient, type GvproxyOutcome, networkForward } from './gvproxy.ts'
import { comparePortKeys, type PortKey, portKeyText } from './portKeys.ts'

export interface LanReport {
  open: string[]
  unavailable: string[]
}

interface LanForwarderOptions {
  gvproxy: GvproxyClient
  log: (message: string) => void
}

interface OpenPort {
  key: PortKey
  remoteAddress: string
}

// gvproxy's answer when nothing is open on the port.
const notOpenPattern = /proxy not found/i

function sortedTexts(keys: Iterable<PortKey>): string[] {
  return [...keys].toSorted(comparePortKeys).map(portKeyText)
}

// Opens ports to the network through gvproxy and closes them again. A port opens on every
// address of this machine and leads to the same port at the container's address on the LAN
// network, so devices on the network reach the app with their own address intact.
export class LanForwarder {
  private readonly openPorts = new Map<string, OpenPort>()
  // Ports gvproxy did not close. They stay in openPorts, and closing them is tried again.
  private stuckOpen = new Set<string>()
  private readonly unavailable = new Map<string, PortKey>()
  private readonly options: LanForwarderOptions

  constructor(options: LanForwarderOptions) {
    this.options = options
  }

  get needsRetry(): boolean {
    return this.unavailable.size > 0 || this.stuckOpen.size > 0
  }

  async closeUnwanted(wanted: PortKey[], remoteAddress: string | undefined): Promise<void> {
    const wantedTexts = new Set(wanted.map(portKeyText))
    for (const text of this.unavailable.keys()) {
      if (!wantedTexts.has(text) || remoteAddress === undefined) this.unavailable.delete(text)
    }
    const stale = [...this.openPorts.entries()].filter(
      ([text, open]) => !wantedTexts.has(text) || open.remoteAddress !== remoteAddress,
    )
    this.stuckOpen = this.stuckOpen.intersection(new Set(stale.map(([text]) => text)))
    if (stale.length === 0) return
    const outcomes = await this.options.gvproxy.unexpose(
      stale.map(([, open]) => networkForward(open.key, open.remoteAddress)),
    )
    stale.forEach(([text], index) => this.recordClose(text, outcomes[index]))
  }

  private recordClose(text: string, outcome: GvproxyOutcome | undefined): void {
    if (outcome && (outcome.succeeded || notOpenPattern.test(outcome.message))) {
      this.openPorts.delete(text)
      this.stuckOpen.delete(text)
      this.options.log(`Closed ${text} to the network`)
      return
    }
    if (!this.stuckOpen.has(text)) {
      this.options.log(`Could not close ${text} to the network: ${outcome?.message ?? ''}`)
    }
    this.stuckOpen.add(text)
  }

  async openWanted(wanted: PortKey[], remoteAddress: string | undefined): Promise<void> {
    if (remoteAddress === undefined) return
    const missing = wanted.filter((key) => !this.openPorts.has(portKeyText(key)))
    if (missing.length === 0) return
    const outcomes = await this.options.gvproxy.expose(
      missing.map((key) => networkForward(key, remoteAddress)),
    )
    missing.forEach((key, index) => {
      const text = portKeyText(key)
      const outcome = outcomes[index]
      if (outcome?.succeeded) {
        this.openPorts.set(text, { key, remoteAddress })
        this.unavailable.delete(text)
        this.options.log(`Opened ${text} to the network, to ${remoteAddress}`)
      } else {
        if (!this.unavailable.has(text)) {
          this.options.log(`Cannot open ${text} to the network: ${outcome?.message ?? ''}`)
        }
        this.unavailable.set(text, key)
      }
    })
  }

  closeAll(): Promise<void> {
    return this.closeUnwanted([], undefined)
  }

  report(): LanReport {
    return {
      open: sortedTexts([...this.openPorts.values()].map((open) => open.key)),
      unavailable: sortedTexts(this.unavailable.values()),
    }
  }
}
