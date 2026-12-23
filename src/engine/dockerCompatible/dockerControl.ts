import { isLinux, isMacOS } from '../../system/platform.ts'
import type { ContainerEngine } from '../ContainerEngine.ts'
import { type RuntimeControl, reachableStatus, step, stepWithPassword } from '../RuntimeControl.ts'
import { detectDockerProvider } from './dockerProvider.ts'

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

export async function dockerControl(engine: ContainerEngine): Promise<RuntimeControl> {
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
