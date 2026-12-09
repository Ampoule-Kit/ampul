import type { ContainerRow, DetailLine, DiskUsageRow, ImageRow, VolumeRow } from './inventory.ts'

// The arguments of each command the container runtime screen runs, after the engine's command.
export interface ManagementCommands {
  startContainer: (id: string) => string[]
  stopContainer: (id: string) => string[]
  deleteContainer: (id: string) => string[]
  // Gives the disk space a running container freed back to the host; only Apple container can.
  reclaimDisk: ((id: string) => string[]) | undefined
  containerLogs: (id: string, boot: boolean) => string[]
  deleteImage: (reference: string) => string[]
  pruneDanglingImages: () => string[]
  pruneUnusedImages: () => string[]
  deleteVolume: (name: string) => string[]
  pruneVolumes: () => string[]
}

// What the container runtime screen shows and does with one engine. Every action is a command of
// the engine, which the screen shows as it is, so people can learn it and run it themselves.
export interface EngineManagement {
  // Where the containers run, as in "Every container on this Mac".
  readonly place: string
  // Each container has its own address, CPUs and memory limit (Apple container).
  readonly sizesEachContainer: boolean
  readonly hasBootLog: boolean
  readonly commands: ManagementCommands
  commandText: (args: readonly string[]) => string
  loadContainers: () => Promise<ContainerRow[]>
  loadImages: () => Promise<ImageRow[]>
  loadVolumes: () => Promise<VolumeRow[]>
  // Undefined when the runtime is not running.
  loadDiskUsage: () => Promise<DiskUsageRow[] | undefined>
  loadDetails: () => Promise<DetailLine[]>
  readLogs: (id: string, boot: boolean) => Promise<string[]>
}

export const logLineCount = 200

export function outputLines(stdout: string, stderr: string): string[] {
  return `${stdout}${stderr}`.split('\n').filter((line, index, lines) => {
    return line !== '' || index < lines.length - 1
  })
}
