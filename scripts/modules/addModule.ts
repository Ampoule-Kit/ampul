import fs from 'node:fs'
import path from 'node:path'
import type { ContainerEngine } from '../../src/engine/ContainerEngine.ts'
import type {
  LatestVersionSource,
  ModuleDownload,
  ModuleFileSource,
} from '../../src/modules/moduleSchema.ts'
import { errorMessage } from '../../src/problems/errorMessage.ts'
import { fail } from '../shared/terminalOutput.ts'
import { requireRunningEngine } from './containerEngine.ts'
import { buildInstallTestBase, runInstallTest } from './installTest.ts'
import {
  catalogFile,
  moduleFilePath,
  modulesWithRequirements,
  readBaseImage,
  readCatalog,
  readModuleSource,
  writeJsonFile,
} from './moduleSources.ts'
import { askUntilValid, askYesOrNo, closePrompts } from './prompts.ts'
import { askDownload, pinAndDescribeDownload } from './questions/downloadQuestions.ts'
import { askModuleIds, askSection, moduleIdProblem } from './questions/moduleQuestions.ts'
import { askPackages } from './questions/packageQuestions.ts'

interface InstallChoice {
  packages: string[]
  version: string | undefined
  latestVersion: LatestVersionSource | undefined
  download: ModuleDownload | undefined
  commandNames: string[]
}

async function askInstallChoice(engine: ContainerEngine, moduleId: string): Promise<InstallChoice> {
  console.log('How is it installed?')
  console.log('  1) Ubuntu packages (apt)')
  console.log(
    '  2) A release download (an archive or a single executable), pinned by version and checksum',
  )
  const method = await askUntilValid(
    'Choose 1 or 2',
    (text) => (text === '1' || text === '2' ? undefined : 'Answer 1 or 2.'),
    '2',
  )
  if (method === '1') {
    return {
      packages: await askPackages(engine),
      version: undefined,
      latestVersion: undefined,
      download: undefined,
      commandNames: [],
    }
  }
  const requested = await askDownload(moduleId)
  const { download, commandNames } = await pinAndDescribeDownload(moduleId, requested)
  return {
    packages: [],
    version: requested.version,
    latestVersion: requested.latestVersion,
    download,
    commandNames,
  }
}

interface Relations {
  requires: string[]
  mutuallyExclusiveWith: string[]
}

function moduleSource(
  texts: { label: string; description: string },
  selectedByDefault: boolean,
  relations: Relations,
  install: InstallChoice,
  check: string,
): ModuleFileSource {
  const { requires, mutuallyExclusiveWith } = relations
  return {
    label: texts.label,
    description: texts.description,
    ...(install.version === undefined ? {} : { version: install.version }),
    ...(install.latestVersion ? { latestVersion: install.latestVersion } : {}),
    selectedByDefault,
    ...(requires.length > 0 ? { requires } : {}),
    ...(mutuallyExclusiveWith.length > 0 ? { mutuallyExclusiveWith } : {}),
    ...(install.packages.length > 0 ? { packages: install.packages } : {}),
    ...(install.download ? { downloads: [install.download] } : {}),
    check,
  }
}

function catalogWithModule(section: string, moduleId: string) {
  const catalog = readCatalog()
  const hasSection = catalog.sections.some((existing) => existing.title === section)
  return {
    sections: hasSection
      ? catalog.sections.map((existing) =>
          existing.title === section
            ? { ...existing, modules: [...existing.modules, moduleId] }
            : existing,
        )
      : [...catalog.sections, { title: section, modules: [moduleId] }],
  }
}

function printNextSteps(moduleId: string, section: string): void {
  console.log(`
Added the ${moduleId} module:
  modules/${moduleId}/module.json (new)
  modules/catalog.json, in the ${section} section

To go further, add to modules/${moduleId}/:
  config/     files linked into the container's home, such as config/.config/${moduleId}/ or config/.bashrc.d/${moduleId}.sh
  setup.sh    runs in the container after the config is linked, with step and warn available
  install.sh  runs at image build after the packages and downloads, for anything else
  start.sh    runs each time the container starts, for services the tool needs
and see modules/README.md for every field of module.json, such as environment and container.

Then run npm run cli:install so ampul offers it. Add it to a project with: ampul config <project>, then ampul rebuild <project>`)
}

async function addModule(): Promise<void> {
  const engine = await requireRunningEngine()
  await buildInstallTestBase(engine, readBaseImage())
  const moduleId = await askUntilValid(
    'Module name, in lowercase (for example my-tool)',
    moduleIdProblem,
  )
  const label = await askUntilValid(
    'Label shown by ampul new (for example My Tool)',
    () => undefined,
  )
  const description = await askUntilValid(
    'One sentence ampul new shows to explain it (for example The my-tool command and its plugins)',
    () => undefined,
  )
  const section = await askSection()
  const selectedByDefault = await askYesOrNo('Select it for new projects by default?', false)
  const requires = await askModuleIds('Modules it needs')
  const mutuallyExclusiveWith = await askModuleIds(
    'Modules it is mutually exclusive with, so they are never selected together',
  )
  const install = await askInstallChoice(engine, moduleId)
  const suggestedCheck = install.commandNames[0]
    ? `${install.commandNames[0].split('/').at(-1) ?? ''} --version`
    : ''
  const check = await askUntilValid(
    'Command that proves it works after installing',
    () => undefined,
    suggestedCheck,
  )
  closePrompts()

  const module = moduleSource(
    { label, description },
    selectedByDefault,
    { requires, mutuallyExclusiveWith },
    install,
    check,
  )
  const requiredSteps = modulesWithRequirements(
    requires.map((id) => ({ moduleId: id, versionId: undefined })),
  )
  const modulesById = new Map(
    requiredSteps.map((step) => [step.moduleId, readModuleSource(step.moduleId)]),
  )
  await runInstallTest(
    engine,
    [...requiredSteps, { moduleId, versionId: undefined }],
    modulesById,
    new Map([[moduleId, module]]),
    check,
  )

  fs.mkdirSync(path.dirname(moduleFilePath(moduleId)), { recursive: true })
  writeJsonFile(moduleFilePath(moduleId), module)
  writeJsonFile(catalogFile, catalogWithModule(section, moduleId))
  printNextSteps(moduleId, section)
}

try {
  await addModule()
} catch (error) {
  closePrompts()
  fail(errorMessage(error), 'Nothing was changed.')
}
