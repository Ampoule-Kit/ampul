import type { ContainerEngine } from '../../../src/engine/ContainerEngine.ts'
import { listedValues } from '../../../src/text/lines.ts'
import { installTestBaseImage } from '../installTest.ts'
import { readBaseImage } from '../moduleSources.ts'
import { askUntilValid } from '../prompts.ts'

const validPackageName = /^[a-z0-9][a-z0-9+.-]+$/

async function missingUbuntuPackages(
  engine: ContainerEngine,
  packages: string[],
): Promise<string[]> {
  const { stdout } = await engine.capture([
    'run',
    '--rm',
    installTestBaseImage,
    'bash',
    '-c',
    'apt-get update -qq >/dev/null; for package in "$@"; do apt-cache show --no-all-versions "$package" >/dev/null 2>&1 || echo "$package"; done',
    'check-packages',
    ...packages,
  ])
  return listedValues(stdout)
}

export async function askPackages(engine: ContainerEngine): Promise<string[]> {
  for (;;) {
    const packages = (
      await askUntilValid('Ubuntu packages, space-separated', (text) => {
        const invalid = text.split(/\s+/).filter((name) => !validPackageName.test(name))
        return invalid.length > 0 ? `Not valid package names: ${invalid.join(' ')}` : undefined
      })
    ).split(/\s+/)
    console.log(`==> Checking the packages exist in ${readBaseImage().image.replace(/@.*/, '')}`)
    const missing = await missingUbuntuPackages(engine, packages)
    if (missing.length === 0) return packages
    console.log(`  Not found in Ubuntu: ${missing.join(' ')}`)
  }
}
