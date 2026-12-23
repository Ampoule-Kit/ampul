import fs from 'node:fs'
import { catalogPath } from '../catalog/catalogDirectory.ts'
import type { ContainerEngine } from '../engine/ContainerEngine.ts'
import type { ModuleDefinition } from '../modules/ModuleDefinition.ts'
import { moduleCatalog } from '../modules/moduleCatalog.ts'
import { installationOrder } from '../modules/moduleSelection.ts'
import { Problem } from '../problems/Problem.ts'
import type { ProjectSettings } from '../projects/ProjectSettings.ts'
import { resourcePath } from '../resources/resourceDirectory.ts'
import { ampulPaths, homeDirectory } from '../system/platform.ts'
import type { TaskContext } from '../tasks/TaskRunner.ts'
import { outputLines } from '../text/lines.ts'
import { archiveOf, replaceContainerFolder } from './archives.ts'
import { containerHome, containerName, containerUser } from './naming.ts'

const setupStepPrefix = '==> '
const setupWarningPrefix = 'WARNING: '
const failedToolPrefix = 'Failed to install: '
const listedAboveMarker = ' (listed above)'

function specificWarning(warning: string, failedTools: string[]): string {
  if (!warning.includes(listedAboveMarker) || failedTools.length === 0) return warning
  return warning.replace(listedAboveMarker, `: ${failedTools.join(', ')}`)
}

function projectModules(project: ProjectSettings): ModuleDefinition[] {
  return installationOrder(project, moduleCatalog())
}

function containerAmpulFolder(): string {
  return `${containerHome()}/.ampul`
}

async function copyFolderIntoContainer(
  engine: ContainerEngine,
  project: ProjectSettings,
  context: TaskContext,
  hostFolder: string,
  containerFolder: string,
  entries?: string[],
): Promise<void> {
  const { exitCode, errorOutput } = await replaceContainerFolder(
    engine,
    project.name,
    containerFolder,
    archiveOf(hostFolder, entries),
  )
  context.output(errorOutput)
  if (exitCode !== 0) {
    throw new Problem('Your dotfiles and the tools’ setup could not be copied into the container', {
      outputTail: outputLines(errorOutput),
      fixes: [{ description: 'Try the setup again', command: `ampul setup ${project.name}` }],
    })
  }
}

export async function copyDotfilesIntoContainer(
  engine: ContainerEngine,
  project: ProjectSettings,
  context: TaskContext,
): Promise<void> {
  fs.mkdirSync(ampulPaths.dotfiles, { recursive: true })
  await copyFolderIntoContainer(
    engine,
    project,
    context,
    ampulPaths.dotfiles,
    `${containerAmpulFolder()}/dotfiles`,
  )
}

// Of the modules, the setup in the container only reads the setup scripts of the selected ones.
async function copyModulesIntoContainer(
  engine: ContainerEngine,
  project: ProjectSettings,
  context: TaskContext,
): Promise<void> {
  const withSetup = projectModules(project).filter((module) => module.hasSetup)
  if (withSetup.length === 0) return
  await copyFolderIntoContainer(
    engine,
    project,
    context,
    catalogPath('modules'),
    `${containerAmpulFolder()}/modules`,
    withSetup.map((module) => module.id),
  )
}

export async function copyConfigIntoContainer(
  engine: ContainerEngine,
  project: ProjectSettings,
  context: TaskContext,
): Promise<void> {
  await Promise.all([
    copyDotfilesIntoContainer(engine, project, context),
    copyModulesIntoContainer(engine, project, context),
  ])
}

export interface ContainerSetupOptions {
  configOnly?: boolean
}

export async function runContainerSetup(
  engine: ContainerEngine,
  project: ProjectSettings,
  context: TaskContext,
  { configOnly = false }: ContainerSetupOptions = {},
): Promise<void> {
  const setupScript = fs.readFileSync(resourcePath('container', 'setup.sh'))
  const failedTools: string[] = []
  const exitCode = await engine.stream(
    [
      'exec',
      '--interactive',
      '--user',
      containerUser(),
      containerName(project.name),
      'bash',
      '-s',
      '--',
      ...(configOnly ? ['--config-only'] : []),
      homeDirectory,
      ...(configOnly ? [] : projectModules(project).map((module) => module.id)),
    ],
    {
      input: setupScript,
      onOutput: context.output,
      onLine: (line) => {
        if (line.startsWith(setupStepPrefix)) {
          context.detail(line.slice(setupStepPrefix.length))
        } else if (line.startsWith(setupWarningPrefix)) {
          context.warn(specificWarning(line.slice(setupWarningPrefix.length), failedTools))
        } else {
          if (line.startsWith(failedToolPrefix))
            failedTools.push(line.slice(failedToolPrefix.length))
          context.outputLine(line)
        }
      },
    },
  )
  if (exitCode !== 0) {
    throw new Problem('The in-container setup failed', {
      explanation: configOnly
        ? 'Your dotfiles may be only partly linked.'
        : 'The tools, git and SSH may be only partly set up.',
      fixes: [
        {
          description: 'Read the log, then run the setup again',
          command: `ampul setup ${configOnly ? '--config-only ' : ''}${project.name}`,
        },
      ],
    })
  }
}
