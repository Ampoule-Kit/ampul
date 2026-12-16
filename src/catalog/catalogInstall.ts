import fs from 'node:fs'
import path from 'node:path'
import { loadModuleCatalog } from '../modules/moduleCatalog.ts'
import { ampulPaths } from '../system/platform.ts'
import { baseImageFileName, baseImageFileSchema } from './baseImage.ts'
import {
  forgetCatalogDirectory,
  installedCatalogDirectory,
  installedCatalogFile,
} from './catalogDirectory.ts'
import type { CatalogBundle } from './catalogFormat.ts'

const partialMarker = '.partial-'

function writeBundleFiles(bundle: CatalogBundle, directory: string): void {
  for (const file of bundle.files) {
    const target = path.join(directory, ...file.path.split('/'))
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, Buffer.from(file.contentBase64, 'base64'), { mode: file.mode })
  }
}

// Throws the catalog's problem when it is broken, as ampul would when loading it.
function checkCatalog(directory: string): void {
  loadModuleCatalog(directory)
  const baseImage = fs.readFileSync(path.join(directory, 'image', baseImageFileName), 'utf8')
  baseImageFileSchema.parse(JSON.parse(baseImage))
}

function removeOtherCatalogs(keptId: string): void {
  for (const entry of fs.readdirSync(ampulPaths.catalog, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === keptId) continue
    fs.rmSync(path.join(ampulPaths.catalog, entry.name), { recursive: true, force: true })
  }
}

// Unpacks the catalog next to the installed one, checks it, and only then makes it the installed
// catalog, so a failed update leaves the previous catalog in use.
export function installCatalog(bundle: CatalogBundle): void {
  const destination = installedCatalogDirectory(bundle.id)
  const staging = `${destination}${partialMarker}${process.pid}`
  fs.rmSync(staging, { recursive: true, force: true })
  try {
    writeBundleFiles(bundle, staging)
    checkCatalog(staging)
    fs.rmSync(destination, { recursive: true, force: true })
    fs.renameSync(staging, destination)
  } finally {
    fs.rmSync(staging, { recursive: true, force: true })
  }
  const record = `${JSON.stringify({ id: bundle.id, schema: bundle.schema, commit: bundle.commit }, null, 2)}\n`
  const recordStaging = `${installedCatalogFile}${partialMarker}${process.pid}`
  fs.writeFileSync(recordStaging, record)
  fs.renameSync(recordStaging, installedCatalogFile)
  forgetCatalogDirectory()
  removeOtherCatalogs(bundle.id)
}
