import { parseArgs } from 'node:util'
import type { ModuleFileSource } from '../../src/modules/moduleSchema.ts'
import { errorMessage } from '../../src/problems/errorMessage.ts'
import { fail } from '../shared/terminalOutput.ts'
import { updateAptSnapshot, updateUbuntu } from './baseImagePinning.ts'
import { requireRunningEngine } from './containerEngine.ts'
import { buildInstallTestBase, runInstallTest } from './installTest.ts'
import {
  compareVersions,
  latestVersion,
  type VersionTarget,
  versionTargets,
} from './latestVersions.ts'
import {
  moduleExists,
  moduleFilePath,
  moduleIdsInCatalogOrder,
  modulesWithRequirements,
  readBaseImage,
  readModuleSource,
  writeJsonFile,
} from './moduleSources.ts'
import { listPins } from './pinListing.ts'
import { withPinnedVersion } from './versionPinning.ts'

const usage = `Usage: npm run modules:update-version                                  List the modules and what they pin
       npm run modules:update-version -- --outdated                     Also look up the latest version of each
       npm run modules:update-version -- <module> [<version>]           Pin a module to <version>, or to its latest
       npm run modules:update-version -- <module>:<download> [<version>] Pin one named download of a module
       npm run modules:update-version -- <module>@<version-id> [<version>] Pin one version of a module with versions
       npm run modules:update-version -- --all                          Pin every outdated module to its latest
       npm run modules:update-version -- ubuntu <tag>                   Pin the base image to ubuntu:<tag>, and apt to now
       npm run modules:update-version -- apt-snapshot [<id>]            Pin apt to the Ubuntu snapshot <id>, or to now

Options:
  --skip-install-test    Don't test the install in a container

The latest version comes from the module's latestVersion (a page and a pattern) in its
module.json, or else from the latest GitHub release of its download. Set GITHUB_TOKEN
to avoid GitHub's rate limit.

Examples:
  npm run modules:update-version -- my-tool             Pin my-tool to its latest version
  npm run modules:update-version -- my-tool 1.2.3       Pin my-tool to 1.2.3
  npm run modules:update-version -- my-tool:plugin      Pin the download named plugin of my-tool
  npm run modules:update-version -- node@24             Pin Node.js 24 to its latest release

A new line of a tool (such as another LTS release) is a new entry in the versions of its
module.json: copy the entry of the line next to it, change its id, label and latestVersion,
then pin it with this command.`

const validVersion = /^[0-9A-Za-z][0-9A-Za-z.+_-]*$/
function allVersionTargets(): VersionTarget[] {
  return moduleIdsInCatalogOrder().flatMap((moduleId) =>
    versionTargets(moduleId, readModuleSource(moduleId)),
  )
}

let installTestBaseIsBuilt = false

async function testInstall(
  moduleId: string,
  versionIds: (string | undefined)[],
  module: ModuleFileSource,
): Promise<void> {
  const engine = await requireRunningEngine()
  if (!installTestBaseIsBuilt) {
    await buildInstallTestBase(engine, readBaseImage())
    installTestBaseIsBuilt = true
  }
  const readSource = (id: string) => (id === moduleId ? module : readModuleSource(id))
  for (const versionId of versionIds) {
    const steps = modulesWithRequirements([{ moduleId, versionId }], readSource)
    const modulesById = new Map(steps.map((step) => [step.moduleId, readSource(step.moduleId)]))
    await runInstallTest(engine, steps, modulesById, new Map([[moduleId, module]]), module.check)
  }
}

// Pinning a download every version shares tests the install of each version.
function versionsToTest(module: ModuleFileSource, versionId: string | undefined) {
  if (versionId !== undefined) return [versionId]
  return module.versions?.map((version) => version.id) ?? [undefined]
}

function findTarget(target: string): VersionTarget {
  const [moduleId = ''] = target.split(/[:@]/)
  if (!moduleExists(moduleId)) {
    throw new Error(
      `There is no module named '${moduleId}'. Run npm run modules:update-version to list them.`,
    )
  }
  const targets = versionTargets(moduleId, readModuleSource(moduleId))
  const found = targets.find((each) => each.name === target)
  if (found) return found
  if (targets.length === 0) {
    throw new Error(`${moduleId} only installs Ubuntu packages, so there is no version to pin.`)
  }
  throw new Error(
    `${target} has no version of its own. Pin one of: ${targets.map((each) => each.name).join(', ')}.`,
  )
}

async function updateModule(
  target: string,
  requestedVersion: string | undefined,
  skipInstallTest: boolean,
): Promise<void> {
  const versionTarget = findTarget(target)
  const { moduleId, versionId, downloadName, currentVersion } = versionTarget
  let version = requestedVersion
  if (version === undefined) {
    console.log(`==> Looking up the latest version of ${target}`)
    version = await latestVersion(versionTarget)
    console.log(`    ${version}`)
    if (compareVersions(version, currentVersion) <= 0) {
      console.log(`${target} is already at ${currentVersion}, the latest version.`)
      return
    }
  }
  if (!validVersion.test(version)) throw new Error(`'${version}' is not a valid version.`)
  const module = readModuleSource(moduleId)
  console.log(`==> Downloading ${target} ${version} for arm64 and amd64`)
  const pinned = await withPinnedVersion(module, { versionId, downloadName }, version)
  if (!skipInstallTest) await testInstall(moduleId, versionsToTest(pinned, versionId), pinned)
  writeJsonFile(moduleFilePath(moduleId), pinned)
  console.log(
    `Pinned ${target} to ${version} in modules/${moduleId}/module.json. Build it into ampul with npm run cli:install, then apply it with ampul rebuild <project>.`,
  )
}

async function updateEveryOutdatedModule(skipInstallTest: boolean): Promise<void> {
  const failures: string[] = []
  for (const target of allVersionTargets()) {
    try {
      if (!target.lookup) {
        console.log(`Skipping ${target.name}: it does not say where to find its latest version.`)
        continue
      }
      await updateModule(target.name, undefined, skipInstallTest)
    } catch (error) {
      const message = errorMessage(error)
      console.log(`  ${target.name} was not changed: ${message}`)
      failures.push(target.name)
    }
  }
  if (failures.length > 0) {
    console.error(`Not updated: ${failures.join(', ')}. Every other module is up to date.`)
    process.exitCode = 1
  }
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      'skip-install-test': { type: 'boolean', default: false },
      outdated: { type: 'boolean', default: false },
      all: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  })
  if (values.help) {
    console.log(usage)
    return
  }
  const skipInstallTest = values['skip-install-test']
  const [target, version] = positionals
  if (values.all) {
    if (positionals.length > 0) throw new Error('--all updates every module, so name none.')
    await updateEveryOutdatedModule(skipInstallTest)
  } else if (target === undefined) {
    await listPins(values.outdated)
  } else if (positionals.length > 2) {
    console.error(usage)
    process.exitCode = 1
  } else if (target === 'ubuntu') {
    if (version === undefined) throw new Error('Give the Ubuntu tag to pin, such as 26.04.')
    await updateUbuntu(version, skipInstallTest)
  } else if (target === 'apt-snapshot') {
    await updateAptSnapshot(version, skipInstallTest)
  } else {
    await updateModule(target, version, skipInstallTest)
  }
}

try {
  await main()
} catch (error) {
  fail(errorMessage(error), 'Nothing was changed.')
}
