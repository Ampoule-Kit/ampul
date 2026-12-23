import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { catalogDirectory } from '../catalog/catalogDirectory.ts'
import { errorMessage } from '../problems/errorMessage.ts'
import type { ModuleCatalog, ModuleDefinition } from './ModuleDefinition.ts'
import {
  brokenCatalog,
  catalogFileName,
  checkModuleCatalog,
  moduleFileName,
  modulesFolder,
} from './moduleCatalogChecks.ts'
import { type ModuleFile, moduleCatalogFileSchema, moduleFileSchema } from './moduleSchema.ts'
import { moduleVersions } from './moduleVersions.ts'

let cachedCatalog: ModuleCatalog | undefined

export function moduleCatalog(): ModuleCatalog {
  cachedCatalog ??= loadModuleCatalog(catalogDirectory())
  return cachedCatalog
}

function readValidatedJson<Schema extends z.ZodType>(
  schema: Schema,
  root: string,
  relativePath: string,
): z.infer<Schema> {
  const absolutePath = path.join(root, relativePath)
  if (!fs.existsSync(absolutePath)) {
    throw brokenCatalog(
      `${relativePath} does not exist`,
      `ampul expects a file at ${relativePath}.`,
    )
  }
  let content: unknown
  try {
    content = JSON.parse(fs.readFileSync(absolutePath, 'utf8'))
  } catch (error) {
    throw brokenCatalog(`${relativePath} is not valid JSON`, errorMessage(error))
  }
  const parsed = schema.safeParse(content)
  if (!parsed.success) {
    throw brokenCatalog(`${relativePath} is not valid`, z.prettifyError(parsed.error))
  }
  return parsed.data
}

export function readModuleFile(id: string, root = catalogDirectory()): ModuleFile {
  return readValidatedJson(moduleFileSchema, root, `${modulesFolder}/${id}/${moduleFileName}`)
}

function loadModule(root: string, id: string, section: string): ModuleDefinition {
  const file = readModuleFile(id, root)
  return {
    id,
    label: file.label,
    description: file.description,
    section,
    selectedByDefault: file.selectedByDefault,
    mutuallyExclusiveWith: file.mutuallyExclusiveWith,
    container: file.container,
    hasSetup: fs.existsSync(path.join(root, modulesFolder, id, 'setup.sh')),
    hasVersionChoice: file.versions !== undefined,
    multipleVersions: file.multipleVersions,
    versions: moduleVersions(file),
  }
}

function moduleFolders(root: string): string[] {
  return fs
    .readdirSync(path.join(root, modulesFolder), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
}

// Reads and checks the catalog in root, which holds the modules/ folder.
export function loadModuleCatalog(root: string): ModuleCatalog {
  const catalogFile = readValidatedJson(
    moduleCatalogFileSchema,
    root,
    `${modulesFolder}/${catalogFileName}`,
  )
  const modules = catalogFile.sections.flatMap((section) =>
    section.modules.map((id) => loadModule(root, id, section.title)),
  )
  const byId = new Map(modules.map((module) => [module.id, module]))
  checkModuleCatalog(modules, byId, moduleFolders(root))
  return { modules, byId }
}
