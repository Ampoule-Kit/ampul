import { appleRunArguments } from '../../containers/appleRunArguments.ts'
import { moduleVolumeName, projectLabel } from '../../containers/naming.ts'
import { tunnelContainerPort } from '../../forwarding/tunnel.ts'
import type { ProjectSettings } from '../../projects/ProjectSettings.ts'
import { hostCapacity } from '../../projects/projectResources.ts'
import { stdinIsTerminal, turnOffOutputProcessingOnceRaw } from '../../system/terminalMode.ts'
import type { TaskContext } from '../../tasks/TaskRunner.ts'
import {
  ContainerEngine,
  type ContainerRunContext,
  type ImageBuildCommand,
  type ImageRemovalOptions,
  type LabelledContainer,
  type Reachability,
  type ResourceKind,
  reachabilityTimeoutMilliseconds,
  type TunnelAddress,
  type VolumeSpecification,
} from '../ContainerEngine.ts'
import type { EngineFault, HealthCheck } from '../engineDiagnosis.ts'
import type { EngineManagement } from '../management/EngineManagement.ts'
import type { RuntimeControl } from '../RuntimeControl.ts'
import { builderState, recommendedBuilderResources, stopBuilder } from './appleBuilder.ts'
import { appleControl } from './appleControl.ts'
import { appleHealthChecks } from './appleHealth.ts'
import { AppleManagement } from './appleManagement.ts'
import {
  type AppleContainer,
  type AppleImage,
  type AppleSystemStatus,
  matchesLabelFilter,
  parseContainers,
  parseImages,
  parseSystemStatus,
  parseVolumes,
  shortImageReference,
  unusedImageReferences,
} from './appleOutput.ts'
import { diagnoseAppleEngine } from './appleReadiness.ts'

// Apple's container, which runs each container in its own small virtual machine on macOS.
export class AppleContainerEngine extends ContainerEngine {
  readonly managesLanNetwork = false
  readonly sizesEachContainer = true
  private builderWasRunning = true

  // `container exec --tty` leaves output processing on in this terminal, which garbles the
  // screen of full-screen programs; see turnOffOutputProcessingOnceRaw.
  override async attach(args: string[]): Promise<number> {
    let running = true
    const attached = super.attach(args).finally(() => {
      running = false
    })
    if (args.includes('--tty') && stdinIsTerminal()) {
      await turnOffOutputProcessingOnceRaw(() => running)
    }
    return attached
  }

  async systemStatus(): Promise<{ status: AppleSystemStatus; errorOutput: string }> {
    const { stdout, stderr } = await this.capture(['system', 'status', '--format', 'json'], {
      timeoutMilliseconds: reachabilityTimeoutMilliseconds,
    })
    return { status: parseSystemStatus(stdout), errorOutput: stderr.trim() }
  }

  async reachability(): Promise<Reachability> {
    const { status, errorOutput } = await this.systemStatus()
    return { reachable: status.running, errorOutput: errorOutput || `status: ${status.status}` }
  }

  diagnose(): Promise<EngineFault | undefined> {
    return diagnoseAppleEngine(this)
  }

  healthChecks(): Promise<HealthCheck[]> {
    return appleHealthChecks(this)
  }

  runtimeControl(): Promise<RuntimeControl> {
    return Promise.resolve(appleControl(this))
  }

  management(): EngineManagement {
    return new AppleManagement(this)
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

  async runningContainers(): Promise<string[]> {
    return (await this.allContainers())
      .filter((container) => container.state === 'running')
      .map((container) => container.id)
  }

  stopContainersArguments(_names: string[]): string[] {
    return ['stop', '--all']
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

  // The builder keeps its build cache while it is stopped, but loses it when it is started at
  // another size, so every build asks for the same size.
  imageBuildCommand(buildArguments: string[]): ImageBuildCommand {
    const [command = 'build', ...rest] = buildArguments
    const resources = recommendedBuilderResources(hostCapacity())
    return {
      arguments: [
        command,
        '--progress',
        'plain',
        '--cpus',
        String(resources.cpus),
        '--memory',
        `${resources.memoryGigabytes}G`,
        ...rest,
      ],
    }
  }

  override async prepareImageBuild(context: TaskContext): Promise<void> {
    const builder = await builderState(this)
    this.builderWasRunning = builder?.state === 'running'
    if (!this.builderWasRunning) context.detail('Starting the image builder')
  }

  // The builder holds on to the memory a build used until it stops.
  override async finishImageBuild(): Promise<void> {
    if (!this.builderWasRunning) await stopBuilder(this)
  }

  async identifiersWithLabel(kind: ResourceKind, label: string): Promise<string[]> {
    if (kind === 'containers') {
      return (await this.labelledContainers(label)).map((container) => container.name)
    }
    if (kind === 'images') {
      return (await this.allImages())
        .filter((image) => matchesLabelFilter(image.labels, label))
        .map((image) => shortImageReference(image.reference))
    }
    const { stdout } = await this.capture(['volume', 'ls', '--format', 'json'])
    return parseVolumes(stdout)
      .filter((volume) => matchesLabelFilter(volume.labels, label))
      .map((volume) => volume.name)
  }

  private async allImages(): Promise<AppleImage[]> {
    const { exitCode, stdout } = await this.capture(['image', 'ls', '--format', 'json'])
    return exitCode === 0 ? parseImages(stdout) : []
  }

  async imageExists(reference: string): Promise<boolean> {
    return (await this.allImages()).some(
      (image) => shortImageReference(image.reference) === reference,
    )
  }

  async containerImage(container: string): Promise<string | undefined> {
    return (await this.inspect(container))?.image
  }

  async unusedImages(labels: string[], referencesToKeep: string[]): Promise<string[]> {
    const [images, containers] = await Promise.all([
      this.allImages(),
      this.capture(['ls', '--all', '--format', 'json']),
    ])
    // Without the list of containers, no image can be taken for an unused one.
    if (containers.exitCode !== 0) return []
    return unusedImageReferences(
      images,
      parseContainers(containers.stdout),
      labels,
      referencesToKeep,
    )
  }

  // Unlike Podman's, --force only passes over images that do not exist.
  removeImages(identifiers: string[], _options: ImageRemovalOptions): Promise<string[]> {
    return this.remove(['image', 'rm', '--force'], identifiers)
  }

  // One at a time, so a volume that is missing or in use does not keep the others.
  async removeVolumes(names: string[]): Promise<string[]> {
    const failures: string[] = []
    for (const name of names) failures.push(...(await this.remove(['volume', 'rm'], [name])))
    return failures
  }
}
