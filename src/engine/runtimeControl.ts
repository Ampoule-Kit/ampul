import { environmentVariable } from '../system/environment.ts'
import { findExecutable } from '../system/executables.ts'
import { isLinux, isMacOS } from '../system/platform.ts'
import { AppleContainerEngine } from './apple/AppleContainerEngine.ts'
import { startServiceCommand } from './apple/appleReadiness.ts'
import type { ContainerEngine } from './ContainerEngine.ts'
import {
  listPodmanMachines,
  type PodmanMachine,
  preferredMachine,
  recommendedMachineMemoryMebibytes,
  usesPodmanMachine,
} from './dockerCompatible/podmanMachine.ts'

// Stopping and starting the container runtime itself: Apple container's service, the Podman
// machine, or whatever runs the Docker engine. Stopping stops every container first.

export type RuntimeStatus = 'running' | 'starting' | 'stopped'

export interface RuntimeStep {
  // As it would be typed: the program, then its arguments.
  command: string[]
  // Asks for a password, so it runs in the terminal instead of behind a progress line.
  needsTerminal: boolean
}

export interface RuntimeControl {
  // What stops and starts, as in "Stopping the Podman machine".
  readonly name: string
  readonly explanation: string
  // False where nothing runs besides the containers, as with Podman on Linux, or where ampul
  // does not know how to stop it: stopping then only stops the containers.
  readonly stopsRuntime: boolean
  readonly stopSteps: RuntimeStep[]
  // Undefined when ampul cannot start it; startHint then says how.
  readonly startSteps: RuntimeStep[] | undefined
  readonly startHint: string | undefined
  status: () => Promise<RuntimeStatus>
}

function step(...command: string[]): RuntimeStep {
  return { command, needsTerminal: false }
}

function stepWithPassword(...command: string[]): RuntimeStep {
  return { command, needsTerminal: true }
}

export function stepText(steps: RuntimeStep[]): string {
  return steps.map((each) => each.command.join(' ')).join(' && ')
}

// Every command stopping runs, the containers first, as it would be typed.
export function stopCommandText(
  engine: ContainerEngine,
  control: RuntimeControl,
  running: string[],
): string {
  const stopContainers =
    running.length > 0
      ? [[engine.commandName, ...engine.stopContainersArguments(running)].join(' ')]
      : []
  return [
    ...stopContainers,
    ...(control.stopSteps.length > 0 ? [stepText(control.stopSteps)] : []),
  ].join(' && ')
}

// The program behind a step: the engine's own command is run as ampul found it.
export function stepExecutable(engine: ContainerEngine, program: string): string {
  if (program === engine.commandName) return engine.selection.executable
  return findExecutable(program) ?? program
}

async function reachableStatus(engine: ContainerEngine): Promise<RuntimeStatus> {
  return (await engine.reachability()).reachable ? 'running' : 'stopped'
}

function appleControl(engine: AppleContainerEngine): RuntimeControl {
  return {
    name: 'Apple container’s service',
    explanation:
      'Apple’s container runs each container in its own small virtual machine, managed by a service that runs in the background on your Mac.',
    stopsRuntime: true,
    stopSteps: [step('container', 'system', 'stop')],
    startSteps: [step(...startServiceCommand)],
    startHint: undefined,
    status: async () => ((await engine.systemStatus()).status.running ? 'running' : 'stopped'),
  }
}

export function machineStatus(machine: PodmanMachine | undefined): RuntimeStatus {
  if (machine?.isStarting) return 'starting'
  return machine?.isRunning ? 'running' : 'stopped'
}

