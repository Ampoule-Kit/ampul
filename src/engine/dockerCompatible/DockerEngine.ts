import { environmentVariable } from '../../system/environment.ts'
import type { TaskContext } from '../../tasks/TaskRunner.ts'
import type { ImageBuildCommand } from '../ContainerEngine.ts'
import type { EngineFault, HealthCheck } from '../engineDiagnosis.ts'
import type { EngineManagement } from '../management/EngineManagement.ts'
import type { RuntimeControl } from '../RuntimeControl.ts'
import { buildLayerRecords } from './buildCacheRecords.ts'
import { DockerCompatibleEngine } from './DockerCompatibleEngine.ts'
import { DockerManagement } from './DockerManagement.ts'
import { dockerControl } from './dockerControl.ts'
import { diagnoseDocker } from './dockerReadiness.ts'

// The build steps of ampul's Containerfile, as BuildKit describes them: those that name one of
// ampul's scripts, and the other steps of its stage. A step that is left out keeps every layer
// below it, so together they have to match them all.
const ampulBuildStep = '/opt/ampul/|^[[]ampul '
const buildCacheKept = '24h'
const containerdSnapshotter = 'io.containerd.snapshotter'

export class DockerEngine extends DockerCompatibleEngine {
  protected readonly reachabilityField = '{{.ServerVersion}}'
  private containerdImageStore: Promise<boolean> | undefined
  private compressesImages = false

  protected diagnoseUnreachable(errorOutput: string): EngineFault {
    return diagnoseDocker(errorOutput)
  }

  healthChecks(): Promise<HealthCheck[]> {
    return Promise.resolve([])
  }

  runtimeControl(): Promise<RuntimeControl> {
    return dockerControl(this)
  }

  management(): EngineManagement {
    return new DockerManagement(this)
  }

  // Docker has no stop --all.
  stopContainersArguments(names: string[]): string[] {
    return ['stop', ...names]
  }

  // Docker's containerd image store unpacks the layers of an image apart from those of the build
  // cache, so every layer takes its space twice until the build cache goes. Projects then share
  // the layers of an image instead of those of the build cache. A builder of the user's own does
  // not see the images of the engine.
  override sharesLayersThroughImages(): Promise<boolean> {
    this.containerdImageStore ??= this.capture(['info', '--format', '{{json .DriverStatus}}']).then(
      ({ stdout }) =>
        stdout.includes(containerdSnapshotter) && !environmentVariable('BUILDX_BUILDER'),
    )
    return this.containerdImageStore
  }

  override async prepareImageBuild(_context: TaskContext): Promise<void> {
    this.compressesImages = await this.sharesLayersThroughImages()
  }

  // The containerd image store also keeps a compressed copy of each layer. Compressing it takes a
  // large part of a build, and zstd takes about a quarter of the time of gzip, the default.
  imageBuildCommand(buildArguments: string[]): ImageBuildCommand {
    const [command = 'build', ...rest] = buildArguments
    return {
      arguments: [
        command,
        '--progress=plain',
        ...(this.compressesImages ? ['--output', 'type=image,compression=zstd'] : []),
        ...rest,
      ],
      environment: { DOCKER_BUILDKIT: '1' },
    }
  }

  // Docker keeps the layers of builds in a build cache of its own, which grows by a whole image
  // each time the tools are updated. The download cache stays. The layers of recent builds stay
  // too, unless they are a second copy of those of the images.
  override async removeOldBuildCache(): Promise<void> {
    if (!(await this.sharesLayersThroughImages())) {
      await this.pruneBuildCache([`description~="${ampulBuildStep}"`, `until=${buildCacheKept}`])
      return
    }
    const { stdout } = await this.capture(['buildx', 'du', '--verbose'])
    const layers = buildLayerRecords(stdout, new RegExp(ampulBuildStep))
    // Without --all, Docker passes over the layers that are in an image too.
    if (layers.length > 0) await this.pruneBuildCache([`id~="^(${layers.join('|')})$"`], '--all')
  }

  private async pruneBuildCache(filters: string[], ...options: string[]): Promise<void> {
    await this.capture([
      'builder',
      'prune',
      '--force',
      ...options,
      ...['type=regular', ...filters].flatMap((filter) => ['--filter', filter]),
    ])
  }
}
