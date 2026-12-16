import fs from 'node:fs'
import path from 'node:path'
import sea from 'node:sea'
import { z } from 'zod'
import { Problem } from '../problems/Problem.ts'
import { ampulPaths } from '../system/platform.ts'
import { catalogIdSchema, catalogSchemaVersion } from './catalogFormat.ts'

export const installedCatalogFile = path.join(ampulPaths.catalog, 'installed.json')

const installedCatalogSchema = z.strictObject({
  id: catalogIdSchema,
  schema: z.int().positive(),
  commit: z.string(),
})

export type InstalledCatalog = z.infer<typeof installedCatalogSchema>

let cachedCatalogDirectory: string | undefined

// Run from source, ampul uses the modules of the checkout it runs from, so changes to them can be
// tried at once. The built binary only uses the catalog that `ampul update` installed.
export function isUsingRepositoryCatalog(): boolean {
  return !sea.isSea()
}

export function installedCatalog(): InstalledCatalog | undefined {
  let content: unknown
  try {
    content = JSON.parse(fs.readFileSync(installedCatalogFile, 'utf8'))
  } catch {
    return undefined
  }
  const parsed = installedCatalogSchema.safeParse(content)
  if (!parsed.success) return undefined
  if (!fs.existsSync(installedCatalogDirectory(parsed.data.id))) return undefined
  return parsed.data
}

export function installedCatalogDirectory(id: string): string {
  return path.join(ampulPaths.catalog, id)
}

function repositoryRoot(): string {
  return path.resolve(import.meta.dirname, '..', '..')
}

function noCatalogProblem(): Problem {
  return new Problem('No module catalog is installed', {
    explanation:
      'The catalog lists the tools ampul can put in a container and the versions they are pinned to. It is downloaded separately from ampul, so tools can be updated without a new ampul.',
    fixes: [{ description: 'Download the latest catalog', command: 'ampul update' }],
  })
}

function otherSchemaProblem(installed: InstalledCatalog): Problem {
  const relation = installed.schema < catalogSchemaVersion ? 'an older' : 'a newer'
  return new Problem(`The installed module catalog is for ${relation} ampul`, {
    explanation: `Catalog ${installed.id} uses catalog format ${installed.schema}; this ampul reads format ${catalogSchemaVersion}.`,
    fixes: [{ description: 'Download the catalog for this ampul', command: 'ampul update' }],
  })
}

function resolveCatalogDirectory(): string {
  if (isUsingRepositoryCatalog()) return repositoryRoot()
  const installed = installedCatalog()
  if (!installed) throw noCatalogProblem()
  if (installed.schema !== catalogSchemaVersion) throw otherSchemaProblem(installed)
  return installedCatalogDirectory(installed.id)
}

export function catalogDirectory(): string {
  cachedCatalogDirectory ??= resolveCatalogDirectory()
  return cachedCatalogDirectory
}

export function catalogPath(...segments: string[]): string {
  return path.join(catalogDirectory(), ...segments)
}

export function forgetCatalogDirectory(): void {
  cachedCatalogDirectory = undefined
}
