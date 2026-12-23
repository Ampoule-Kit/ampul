import net from 'node:net'
import { errorMessage } from '../problems/errorMessage.ts'
import { errorCode } from '../system/errorCodes.ts'
import { SerialQueue } from '../system/SerialQueue.ts'
import type { TargetAddress } from './listeningSockets.ts'
import { tunnelHeader } from './tunnel.ts'

export interface TunnelEndpoint {
  host: string
  port: number
  token: string
}

export interface ForwardingReport {
  forwarded: number[]
  unavailable: number[]
}

interface PortForwarderOptions {
  tunnel: TunnelEndpoint
  onChange: (report: ForwardingReport) => void
  log: (message: string) => void
}

interface Forward {
  target: TargetAddress
  servers: net.Server[]
}

const hostAddresses = { ipv4: '127.0.0.1', ipv6: '::1' }

function listen(port: number, host: string, onConnection: (socket: net.Socket) => void) {
  return new Promise<net.Server>((resolve, reject) => {
    const server = net.createServer({ allowHalfOpen: true, noDelay: true }, onConnection)
    server.once('error', reject)
    server.listen({ port, host, exclusive: true }, () => {
      server.off('error', reject)
      server.on('error', () => {})
      resolve(server)
    })
  })
}

function describeError(error: unknown): string {
  return errorCode(error) ?? String(error)
}

function ascendingKeys(map: ReadonlyMap<number, unknown>): number[] {
  return [...map.keys()].toSorted((first, second) => first - second)
}

export class PortForwarder {
  private readonly forwards = new Map<number, Forward>()
  private readonly unavailable = new Map<number, TargetAddress>()
  private readonly connections = new Set<net.Socket>()
  private wanted = new Map<number, TargetAddress>()
  private readonly queue: SerialQueue
  private lastReport = ''
  private readonly options: PortForwarderOptions
  private tunnel: TunnelEndpoint

  constructor(options: PortForwarderOptions) {
    this.options = options
    this.tunnel = options.tunnel
    this.queue = new SerialQueue((error) =>
      options.log(`Forwarding failed: ${errorMessage(error)}`),
    )
  }

  // New connections go through this tunnel from now on; open ones keep the one they started on.
  useTunnel(tunnel: TunnelEndpoint): void {
    this.tunnel = tunnel
  }

  update(wanted: Map<number, TargetAddress>): Promise<void> {
    this.wanted = wanted
    return this.queue.add(() => this.apply())
  }

  retryUnavailable(): Promise<void> {
    if (this.unavailable.size === 0) return this.queue.idle
    return this.queue.add(() => this.apply())
  }

  close(): Promise<void> {
    this.wanted = new Map()
    for (const socket of this.connections) socket.destroy()
    return this.queue.add(() => this.apply())
  }

  private async apply(): Promise<void> {
    for (const [port, forward] of this.forwards) {
      if (this.wanted.has(port)) continue
      this.forwards.delete(port)
      // Stops new connections. Open ones go on until either side ends them.
      for (const server of forward.servers) server.close()
      this.options.log(`Stopped forwarding ${port}`)
    }
    for (const port of this.unavailable.keys()) {
      if (!this.wanted.has(port)) this.unavailable.delete(port)
    }
    for (const [port, target] of this.wanted) {
      const existing = this.forwards.get(port)
      if (existing) existing.target = target
      else await this.open(port, target)
    }
    this.report()
  }

  private async open(port: number, target: TargetAddress): Promise<void> {
    const forward: Forward = { target, servers: [] }
    const onConnection = (socket: net.Socket) => this.connect(socket, port, forward)
    try {
      forward.servers.push(await listen(port, hostAddresses.ipv4, onConnection))
    } catch (error) {
      if (!this.unavailable.has(port)) {
        this.options.log(`Cannot forward ${port}: ${describeError(error)} on this machine`)
      }
      this.unavailable.set(port, target)
      return
    }
    try {
      forward.servers.push(await listen(port, hostAddresses.ipv6, onConnection))
    } catch (error) {
      this.options.log(`Forwarding ${port} over IPv4 only: ${describeError(error)} on ::1`)
    }
    this.unavailable.delete(port)
    this.forwards.set(port, forward)
    this.options.log(`Forwarding ${port} to ${target} in the container`)
  }

  private connect(client: net.Socket, port: number, forward: Forward): void {
    const { tunnel } = this
    const upstream = net.connect({
      host: tunnel.host,
      port: tunnel.port,
      allowHalfOpen: true,
      noDelay: true,
    })
    upstream.write(tunnelHeader(tunnel.token, port, forward.target))
    client.pipe(upstream)
    upstream.pipe(client)
    this.track(client, upstream)
    this.track(upstream, client)
  }

  // A side that ended normally leaves the other to finish sending what it still holds. One that
  // broke off takes the other with it.
  private track(socket: net.Socket, otherSide: net.Socket): void {
    this.connections.add(socket)
    socket
      .on('error', () => {
        otherSide.destroy()
      })
      .on('close', () => {
        this.connections.delete(socket)
        if (!socket.readableEnded || !socket.writableFinished) otherSide.destroy()
      })
  }

  private report(): void {
    const report = {
      forwarded: ascendingKeys(this.forwards),
      unavailable: ascendingKeys(this.unavailable),
    }
    const text = JSON.stringify(report)
    if (text === this.lastReport) return
    this.lastReport = text
    this.options.onChange(report)
  }
}
