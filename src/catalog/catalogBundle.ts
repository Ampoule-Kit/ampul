import { createHash, createPublicKey, verify } from 'node:crypto'
import { errorMessage } from '../problems/errorMessage.ts'
import { Problem } from '../problems/Problem.ts'
import { type CatalogBundle, catalogBundleSchema } from './catalogFormat.ts'

type CatalogFile = CatalogBundle['files'][number]

export function sha256(content: string | Buffer): string {
  return createHash('sha256').update(content).digest('hex')
}

// Identifies what a catalog holds, whatever its id and commit, so an unchanged catalog is not
// published again.
export function catalogContentHash(files: readonly CatalogFile[]): string {
  const hash = createHash('sha256')
  for (const file of files.toSorted((a, b) => a.path.localeCompare(b.path))) {
    hash.update(`${file.path}\0${file.mode.toString(8)}\0${file.contentBase64}\0`)
  }
  return hash.digest('hex')
}

export function isSignedByAny(
  content: Buffer,
  signatureBase64: string,
  publicKeys: readonly string[],
): boolean {
  const signature = Buffer.from(signatureBase64.trim(), 'base64')
  return publicKeys.some((key) => {
    try {
      return verify(null, content, createPublicKey(key), signature)
    } catch {
      return false
    }
  })
}

export function parseCatalogBundle(content: Buffer): CatalogBundle {
  let json: unknown
  try {
    json = JSON.parse(content.toString('utf8'))
  } catch (error) {
    throw new Problem('The downloaded module catalog is not valid JSON', {
      explanation: errorMessage(error),
    })
  }
  const parsed = catalogBundleSchema.safeParse(json)
  if (!parsed.success) {
    throw new Problem('The downloaded module catalog is not valid', {
      explanation: parsed.error.issues[0]?.message,
    })
  }
  return parsed.data
}
