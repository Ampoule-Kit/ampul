import { execFileSync } from 'node:child_process'

interface ArchiveEntry {
  permissions: string
  path: string
}

const zipArchive = /\.zip$/
const executablePermissions = /^[-h]..x/
const leadingDotSlash = /^\.\//
const trailingSlash = /\/$/
// A listing of a large archive, such as an SDK, is several megabytes.
const largestListingBytes = 256 * 1024 * 1024
// Permissions, then everything up to the time, then the path, which may hold spaces. A link also
// names its target, after an arrow: "link -> file" for a symbolic one, "link to file" for a hard one.
const tarLine = /^([-dlh]\S+)\s.*?\d{4}-\d{2}-\d{2} \d{2}:\d{2}(?::\d{2})? (.*)$/
const zipLine = /^([-dl]\S+)\s.*? \d{2}-[A-Za-z]{3}-\d{2} \d{2}:\d{2} (.*)$/
const linkTargets: Record<string, RegExp> = { l: / -> .*$/, h: / link to .*$/ }

function entryPath(permissions: string, listedPath: string): string {
  const linkTarget = linkTargets[permissions.charAt(0)]
  const withoutTarget = linkTarget ? listedPath.replace(linkTarget, '') : listedPath
  return withoutTarget.replace(leadingDotSlash, '').replace(trailingSlash, '')
}

export function parseListing(listing: string, format: 'tar' | 'zip'): ArchiveEntry[] {
  const pattern = format === 'zip' ? zipLine : tarLine
  return listing
    .split('\n')
    .flatMap((line) => {
      const [, permissions, listedPath] = pattern.exec(line) ?? []
      return permissions && listedPath
        ? [{ permissions, path: entryPath(permissions, listedPath) }]
        : []
    })
    .filter((entry) => entry.path !== '' && entry.path !== '.')
}

function listedEntries(archive: string): ArchiveEntry[] {
  const options = { encoding: 'utf8', maxBuffer: largestListingBytes } as const
  return zipArchive.test(archive)
    ? parseListing(execFileSync('unzip', ['-Z', archive], options), 'zip')
    : parseListing(execFileSync('tar', ['-tvf', archive], options), 'tar')
}

function withoutSingleTopLevelFolder(entries: ArchiveEntry[]): ArchiveEntry[] {
  const topLevelNames = new Set(entries.map((entry) => entry.path.split('/')[0]))
  const [onlyTopLevelName] = topLevelNames
  const isWrappedInOneFolder =
    topLevelNames.size === 1 && entries.some((entry) => entry.path.includes('/'))
  if (!isWrappedInOneFolder || onlyTopLevelName === undefined) return entries
  const folderPrefix = `${onlyTopLevelName}/`
  return entries
    .filter((entry) => entry.path !== onlyTopLevelName)
    .map((entry) => ({
      permissions: entry.permissions,
      path: entry.path.slice(folderPrefix.length),
    }))
}

export function installedPaths(archive: string): string[] {
  return withoutSingleTopLevelFolder(listedEntries(archive)).map((entry) => entry.path)
}

export function executablesIn(archive: string): string[] {
  return withoutSingleTopLevelFolder(listedEntries(archive))
    .filter((entry) => executablePermissions.test(entry.permissions))
    .map((entry) => entry.path)
}
