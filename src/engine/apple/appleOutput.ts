import { z } from 'zod'

// Parsers for the JSON that Apple's `container` command prints with --format json. The shapes
// come from container 1.7.1; every field ampul does not need is left out, and unknown fields
// are kept, so a newer version that adds fields still parses.

const labelsSchema = z.record(z.string(), z.string()).default({})

const containerSchema = z.looseObject({
  id: z.string(),
  configuration: z.looseObject({
    labels: labelsSchema,
    image: z.looseObject({ reference: z.string() }),
    initProcess: z.looseObject({ environment: z.array(z.string()).default([]) }),
    mounts: z
      .array(
        z.looseObject({
          destination: z.string(),
          source: z.string(),
          type: z.record(z.string(), z.unknown()),
        }),
      )
      .default([]),
    resources: z.looseObject({ cpus: z.number(), memoryInBytes: z.number() }),
    creationDate: z.string().optional(),
  }),
  status: z.looseObject({
    state: z.string(),
    networks: z.array(z.looseObject({ ipv4Address: z.string().optional() })).default([]),
    startedDate: z.string().optional(),
  }),
})

const statsSchema = z.looseObject({
  id: z.string(),
  cpuUtilization: z.number().optional(),
  memoryUsageBytes: z.number(),
  memoryLimitBytes: z.number(),
  numProcesses: z.number().optional(),
})

const imageSchema = z.looseObject({
  id: z.string(),
  configuration: z.looseObject({ name: z.string() }),
  variants: z
    .array(
      z.looseObject({
        size: z.number().default(0),
        config: z
          .looseObject({
            config: z.looseObject({ Labels: z.record(z.string(), z.string()).nullish() }).nullish(),
          })
          .nullish(),
      }),
    )
    .default([]),
})

const volumeSchema = z.looseObject({
  id: z.string(),
  configuration: z.looseObject({
    name: z.string(),
    labels: labelsSchema,
    source: z.string().default(''),
    sizeInBytes: z.number().optional(),
  }),
})

const systemStatusSchema = z.looseObject({
  status: z.string(),
  client: z.looseObject({ version: z.string() }).optional(),
  server: z.looseObject({ version: z.string() }).optional(),
  host: z.looseObject({ cpus: z.number(), architecture: z.string() }).optional(),
  paths: z.looseObject({ appRoot: z.string() }).optional(),
})

const diskUsageEntrySchema = z.looseObject({
  total: z.number(),
  active: z.number(),
  sizeInBytes: z.number(),
  reclaimable: z.number(),
})

const diskUsageSchema = z.looseObject({
  containers: diskUsageEntrySchema,
  images: diskUsageEntrySchema,
  volumes: diskUsageEntrySchema,
})

export interface AppleMount {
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

export interface AppleDiskUsageEntry {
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

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function parseList<T>(text: string, schema: z.ZodType<T>): T[] {
  const parsed = z.array(z.unknown()).safeParse(parseJson(text))
  if (!parsed.success) return []
  return parsed.data.flatMap((entry) => {
    const item = schema.safeParse(entry)
    return item.success ? [item.data] : []
  })
}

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
  return parseList(text, containerSchema).map((entry) => {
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
  return parseList(text, statsSchema).map((entry) => ({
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
  const colon = short.lastIndexOf(':')
  if (colon > short.lastIndexOf('/')) {
    return { name: short.slice(0, colon), tag: short.slice(colon + 1) }
  }
  return { name: short, tag: 'latest' }
}

export function parseImages(text: string): AppleImage[] {
  return parseList(text, imageSchema).map((entry) => {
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
  return parseList(text, volumeSchema).map((entry) => ({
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
  if (separator < 0) return filter in labels
  return labels[filter.slice(0, separator)] === filter.slice(separator + 1)
}
