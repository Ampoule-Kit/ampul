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
import { listedValues } from '../text/lines.ts'
import { tunnelContainerPort } from './tunnel.ts'

interface LanConnectionOptions {
  engine: ContainerEngine
  projectName: string
  log: (message: string) => void
}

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
  const projectNames = listedValues(stdout)
    .map(projectNameFromContainerName)
    .filter((name) => name !== undefined)
  const addresses = await Promise.all(projectNames.map((name) => containerLanAddress(engine, name)))
  return new Set(addresses.filter((address) => address !== undefined))
}

// Ports that an earlier run left open, for example when it was killed, point at this
// container's address or at containers that are gone. They would keep the port taken on this
// machine, so they are closed before anything else opens.
async function closeLeftoverForwards(
  { engine, log }: LanConnectionOptions,
  gvproxy: GvproxyClient,
  ownAddress: string,
): Promise<void> {
  const [live, forwards] = await Promise.all([liveLanAddresses(engine), gvproxy.forwards()])
  const leftovers = forwards.filter((forward) => {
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
  log(`Closed ${leftovers.length} port(s) left open by an earlier run`)
}

// On the LAN network, replies to this machine leave the container through the LAN network, so
// the tunnel port the container publishes stops answering. The tunnel then goes through
// gvproxy to the container's LAN address instead, the same way replies come back.
async function openTunnel(
  gvproxy: GvproxyClient,
  address: string,
): Promise<{ port: number; listener: GvproxyListener }> {
  const port = await freeLoopbackPort()
  const listener = {
    local: `127.0.0.1:${port}`,
    remote: `${address}:${tunnelContainerPort}`,
    protocol: 'tcp',
  }
  const [outcome] = await gvproxy.expose([listener])
  if (!outcome?.succeeded) {
    throw new Error(`The tunnel into the container could not move: ${outcome?.message ?? ''}`)
  }
  return { port, listener }
}

// A container's place on the LAN network, and the ports it has open through gvproxy.
export class LanConnection {
  readonly address: string
  readonly tunnelPort: number
  readonly ports: LanForwarder
  private readonly gvproxy: GvproxyClient
  private readonly tunnelListener: GvproxyListener

  private constructor(
    address: string,
    gvproxy: GvproxyClient,
    tunnel: { port: number; listener: GvproxyListener },
    log: (message: string) => void,
  ) {
    this.address = address
    this.gvproxy = gvproxy
    this.tunnelPort = tunnel.port
    this.tunnelListener = tunnel.listener
    this.ports = new LanForwarder({ gvproxy, log })
  }

  static async join(options: LanConnectionOptions): Promise<LanConnection> {
    const { engine, projectName, log } = options
    await ensureLanNetwork(engine)
    await connectToLan(engine, projectName)
    try {
      const [gateway, address] = await Promise.all([
        lanNetworkGateway(engine),
        containerLanAddress(engine, projectName),
      ])
      if (!gateway || !address) throw new Error('The container has no address on the LAN network')
      const gvproxy = gvproxyClient(engine, projectName, lanNetworkName, gateway)
      await closeLeftoverForwards(options, gvproxy, address)
      return new LanConnection(address, gvproxy, await openTunnel(gvproxy, address), log)
    } catch (error) {
      // Left on the LAN network without its tunnel, the container would lose localhost too.
      await disconnectFromLan(engine, projectName)
      throw error
    }
  }

  async closeTunnel(): Promise<void> {
    await this.gvproxy.unexpose([this.tunnelListener])
  }
}
