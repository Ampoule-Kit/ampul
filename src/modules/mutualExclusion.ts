import { joinInProse } from '../text/prose.ts'
import type { ModuleCatalog, ModuleDefinition } from './ModuleDefinition.ts'
import { selectedModules } from './moduleSelection.ts'
import type { ModuleSelection } from './resolveSelection.ts'

export function areMutuallyExclusive(
  first: Pick<ModuleDefinition, 'id' | 'mutuallyExclusiveWith'>,
  second: Pick<ModuleDefinition, 'id' | 'mutuallyExclusiveWith'>,
): boolean {
  return (
    first.mutuallyExclusiveWith.includes(second.id) ||
    second.mutuallyExclusiveWith.includes(first.id)
  )
}

export function mutuallyExclusiveIds(module: ModuleDefinition, catalog: ModuleCatalog): string[] {
  return catalog.modules
    .filter((other) => other !== module && areMutuallyExclusive(module, other))
    .map((other) => other.id)
}

export interface SelectionConflict {
  labels: [string, string]
}

function conflictsAmong<Module extends Pick<ModuleDefinition, 'id' | 'mutuallyExclusiveWith'>>(
  modules: Module[],
): [Module, Module][] {
  return modules.flatMap((module, index) =>
    modules
      .slice(index + 1)
      .filter((other) => areMutuallyExclusive(module, other))
      .map((other): [Module, Module] => [module, other]),
  )
}

export function selectionConflicts(
  selection: ModuleSelection,
  catalog: ModuleCatalog,
): SelectionConflict[] {
  return conflictsAmong(selectedModules(selection, catalog)).map(([first, second]) => ({
    labels: [first.label, second.label],
  }))
}

export function describeConflict(conflict: SelectionConflict): string {
  return `${joinInProse(conflict.labels)} are mutually exclusive`
}
