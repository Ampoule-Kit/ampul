import { appleRunArguments } from '../../containers/appleRunArguments.ts'
import { outputLines } from '../../containers/containerErrors.ts'
import { moduleVolumeName, projectLabel } from '../../containers/naming.ts'
import { tunnelContainerPort } from '../../forwarding/tunnel.ts'
import { Problem } from '../../problems/Problem.ts'
import type { ProjectSettings } from '../../projects/ProjectSettings.ts'
import { hostCapacity } from '../../projects/projectResources.ts'
import type { TaskContext } from '../../tasks/TaskRunner.ts'
import {
  ContainerEngine,
  type ContainerRunContext,
  type ImageBuildCommand,
  type LabelledContainer,
  type ResourceKind,
  type TunnelAddress,
  type VolumeSpecification,
} from '../ContainerEngine.ts'
import {
  builderStartArguments,
  recommendedBuilderResources,
  startBuilder,
  stopBuilder,
} from './appleBuilder.ts'
import {
  type AppleContainer,
  type AppleSystemStatus,
  matchesLabelFilter,
  parseContainers,
  parseImages,
  parseSystemStatus,
  parseVolumes,
  shortImageReference,
} from './appleOutput.ts'

const reachabilityTimeoutMilliseconds = 20_000
const versionPattern = /version ([\w.+-]+)/i

// Apple's container, which runs each container in its own small virtual machine on macOS.
export class AppleContainerEngine extends ContainerEngine {
  readonly managesLanNetwork = false
  readonly sizesEachContainer = true
  private startedBuilder = false

  async clientVersion(): Promise<string> {
    const { stdout } = await this.capture(['--version'])
    return versionPattern.exec(stdout)?.[1] ?? 'unknown version'
  }

  async systemStatus(): Promise<{ status: AppleSystemStatus; errorOutput: string }> {
    const { stdout, stderr } = await this.capture(['system', 'status', '--format', 'json'], {
      timeoutMilliseconds: reachabilityTimeoutMilliseconds,
    })
    return { status: parseSystemStatus(stdout), errorOutput: stderr.trim() }
  }

  async reachability(): Promise<{ reachable: boolean; errorOutput: string }> {
    const { status, errorOutput } = await this.systemStatus()
    return { reachable: status.running, errorOutput: errorOutput || `status: ${status.status}` }
  }

  async inspect(container: string): Promise<AppleContainer | undefined> {
    const { exitCode, stdout } = await this.capture(['inspect', container])
    return exitCode === 0 ? parseContainers(stdout)[0] : undefined
  }

  async allContainers(): Promise<AppleContainer[]> {
    const { exitCode, stdout } = await this.capture(['ls', '--all', '--format', 'json'])
    return exitCode === 0 ? parseContainers(stdout) : []
  }

  async containerStatus(container: string): Promise<string | undefined> {
    return (await this.inspect(container))?.state
  }

  async labelledContainers(label: string): Promise<LabelledContainer[]> {
    return (await this.allContainers())
      .filter((container) => matchesLabelFilter(container.labels, label))
      .map((container) => ({ name: container.id, status: container.state }))
  }

  // A container keeps its name as its ID across restarts, so the start time tells one run from
  // the next. The port forwarder of an earlier run is then never taken for this one's.
  async containerId(container: string): Promise<string | undefined> {
    const found = await this.inspect(container)
    if (!found) return undefined
    return found.startedAt ? `${found.id}@${found.startedAt}` : found.id
  }

  async containerEnvironment(container: string): Promise<string> {
    const found = await this.inspect(container)
    return found ? found.environment.join('\n') + '\n' : ''
  }

  sharesHostNetwork(_container: string): Promise<boolean> {
    return Promise.resolve(false)
  }

  async tunnelAddress(container: string): Promise<TunnelAddress> {
    const found = await this.inspect(container)
    if (!found?.address) {
      throw new Error(`The container has no network address (state: ${found?.state ?? 'missing'})`)
    }
    return { host: found.address, port: tunnelContainerPort }
  }

  runArguments(project: ProjectSettings, context: ContainerRunContext): string[] {
    return appleRunArguments(project, context)
  }

  // A volume is a disk that only one running container can use at a time, so each project has
  // its own package cache instead of sharing one.
  cacheVolume(projectName: string): VolumeSpecification {
    return { name: moduleVolumeName(projectName, 'cache'), label: `${projectLabel}=${projectName}` }
  }

  imageBuildCommand(buildArguments: string[]): ImageBuildCommand {
    const [command = 'build', ...rest] = buildArguments
    return { arguments: [command, '--progress', 'plain', ...rest] }
  }

  override async prepareImageBuild(context: TaskContext): Promise<void> {
    const resources = recommendedBuilderResources(hostCapacity())
    const outcome = await startBuilder(this, resources, context)
    context.output(outcome.output)
    if (outcome.exitCode !== 0) {
      throw new Problem('The image builder did not start', {
        explanation:
          'Apple’s container builds images in a separate virtual machine, the builder, and it failed to start.',
        outputTail: outputLines(outcome.output),
        fixes: [
          {
            description: 'Remove the builder, so it is created afresh',
            command: 'container builder delete --force',
          },
          {
            description: 'Start it yourself to see the full error',
            command: `container ${builderStartArguments(resources).join(' ')}`,
          },
        ],
      })
    }
    this.startedBuilder = outcome.started
  }

  // The builder holds on to the memory a build used until it stops.
  override async finishImageBuild(): Promise<void> {
    if (this.startedBuilder) await stopBuilder(this)
    this.startedBuilder = false
  }

  async identifiersWithLabel(kind: ResourceKind, label: string): Promise<string[]> {
    if (kind === 'containers') {
      return (await this.labelledContainers(label)).map((container) => container.name)
    }
    if (kind === 'images') {
      const { stdout } = await this.capture(['image', 'ls', '--format', 'json'])
      return parseImages(stdout)
        .filter((image) => matchesLabelFilter(image.labels, label))
        .map((image) => shortImageReference(image.reference))
    }
    const { stdout } = await this.capture(['volume', 'ls', '--format', 'json'])
    return parseVolumes(stdout)
      .filter((volume) => matchesLabelFilter(volume.labels, label))
      .map((volume) => volume.name)
  }

  async removeImages(identifiers: string[]): Promise<void> {
    if (identifiers.length > 0) await this.capture(['image', 'rm', '--force', ...identifiers])
  }

  // One at a time, so a volume that is missing or in use does not keep the others.
  async removeVolumes(names: string[]): Promise<void> {
    for (const name of names) await this.capture(['volume', 'rm', name])
  }
}
