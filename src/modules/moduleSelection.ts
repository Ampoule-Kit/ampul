import type {
  ModuleCatalog,
  ModuleDefinition,
  ModuleInstall,
  ModuleVersionDefinition,
} from './ModuleDefinition.ts'
import type { ModuleVolume } from './moduleSchema.ts'
import { parseRequirement } from './moduleVersions.ts'
import {
  type ModuleSelection,
  resolveSelection,
  versionKey,
  versionsInCatalogOrder,
} from './resolveSelection.ts'

export function selectionOf(
  modules: readonly string[],
  moduleVersions: Readonly<Record<string, readonly string[]>> = {},
): ModuleSelection {
  return { modules, moduleVersions }
}

export function defaultModuleIds(catalog: ModuleCatalog): string[] {
  return catalog.modules.filter((module) => module.selectedByDefault).map((module) => module.id)
}

export function selectedModules(
  selection: ModuleSelection,
  catalog: ModuleCatalog,
): ModuleDefinition[] {
  const { versionsById } = resolveSelection(selection, catalog)
  return catalog.modules.filter((module) => versionsById.has(module.id))
}

export function withRequiredModules(
  selection: ModuleSelection,
  catalog: ModuleCatalog,
): { modules: string[]; moduleVersions: Record<string, string[]> } {
  const { versionsById } = resolveSelection(selection, catalog)
  const modules = catalog.modules.filter((module) => versionsById.has(module.id))
  return {
    modules: modules.map((module) => module.id),
    moduleVersions: Object.fromEntries(
      modules
        .filter((module) => module.hasVersionChoice)
        .map((module) => [
          module.id,
          versionsInCatalogOrder(module, versionsById.get(module.id)).map((version) => version.id),
        ]),
    ),
  }
}

export function requiringModuleLabels(
  selection: ModuleSelection,
  catalog: ModuleCatalog,
): Map<string, string[]> {
  return resolveSelection(selection, catalog).requiredBy
}

// Looks up which selected modules need one version of a module.
export function versionRequirements(
  selection: ModuleSelection,
  catalog: ModuleCatalog,
): (moduleId: string, versionId: string) => string[] {
  const { requiredVersionBy } = resolveSelection(selection, catalog)
  return (moduleId, versionId) => requiredVersionBy.get(versionKey(moduleId, versionId)) ?? []
}

function inInstallationOrder(
  modules: ModuleDefinition[],
  versionsById: Map<string, Set<string>>,
  catalog: ModuleCatalog,
): ModuleDefinition[] {
  const ordered: ModuleDefinition[] = []
  const placeAfterRequirements = (module: ModuleDefinition) => {
    if (ordered.includes(module)) return
    for (const version of versionsInCatalogOrder(module, versionsById.get(module.id))) {
      for (const requirement of version.requires) {
        const required = catalog.byId.get(parseRequirement(requirement).moduleId)
        if (required) placeAfterRequirements(required)
      }
    }
    ordered.push(module)
  }
  modules.forEach(placeAfterRequirements)
  return ordered
}

export function installationOrder(
  selection: ModuleSelection,
  catalog: ModuleCatalog,
): ModuleDefinition[] {
  const { versionsById } = resolveSelection(selection, catalog)
  const modules = catalog.modules.filter((module) => versionsById.has(module.id))
  return inInstallationOrder(modules, versionsById, catalog)
}

export function installOf(
  module: ModuleDefinition,
  version: ModuleVersionDefinition,
): ModuleInstall {
  const { versions: _versions, ...moduleFields } = module
  const { id: versionId, label: versionLabel, ...versionFields } = version
  return { ...moduleFields, ...versionFields, versionId, versionLabel }
}

export function moduleInstalls(
  selection: ModuleSelection,
  catalog: ModuleCatalog,
): ModuleInstall[] {
  const { versionsById } = resolveSelection(selection, catalog)
  const modules = catalog.modules.filter((module) => versionsById.has(module.id))
  return inInstallationOrder(modules, versionsById, catalog).flatMap((module) =>
    versionsInCatalogOrder(module, versionsById.get(module.id)).map((version) =>
      installOf(module, version),
    ),
  )
}

export function moduleLabels(selection: ModuleSelection, catalog: ModuleCatalog): string[] {
  return selectedModules(selection, catalog).map((module) => module.label)
}

export function privilegedModuleLabels(
  selection: ModuleSelection,
  catalog: ModuleCatalog,
): string[] {
  return selectedModules(selection, catalog)
    .filter((module) => module.container.privileged)
    .map((module) => module.label)
}

export function moduleVolumes(selection: ModuleSelection, catalog: ModuleCatalog): ModuleVolume[] {
  return selectedModules(selection, catalog).flatMap((module) => module.container.volumes)
}
