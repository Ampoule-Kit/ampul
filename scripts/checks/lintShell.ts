// Runs shellcheck on every shell script. It is not an npm package, so a machine without it skips
// the check with a note, except in CI, which always has it.
import { execFileSync, spawnSync } from 'node:child_process'
import { environmentVariable } from '../../src/system/environment.ts'
import { listedValues } from '../../src/text/lines.ts'
import { repositoryRoot } from '../shared/repository.ts'

const scripts = listedValues(
  execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '*.sh'], {
    cwd: repositoryRoot,
    encoding: 'utf8',
  }),
)
const result = spawnSync('shellcheck', ['--severity=warning', ...scripts], {
  cwd: repositoryRoot,
  stdio: 'inherit',
})
if (result.error && !environmentVariable('CI')) {
  console.log('shellcheck is not installed, so the shell scripts were not checked.')
} else {
  if (result.error) console.error(`shellcheck did not run: ${result.error.message}`)
  process.exitCode = result.status ?? 1
}
