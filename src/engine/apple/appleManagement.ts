import fs from 'node:fs'
import { cacheLabel, projectLabel } from '../../containers/naming.ts'
import { displayPath } from '../../system/platform.ts'
import {
  type EngineManagement,
  logLineCount,
  logLines,
  type ManagementCommands,
} from '../management/EngineManagement.ts'
import {
  type ContainerRow,
  type DetailLine,
  type DiskUsageRow,
  formatBytes,
  type ImageRow,
  sortContainerRows,
  type VolumeRow,
} from '../management/inventory.ts'
import type { AppleContainerEngine } from './AppleContainerEngine.ts'
import { type BuilderResources, builderStartArguments, builderState } from './appleBuilder.ts'
import {
  type AppleContainer,
  type AppleContainerStats,
  type AppleImage,
  type AppleVolume,
  parseContainers,
  parseDiskUsage,
  parseImages,
  parseStats,
  parseVolumes,
  shortImageReference,
} from './appleOutput.ts'
import {
  defaultKernelPath,
  hasDefaultKernel,
  installKernelCommand,
  startServiceCommand,
} from './appleReadiness.ts'

// What the container runtime screen shows and does with Apple's container.

export interface BuilderInfo {
  builder: AppleContainer | undefined
}

type CommandArguments = (id: string) => string[]

interface AppleCommands extends Omit<ManagementCommands, 'reclaimDisk'> {
  cleanContainer: CommandArguments
  startBuilder: (resources: BuilderResources) => string[]
  stopBuilder: () => string[]
  deleteBuilder: () => string[]
  startService: () => string[]
  stopService: () => string[]
}

export const engineCommands: AppleCommands = {
  startContainer: (id: string) => ['start', id],
  stopContainer: (id: string) => ['stop', id],
  deleteContainer: (id: string) => ['delete', '--force', id],
  cleanContainer: (id: string) => ['clean', id],
  containerLogs: (id: string, boot: boolean) => [
    'logs',
    ...(boot ? ['--boot'] : []),
    '-n',
    String(logLineCount),
    id,
  ],
  deleteImage: (reference: string) => ['image', 'delete', reference],
  pruneDanglingImages: () => ['image', 'prune'],
  pruneUnusedImages: () => ['image', 'prune', '--all'],
  deleteVolume: (name: string) => ['volume', 'delete', name],
  pruneVolumes: () => ['volume', 'prune'],
  startBuilder: (resources: BuilderResources) => builderStartArguments(resources),
  stopBuilder: () => ['builder', 'stop'],
  deleteBuilder: () => ['builder', 'delete', '--force'],
  startService: () => startServiceCommand.slice(1),
  stopService: () => ['system', 'stop'],
}

export function commandText(args: readonly string[]): string {
  return ['container', ...args].join(' ')
}

const percent = 100

function usageText(stats: AppleContainerStats | undefined): string | undefined {
  if (!stats) return undefined
  const cpu =
    stats.cpuFraction === undefined ? '' : ` · ${Math.round(stats.cpuFraction * percent)}% CPU`
  return `${formatBytes(stats.memoryUsageBytes)}${cpu}`
}

export function containerRows(
  containers: AppleContainer[],
  stats: AppleContainerStats[],
): ContainerRow[] {
  const statsById = new Map(stats.map((entry) => [entry.id, entry]))
  return sortContainerRows(
    containers.map((container) => ({
      id: container.id,
      state: container.state,
      isRunning: container.state === 'running',
      image: shortImageReference(container.image),
      address: container.address,
      cpus: container.cpus,
      memoryLimitBytes: container.memoryBytes,
      usage: usageText(statsById.get(container.id)),
      projectName: container.labels[projectLabel],
      isBuilder: container.isBuilder,
    })),
  )
}

export function imageRows(images: AppleImage[], containers: AppleContainer[]): ImageRow[] {
  return images
    .toSorted((first, second) => first.reference.localeCompare(second.reference))
    .map((image) => ({
      reference: shortImageReference(image.reference),
      name: image.name,
      tag: image.tag,
      sizeBytes: image.sizeBytes,
      usedBy: containers
        .filter((container) => container.image === image.reference)
        .map((container) => container.id),
    }))
}

