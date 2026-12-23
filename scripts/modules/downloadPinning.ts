import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { downloadUrl, type VersionedModule } from '../../src/modules/downloadUrls.ts'
import type { Architecture, ModuleDownload } from '../../src/modules/moduleSchema.ts'
import { githubHeaders } from '../shared/github.ts'

export type DownloadedFiles = Record<Architecture, string>

const githubReleaseAsset =
  /^https:\/\/github\.com\/([^/]+\/[^/]+)\/releases\/download\/([^/]+)\/([^/]+)$/
const githubReleaseSchema = z.object({
  assets: z.array(z.object({ name: z.string(), digest: z.string().nullish() })),
})
const sha256DigestPrefix = 'sha256:'
const cachePrefixLength = 12

function sha256Of(content: Buffer): string {
  return createHash('sha256').update(content).digest('hex')
}

async function downloadToFile(
  url: string,
  downloadDirectory: string,
): Promise<{ file: string; sha256: string }> {
  const response = await fetch(url, { redirect: 'follow' })
  if (!response.ok) throw new Error(`Could not download ${url}: HTTP ${response.status}`)
  const content = Buffer.from(await response.arrayBuffer())
  if (content.length === 0) throw new Error(`${url} downloaded as an empty file`)
  const urlFingerprint = sha256Of(Buffer.from(url)).slice(0, cachePrefixLength)
  const file = path.join(
    downloadDirectory,
    `${urlFingerprint}-${path.basename(new URL(url).pathname)}`,
  )
  fs.mkdirSync(downloadDirectory, { recursive: true })
  fs.writeFileSync(file, content)
  return { file, sha256: sha256Of(content) }
}

async function githubPublishedSha256(url: string): Promise<string | undefined> {
  const [, repository, tag, assetName] = githubReleaseAsset.exec(url) ?? []
  if (!repository || !tag || !assetName) return undefined
  const response = await fetch(`https://api.github.com/repos/${repository}/releases/tags/${tag}`, {
    headers: githubHeaders(),
  })
  if (!response.ok) return undefined
  const release = githubReleaseSchema.safeParse(await response.json())
  if (!release.success) return undefined
  const publishedName = decodeURIComponent(assetName)
  const digest = release.data.assets.find((asset) => asset.name === publishedName)?.digest
  return digest?.startsWith(sha256DigestPrefix)
    ? digest.slice(sha256DigestPrefix.length)
    : undefined
}

async function verifyAgainstPublishedChecksum(url: string, sha256: string): Promise<string> {
  const published = await githubPublishedSha256(url)
  if (published === undefined) return 'no published checksum to compare against'
  if (published === sha256) return 'matches the checksum GitHub publishes'
  throw new Error(`The checksum does not match: GitHub publishes ${published}`)
}

async function pinArchitecture(
  architecture: Architecture,
  url: string,
  downloadDirectory: string,
): Promise<{ file: string; sha256: string }> {
  const { file, sha256 } = await downloadToFile(url, downloadDirectory)
  const verification = await verifyAgainstPublishedChecksum(url, sha256)
  console.log(`  ${architecture}: ${url}\n    sha256 ${sha256}\n    ${verification}`)
  return { file, sha256 }
}

export async function pinDownload(
  module: VersionedModule,
  download: ModuleDownload,
  downloadDirectory: string,
): Promise<{ pinned: ModuleDownload; files: DownloadedFiles }> {
  const pin = (architecture: Architecture) =>
    pinArchitecture(architecture, downloadUrl(module, download, architecture), downloadDirectory)
  const [arm64, amd64] = await Promise.all([pin('arm64'), pin('amd64')])
  const { sha512: _replacedChecksum, ...downloadWithoutChecksums } = download
  return {
    pinned: {
      ...downloadWithoutChecksums,
      sha256: { arm64: arm64.sha256, amd64: amd64.sha256 },
    },
    files: { arm64: arm64.file, amd64: amd64.file },
  }
}
