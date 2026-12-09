// What the container runtime screen lists, the same for every engine. Each engine fills these
// in from its own output; fields it cannot know are undefined and their column stays empty.

export interface ContainerRow {
  // The name commands take.
  id: string
  state: string
  isRunning: boolean
  image: string
  address: string | undefined
  cpus: number | undefined
  memoryLimitBytes: number | undefined
  // The memory and CPU it uses now, as the engine reports it.
  usage: string | undefined
  projectName: string | undefined
  isBuilder: boolean
}

export interface ImageRow {
  // What deleting it takes: its name and tag, or its ID when it has none.
  reference: string
  name: string
  tag: string
  sizeBytes: number | undefined
  usedBy: string[]
}

export interface VolumeRow {
  name: string
  sizeBytes: number | undefined
  usedBy: string[]
  isAmpul: boolean
}

export interface DiskUsageRow {
  kind: string
  count: string
  size: string
  reclaimable: string
}

export interface DetailLine {
  text: string
  isProblem: boolean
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

export function formatOptionalBytes(bytes: number | undefined): string {
  return bytes === undefined ? '–' : formatBytes(bytes)
}

// Running containers first, then by name.
export function sortContainerRows(rows: ContainerRow[]): ContainerRow[] {
  return rows.toSorted(
    (first, second) =>
      Number(second.isRunning) - Number(first.isRunning) || first.id.localeCompare(second.id),
  )
}

export function unusedImages(rows: ImageRow[]): ImageRow[] {
  return rows.filter((row) => row.usedBy.length === 0)
}

export function unusedVolumes(rows: VolumeRow[]): VolumeRow[] {
  return rows.filter((row) => row.usedBy.length === 0)
}

export function describeImage(row: ImageRow): string {
  return row.sizeBytes === undefined
    ? row.reference
    : `${row.reference}, ${formatBytes(row.sizeBytes)}`
}
