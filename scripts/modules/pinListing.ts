import type { ModuleFileSource } from '../../src/modules/moduleSchema.ts'
import { errorMessage } from '../../src/problems/errorMessage.ts'
import { aptSnapshotAge, ubuntuTag } from './baseImagePinning.ts'
import {
  compareVersions,
  latestVersion,
  type VersionTarget,
  versionTargets,
} from './latestVersions.ts'
import { moduleIdsInCatalogOrder, readBaseImage, readModuleSource } from './moduleSources.ts'

function describePins(module: ModuleFileSource): string {
  if (module.versions) {
    return module.versions.map((version) => version.version ?? version.id).join(', ')
  }
  if (module.version) return module.version
  const namedDownloads = (module.downloads ?? []).filter((download) => download.name)
  if (namedDownloads.length > 0) {
    return namedDownloads.map((download) => `${download.name} ${download.version}`).join(', ')
  }
  return `Ubuntu packages: ${(module.packages ?? []).join(' ')}`
}

async function latestText(target: VersionTarget): Promise<string> {
  try {
    const latest = await latestVersion(target)
    return compareVersions(latest, target.currentVersion) > 0 ? `${latest} available` : 'up to date'
  } catch (error) {
    return `unknown (${errorMessage(error)})`
  }
}

// The rows of one module: what it pins, and with `withLatest` the latest version of each pin.
function moduleRows(moduleId: string, withLatest: boolean): Promise<string[][]> {
  const module = readModuleSource(moduleId)
  const targets = versionTargets(moduleId, module)
  if (!withLatest || targets.length === 0) {
    return Promise.resolve([[moduleId, describePins(module)]])
  }
  return Promise.all(
    targets.map(async (target) => [target.name, target.currentVersion, await latestText(target)]),
  )
}

export async function listPins(withLatest: boolean): Promise<void> {
  const rows = [
    ['MODULE', 'VERSION', ...(withLatest ? ['LATEST'] : [])],
    ['ubuntu', ubuntuTag(readBaseImage().image)],
    ['apt-snapshot', readBaseImage().aptSnapshot, ...(withLatest ? [aptSnapshotAge()] : [])],
  ]
  const rowsByModule = await Promise.all(
    moduleIdsInCatalogOrder().map((moduleId) => moduleRows(moduleId, withLatest)),
  )
  rows.push(...rowsByModule.flat())
  const width = Math.max(...rows.map(([name = '']) => name.length)) + 2
  const versionWidth =
    Math.max(
      ...rows.filter((row) => row[2] !== undefined).map(([, version = '']) => version.length),
    ) + 2
  for (const [name = '', pins = '', latest] of rows) {
    console.log(
      latest === undefined
        ? `${name.padEnd(width)}${pins}`
        : `${name.padEnd(width)}${pins.padEnd(versionWidth)}${latest}`,
    )
  }
}
