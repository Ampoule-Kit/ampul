import { joinInProse } from '../text/prose.ts'
import type { ModuleCatalog, ModuleDefinition } from './ModuleDefinition.ts'
import { selectedModules } from './moduleSelection.ts'
import {
  type ModuleSelection,
  newestVersion,
  resolveSelection,
  versionsInCatalogOrder,
} from './resolveSelection.ts'

const versionsListedInFull = 4

export function moduleVersionText(module: ModuleDefinition): string {
  if (!module.hasVersionChoice) return newestVersion(module).label
  if (module.versions.length > versionsListedInFull) {
    return `${module.versions.length} versions, newest ${newestVersion(module).label}`
  }
  return module.versions.map((version) => version.label).join(', ')
}

export function describeModuleSelection(
  selection: ModuleSelection,
  catalog: ModuleCatalog,
): string {
  const chosenModules = selectedModules(selection, catalog)
  const defaultModules = catalog.modules.filter((module) => module.selectedByDefault)
  const addedLabels = chosenModules
    .filter((module) => !module.selectedByDefault)
    .map((module) => module.label)
  const leftOutLabels = defaultModules
    .filter((module) => !chosenModules.includes(module))
    .map((module) => module.label)

  if (leftOutLabels.length === defaultModules.length) {
    return addedLabels.length > 0 ? `Only ${joinInProse(addedLabels)}` : 'No tools'
  }
  const base =
    leftOutLabels.length === 0
      ? 'The defaults'
      : `The defaults without ${joinInProse(leftOutLabels)}`
  return addedLabels.length > 0 ? `${base}, plus ${joinInProse(addedLabels)}` : base
}

export function describeVersionChoices(selection: ModuleSelection, catalog: ModuleCatalog): string {
  const { versionsById } = resolveSelection(selection, catalog)
  const choices = catalog.modules
    .filter((module) => module.hasVersionChoice && versionsById.has(module.id))
    .map((module) => {
      const labels = versionsInCatalogOrder(module, versionsById.get(module.id)).map(
        (version) => version.label,
      )
      return `${module.label} ${joinInProse(labels)}`
    })
  return choices.join(', ')
}
