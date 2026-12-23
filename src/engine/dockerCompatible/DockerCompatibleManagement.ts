import { cacheLabel, projectLabel } from '../../containers/naming.ts'
import { listedValues } from '../../text/lines.ts'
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
  type ImageRow,
  sortContainerRows,
  type VolumeRow,
} from '../management/inventory.ts'
import type { DockerCompatibleEngine } from './DockerCompatibleEngine.ts'
import {
  type DockerContainer,
  type DockerDiskUsage,
  type DockerImage,
  type DockerStats,
  type DockerVolume,
  diskUsageFormat,
  parseDockerContainers,
  parseDockerDiskUsage,
  parseDockerImages,
  parseDockerStats,
  parseDockerVolumes,
  shortDockerReference,
  splitDockerTag,
  statsFormat,
} from './dockerOutput.ts'

const shortIdLength = 12

export function dockerCommands(runtime: 'podman' | 'docker'): ManagementCommands {
  return {
    startContainer: (id) => ['start', id],
    stopContainer: (id) => ['stop', id],
    deleteContainer: (id) => ['rm', '--force', id],
    reclaimDisk: undefined,
    containerLogs: (id) => ['logs', '--tail', String(logLineCount), id],
    deleteImage: (reference) => ['rmi', reference],
    pruneDanglingImages: () => ['image', 'prune', '--force'],
    pruneUnusedImages: () => ['image', 'prune', '--all', '--force'],
    deleteVolume: (name) => ['volume', 'rm', name],
    // Docker only prunes anonymous volumes unless asked for all; Podman prunes every unused one.
    pruneVolumes: () =>
      runtime === 'docker'
        ? ['volume', 'prune', '--all', '--force']
        : ['volume', 'prune', '--force'],
  }
}

function usageText(stats: DockerStats | undefined): string | undefined {
  if (!stats) return undefined
  return stats.cpu ? `${stats.memory} · ${stats.cpu} CPU` : stats.memory
}

export function dockerContainerRows(
  containers: DockerContainer[],
  stats: DockerStats[],
): ContainerRow[] {
  const statsByName = new Map(stats.map((entry) => [entry.name, entry]))
  return sortContainerRows(
    containers.map((container) => ({
      id: container.name,
      state: container.state,
      isRunning: container.state === 'running',
      image: shortDockerReference(container.image),
      address: undefined,
      cpus: undefined,
      memoryLimitBytes: undefined,
      usage: usageText(statsByName.get(container.name)),
      projectName: container.labels[projectLabel],
      isBuilder: false,
    })),
  )
}

// One row for each tag, as `docker images` lists them, and one for an image without any.
export function dockerImageRows(images: DockerImage[], containers: DockerContainer[]): ImageRow[] {
  return images
    .flatMap((image) => {
      const usedBy = containers
        .filter((container) => container.imageId === image.id)
        .map((container) => container.name)
      if (image.tags.length === 0) {
        const shortId = image.id.slice(0, shortIdLength)
        return [
          { reference: shortId, name: '<none>', tag: shortId, sizeBytes: image.sizeBytes, usedBy },
        ]
      }
      return image.tags.map((tag) => ({
        reference: shortDockerReference(tag),
        ...splitDockerTag(tag),
        sizeBytes: image.sizeBytes,
        usedBy,
      }))
    })
    .toSorted((first, second) => first.reference.localeCompare(second.reference))
}

export function dockerVolumeRows(
  volumes: DockerVolume[],
  containers: DockerContainer[],
): VolumeRow[] {
  return volumes
    .toSorted((first, second) => first.name.localeCompare(second.name))
    .map((volume) => ({
      name: volume.name,
      sizeBytes: undefined,
      usedBy: containers
        .filter((container) => container.volumeNames.includes(volume.name))
        .map((container) => container.name),
      isAmpul: projectLabel in volume.labels || cacheLabel in volume.labels,
    }))
}

export function dockerDiskUsageRows(usage: DockerDiskUsage[]): DiskUsageRow[] {
  return usage.map((entry) => ({
    kind: entry.kind.toLowerCase(),
    count: entry.active ? `${entry.active} in use` : '',
    size: entry.size,
    reclaimable: entry.reclaimable,
  }))
}

