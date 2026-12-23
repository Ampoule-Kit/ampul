import fs from 'node:fs'
import type { ContainerEngine } from '../engine/ContainerEngine.ts'
import { disconnectFromLan } from '../lan/lanNetwork.ts'
import { type LanSupport, lanSupport } from '../lan/lanSupport.ts'
import { portKeyText } from '../lan/portKeys.ts'
import { errorMessage } from '../problems/errorMessage.ts'
import type { LanSettings } from '../projects/ProjectSettings.ts'
import { loadProject, projectSettingsFile } from '../projects/projectStore.ts'
import { SerialQueue } from '../system/SerialQueue.ts'
import { writeReport } from './forwarderFiles.ts'
import { LanConnection } from './LanConnection.ts'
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

const lanRetryMilliseconds = 10_000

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
  private readonly queue: SerialQueue

  constructor(options: SessionOptions) {
    this.options = options
    this.queue = new SerialQueue((error) => options.log(`Update failed: ${errorMessage(error)}`))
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
    return this.queue.add(() => this.apply())
  }

  async refreshSettings(): Promise<void> {
    if (this.readSettingsIfChanged() || this.lanNeedsAttention()) {
      await this.queue.add(async () => {
        await this.reconcileLanMembership()
        await this.apply()
      })
    }
  }

  retryUnavailable(): Promise<void> {
    void this.local.retryUnavailable()
    if (!this.lan?.ports.needsRetry) return this.queue.idle
    return this.queue.add(() => this.apply())
  }

  close(): Promise<void> {
    return this.queue.add(async () => {
      if (this.lan) {
        await this.lan.ports.closeAll()
        await this.lan.closeTunnel()
      }
      await this.local.close()
    })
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
    const { engine, projectName, tunnel, log } = this.options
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
      this.lan = await LanConnection.join({ engine, projectName, log })
      this.local.useTunnel({ ...tunnel, port: this.lan.tunnelPort })
      this.lanError = undefined
      log(
        `Joined the LAN network at ${this.lan.address}, tunnel on 127.0.0.1:${this.lan.tunnelPort}`,
      )
    } catch (error) {
      this.lanError = errorMessage(error)
      log(`LAN access failed: ${this.lanError}`)
    }
  }

  private async leaveLan(lan: LanConnection): Promise<void> {
    const { engine, projectName, tunnel, log } = this.options
    await lan.ports.closeAll()
    this.lan = undefined
    await disconnectFromLan(engine, projectName)
    this.local.useTunnel(tunnel)
    await lan.closeTunnel()
    log(`Left the LAN network; tunnel back on 127.0.0.1:${tunnel.port}`)
  }

  private async apply(): Promise<void> {
    const { excludedPorts } = this.options
    const closed = new Set(this.lanSettings.closedPorts)
    const wanted =
      this.lan && this.lanSettings.enabled
        ? lanCandidates(this.sockets, excludedPorts).filter((key) => !closed.has(portKeyText(key)))
        : []
    await this.lan?.ports.closeUnwanted(wanted, this.lan.address)
    const onNetwork = wanted.filter((key) => key.protocol === 'tcp').map((key) => key.port)
    await this.local.update(
      forwardablePorts(this.sockets, new Set([...excludedPorts, ...onNetwork])),
    )
    await this.lan?.ports.openWanted(wanted, this.lan.address)
    this.publish()
  }

  private publish(): void {
    const lanReport = this.lan?.ports.report() ?? { open: [], unavailable: [] }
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
