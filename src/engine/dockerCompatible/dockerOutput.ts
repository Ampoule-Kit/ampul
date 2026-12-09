import { z } from 'zod'

// Podman and Docker print the same `inspect` JSON for what ampul reads from it, with small
// differences: Docker puts a slash before container names and sha256: before IDs, and Podman
// names the image a container was created from in ImageName.

export interface DockerContainer {
  name: string
  state: string
  image: string
  imageId: string
  labels: Record<string, string>
  volumeNames: string[]
}

export interface DockerImage {
  id: string
  tags: string[]
  sizeBytes: number | undefined
}

export interface DockerVolume {
  name: string
  labels: Record<string, string>
}

export interface DockerStats {
  name: string
  memory: string
  cpu: string
}

export interface DockerDiskUsage {
  kind: string
  active: string
  size: string
  reclaimable: string
}

const labelsSchema = z
  .record(z.string(), z.string())
  .nullish()
  .transform((labels) => labels ?? {})

const containerSchema = z.looseObject({
  Name: z.string(),
  State: z.looseObject({ Status: z.string() }),
  Image: z.string().optional(),
  ImageName: z.string().optional(),
  Config: z
    .looseObject({ Image: z.string().optional(), Labels: labelsSchema })
    .nullish()
    .transform((config) => config ?? { Labels: {} }),
  Mounts: z
    .array(z.looseObject({ Type: z.string().optional(), Name: z.string().optional() }))
    .nullish()
    .transform((mounts) => mounts ?? []),
})

const imageSchema = z.looseObject({
  Id: z.string(),
  RepoTags: z
    .array(z.string())
    .nullish()
    .transform((tags) => tags ?? []),
  Size: z.number().optional(),
})

const volumeSchema = z.looseObject({ Name: z.string(), Labels: labelsSchema })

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

const idPrefix = 'sha256:'

export function withoutIdPrefix(id: string): string {
  return id.startsWith(idPrefix) ? id.slice(idPrefix.length) : id
}

export function parseDockerContainers(text: string): DockerContainer[] {
  return parseList(text, containerSchema).map((entry) => ({
    name: entry.Name.replace(/^\//, ''),
    state: entry.State.Status,
    image: entry.ImageName ?? entry.Config.Image ?? entry.Image ?? '',
    imageId: withoutIdPrefix(entry.Image ?? ''),
    labels: entry.Config.Labels,
    volumeNames: entry.Mounts.flatMap((mount) =>
      mount.Type === 'volume' && mount.Name ? [mount.Name] : [],
    ),
  }))
}

export function parseDockerImages(text: string): DockerImage[] {
  return parseList(text, imageSchema).map((entry) => ({
    id: withoutIdPrefix(entry.Id),
    tags: entry.RepoTags.filter((tag) => tag !== '<none>:<none>'),
    sizeBytes: entry.Size,
  }))
}

export function parseDockerVolumes(text: string): DockerVolume[] {
  return parseList(text, volumeSchema).map((entry) => ({ name: entry.Name, labels: entry.Labels }))
}

function tabSeparated(text: string): string[][] {
  return text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => line.split('\t').map((field) => field.trim()))
}

export const statsFormat = '{{.Name}}\t{{.MemUsage}}\t{{.CPUPerc}}'

export function parseDockerStats(text: string): DockerStats[] {
  return tabSeparated(text).flatMap(([name, memoryUsage, cpu]) =>
    name && memoryUsage
      ? [{ name, memory: memoryUsage.split('/')[0]?.trim() ?? memoryUsage, cpu: cpu ?? '' }]
      : [],
  )
}

export const diskUsageFormat = '{{.Type}}\t{{.Active}}\t{{.Size}}\t{{.Reclaimable}}'

export function parseDockerDiskUsage(text: string): DockerDiskUsage[] {
  return tabSeparated(text).flatMap(([kind, active, size, reclaimable]) =>
    kind && size ? [{ kind, active: active ?? '', size, reclaimable: reclaimable ?? '' }] : [],
  )
}

// Podman names local images localhost/x, and both name Docker Hub's docker.io/library/x.
const shortenedPrefixes = ['localhost/', 'docker.io/library/']

export function shortDockerReference(reference: string): string {
  const prefix = shortenedPrefixes.find((candidate) => reference.startsWith(candidate))
  return prefix ? reference.slice(prefix.length) : reference
}

export function splitTag(tag: string): { name: string; tag: string } {
  const short = shortDockerReference(tag)
  const colon = short.lastIndexOf(':')
  if (colon > short.lastIndexOf('/')) {
    return { name: short.slice(0, colon), tag: short.slice(colon + 1) }
  }
  return { name: short, tag: 'latest' }
}
