import fs from 'node:fs'
import net from 'node:net'
import { projectNameFromContainerName } from '../containers/naming.ts'
import type { ContainerEngine } from '../engine/ContainerEngine.ts'
import { type GvproxyClient, type GvproxyListener, gvproxyClient } from '../lan/gvproxy.ts'
import { LanForwarder } from '../lan/LanForwarder.ts'
import {
  connectToLan,
  containerLanAddress,
  disconnectFromLan,
  ensureLanNetwork,
  lanNetworkGateway,
  lanNetworkName,
} from '../lan/lanNetwork.ts'
import { type LanSupport, lanSupport } from '../lan/lanSupport.ts'
import { portKeyText } from '../lan/portKeys.ts'
import type { LanSettings } from '../projects/ProjectSettings.ts'
import { loadProject, projectSettingsFile } from '../projects/projectStore.ts'
import { writeReport } from './forwarderFiles.ts'
import { forwardablePorts, type ListeningSocket, lanCandidates } from './listeningSockets.ts'
import { type ForwardingReport, PortForwarder, type TunnelEndpoint } from './PortForwarder.ts'
import { tunnelContainerPort } from './tunnel.ts'

interface SessionOptions {
  engine: ContainerEngine
  projectName: string
  tunnel: TunnelEndpoint
  excludedPorts: ReadonlySet<number>
  log: (message: string) => void
}

interface LanConnection {
  address: string
  forwarder: LanForwarder
  gvproxy: GvproxyClient
  tunnelListener: GvproxyListener
}

const lanRetryMilliseconds = 10_000
const lowestLanContainerHost = 100
const highestLanContainerHost = 199

function hostOf(addressAndPort: string): string {
  return addressAndPort.slice(0, addressAndPort.lastIndexOf(':'))
}

function isLanContainerAddress(address: string, ownAddress: string): boolean {
  const parts = address.split('.')
  const lastPart = Number(parts.pop())
  return (
    parts.join('.') === ownAddress.split('.').slice(0, 3).join('.') &&
    lastPart >= lowestLanContainerHost &&
    lastPart <= highestLanContainerHost
  )
}

function freeLoopbackPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once('error', reject)
    server.listen({ port: 0, host: '127.0.0.1' }, () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close(() => resolve(port))
    })
  })
}

async function liveLanAddresses(engine: ContainerEngine): Promise<Set<string>> {
  const { stdout } = await engine.capture([
    'ps',
    '--filter',
    `network=${lanNetworkName}`,
    '--format',
    '{{.Names}}',
  ])
  const addresses = new Set<string>()
  for (const name of stdout.split('\n').map((line) => line.trim())) {
    const projectName = projectNameFromContainerName(name)
    const address = projectName ? await containerLanAddress(engine, projectName) : undefined
    if (address) addresses.add(address)
  }
  return addresses
}

// Keeps the ports of one running container reachable: on localhost through the tunnel, and,
// when the project has LAN access, on the network through gvproxy. It follows the project's
// settings file, so a change made in ampul applies to the running container within a second.
export class ForwardingSession {
  private readonly options: SessionOptions
  private readonly local: PortForwarder
  private sockets: ListeningSocket[] = []
  private localReport: ForwardingReport = { forwarded: [], unavailable: [] }
  private lanSettings: LanSettings = { enabled: false, closedPorts: [] }
  private settingsStamp = ''
  private support: LanSupport | undefined
  private lan: LanConnection | undefined
  private lanError: string | undefined
  private lastLanAttempt = 0
  private membershipChecked = false
  private pending: Promise<void> = Promise.resolve()

  constructor(options: SessionOptions) {
    this.options = options
    this.local = new PortForwarder({
      tunnel: options.tunnel,
      onChange: (report) => {
        this.localReport = report
        this.publish()
      },
      log: options.log,
    })
  }

  start(): Promise<void> {
    this.publish()
    return this.refreshSettings()
  }

  socketsChanged(sockets: ListeningSocket[]): Promise<void> {
    this.sockets = sockets
    return this.queue(() => this.apply())
  }

  async refreshSettings(): Promise<void> {
    if (this.readSettingsIfChanged() || this.lanNeedsAttention()) {
      await this.queue(async () => {
        await this.reconcileLanMembership()
        await this.apply()
      })
    }
  }

  retryUnavailable(): Promise<void> {
    void this.local.retryUnavailable()
    if (!this.lan?.forwarder.hasUnavailable) return this.pending
    return this.queue(() => this.apply())
  }

  close(): Promise<void> {
    return this.queue(async () => {
      if (this.lan) {
        await this.lan.forwarder.closeAll()
        await this.lan.gvproxy.unexpose([this.lan.tunnelListener])
      }
      await this.local.close()
    })
  }

  private queue(work: () => Promise<void>): Promise<void> {
    this.pending = this.pending.then(work, work)
    return this.pending
  }

  private readSettingsIfChanged(): boolean {
    const file = projectSettingsFile(this.options.projectName)
    let stamp: string
    try {
      const stats = fs.statSync(file)
      stamp = `${stats.mtimeMs}:${stats.size}`
    } catch {
      return false
    }
    if (stamp === this.settingsStamp) return false
    try {
      this.lanSettings = loadProject(this.options.projectName).lan
      this.settingsStamp = stamp
      return true
    } catch {
      return false
    }
  }

  private get usesGvproxy(): boolean {
    return this.support?.available === true && this.support.mode === 'gvproxy'
  }

