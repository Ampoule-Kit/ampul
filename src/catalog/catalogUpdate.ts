import { errorMessage } from '../problems/errorMessage.ts'
import { Problem } from '../problems/Problem.ts'
import { parseJson } from '../system/json.ts'
import { isSignedByAny, parseCatalogBundle, sha256 } from './catalogBundle.ts'
import { installedCatalog } from './catalogDirectory.ts'
import {
  type CatalogIndex,
  type CatalogIndexEntry,
  catalogBundleFileName,
  catalogIndexFileName,
  catalogIndexSchema,
  catalogIndexTag,
  catalogSchemaVersion,
  catalogSignatureFileName,
  catalogTag,
  releaseAssetUrl,
} from './catalogFormat.ts'
import { installCatalog } from './catalogInstall.ts'
import { catalogSigningKeys } from './catalogSigningKeys.ts'

const downloadTimeoutMilliseconds = 60_000
const notFound = 404

export type CatalogUpdate =
  | { outcome: 'installed'; id: string; previousId: string | undefined }
  | { outcome: 'up to date'; id: string }
  | { outcome: 'kept newer'; id: string; publishedId: string }

export interface CatalogUpdateResult {
  update: CatalogUpdate
  // A catalog in a newer format is published: its tools need a newer ampul.
  newerFormatPublished: boolean
}

function downloadFailed(what: string, url: string, reason: string): Problem {
  return new Problem(`Could not download ${what}`, {
    explanation: `${url}: ${reason}`,
    fixes: [
      { description: 'Check the network connection, then try again', command: 'ampul update' },
    ],
  })
}

async function fetchOrFail(what: string, url: string): Promise<Response> {
  try {
    return await fetch(url, { signal: AbortSignal.timeout(downloadTimeoutMilliseconds) })
  } catch (error) {
    throw downloadFailed(what, url, errorMessage(error))
  }
}

async function download(what: string, url: string): Promise<Buffer> {
  const response = await fetchOrFail(what, url)
  if (!response.ok) throw downloadFailed(what, url, `${response.status} ${response.statusText}`)
  return Buffer.from(await response.arrayBuffer())
}

async function fetchCatalogIndex(): Promise<CatalogIndex> {
  const url = releaseAssetUrl(catalogIndexTag, catalogIndexFileName)
  const response = await fetchOrFail('the list of module catalogs', url)
  if (response.status === notFound) {
    throw new Problem('No module catalog has been published yet', {
      explanation: `${url} does not exist. The release workflow publishes it.`,
      fixes: [{ description: 'Try again later', command: 'ampul update' }],
    })
  }
  if (!response.ok) {
    throw downloadFailed('the list of module catalogs', url, `${response.status}`)
  }
  const content = Buffer.from(await response.arrayBuffer())
  const json = parseJson(content.toString('utf8'))
  const parsed = catalogIndexSchema.safeParse(json)
  if (!parsed.success) throw downloadFailed('the list of module catalogs', url, 'it is not valid')
  return parsed.data
}

function untrustedCatalog(id: string, reason: string): Problem {
  return new Problem(`Catalog ${id} failed its check, so it was not installed`, {
    explanation: `${reason} The catalog in use was not changed.`,
    fixes: [{ description: 'Try again; if it keeps failing, report it', command: 'ampul update' }],
  })
}

async function downloadCatalog(entry: CatalogIndexEntry) {
  const tag = catalogTag(entry.id)
  const [content, signature] = await Promise.all([
    download(`module catalog ${entry.id}`, releaseAssetUrl(tag, catalogBundleFileName)),
    download(
      `the signature of catalog ${entry.id}`,
      releaseAssetUrl(tag, catalogSignatureFileName),
    ),
  ])
  if (sha256(content) !== entry.sha256) {
    throw untrustedCatalog(entry.id, 'Its checksum does not match the list of catalogs.')
  }
  if (!isSignedByAny(content, signature.toString('utf8'), catalogSigningKeys)) {
    throw untrustedCatalog(entry.id, 'It is not signed by a key this ampul trusts.')
  }
  const bundle = parseCatalogBundle(content)
  if (bundle.id !== entry.id || bundle.schema !== catalogSchemaVersion) {
    throw untrustedCatalog(entry.id, 'Its id or format does not match the list of catalogs.')
  }
  return bundle
}

function noCatalogForThisAmpul(index: CatalogIndex): Problem {
  const formats = Object.keys(index.catalogs).map(Number)
  const onlyNewer = formats.length > 0 && formats.every((format) => format > catalogSchemaVersion)
  return new Problem('No module catalog is published for this ampul', {
    explanation: onlyNewer
      ? `This ampul reads catalog format ${catalogSchemaVersion}; the published catalogs need a newer ampul.`
      : `No catalog in format ${catalogSchemaVersion} has been published yet.`,
    fixes: onlyNewer
      ? [{ description: 'Update ampul, then run ampul update again' }]
      : [{ description: 'Try again later', command: 'ampul update' }],
  })
}

export async function updateCatalog(): Promise<CatalogUpdateResult> {
  const index = await fetchCatalogIndex()
  const newerFormatPublished = Object.keys(index.catalogs).some(
    (format) => Number(format) > catalogSchemaVersion,
  )
  const entry = index.catalogs[String(catalogSchemaVersion)]
  if (!entry) throw noCatalogForThisAmpul(index)

  const installed = installedCatalog()
  const current = installed?.schema === catalogSchemaVersion ? installed : undefined
  if (current?.id === entry.id) {
    return { update: { outcome: 'up to date', id: entry.id }, newerFormatPublished }
  }
  if (current && current.id > entry.id) {
    return {
      update: { outcome: 'kept newer', id: current.id, publishedId: entry.id },
      newerFormatPublished,
    }
  }
  installCatalog(await downloadCatalog(entry))
  return {
    update: { outcome: 'installed', id: entry.id, previousId: installed?.id },
    newerFormatPublished,
  }
}
