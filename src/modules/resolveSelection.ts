import type {
  ModuleCatalog,
  ModuleDefinition,
  ModuleVersionDefinition,
} from './ModuleDefinition.ts'
import { parseRequirement } from './moduleVersions.ts'

export interface ModuleSelection {
  modules: readonly string[]
  moduleVersions: Readonly<Record<string, readonly string[]>>
}

export function newestVersion(module: ModuleDefinition): ModuleVersionDefinition {
  const [latest] = module.versions
  if (!latest) throw new Error(`The module ${module.id} has no versions`)
  return latest
}

function chosenVersionIds(
  module: ModuleDefinition,
  moduleVersions: ModuleSelection['moduleVersions'],
): string[] {
  const asked = moduleVersions[module.id] ?? []
  const known = module.versions.filter((version) => asked.includes(version.id))
  if (known.length === 0) return [newestVersion(module).id]
  return (module.multipleVersions ? known : known.slice(0, 1)).map((version) => version.id)
}

function hasPickedVersions(
  module: ModuleDefinition,
  moduleVersions: ModuleSelection['moduleVersions'],
): boolean {
  const asked = moduleVersions[module.id] ?? []
  return module.versions.some((version) => asked.includes(version.id))
}

export function versionKey(moduleId: string, versionId: string): string {
  return `${moduleId}@${versionId}`
}

interface ResolvedSelection {
  versionsById: Map<string, Set<string>>
  requiredBy: Map<string, string[]>
  requiredVersionBy: Map<string, string[]>
}

function addLabel(labels: Map<string, string[]>, key: string, label: string): void {
  const existing = labels.get(key) ?? []
  if (!existing.includes(label)) labels.set(key, [...existing, label])
}

export function resolveSelection(
  selection: ModuleSelection,
  catalog: ModuleCatalog,
): ResolvedSelection {
  const versionsById = new Map<string, Set<string>>()
  const requiredBy = new Map<string, string[]>()
  const requiredVersionBy = new Map<string, string[]>()
  const pending: [ModuleDefinition, string][] = []

  const addVersion = (module: ModuleDefinition, versionId: string) => {
    const versions = versionsById.get(module.id) ?? new Set<string>()
    versionsById.set(module.id, versions)
    if (versions.has(versionId)) return
    versions.add(versionId)
    pending.push([module, versionId])
  }
  // A module that is only there for a version another module requires gets just that
  // version, unless versions of it were picked.
  const addModule = (module: ModuleDefinition, requiredVersionId?: string) => {
    const onlyTheRequiredVersion =
      requiredVersionId !== undefined && !hasPickedVersions(module, selection.moduleVersions)
    if (!versionsById.has(module.id) && !onlyTheRequiredVersion) {
      for (const versionId of chosenVersionIds(module, selection.moduleVersions)) {
        addVersion(module, versionId)
      }
    }
    if (requiredVersionId !== undefined) addVersion(module, requiredVersionId)
  }

  for (const id of selection.modules) {
    const module = catalog.byId.get(id)
    if (module) addModule(module)
  }
  for (let next = pending.shift(); next; next = pending.shift()) {
    const [module, versionId] = next
    const version = module.versions.find((candidate) => candidate.id === versionId)
    for (const requirement of version?.requires ?? []) {
      const { moduleId, versionId: requiredVersionId } = parseRequirement(requirement)
      const required = catalog.byId.get(moduleId)
      if (!required) continue
      addLabel(requiredBy, moduleId, module.label)
      if (requiredVersionId !== undefined) {
        addLabel(requiredVersionBy, versionKey(moduleId, requiredVersionId), module.label)
      }
      addModule(required, requiredVersionId)
    }
  }
  return { versionsById, requiredBy, requiredVersionBy }
}

export function versionsInCatalogOrder(
  module: ModuleDefinition,
  ids: Set<string> | undefined,
): ModuleVersionDefinition[] {
  return module.versions.filter((version) => ids?.has(version.id))
}
