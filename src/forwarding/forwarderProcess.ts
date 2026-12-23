import fs from 'node:fs'
import { PassThrough } from 'node:stream'
import { containerName } from '../containers/naming.ts'
import type { ContainerEngine } from '../engine/ContainerEngine.ts'
import { engineFor } from '../engine/engineFactory.ts'
import { runtimeNames } from '../engine/runtimeNames.ts'
import { errorMessage } from '../problems/errorMessage.ts'
import { resourcePath } from '../resources/resourceDirectory.ts'
import { ampulSettings } from '../settings/settingsStore.ts'
import { stopRunningProcesses } from '../system/processes.ts'
import { LogFile } from '../tasks/LogFile.ts'
import { ForwardingSession } from './ForwardingSession.ts'
import { claimLock, releaseLock, writeReport } from './forwarderFiles.ts'
import { type ListeningSocket, parseListenerReport } from './listeningSockets.ts'
import type { TunnelEndpoint } from './PortForwarder.ts'
import { sharedNetworkReport } from './sharedNetwork.ts'
import { tokenFromEnvironment, tunnelContainerPort } from './tunnel.ts'

export const forwarderCommandName = '__forward-ports'

const retryIntervalMilliseconds = 5000
const settingsCheckMilliseconds = 1000
const exitGraceMilliseconds = 1000
const usageExitCode = 2
const failureExitCode = 1

export function containerIdOf(
  engine: ContainerEngine,
  projectName: string,
): Promise<string | undefined> {
  return engine.containerId(containerName(projectName))
}

async function tunnelEndpoint(engine: ContainerEngine, container: string): Promise<TunnelEndpoint> {
  const address = await engine.tunnelAddress(container)
  const token = tokenFromEnvironment(await engine.containerEnvironment(container))
  if (!token) throw new Error('The container has no tunnel token. Rebuild the project.')
  return { ...address, token }
}

function ignoredPorts(): number[] {
  try {
    return ampulSettings().ignoredPorts
  } catch {
    return []
  }
}

// The watcher script comes with this ampul rather than from the image, so containers built by
// an earlier version report UDP ports too.
function listenerWatchScript(): string {
  return fs.readFileSync(resourcePath('container', 'port-listeners.sh'), 'utf8')
}

function engineFromArguments(runtime: string, executable: string): ContainerEngine | undefined {
  const name = runtimeNames.find((candidate) => candidate === runtime)
  if (!name || !executable) return undefined
  return engineFor({ name, executable, reason: 'Chosen by the ampul command.' })
}

// Runs the watcher script in the container until the container stops or this process is
// told to stop, passing on each report of listening sockets.
async function watchSockets(
  engine: ContainerEngine,
  container: string,
  execOptions: string[],
  onSockets: (sockets: ListeningSocket[]) => void,
  log: (message: string) => void,
): Promise<void> {
  const watcherInput = new PassThrough()
  const stop = () => {
    watcherInput.end()
    stopRunningProcesses()
  }
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
  process.on('SIGHUP', () => {})

  const exitCode = await engine.stream(
    ['exec', '--interactive', ...execOptions, container, 'bash', '-c', listenerWatchScript()],
    {
      input: watcherInput,
      onLine: (line) => {
        const sockets = parseListenerReport(line)
        if (sockets) onSockets(sockets)
        else if (line.trim()) log(`Watcher: ${line}`)
      },
    },
  )
  log(`The container stopped reporting its ports (exit code ${exitCode})`)
}

// A container on this machine's network needs nothing forwarded: its ports are this machine's
// ports. ampul only reports them, keeping to the sockets the container's own processes hold,
// which takes a privileged exec to read their file descriptors.
async function reportSharedNetwork(
  engine: ContainerEngine,
  projectName: string,
  log: (message: string) => void,
): Promise<void> {
  log('The container shares this machine’s network')
  writeReport(projectName, sharedNetworkReport([]))
  await watchSockets(
    engine,
    containerName(projectName),
    ['--privileged', '--user', 'root', '--env', 'AMPUL_OWN_SOCKETS_ONLY=1'],
    (sockets) => writeReport(projectName, sharedNetworkReport(sockets)),
    log,
  )
}

async function forward(
  engine: ContainerEngine,
  projectName: string,
  log: (message: string) => void,
): Promise<void> {
  const container = containerName(projectName)
  if (await engine.sharesHostNetwork(container)) {
    await reportSharedNetwork(engine, projectName, log)
    return
  }
  const tunnel = await tunnelEndpoint(engine, container)
  log(`Tunnel on ${tunnel.host}:${tunnel.port}`)
  const session = new ForwardingSession({
    engine,
    projectName,
    tunnel,
    excludedPorts: new Set([tunnelContainerPort, ...ignoredPorts()]),
    log,
  })
  await session.start()
  const retry = setInterval(() => void session.retryUnavailable(), retryIntervalMilliseconds)
  const settingsCheck = setInterval(() => void session.refreshSettings(), settingsCheckMilliseconds)
  const onSockets = (sockets: ListeningSocket[]) => void session.socketsChanged(sockets)
  try {
    await watchSockets(engine, container, [], onSockets, log)
  } finally {
    clearInterval(retry)
    clearInterval(settingsCheck)
    await session.close()
  }
}

export async function runPortForwarder(args: string[]): Promise<number> {
  const [projectName = '', runtime = '', executable = ''] = args
  const engine = engineFromArguments(runtime, executable)
  if (!projectName || !engine) return usageExitCode

  const containerId = await containerIdOf(engine, projectName)
  if (!containerId) return failureExitCode
  if (!claimLock(projectName, containerId)) return 0

  const logFile = new LogFile(projectName, 'ports')
  const log = (message: string) => logFile.write(`${new Date().toISOString()} ${message}\n`)
  try {
    await forward(engine, projectName, log)
    return 0
  } catch (error) {
    log(errorMessage(error))
    return failureExitCode
  } finally {
    releaseLock(projectName)
    setTimeout(() => process.exit(), exitGraceMilliseconds).unref()
  }
}
