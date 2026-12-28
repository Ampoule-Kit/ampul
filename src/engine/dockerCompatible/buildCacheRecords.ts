import { outputLines } from '../../text/lines.ts'

interface BuildCacheRecord {
  id: string
  parents: string[]
  type: string
  description: string
}

// Reads the output of docker buildx du --verbose.
function parseBuildCacheRecords(output: string): BuildCacheRecord[] {
  const records: BuildCacheRecord[] = []
  for (const line of outputLines(output)) {
    const [, field, value = ''] = /^([A-Za-z ]+):\s*(.*)$/.exec(line) ?? []
    if (field === 'ID') records.push({ id: value, parents: [], type: '', description: '' })
    const record = records.at(-1)
    if (!record) continue
    if (field === 'Type') record.type = value
    if (field === 'Description') record.description = value
    const parent = /^\s*-\s+(\w+)$/.exec(line)?.[1] ?? (field === 'Parent' ? value : '')
    if (parent) record.parents.push(parent)
  }
  return records
}

// The layers of builds that ran steps with a matching description, and the layers of the image
// those builds started from. Docker gives the layers of an image it already had no description.
export function buildLayerRecords(output: string, isBuildStep: RegExp): string[] {
  const records = parseBuildCacheRecords(output)
  const byId = new Map(records.map((record) => [record.id, record]))
  const found = new Set<string>()
  const pending = records.filter(
    ({ type, description }) => type === 'regular' && isBuildStep.test(description),
  )
  for (let record = pending.pop(); record; record = pending.pop()) {
    if (found.has(record.id)) continue
    found.add(record.id)
    for (const parentId of record.parents) {
      const parent = byId.get(parentId)
      if (parent?.type === 'regular' && parent.description === '') pending.push(parent)
    }
  }
  return [...found]
}
