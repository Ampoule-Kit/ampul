// Builds, signs and indexes the module catalog for the release workflow.
//
//   node scripts/catalog/catalogRelease.ts build <dir>   Write catalog.json and catalog-index.json;
//                                                        say whether the catalog changed
//   node scripts/catalog/catalogRelease.ts sign <dir>    Sign catalog.json with CATALOG_SIGNING_KEY
import { execFileSync } from 'node:child_process'
import { createPrivateKey, sign } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { aptSnapshotAt, baseImageFileSchema } from '../../src/catalog/baseImage.ts'
import {
  catalogContentHash,
  isSignedByAny,
  parseCatalogBundle,
  sha256,
} from '../../src/catalog/catalogBundle.ts'
import {
  type CatalogBundle,
  type CatalogIndex,
  catalogBundleFileName,
  catalogFiles,
  catalogFolders,
  catalogIndexFileName,
  catalogIndexSchema,
  catalogIndexTag,
  catalogSchemaVersion,
  catalogSignatureFileName,
  releaseAssetUrl,
} from '../../src/catalog/catalogFormat.ts'
import { catalogSigningKeys } from '../../src/catalog/catalogSigningKeys.ts'
import { loadModuleCatalog } from '../../src/modules/moduleCatalog.ts'
import { environmentVariable } from '../../src/system/environment.ts'
import { repositoryRoot } from '../shared/repository.ts'

const permissionBits = 0o777
const notFound = 404

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: repositoryRoot, encoding: 'utf8' }).trim()
}

function catalogFilePaths(): string[] {
  const underFolders = catalogFolders.flatMap((folder) =>
    fs
      .readdirSync(path.join(repositoryRoot, folder), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => path.relative(repositoryRoot, path.join(entry.parentPath, entry.name))),
  )
  return [...underFolders, ...catalogFiles]
    .map((relativePath) => relativePath.split(path.sep).join('/'))
    .filter((relativePath) => !relativePath.endsWith('/README.md'))
    .toSorted()
}

function buildBundle(): CatalogBundle {
  loadModuleCatalog(repositoryRoot)
  baseImageFileSchema.parse(
    JSON.parse(fs.readFileSync(path.join(repositoryRoot, 'image', 'base-image.json'), 'utf8')),
  )
  const committedAt = new Date(Number(git('log', '-1', '--format=%ct')) * 1000)
  return {
    schema: catalogSchemaVersion,
    id: aptSnapshotAt(committedAt),
    commit: git('rev-parse', 'HEAD'),
    files: catalogFilePaths().map((relativePath) => {
      const absolutePath = path.join(repositoryRoot, relativePath)
      return {
        path: relativePath,
        mode: fs.statSync(absolutePath).mode & permissionBits,
        contentBase64: fs.readFileSync(absolutePath).toString('base64'),
      }
    }),
  }
}

async function publishedIndex(): Promise<CatalogIndex> {
  const response = await fetch(releaseAssetUrl(catalogIndexTag, catalogIndexFileName))
  if (response.status === notFound) return { catalogs: {} }
  if (!response.ok) throw new Error(`Could not read the catalog index: ${response.status}`)
  return catalogIndexSchema.parse(await response.json())
}

function writeOutput(name: string, value: string): void {
  console.log(`${name}=${value}`)
  const outputFile = environmentVariable('GITHUB_OUTPUT')
  if (outputFile) fs.appendFileSync(outputFile, `${name}=${value}\n`)
}

async function build(directory: string): Promise<void> {
  fs.mkdirSync(directory, { recursive: true })
  const bundle = buildBundle()
  const content = Buffer.from(JSON.stringify(bundle))
  fs.writeFileSync(path.join(directory, catalogBundleFileName), content)

  const index = await publishedIndex()
  const contentHash = catalogContentHash(bundle.files)
  const published = index.catalogs[String(catalogSchemaVersion)]
  const changed = published?.contentHash !== contentHash
  if (published && changed && published.id >= bundle.id) {
    throw new Error(`Catalog ${bundle.id} is not newer than the published ${published.id}.`)
  }
  index.catalogs[String(catalogSchemaVersion)] = {
    id: bundle.id,
    sha256: sha256(content),
    contentHash,
  }
  fs.writeFileSync(
    path.join(directory, catalogIndexFileName),
    `${JSON.stringify(index, null, 2)}\n`,
  )
  console.log(`Catalog ${bundle.id}: ${bundle.files.length} files, format ${bundle.schema}`)
  writeOutput('id', bundle.id)
  writeOutput('changed', String(changed))
}

function signCatalog(directory: string): void {
  const privateKey = environmentVariable('CATALOG_SIGNING_KEY')
  if (!privateKey) throw new Error('CATALOG_SIGNING_KEY is not set.')
  const bundleFile = path.join(directory, catalogBundleFileName)
  const content = fs.readFileSync(bundleFile)
  parseCatalogBundle(content)
  const signature = sign(null, content, createPrivateKey(privateKey)).toString('base64')
  if (!isSignedByAny(content, signature, catalogSigningKeys)) {
    throw new Error(
      'CATALOG_SIGNING_KEY does not match a key in src/catalog/catalogSigningKeys.ts.',
    )
  }
  fs.writeFileSync(path.join(directory, catalogSignatureFileName), `${signature}\n`)
  console.log(`Signed ${catalogBundleFileName}`)
}

const [action, directory] = process.argv.slice(2)
if (action === 'build' && directory) {
  await build(directory)
} else if (action === 'sign' && directory) {
  signCatalog(directory)
} else {
  console.error('Usage: node scripts/catalog/catalogRelease.ts build|sign <dir>')
  process.exitCode = 1
}
