import { z } from 'zod'
import { aptSnapshotPattern } from './baseImage.ts'

// The catalog format this ampul reads. Raise it when module.json, catalog.json or base-image.json
// gain or change a field: older ampul versions then keep the newest catalog they can read.
export const catalogSchemaVersion = 1

export const catalogRepository = 'Ampoule-Kit/ampul'
export const catalogIndexTag = 'catalog-index'
export const catalogIndexFileName = 'catalog-index.json'
export const catalogBundleFileName = 'catalog.json'
export const catalogSignatureFileName = 'catalog.json.sig'

// Catalog ids are the UTC time of the commit they were built from, so they sort in release order.
export const catalogIdSchema = z.string().regex(aptSnapshotPattern)

// The files a catalog may hold. Everything else ampul needs comes with the binary.
export const catalogFolders = ['modules'] as const
export const catalogFiles = ['image/base-image.json'] as const

export function isCatalogFilePath(filePath: string): boolean {
  if (filePath.split('/').some((part) => part === '' || part === '.' || part === '..')) {
    return false
  }
  return (
    (catalogFiles as readonly string[]).includes(filePath) ||
    catalogFolders.some((folder) => filePath.startsWith(`${folder}/`))
  )
}

export const catalogBundleSchema = z.strictObject({
  schema: z.int().positive(),
  id: catalogIdSchema,
  commit: z.string().regex(/^[0-9a-f]{40}$/),
  files: z
    .array(
      z.strictObject({
        path: z.string().refine(isCatalogFilePath, 'a path in modules/ or image/base-image.json'),
        mode: z.int().min(0).max(0o777),
        contentBase64: z.base64(),
      }),
    )
    .min(1),
})

export type CatalogBundle = z.infer<typeof catalogBundleSchema>

export const catalogIndexEntrySchema = z.strictObject({
  id: catalogIdSchema,
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  contentHash: z.string().regex(/^[0-9a-f]{64}$/),
})

// The newest catalog for each catalog schema, keyed by the schema number.
export const catalogIndexSchema = z.strictObject({
  catalogs: z.record(z.string().regex(/^\d+$/), catalogIndexEntrySchema),
})

export type CatalogIndex = z.infer<typeof catalogIndexSchema>
export type CatalogIndexEntry = z.infer<typeof catalogIndexEntrySchema>

export function catalogTag(id: string): string {
  return `catalog-${id}`
}

export function releaseAssetUrl(tag: string, fileName: string): string {
  return `https://github.com/${catalogRepository}/releases/download/${tag}/${fileName}`
}
