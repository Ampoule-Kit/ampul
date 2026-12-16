import { z } from 'zod'

export const baseImageFileName = 'base-image.json'

export const aptSnapshotPattern = /^\d{8}T\d{6}Z$/

export const baseImageFileSchema = z.strictObject({
  image: z.string().min(1),
  aptSnapshot: z
    .string()
    .regex(aptSnapshotPattern, 'an Ubuntu snapshot id in the form 20261216T000000Z'),
})

export type BaseImage = z.infer<typeof baseImageFileSchema>

export function aptSnapshotAt(date: Date): string {
  return date
    .toISOString()
    .replaceAll(/[-:]/g, '')
    .replace(/\.\d+Z$/, 'Z')
}
