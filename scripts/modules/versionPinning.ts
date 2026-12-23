import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { ModuleDownload, ModuleFileSource } from '../../src/modules/moduleSchema.ts'
import { pinDownload } from './downloadPinning.ts'
import type { PinScope } from './latestVersions.ts'

function withVersion<Scope extends PinScope>(
  scope: Scope,
  downloadName: string | undefined,
  version: string,
): { updated: Scope; downloadsToPin: number[] } {
  const downloads = scope.downloads ?? []
  if (downloadName !== undefined) {
    const index = downloads.findIndex((download) => download.name === downloadName)
    if (index < 0) throw new Error(`This module has no download named '${downloadName}'.`)
    const updatedDownloads = downloads.map((download, downloadIndex) =>
      downloadIndex === index ? { ...download, version } : download,
    )
    return { updated: { ...scope, downloads: updatedDownloads }, downloadsToPin: [index] }
  }
  if (scope.version === undefined) {
    const example = downloads.find((download) => download.name)?.name ?? 'name'
    throw new Error(
      `This module pins each download on its own. Pin one with <module>:<download>, such as <module>:${example}.`,
    )
  }
  const downloadsToPin = downloads.flatMap((download, index) =>
    download.version === undefined ? [index] : [],
  )
  return { updated: { ...scope, version }, downloadsToPin }
}

async function pinDownloads<Scope extends PinScope>(
  scope: Scope,
  downloadIndexes: number[],
): Promise<Scope> {
  const downloadDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'ampul-pin-'))
  try {
    const downloads: ModuleDownload[] = [...(scope.downloads ?? [])]
    for (const index of downloadIndexes) {
      const download = downloads[index]
      if (!download) continue
      downloads[index] = (await pinDownload(scope, download, downloadDirectory)).pinned
    }
    return { ...scope, downloads }
  } finally {
    fs.rmSync(downloadDirectory, { recursive: true, force: true })
  }
}

function pinScope(module: ModuleFileSource, versionId: string | undefined): PinScope {
  if (versionId === undefined) return module
  const version = module.versions?.find((candidate) => candidate.id === versionId)
  if (!version) throw new Error(`This module has no version '${versionId}'.`)
  return version
}

function withPinnedScope(
  module: ModuleFileSource,
  versionId: string | undefined,
  pinned: PinScope,
): ModuleFileSource {
  if (versionId === undefined) return { ...module, ...pinned }
  const versions = module.versions ?? []
  const index = versions.findIndex((version) => version.id === versionId)
  const current = versions[index]
  if (!current) throw new Error(`This module has no version '${versionId}'.`)
  return { ...module, versions: versions.with(index, { ...current, ...pinned }) }
}

// The module with one of its versions or downloads pinned to `version`, checksums included.
export async function withPinnedVersion(
  module: ModuleFileSource,
  target: { versionId: string | undefined; downloadName: string | undefined },
  version: string,
): Promise<ModuleFileSource> {
  const scope = pinScope(module, target.versionId)
  const { updated, downloadsToPin } = withVersion(scope, target.downloadName, version)
  return withPinnedScope(module, target.versionId, await pinDownloads(updated, downloadsToPin))
}
