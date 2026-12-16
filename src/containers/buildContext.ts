import fs from 'node:fs'
import path from 'node:path'
import { catalogDirectory } from '../catalog/catalogDirectory.ts'
import { resourceDirectory } from '../resources/resourceDirectory.ts'
import { ampulPaths } from '../system/platform.ts'

// What the Containerfiles copy from: the install scripts that come with ampul, and the modules of
// the installed catalog. They live apart, so each project's build gets a folder that holds both.
const fromResources = ['image', 'container', '.dockerignore']
const fromCatalog = ['modules']

export function buildContextDirectory(projectName: string): string {
  const resources = resourceDirectory()
  const catalog = catalogDirectory()
  if (resources === catalog) return resources
  const context = path.join(ampulPaths.cache, 'build-context', projectName)
  fs.rmSync(context, { recursive: true, force: true })
  fs.mkdirSync(context, { recursive: true })
  for (const entry of fromResources) {
    fs.cpSync(path.join(resources, entry), path.join(context, entry), { recursive: true })
  }
  for (const entry of fromCatalog) {
    fs.cpSync(path.join(catalog, entry), path.join(context, entry), { recursive: true })
  }
  return context
}