  private lanNeedsAttention(): boolean {
    if (!this.membershipChecked) return true
    const wantsLan = this.lanSettings.enabled
    if (wantsLan === (this.lan !== undefined)) return false
    return !wantsLan || Date.now() - this.lastLanAttempt >= lanRetryMilliseconds
  }

  private async reconcileLanMembership(): Promise<void> {
    const { engine, projectName, log } = this.options
    const firstCheck = !this.membershipChecked
    this.membershipChecked = true
    this.support ??= await lanSupport(engine)
    // On Linux a container reaches the network by sharing this machine's network, which is set
    // when the container is created; this one does not, so it has no LAN access to manage.
    if (!this.lanSettings.enabled || !this.usesGvproxy) {
      this.lanError =
        this.lanSettings.enabled && !this.support.available ? this.support.reason : undefined
      if (this.lan) await this.leaveLan(this.lan)
      // LAN access may have been turned off while the container was stopped.
      else if (firstCheck && engine.managesLanNetwork) await disconnectFromLan(engine, projectName)
      return
    }
    if (this.lan) return
    this.lastLanAttempt = Date.now()
    try {
      await ensureLanNetwork(engine)
      await connectToLan(engine, projectName)
      const gateway = await lanNetworkGateway(engine)
      const address = await containerLanAddress(engine, projectName)
      if (!gateway || !address) throw new Error('The container has no address on the LAN network')
      const gvproxy = gvproxyClient(engine, projectName, lanNetworkName, gateway)
      await this.closeLeftoverForwards(gvproxy, address)
      const tunnelListener = await this.moveTunnelOntoLan(gvproxy, address)
      this.lan = { address, forwarder: new LanForwarder({ gvproxy, log }), gvproxy, tunnelListener }
      this.lanError = undefined
      log(`Joined the LAN network at ${address}`)
    } catch (error) {
      this.lanError = error instanceof Error ? error.message : String(error)
      log(`LAN access failed: ${this.lanError}`)
    }
  }

  // On the LAN network, replies to this machine leave the container through the LAN network, so
  // the tunnel port the container publishes stops answering. The tunnel then goes through
  // gvproxy to the container's LAN address instead, the same way replies come back.
  private async moveTunnelOntoLan(
    gvproxy: GvproxyClient,
    address: string,
  ): Promise<GvproxyListener> {
    const port = await freeLoopbackPort()
    const forward = {
      local: `127.0.0.1:${port}`,
      remote: `${address}:${tunnelContainerPort}`,
      protocol: 'tcp',
    }
    const [outcome] = await gvproxy.expose([forward])
    if (!outcome?.succeeded) {
      throw new Error(`The tunnel into the container could not move: ${outcome?.message ?? ''}`)
    }
    this.local.useTunnel({ ...this.options.tunnel, port })
    this.options.log(`Tunnel on 127.0.0.1:${port}, through the LAN network`)
    return forward
  }

  private async leaveLan(lan: LanConnection): Promise<void> {
    await lan.forwarder.closeAll()
    this.lan = undefined
    await disconnectFromLan(this.options.engine, this.options.projectName)
    this.local.useTunnel(this.options.tunnel)
    await lan.gvproxy.unexpose([lan.tunnelListener])
    this.options.log(`Left the LAN network; tunnel back on 127.0.0.1:${this.options.tunnel.port}`)
  }

  // Ports that an earlier run left open, for example when it was killed, point at this
  // container's address or at containers that are gone. They would keep the port taken on this
  // machine, so they are closed before anything else opens.
  private async closeLeftoverForwards(gvproxy: GvproxyClient, ownAddress: string): Promise<void> {
    const live = await liveLanAddresses(this.options.engine)
    const leftovers = (await gvproxy.forwards()).filter((forward) => {
      const remoteHost = hostOf(forward.remote)
      const isNetworkPort = forward.local.startsWith('0.0.0.0:')
      const isTunnel =
        forward.local.startsWith('127.0.0.1:') && forward.remote.endsWith(`:${tunnelContainerPort}`)
      return (
        (isNetworkPort || isTunnel) &&
        isLanContainerAddress(remoteHost, ownAddress) &&
        (remoteHost === ownAddress || !live.has(remoteHost))
      )
    })
    if (leftovers.length === 0) return
    await gvproxy.unexpose(leftovers)
    this.options.log(`Closed ${leftovers.length} port(s) left open by an earlier run`)
  }

  private async apply(): Promise<void> {
    const { excludedPorts } = this.options
    const closed = new Set(this.lanSettings.closedPorts)
    const wanted =
      this.lan && this.lanSettings.enabled
        ? lanCandidates(this.sockets, excludedPorts).filter((key) => !closed.has(portKeyText(key)))
        : []
    await this.lan?.forwarder.closeUnwanted(wanted, this.lan.address)
    const onNetwork = wanted.filter((key) => key.protocol === 'tcp').map((key) => key.port)
    await this.local.update(
      forwardablePorts(this.sockets, new Set([...excludedPorts, ...onNetwork])),
    )
    await this.lan?.forwarder.openWanted(wanted, this.lan.address)
    this.publish()
  }

  private publish(): void {
    const lanReport = this.lan?.forwarder.report() ?? { open: [], unavailable: [] }
    writeReport(this.options.projectName, {
      ...this.localReport,
      sockets: this.sockets.filter((socket) => socket.port !== tunnelContainerPort),
      lan: {
        enabled: this.lanSettings.enabled && this.usesGvproxy,
        shared: false,
        address: this.lan?.address,
        error: this.lanError,
        ...lanReport,
      },
    })
  }
}