async function podmanMachineControl(engine: ContainerEngine): Promise<RuntimeControl> {
  const machine = preferredMachine(await listPodmanMachines(engine))
  const explanation =
    'On this system Podman runs containers inside a Linux virtual machine, called the Podman machine. Stopping it gives its memory back.'
  if (!machine) {
    return {
      name: 'the Podman machine',
      explanation: `${explanation} None has been created yet.`,
      stopsRuntime: false,
      stopSteps: [],
      startSteps: [
        step(
          'podman',
          'machine',
          'init',
          '--memory',
          String(recommendedMachineMemoryMebibytes),
          '--now',
        ),
      ],
      startHint: undefined,
      status: async () => machineStatus(preferredMachine(await listPodmanMachines(engine))),
    }
  }
  return {
    name: `the Podman machine '${machine.name}'`,
    explanation,
    stopsRuntime: true,
    stopSteps: [step('podman', 'machine', 'stop', machine.name)],
    startSteps: [step('podman', 'machine', 'start', machine.name)],
    startHint: undefined,
    status: async () =>
      machineStatus(
        (await listPodmanMachines(engine)).find((candidate) => candidate.name === machine.name),
      ),
  }
}

function linuxPodmanControl(engine: ContainerEngine): RuntimeControl {
  return {
    name: 'Podman',
    explanation:
      'Podman runs containers without a service in the background, so there is nothing to stop besides the containers.',
    stopsRuntime: false,
    stopSteps: [],
    startSteps: undefined,
    startHint: 'Run podman info to see what is wrong.',
    status: () => reachableStatus(engine),
  }
}

export type DockerProvider =
  | { kind: 'desktop' }
  | { kind: 'colima'; profile: string | undefined }
  | { kind: 'orbstack' }
  | { kind: 'rancher' }
  | { kind: 'rootless' }
  | { kind: 'service' }
  | { kind: 'unknown'; context: string }

const colimaContextPrefix = 'colima-'
const colimaSocket = /\.colima\/([^/]+)\/docker\.sock/
const systemSockets = new Set(['', 'unix:///var/run/docker.sock', 'unix:///run/docker.sock'])

// Which product runs the Docker engine, from the name of the current Docker context and the
// address it connects to. Each product names its context, and keeps its socket, its own way.
export function dockerProvider(context: string, host: string, onLinux: boolean): DockerProvider {
  const colimaProfile = colimaSocket.exec(host)?.[1]
  if (context === 'colima' || context.startsWith(colimaContextPrefix) || colimaProfile) {
    const profile = context.startsWith(colimaContextPrefix)
      ? context.slice(colimaContextPrefix.length)
      : colimaProfile
    return { kind: 'colima', profile: profile === 'default' ? undefined : profile }
  }
  if (context === 'orbstack' || host.includes('/.orbstack/')) return { kind: 'orbstack' }
  if (context === 'rancher-desktop' || host.includes('/.rd/')) return { kind: 'rancher' }
  if (
    context.startsWith('desktop-') ||
    host.includes('/.docker/desktop/') ||
    host.includes('/.docker/run/') ||
    host.includes('dockerDesktop')
  ) {
    return { kind: 'desktop' }
  }
  if (onLinux) {
    if (context === 'rootless' || host.includes('/run/user/')) return { kind: 'rootless' }
    if (systemSockets.has(host)) return { kind: 'service' }
    return { kind: 'unknown', context }
  }
  // On macOS and Windows, the default socket and named pipe belong to Docker Desktop.
  if (systemSockets.has(host) || host.startsWith('npipe:')) return { kind: 'desktop' }
  return { kind: 'unknown', context }
}

async function detectDockerProvider(engine: ContainerEngine): Promise<DockerProvider> {
  const context =
    environmentVariable('DOCKER_CONTEXT') ??
    (await engine.capture(['context', 'show'])).stdout.trim()
  const host =
    environmentVariable('DOCKER_HOST') ??
    (context
      ? (
          await engine.capture([
            'context',
            'inspect',
            '--format',
            '{{.Endpoints.docker.Host}}',
            context,
          ])
        ).stdout.trim()
      : '')
  return dockerProvider(context, host, isLinux)
}

const virtualMachineExplanation = 'runs the Docker engine in a Linux virtual machine.'

type DesktopSteps = Pick<RuntimeControl, 'stopSteps' | 'startSteps' | 'stopsRuntime'>

