import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { isArchiveFile } from '../../../src/modules/downloadUrls.ts'
import type { LatestVersionSource, ModuleDownload } from '../../../src/modules/moduleSchema.ts'
import { executablesIn, installedPaths } from '../archiveContents.ts'
import { type DownloadedFiles, pinDownload } from '../downloadPinning.ts'
import { askUntilValid } from '../prompts.ts'
import { simpleNameProblem } from './moduleQuestions.ts'

const validVersion = /^[0-9A-Za-z][0-9A-Za-z.+_-]*$/
const unsafeUrlCharacters = /[\s"`$\\]/

function urlTemplateProblem(url: string): string | undefined {
  if (!url.startsWith('https://')) return 'The URL must start with https://.'
  if (!url.includes('{arch}')) return 'The URL must contain {arch}.'
  if (unsafeUrlCharacters.test(url)) {
    return 'The URL can’t contain spaces, quotes, backticks, $ or backslashes.'
  }
  return undefined
}

function regularExpressionProblem(text: string): string | undefined {
  try {
    const capturing = new RegExp(`${text}|`).exec('')?.length ?? 0
    return capturing > 1 ? undefined : 'Capture the version in ( ).'
  } catch {
    return 'That is not a valid regular expression.'
  }
}

async function askLatestVersionSource(url: string): Promise<LatestVersionSource | undefined> {
  if (url.startsWith('https://github.com/') && url.includes('/releases/download/')) {
    console.log('  The latest version will be looked up in its GitHub releases.')
    return undefined
  }
  const page = await askUntilValid(
    'A page that lists its versions, so updates can find the latest (- to skip)',
    (text) => (text === '-' || text.startsWith('https://') ? undefined : 'Use an https:// URL.'),
    '-',
  )
  if (page === '-') return undefined
  const match = await askUntilValid(
    'A regular expression that captures a version on that page, such as tool-([0-9.]+)\\.tar',
    regularExpressionProblem,
  )
  return { url: page, match }
}

interface RequestedDownload {
  version: string
  download: ModuleDownload
  latestVersion: LatestVersionSource | undefined
}

export async function askDownload(moduleId: string): Promise<RequestedDownload> {
  const version = await askUntilValid('Version to pin (for example 1.2.3)', (text) =>
    validVersion.test(text) ? undefined : `'${text}' is not a valid version.`,
  )
  console.log('Download URL, with {version} and {arch} where they go, for example:')
  console.log(
    '  https://github.com/owner/tool/releases/download/v{version}/tool-{version}-linux-{arch}.tar.gz',
  )
  console.log(
    '  {version:major}, {version:url} and {version:underscored} are there for versions such as 25.0.5+2.',
  )
  const url = await askUntilValid('Download URL', urlTemplateProblem)
  const latestVersion = await askLatestVersionSource(url)
  const arm64 = await askUntilValid('What {arch} is for 64-bit ARM', simpleNameProblem, 'aarch64')
  const amd64 = await askUntilValid(
    'What {arch} is for 64-bit Intel/AMD',
    simpleNameProblem,
    'x86_64',
  )
  return {
    version,
    download: { url, architectures: { arm64, amd64 }, installTo: `/opt/${moduleId}` },
    latestVersion,
  }
}

async function askArchiveCommands(files: DownloadedFiles): Promise<string[]> {
  const candidates = executablesIn(files.arm64)
  if (candidates.length > 0) {
    console.log('Executables in the archive:')
    for (const candidate of candidates.slice(0, 20)) console.log(`  ${candidate}`)
  }
  const pathsInBothArchives = new Set(installedPaths(files.arm64)).intersection(
    new Set(installedPaths(files.amd64)),
  )
  const answer = await askUntilValid(
    'Executables to put on the PATH, space-separated',
    (text) => {
      const missing = text.split(/\s+/).filter((entry) => !pathsInBothArchives.has(entry))
      return missing.length > 0 ? `Not in both archives: ${missing.join(' ')}` : undefined
    },
    candidates[0] ?? '',
  )
  return answer.split(/\s+/)
}

export async function pinAndDescribeDownload(
  moduleId: string,
  requested: RequestedDownload,
): Promise<{ download: ModuleDownload; commandNames: string[] }> {
  const downloadDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'ampul-add-module-'))
  try {
    console.log(`==> Downloading ${moduleId} ${requested.version} for arm64 and amd64`)
    const { pinned, files } = await pinDownload(
      { version: requested.version },
      requested.download,
      downloadDirectory,
    )
    if (isArchiveFile(files.arm64)) {
      const commands = await askArchiveCommands(files)
      return { download: { ...pinned, commands }, commandNames: commands }
    }
    const fileName = await askUntilValid(
      'Command name to install it as',
      simpleNameProblem,
      moduleId,
    )
    return { download: { ...pinned, fileName, commands: [fileName] }, commandNames: [fileName] }
  } finally {
    fs.rmSync(downloadDirectory, { recursive: true, force: true })
  }
}
