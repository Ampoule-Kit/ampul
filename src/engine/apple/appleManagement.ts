import fs from 'node:fs'
import { cacheLabel, projectLabel } from '../../containers/naming.ts'
import type { AppleContainerEngine } from './AppleContainerEngine.ts'
import { type BuilderResources, builderStartArguments, builderState } from './appleBuilder.ts'
import {
  type AppleContainer,
  type AppleContainerStats,
  type AppleDiskUsage,
  type AppleImage,
  type AppleSystemStatus,
  type AppleVolume,
  parseContainers,
  parseDiskUsage,
  parseImages,
  parseStats,
  parseVolumes,
  shortImageReference,
} from './appleOutput.ts'
import { defaultKernelPath, hasDefaultKernel, startServiceCommand } from './appleReadiness.ts'

// What the Apple container screen shows and does. Every action is a `container` command, which
// the screen shows as it is, so people can learn it and run it themselves.

export interface ContainerRow {
  container: AppleContainer
  stats: AppleContainerStats | undefined
  projectName: string | undefined
}

export interface ImageRow {
  image: AppleImage
  usedBy: string[]
}

export interface VolumeRow {
  volume: AppleVolume
  sizeBytes: number | undefined
  usedBy: string[]
  isAmpul: boolean
}

export interface ServiceInfo {
  status: AppleSystemStatus
  kernelPath: string
  hasKernel: boolean
  diskUsage: AppleDiskUsage | undefined
}

export interface BuilderInfo {
  builder: AppleContainer | undefined
}

export const logLineCount = 200

export const engineCommands = {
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

const bytesPerUnit = 1024
const sizeUnits = ['B', 'KB', 'MB', 'GB', 'TB']

export function formatBytes(bytes: number): string {
  let value = bytes
  let unit = 0
  while (value >= bytesPerUnit && unit < sizeUnits.length - 1) {
    value /= bytesPerUnit
    unit++
  }
  const rounded = value >= 10 || unit === 0 ? Math.round(value) : Math.round(value * 10) / 10
  return `${rounded} ${sizeUnits[unit]}`
}

export function containerRows(
  containers: AppleContainer[],
  stats: AppleContainerStats[],
): ContainerRow[] {
  return containers
    .map((container) => ({
      container,
      stats: stats.find((entry) => entry.id === container.id),
      projectName: container.labels[projectLabel],
    }))
    .toSorted(
      (first, second) =>
        Number(second.container.state === 'running') -
          Number(first.container.state === 'running') ||
        first.container.id.localeCompare(second.container.id),
    )
}

export function imageRows(images: AppleImage[], containers: AppleContainer[]): ImageRow[] {
  return images
    .map((image) => ({
      image,
      usedBy: containers
        .filter((container) => container.image === image.reference)
        .map((container) => container.id),
    }))
    .toSorted((first, second) => first.image.reference.localeCompare(second.image.reference))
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
    .map((volume) => ({
      volume,
      // A volume is a disk image that only takes the space written to it.
      sizeBytes: volume.imagePath ? sizeOf(volume.imagePath) : undefined,
      usedBy: containers
        .filter((container) => container.mounts.some((mount) => mount.volumeName === volume.name))
        .map((container) => container.id),
      isAmpul: projectLabel in volume.labels || cacheLabel in volume.labels,
    }))
    .toSorted((first, second) => first.volume.name.localeCompare(second.volume.name))
}

export function unusedImages(rows: ImageRow[]): ImageRow[] {
  return rows.filter((row) => row.usedBy.length === 0)
}

export function unusedVolumes(rows: VolumeRow[]): VolumeRow[] {
  return rows.filter((row) => row.usedBy.length === 0)
}

export function imageLabel(image: AppleImage): string {
  return shortImageReference(image.reference)
}

async function listOf<T>(
  engine: AppleContainerEngine,
  args: string[],
  parse: (text: string) => T[],
): Promise<T[]> {
  const { exitCode, stdout } = await engine.capture(args)
  return exitCode === 0 ? parse(stdout) : []
}

export async function loadContainerRows(engine: AppleContainerEngine): Promise<ContainerRow[]> {
  const [containers, stats] = await Promise.all([
    listOf(engine, ['ls', '--all', '--format', 'json'], parseContainers),
    listOf(engine, ['stats', '--no-stream', '--format', 'json'], parseStats),
  ])
  return containerRows(containers, stats)
}

export async function loadImageRows(engine: AppleContainerEngine): Promise<ImageRow[]> {
  const [images, containers] = await Promise.all([
    listOf(engine, ['image', 'ls', '--format', 'json'], parseImages),
    listOf(engine, ['ls', '--all', '--format', 'json'], parseContainers),
  ])
  return imageRows(images, containers)
}

export async function loadVolumeRows(engine: AppleContainerEngine): Promise<VolumeRow[]> {
  const [volumes, containers] = await Promise.all([
    listOf(engine, ['volume', 'ls', '--format', 'json'], parseVolumes),
    listOf(engine, ['ls', '--all', '--format', 'json'], parseContainers),
  ])
  return volumeRows(volumes, containers)
}

export async function loadBuilderInfo(engine: AppleContainerEngine): Promise<BuilderInfo> {
  return { builder: await builderState(engine) }
}

export async function loadServiceInfo(engine: AppleContainerEngine): Promise<ServiceInfo> {
  const { status } = await engine.systemStatus()
  const diskUsage = status.running
    ? parseDiskUsage((await engine.capture(['system', 'df', '--format', 'json'])).stdout)
    : undefined
  return {
    status,
    kernelPath: defaultKernelPath(status),
    hasKernel: hasDefaultKernel(status),
    diskUsage,
  }
}

export async function runningProjectContainers(engine: AppleContainerEngine): Promise<string[]> {
  return (await loadContainerRows(engine))
    .filter((row) => row.projectName !== undefined && row.container.state === 'running')
    .map((row) => row.container.id)
}

export async function readLogs(
  engine: AppleContainerEngine,
  id: string,
  boot: boolean,
): Promise<string[]> {
  const { stdout, stderr } = await engine.capture(engineCommands.containerLogs(id, boot))
  return `${stdout}${stderr}`.split('\n').filter((line, index, lines) => {
    return line !== '' || index < lines.length - 1
  })
}