// Podman and Docker, which list everything with the same commands.
export abstract class DockerCompatibleManagement implements EngineManagement {
  readonly sizesEachContainer = false
  readonly hasBootLog = false
  readonly commands: ManagementCommands
  protected readonly engine: DockerCompatibleEngine

  constructor(engine: DockerCompatibleEngine, runtime: 'podman' | 'docker') {
    this.engine = engine
    this.commands = dockerCommands(runtime)
  }

  abstract readonly place: string

  // Details besides the versions, such as the virtual machine the engine runs in.
  protected extraDetails(): Promise<DetailLine[]> {
    return Promise.resolve([])
  }

  // Passed around on its own, so it keeps its engine.
  readonly commandText = (args: readonly string[]): string =>
    [this.engine.commandName, ...args].join(' ')

  // Lists the IDs, then inspects them all at once: `inspect` prints the same JSON in both.
  private async inspectAll(list: string[], inspect: string[]): Promise<string | undefined> {
    const listed = await this.engine.capture(list)
    if (listed.exitCode !== 0) throw new Error(listed.stderr.trim() || 'The runtime did not answer')
    const identifiers = [...new Set(listedValues(listed.stdout))]
    if (identifiers.length === 0) return undefined
    // One may be gone between the two commands; the others are still printed.
    return (await this.engine.capture([...inspect, ...identifiers])).stdout
  }

  private async containers(): Promise<DockerContainer[]> {
    const json = await this.inspectAll(
      ['ps', '--all', '--quiet', '--no-trunc'],
      ['container', 'inspect'],
    )
    return json === undefined ? [] : parseDockerContainers(json)
  }

  private async stats(running: string[]): Promise<DockerStats[]> {
    if (running.length === 0) return []
    const { exitCode, stdout } = await this.engine.capture([
      'stats',
      '--no-stream',
      '--format',
      statsFormat,
      ...running,
    ])
    return exitCode === 0 ? parseDockerStats(stdout) : []
  }

  async loadContainers(): Promise<ContainerRow[]> {
    const containers = await this.containers()
    const running = containers.filter((container) => container.state === 'running')
    const stats = await this.stats(running.map((container) => container.name))
    return dockerContainerRows(containers, stats)
  }

  async loadImages(): Promise<ImageRow[]> {
    const [json, containers] = await Promise.all([
      this.inspectAll(['images', '--quiet', '--no-trunc'], ['image', 'inspect']),
      this.containers(),
    ])
    return dockerImageRows(json === undefined ? [] : parseDockerImages(json), containers)
  }

  async loadVolumes(): Promise<VolumeRow[]> {
    const [json, containers] = await Promise.all([
      this.inspectAll(['volume', 'ls', '--quiet'], ['volume', 'inspect']),
      this.containers(),
    ])
    return dockerVolumeRows(json === undefined ? [] : parseDockerVolumes(json), containers)
  }

  async loadDiskUsage(): Promise<DiskUsageRow[] | undefined> {
    const { exitCode, stdout } = await this.engine.capture([
      'system',
      'df',
      '--format',
      diskUsageFormat,
    ])
    return exitCode === 0 ? dockerDiskUsageRows(parseDockerDiskUsage(stdout)) : undefined
  }

  async loadDetails(): Promise<DetailLine[]> {
    const [client, server, extraDetails] = await Promise.all([
      this.engine.clientVersion(),
      this.engine.capture(['version', '--format', '{{.Server.Version}}']),
      this.extraDetails(),
    ])
    const serverVersion = server.exitCode === 0 ? server.stdout.trim() : ''
    const versions = `Client ${client}${serverVersion ? ` · engine ${serverVersion}` : ''}`
    return [{ text: versions, isProblem: false }, ...extraDetails]
  }

  async readLogs(id: string): Promise<string[]> {
    const { stdout, stderr } = await this.engine.capture(this.commands.containerLogs(id, false))
    return logLines(stdout, stderr)
  }
}
