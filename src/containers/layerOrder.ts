import type { ModuleCatalog, ModuleInstall } from '../modules/ModuleDefinition.ts'
import { defaultModuleIds, installationOrder, selectionOf } from '../modules/moduleSelection.ts'
import { parseRequirement } from '../modules/moduleVersions.ts'

// An image layer is only shared by projects whose layers below it are the same too. So the tools
// most projects have, the default ones, go first, and tools with a choice of versions after the
// ones without: projects that differ in a few tools or versions then store the rest once.

function defaultToolIds(catalog: ModuleCatalog): Set<string> {
  const defaults = installationOrder(selectionOf(defaultModuleIds(catalog)), catalog)
  return new Set(defaults.map((module) => module.id))
}

function layerRank(catalog: ModuleCatalog): (install: ModuleInstall) => number {
  const defaultIds = defaultToolIds(catalog)
  return (install) => (defaultIds.has(install.id) ? 0 : 2) + (install.hasVersionChoice ? 1 : 0)
}

function waitsFor(install: ModuleInstall, remaining: ModuleInstall[]): boolean {
  return install.requires.some((requirement) => {
    const { moduleId } = parseRequirement(requirement)
    return remaining.some((other) => other.id === moduleId)
  })
}

// Requirements still come before the tools that need them.
export function inLayerOrder(installs: ModuleInstall[], catalog: ModuleCatalog): ModuleInstall[] {
  const rank = layerRank(catalog)
  const remaining = installs.toSorted((first, second) => rank(first) - rank(second))
  const ordered: ModuleInstall[] = []
  while (remaining.length > 0) {
    const ready = remaining.findIndex((install) => !waitsFor(install, remaining))
    ordered.push(...remaining.splice(Math.max(ready, 0), 1))
  }
  return ordered
}

// The default tools a project has, which other projects have too, and the tools of its own.
export function sharedAndOwn(
  installs: ModuleInstall[],
  catalog: ModuleCatalog,
): { shared: ModuleInstall[]; own: ModuleInstall[] } {
  const defaultIds = defaultToolIds(catalog)
  const ordered = inLayerOrder(installs, catalog)
  const firstOwn = ordered.findIndex((install) => !defaultIds.has(install.id))
  const sharedCount = firstOwn < 0 ? ordered.length : firstOwn
  return { shared: ordered.slice(0, sharedCount), own: ordered.slice(sharedCount) }
}
