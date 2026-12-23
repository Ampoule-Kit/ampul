import { containerRunArguments } from '../../containers/containerRunArguments.ts'
import { cacheLabel, sharedCacheVolume } from '../../containers/naming.ts'
import { parsePublishedPort, tunnelContainerPort } from '../../forwarding/tunnel.ts'
import type { ProjectSettings } from '../../projects/ProjectSettings.ts'
import { listedValues } from '../../text/lines.ts'
import {
  ContainerEngine,
  type ContainerRunContext,
  type LabelledContainer,
  type Reachability,
  type ResourceKind,
  reachabilityTimeoutMilliseconds,
  type TunnelAddress,
  type VolumeSpecification,
} from '../ContainerEngine.ts'
import type { EngineFault } from '../engineDiagnosis.ts'

const listCommands: Record<ResourceKind, string[]> = {
  containers: ['ps', '--all'],
  images: ['images'],
  volumes: ['volume', 'ls'],
}

// What Podman and Docker have in common: they take the same commands for nearly everything.
export abstract class DockerCompatibleEngine extends ContainerEngine {
  readonly managesLanNetwork = true
  readonly sizesEachContainer = false

  // A field of `info` that only prints when the engine answers.
  protected abstract readonly reachabilityField: string

  async reachability(): Promise<Reachability> {
    const { exitCode, stderr } = await this.capture(['info', '--format', this.reachabilityField], {
      timeoutMilliseconds: reachabilityTimeoutMilliseconds,
    })
    return { reachable: exitCode === 0, errorOutput: stderr.trim() }
  }

  async diagnose(): Promise<EngineFault | undefined> {
    const { reachable, errorOutput } = await this.reachability()
    return reachable ? undefined : this.diagnoseUnreachable(errorOutput)
  }

  protected abstract diagnoseUnreachable(errorOutput: string): Promise<EngineFault> | EngineFault

  async containerStatus(container: string): Promise<string | undefined> {
    const { exitCode, stdout } = await this.capture([
      'container',
      'inspect',
      '--format',
      '{{.State.Status}}',
      container,
    ])
    return exitCode === 0 ? stdout : undefined
  }

  async labelledContainers(label: string): Promise<LabelledContainer[]> {
    const { stdout } = await this.capture([
      'ps',
      '--all',
      '--filter',
      `label=${label}`,
      '--format',
      '{{.Names}}\t{{.State}}',
    ])
    return stdout
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [name = '', status = ''] = line.split('\t')
        return { name: name.trim(), status }
      })
  }

  async runningContainers(): Promise<string[]> {
    const { exitCode, stdout } = await this.capture(['ps', '--format', '{{.Names}}'])
    return exitCode === 0 ? listedValues(stdout) : []
  }

  async containerId(container: string): Promise<string | undefined> {
    const { exitCode, stdout } = await this.capture([
      'container',
      'inspect',
      '--format',
      '{{.Id}}',
      container,
    ])
    return exitCode === 0 ? stdout.trim() || undefined : undefined
  }

  async containerEnvironment(container: string): Promise<string> {
    const { stdout } = await this.capture([
      'container',
      'inspect',
      '--format',
      '{{range .Config.Env}}{{println .}}{{end}}',
      container,
    ])
    return stdout
  }

  async sharesHostNetwork(container: string): Promise<boolean> {
    const { stdout } = await this.capture([
      'container',
      'inspect',
      '--format',
      '{{.HostConfig.NetworkMode}}',
      container,
    ])
    return stdout.trim() === 'host'
  }

  // The container publishes its tunnel port on a free port of this machine's loopback address.
  async tunnelAddress(container: string): Promise<TunnelAddress> {
    const published = await this.capture(['port', container, `${tunnelContainerPort}/tcp`])
    const port = parsePublishedPort(published.stdout)
    if (port === undefined) {
      throw new Error(`The container publishes no tunnel port: ${published.stderr.trim()}`)
    }
    return { host: '127.0.0.1', port }
  }

  runArguments(project: ProjectSettings, context: ContainerRunContext): string[] {
    return containerRunArguments(project, context)
  }

  cacheVolume(_projectName: string): VolumeSpecification {
    return { name: sharedCacheVolume, label: `${cacheLabel}=true` }
  }

  async identifiersWithLabel(kind: ResourceKind, label: string): Promise<string[]> {
    const { stdout } = await this.capture([
      ...listCommands[kind],
      '--quiet',
      '--filter',
      `label=${label}`,
    ])
    return [...new Set(listedValues(stdout))]
  }

  removeImages(identifiers: string[]): Promise<string[]> {
    return this.remove(['rmi', '--force'], identifiers)
  }

  removeVolumes(names: string[]): Promise<string[]> {
    return this.remove(['volume', 'rm', '--force'], names)
  }
}