function allocatedBytes(file: string): number | undefined {
  try {
    return fs.statSync(file).blocks * 512
  } catch {
    return undefined
  }
}

export function volumeRows(
  volumes: AppleVolume[],
  containers: AppleContainer[],
  sizeOf: (file: string) => number | undefined = allocatedBytes,
): VolumeRow[] {
  return volumes
    .toSorted((first, second) => first.name.localeCompare(second.name))
    .map((volume) => ({
      name: volume.name,
      // A volume is a disk image that only takes the space written to it.
      sizeBytes: volume.imagePath ? sizeOf(volume.imagePath) : undefined,
      usedBy: containers
        .filter((container) => container.mounts.some((mount) => mount.volumeName === volume.name))
        .map((container) => container.id),
      isAmpul: projectLabel in volume.labels || cacheLabel in volume.labels,
    }))
}

async function listOf<T>(
  engine: AppleContainerEngine,
  args: string[],
  parse: (text: string) => T[],
): Promise<T[]> {
  const { exitCode, stdout } = await engine.capture(args)
  return exitCode === 0 ? parse(stdout) : []
}

const listContainers = ['ls', '--all', '--format', 'json']

export async function loadBuilderInfo(engine: AppleContainerEngine): Promise<BuilderInfo> {
  return { builder: await builderState(engine) }
}

export class AppleManagement implements EngineManagement {
  readonly place = 'this Mac'
  readonly sizesEachContainer = true
  readonly hasBootLog = true
  readonly commands: ManagementCommands = {
    ...engineCommands,
    reclaimDisk: engineCommands.cleanContainer,
  }
  readonly commandText = commandText
  private readonly engine: AppleContainerEngine

  constructor(engine: AppleContainerEngine) {
    this.engine = engine
  }

  async loadContainers(): Promise<ContainerRow[]> {
    const [containers, stats] = await Promise.all([
      listOf(this.engine, listContainers, parseContainers),
      listOf(this.engine, ['stats', '--no-stream', '--format', 'json'], parseStats),
    ])
    return containerRows(containers, stats)
  }

  async loadImages(): Promise<ImageRow[]> {
    const [images, containers] = await Promise.all([
      listOf(this.engine, ['image', 'ls', '--format', 'json'], parseImages),
      listOf(this.engine, listContainers, parseContainers),
    ])
    return imageRows(images, containers)
  }

  async loadVolumes(): Promise<VolumeRow[]> {
    const [volumes, containers] = await Promise.all([
      listOf(this.engine, ['volume', 'ls', '--format', 'json'], parseVolumes),
      listOf(this.engine, listContainers, parseContainers),
    ])
    return volumeRows(volumes, containers)
  }

  async loadDiskUsage(): Promise<DiskUsageRow[] | undefined> {
    const { exitCode, stdout } = await this.engine.capture(['system', 'df', '--format', 'json'])
    const usage = exitCode === 0 ? parseDiskUsage(stdout) : undefined
    if (!usage) return undefined
    return (['images', 'containers', 'volumes'] as const).map((kind) => ({
      kind,
      count: String(usage[kind].total),
      size: formatBytes(usage[kind].sizeBytes),
      reclaimable: formatBytes(usage[kind].reclaimableBytes),
    }))
  }

  async loadDetails(): Promise<DetailLine[]> {
    const { status } = await this.engine.systemStatus()
    const versions = `Client ${status.clientVersion ?? '–'} · service ${status.serverVersion ?? '–'}${status.hostCpus === undefined ? '' : ` · ${status.hostCpus} CPUs`}`
    const kernel = hasDefaultKernel(status)
      ? { text: `Kernel: ${displayPath(defaultKernelPath(status))}`, isProblem: false }
      : {
          text: `Kernel: none installed. Install it with ${installKernelCommand.join(' ')}`,
          isProblem: true,
        }
    return [{ text: versions, isProblem: false }, kernel]
  }

  async readLogs(id: string, boot: boolean): Promise<string[]> {
    const { stdout, stderr } = await this.engine.capture(engineCommands.containerLogs(id, boot))
    return logLines(stdout, stderr)
  }
}
