import { z } from 'zod'
import { parseJson, parseJsonList } from '../../system/json.ts'
import { splitTag } from '../imageReference.ts'
import {
  containerSchema,
  type diskUsageEntrySchema,
  diskUsageSchema,
  imageSchema,
  statsSchema,
  systemStatusSchema,
  volumeSchema,
} from './appleOutputSchemas.ts'

interface AppleMount {
  destination: string
  source: string
  kind: string
  volumeName: string | undefined
}

export interface AppleContainer {
  id: string
  state: string
  address: string | undefined
  image: string
  labels: Record<string, string>
  environment: string[]
  mounts: AppleMount[]
  cpus: number
  memoryBytes: number
  startedAt: string | undefined
  isBuilder: boolean
}

export interface AppleContainerStats {
  id: string
  cpuFraction: number | undefined
  memoryUsageBytes: number
  memoryLimitBytes: number
  processes: number | undefined
}

export interface AppleImage {
  id: string
  reference: string
  name: string
  tag: string
  sizeBytes: number
  labels: Record<string, string>
}

export interface AppleVolume {
  name: string
  labels: Record<string, string>
  imagePath: string
}

export interface AppleSystemStatus {
  running: boolean
  status: string
  clientVersion: string | undefined
  serverVersion: string | undefined
  hostCpus: number | undefined
  architecture: string | undefined
  appRoot: string | undefined
}

interface AppleDiskUsageEntry {
  total: number
  active: number
  sizeBytes: number
  reclaimableBytes: number
}

export interface AppleDiskUsage {
  containers: AppleDiskUsageEntry
  images: AppleDiskUsageEntry
  volumes: AppleDiskUsageEntry
}

const builderRoleLabel = 'com.apple.container.resource.role'
const defaultRegistryPrefix = 'docker.io/library/'

function withoutPrefixLength(address: string): string {
  return address.split('/')[0] ?? address
}

function mountOf(mount: z.infer<typeof containerSchema>['configuration']['mounts'][number]) {
  const kind = Object.keys(mount.type)[0] ?? 'unknown'
  const volume = z.looseObject({ name: z.string() }).safeParse(mount.type['volume'])
  return {
    destination: mount.destination,
    source: mount.source,
    kind,
    volumeName: volume.success ? volume.data.name : undefined,
  }
}

export function parseContainers(text: string): AppleContainer[] {
  return parseJsonList(text, containerSchema).map((entry) => {
    const address = entry.status.networks.find((network) => network.ipv4Address)?.ipv4Address
    return {
      id: entry.id,
      state: entry.status.state,
      address: address ? withoutPrefixLength(address) : undefined,
      image: entry.configuration.image.reference,
      labels: entry.configuration.labels,
      environment: entry.configuration.initProcess.environment,
      mounts: entry.configuration.mounts.map(mountOf),
      cpus: entry.configuration.resources.cpus,
      memoryBytes: entry.configuration.resources.memoryInBytes,
      startedAt: entry.status.startedDate,
      isBuilder: entry.configuration.labels[builderRoleLabel] === 'builder',
    }
  })
}

export function parseStats(text: string): AppleContainerStats[] {
  return parseJsonList(text, statsSchema).map((entry) => ({
    id: entry.id,
    cpuFraction: entry.cpuUtilization,
    memoryUsageBytes: entry.memoryUsageBytes,
    memoryLimitBytes: entry.memoryLimitBytes,
    processes: entry.numProcesses,
  }))
}

// `container` names local images with the default registry in front, as docker.io/library/x.
export function shortImageReference(reference: string): string {
  return reference.startsWith(defaultRegistryPrefix)
    ? reference.slice(defaultRegistryPrefix.length)
    : reference
}

function splitReference(reference: string): { name: string; tag: string } {
  const short = shortImageReference(reference)
  const digestAt = short.indexOf('@')
  if (digestAt >= 0) return { name: short.slice(0, digestAt), tag: short.slice(digestAt + 1) }
  return splitTag(short)
}

export function parseImages(text: string): AppleImage[] {
  return parseJsonList(text, imageSchema).map((entry) => {
    const labels: Record<string, string> = {}
    for (const variant of entry.variants)
      Object.assign(labels, variant.config?.config?.Labels ?? {})
    const { name, tag } = splitReference(entry.configuration.name)
    return {
      id: entry.id,
      reference: entry.configuration.name,
      name,
      tag,
      sizeBytes: entry.variants.reduce((total, variant) => total + variant.size, 0),
      labels,
    }
  })
}

export function parseVolumes(text: string): AppleVolume[] {
  return parseJsonList(text, volumeSchema).map((entry) => ({
    name: entry.configuration.name,
    labels: entry.configuration.labels,
    imagePath: entry.configuration.source,
  }))
}

export function parseSystemStatus(text: string): AppleSystemStatus {
  const parsed = systemStatusSchema.safeParse(parseJson(text))
  if (!parsed.success) {
    return {
      running: false,
      status: 'unknown',
      clientVersion: undefined,
      serverVersion: undefined,
      hostCpus: undefined,
      architecture: undefined,
      appRoot: undefined,
    }
  }
  const status = parsed.data
  return {
    running: status.status === 'running',
    status: status.status,
    clientVersion: status.client?.version,
    serverVersion: status.server?.version,
    hostCpus: status.host?.cpus,
    architecture: status.host?.architecture,
    appRoot: status.paths?.appRoot,
  }
}

function diskUsageEntry(entry: z.infer<typeof diskUsageEntrySchema>): AppleDiskUsageEntry {
  return {
    total: entry.total,
    active: entry.active,
    sizeBytes: entry.sizeInBytes,
    reclaimableBytes: entry.reclaimable,
  }
}

export function parseDiskUsage(text: string): AppleDiskUsage | undefined {
  const parsed = diskUsageSchema.safeParse(parseJson(text))
  if (!parsed.success) return undefined
  return {
    containers: diskUsageEntry(parsed.data.containers),
    images: diskUsageEntry(parsed.data.images),
    volumes: diskUsageEntry(parsed.data.volumes),
  }
}

// A filter as Podman and Docker take it after label=: a key, or key=value.
export function matchesLabelFilter(labels: Record<string, string>, filter: string): boolean {
  const separator = filter.indexOf('=')
  if (separator < 0) return Object.hasOwn(labels, filter)
  return labels[filter.slice(0, separator)] === filter.slice(separator + 1)
}

export function unusedImageReferences(
  images: AppleImage[],
  containers: AppleContainer[],
  labels: string[],
  referencesToKeep: string[],
): string[] {
  const used = new Set([
    ...containers.map((container) => shortImageReference(container.image)),
    ...referencesToKeep,
  ])
  return images
    .filter((image) => labels.some((label) => matchesLabelFilter(image.labels, label)))
    .map((image) => shortImageReference(image.reference))
    .filter((reference) => !used.has(reference))
}
