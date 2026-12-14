// Prints every download whose checksum for <arch> differs from HEAD, one per line:
// target|url|sha256|fileName|commands (comma separated, relative to installTo)
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'

const [repo, arch] = process.argv.slice(2)
if (!repo || !arch) throw new Error('usage: changed-downloads.mjs <repo> <arm64|amd64>')

const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' })

function expand(text, version, architecture) {
  return text
    .replaceAll('{version}', version)
    .replaceAll('{version:major}', version.split('.')[0])
    .replaceAll('{version:url}', version.replaceAll('+', '%2B'))
    .replaceAll('{version:underscored}', version.replaceAll('+', '_'))
    .replaceAll('{arch}', architecture)
}

const changed = git('diff', '--name-only', 'HEAD', '--', 'modules')
  .split('\n')
  .filter((file) => file.endsWith('module.json'))

for (const file of changed) {
  const module = JSON.parse(fs.readFileSync(`${repo}/${file}`, 'utf8'))
  let before = ''
  try {
    before = git('show', `HEAD:${file}`)
  } catch {}
  const id = file.split('/')[1]
  const scopes = [
    { name: id, scope: module },
    ...(module.versions ?? []).map((version) => ({ name: `${id}@${version.id}`, scope: version })),
  ]
  for (const { name, scope } of scopes) {
    for (const download of scope.downloads ?? []) {
      const sha = download.sha256?.[arch]
      if (!sha || before.includes(sha)) continue
      const version = download.version ?? scope.version ?? module.version
      const architecture = download.architectures[arch]
      const commands = (download.commands ?? []).map((command) =>
        expand(typeof command === 'string' ? command : command.path, version, architecture),
      )
      const target = download.name ? `${name}:${download.name}` : name
      console.log(
        [target, expand(download.url, version, architecture), sha, download.fileName ?? '', commands.join(',')].join('|'),
      )
    }
  }
}
