import type {
  ModuleCatalog,
  ModuleDefinition,
  ModuleVersionDefinition,
} from '../../modules/ModuleDefinition.ts'
import { moduleCatalog } from '../../modules/moduleCatalog.ts'
import {
  selectedModules,
  versionRequirements,
  withRequiredModules,
} from '../../modules/moduleSelection.ts'
import type { ModuleSelection } from '../../modules/resolveSelection.ts'
import { joinInProse } from '../../text/prose.ts'
import type { ProjectDraft } from './ProjectDraft.ts'

export type ChosenVersions = Record<string, string[]>

export interface VersionRow {
  module: ModuleDefinition
  version: ModuleVersionDefinition
  section: string
  label: string
  isSelected: boolean
  lockedReason: string | undefined
}

export const oneVersionSection = 'One version each'

export function hasVersionsToChoose(selection: ModuleSelection, catalog: ModuleCatalog): boolean {
  return selectedModules(selection, catalog).some((module) => module.versions.length > 1)
}

export function versionsAreChosen(draft: ProjectDraft): boolean {
  const catalog = moduleCatalog()
  return selectedModules(draft, catalog).every(
    (module) => !module.hasVersionChoice || draft.moduleVersions[module.id] !== undefined,
  )
}

export function chosenVersions(selection: ModuleSelection, catalog: ModuleCatalog): ChosenVersions {
  return withRequiredModules(selection, catalog).moduleVersions
}

function lockingReason(module: ModuleDefinition, requiredBy: string[]): string | undefined {
  if (module.versions.length === 1) return 'the only version'
  return requiredBy.length > 0 ? `needed by ${joinInProse(requiredBy)}` : undefined
}

// Tools with versions to pick come first, each under its own heading. The tools with one
// version follow together, a row each.
export function versionRows(selection: ModuleSelection, catalog: ModuleCatalog): VersionRow[] {
  const chosen = chosenVersions(selection, catalog)
  const modules = selectedModules(selection, catalog)
  const requiring = versionRequirements(selection, catalog)
  const rowsOf = (module: ModuleDefinition, hasChoice: boolean) =>
    module.versions.map((version) => ({
      module,
      version,
      section: hasChoice ? module.label : oneVersionSection,
      label: hasChoice ? version.label : module.label,
      isSelected: module.hasVersionChoice ? (chosen[module.id] ?? []).includes(version.id) : true,
      lockedReason: lockingReason(module, requiring(module.id, version.id)),
    }))
  return [
    ...modules.filter((module) => module.versions.length > 1).flatMap((m) => rowsOf(m, true)),
    ...modules.filter((module) => module.versions.length === 1).flatMap((m) => rowsOf(m, false)),
  ]
}

export function rowHint(row: VersionRow): string | undefined {
  const exact = row.section === oneVersionSection ? row.version.label : row.version.version
  return exact && exact !== row.label ? exact : undefined
}

export function toggledVersions(
  versions: ChosenVersions,
  row: VersionRow,
): { versions: ChosenVersions; problem?: string } {
  const { module, version } = row
  const current = versions[module.id] ?? []
  if (!module.multipleVersions) return { versions: { ...versions, [module.id]: [version.id] } }
  if (!row.isSelected) {
    return { versions: { ...versions, [module.id]: [...current, version.id] } }
  }
  const remaining = current.filter((id) => id !== version.id)
  if (remaining.length === 0) {
    return { versions, problem: `Keep at least one version of ${module.label}` }
  }
  return { versions: { ...versions, [module.id]: remaining } }
}

export function sameRow(first: VersionRow, second: VersionRow): boolean {
  return first.module.id === second.module.id && first.version.id === second.version.id
}

export function rowDescription(row: VersionRow): string {
  if (row.module.multipleVersions) {
    return `${row.module.label} versions install side by side, so pick every one you need.`
  }
  if (row.module.versions.length > 1) return `Pick one version of ${row.module.label}.`
  return `${row.module.label} comes in one version, so it is picked for you.`
}

export function versionsExplanation(catalog: ModuleCatalog): string {
  const sideBySide = catalog.modules
    .filter((module) => module.multipleVersions)
    .map((module) => module.label)
  const exception =
    sideBySide.length > 0
      ? ` Pick as many versions of ${joinInProse(sideBySide)} as you need: they install side by side.`
      : ''
  return `The newest version of each tool is picked to start with. Each tool takes one version.${exception}`
}

export function lockedNotice({
  module,
  version,
  label,
  section,
  lockedReason,
}: VersionRow): string {
  const versionLabel = section === oneVersionSection ? version.label : label
  return `${module.label} ${versionLabel} stays selected: ${lockedReason}.`
}
