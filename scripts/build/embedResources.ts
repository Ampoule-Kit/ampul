import fs from 'node:fs'
import path from 'node:path'
import { catalogContentHash } from '../../src/catalog/catalogBundle.ts'
import { catalogFiles } from '../../src/catalog/catalogFormat.ts'
import type { EmbeddedResources } from '../../src/resources/embeddedResources.ts'
import { filesUnder, readRepositoryFile } from '../shared/repositoryFiles.ts'

const embeddedFolders = ['image', 'container']
// The catalog's files are downloaded by `ampul update`, not built into the binary.
const catalogFilesInEmbeddedFolders: ReadonlySet<string> = new Set(catalogFiles)
const embeddedFiles = ['.dockerignore']
const fingerprintLength = 16

export function embedResources(outputDirectory: string): string {
  const files = [...embeddedFolders.flatMap(filesUnder), ...embeddedFiles]
    .filter((relativePath) => !catalogFilesInEmbeddedFolders.has(relativePath))
    .toSorted()
    .map(readRepositoryFile)
  const resources: EmbeddedResources = {
    fingerprint: catalogContentHash(files).slice(0, fingerprintLength),
    files,
  }
  const resourcesFile = path.join(outputDirectory, 'resources.json')
  fs.writeFileSync(resourcesFile, JSON.stringify(resources))
  return resourcesFile
}
