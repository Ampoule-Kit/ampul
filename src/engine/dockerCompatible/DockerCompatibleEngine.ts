import { containerRunArguments } from '../../containers/containerRunArguments.ts'
import { cacheLabel, sharedCacheVolume } from '../../containers/naming.ts'
import { parsePublishedPort, tunnelContainerPort } from '../../forwarding/tunnel.ts'
import type { ProjectSettings } from '../../projects/ProjectSettings.ts'
import {
  ContainerEngine,
  type ContainerRunContext,
  type ImageBuildCommand,
  type LabelledContainer,
  type ResourceKind,
  type TunnelAddress,
  type VolumeSpecification,
} from '../ContainerEngine.ts'

const reachabilityTimeoutMilliseconds = 20_000

const versionPattern = /version ([\w.+-]+)/i

const listCommands: Record<ResourceKind, string[]> = {
  containers: ['ps', '--all'],
  images: ['images'],
  volumes: ['volume', 'ls'],
}

// Podman and Docker, which take the same commands for everything ampul does.
export class DockerCompatibleEngine extends ContainerEngine {
  readonly managesLanNetwork = true
  readonly sizesEachContainer = false
  private rootlessPodman: boolean | undefined

  async clientVersion(): Promise<string> {
    const { stdout } = await this.capture(['--version'])
    return versionPattern.exec(stdout)?.[1] ?? 'unknown version'
  }

  async reachability(): Promise<{ reachable: boolean; errorOutput: string }> {
    const fieldThatNeedsTheEngine =
      this.runtime === 'podman' ? '{{.Host.Arch}}' : '{{.ServerVersion}}'
    const { exitCode, stderr } = await this.capture(['info', '--format', fieldThatNeedsTheEngine], {
      timeoutMilliseconds: reachabilityTimeoutMilliseconds,
    })
    return { reachable: exitCode === 0, errorOutput: stderr.trim() }
  }

  override async isRootlessPodman(): Promise<boolean> {
    if (this.runtime !== 'podman') return false
    if (this.rootlessPodman === undefined) {
      const { stdout } = await this.capture(['info', '--format', '{{.Host.Security.Rootless}}'])
      this.rootlessPodman = stdout.trim() === 'true'
    }
    return this.rootlessPodman
  }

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
    if (exitCode !== 0) return []
    return stdout
      .split('\n')
      .map((name) => name.trim())
      .filter(Boolean)
  }

  // Docker has no stop --all.
  stopContainersArguments(names: string[]): string[] {
    return this.runtime === 'podman' ? ['stop', '--all'] : ['stop', ...names]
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

  imageBuildCommand(buildArguments: string[]): ImageBuildCommand {
    const [command = 'build', ...rest] = buildArguments
    const isDocker = this.runtime === 'docker'
    return {
      arguments: [command, ...(isDocker ? ['--progress=plain'] : []), ...rest],
      environment: isDocker ? { DOCKER_BUILDKIT: '1' } : undefined,
    }
  }

  async identifiersWithLabel(kind: ResourceKind, label: string): Promise<string[]> {
    const { stdout } = await this.capture([
      ...listCommands[kind],
      '--quiet',
      '--filter',
      `label=${label}`,
    ])
    const identifiers = stdout
      .split('\n')
      .map((identifier) => identifier.trim())
      .filter(Boolean)
    return [...new Set(identifiers)]
  }

  async removeImages(identifiers: string[]): Promise<void> {
    if (identifiers.length > 0) await this.capture(['rmi', '--force', ...identifiers])
  }

  async removeVolumes(names: string[]): Promise<void> {
    if (names.length > 0) await this.capture(['volume', 'rm', '--force', ...names])
  }
}
