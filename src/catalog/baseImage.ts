import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'

const baseImageFileName = 'base-image.json'

export const aptSnapshotPattern = /^\d{8}T\d{6}Z$/

const baseImageFileSchema = z.strictObject({
  image: z.string().min(1),
  aptSnapshot: z
    .string()
    .regex(aptSnapshotPattern, 'an Ubuntu snapshot id in the form 20261216T000000Z'),
})

export type BaseImage = z.infer<typeof baseImageFileSchema>

// Throws when the file is missing or not valid.
export function loadBaseImage(catalogDirectory: string): BaseImage {
  const file = path.join(catalogDirectory, 'image', baseImageFileName)
  return baseImageFileSchema.parse(JSON.parse(fs.readFileSync(file, 'utf8')))
}

export function aptSnapshotAt(date: Date): string {
  return date
    .toISOString()
    .replaceAll(/[-:]/g, '')
    .replace(/\.\d+Z$/, 'Z')
}