async function dockerDesktopControl(engine: ContainerEngine): Promise<DesktopSteps> {
  // Docker Desktop 4.37 and later can be stopped and started from its command line.
  const { exitCode } = await engine.capture(['desktop', 'version'])
  if (exitCode === 0) {
    return {
      stopsRuntime: true,
      stopSteps: [step('docker', 'desktop', 'stop')],
      startSteps: [step('docker', 'desktop', 'start')],
    }
  }
  if (isMacOS) {
    return {
      stopsRuntime: true,
      stopSteps: [step('osascript', '-e', 'quit app "Docker"')],
      startSteps: [step('open', '-a', 'Docker')],
    }
  }
  if (isLinux) {
    return {
      stopsRuntime: true,
      stopSteps: [step('systemctl', '--user', 'stop', 'docker-desktop')],
      startSteps: [step('systemctl', '--user', 'start', 'docker-desktop')],
    }
  }
  return { stopSteps: [], startSteps: undefined, stopsRuntime: false }
}

async function dockerControl(engine: ContainerEngine): Promise<RuntimeControl> {
  const provider = await detectDockerProvider(engine)
  const status = () => reachableStatus(engine)
  const base = { stopsRuntime: true, startHint: undefined, status }
  switch (provider.kind) {
    case 'desktop':
      return {
        ...base,
        name: 'Docker Desktop',
        explanation: `Docker Desktop ${virtualMachineExplanation}`,
        startHint: 'Open Docker Desktop and wait until it says it is running.',
        ...(await dockerDesktopControl(engine)),
      }
    case 'colima': {
      const profile = provider.profile ? [provider.profile] : []
      return {
        ...base,
        name: provider.profile ? `Colima (${provider.profile})` : 'Colima',
        explanation: `Colima ${virtualMachineExplanation}`,
        stopSteps: [step('colima', 'stop', ...profile)],
        startSteps: [step('colima', 'start', ...profile)],
      }
    }
    case 'orbstack':
      return {
        ...base,
        name: 'OrbStack',
        explanation: `OrbStack ${virtualMachineExplanation}`,
        stopSteps: [step('orb', 'stop')],
        startSteps: [step('orb', 'start')],
      }
    case 'rancher':
      return {
        ...base,
        name: 'Rancher Desktop',
        explanation: `Rancher Desktop ${virtualMachineExplanation}`,
        stopSteps: [step('rdctl', 'shutdown')],
        startSteps: [step('rdctl', 'start')],
      }
    case 'rootless':
      return {
        ...base,
        name: 'the Docker service',
        explanation: 'The Docker engine runs as a service of your user (rootless Docker).',
        stopSteps: [step('systemctl', '--user', 'stop', 'docker')],
        startSteps: [step('systemctl', '--user', 'start', 'docker')],
      }
    case 'service':
      return {
        ...base,
        name: 'the Docker service',
        explanation:
          'The Docker engine runs as a system service, so stopping and starting it asks for your password.',
        // The socket starts the service again on the next docker command unless it stops too.
        stopSteps: [
          stepWithPassword('sudo', 'systemctl', 'stop', 'docker.socket', 'docker.service'),
        ],
        startSteps: [
          stepWithPassword('sudo', 'systemctl', 'start', 'docker.socket', 'docker.service'),
        ],
      }
    case 'unknown':
      return {
        ...base,
        name: 'the Docker engine',
        explanation: `ampul does not know what runs the Docker engine of the context '${provider.context}', so it can stop the containers but not the engine.`,
        stopsRuntime: false,
        stopSteps: [],
        startSteps: undefined,
        startHint: 'Start the Docker engine the way you installed it.',
      }
    default:
      return provider satisfies never
  }
}

export function runtimeControlFor(engine: ContainerEngine): Promise<RuntimeControl> {
  if (engine instanceof AppleContainerEngine) return Promise.resolve(appleControl(engine))
  if (usesPodmanMachine(engine)) return podmanMachineControl(engine)
  if (engine.runtime === 'podman') return Promise.resolve(linuxPodmanControl(engine))
  return dockerControl(engine)
}
