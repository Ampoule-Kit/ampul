import {
  type CommandDefinition,
  type FlagDefinition,
  type Invocation,
  yesFlag,
} from '../cli/CommandDefinition.ts'
import { containerState } from '../containers/containerState.ts'
import { sharedCacheVolume } from '../containers/naming.ts'
import type { ContainerEngine } from '../engine/ContainerEngine.ts'
import { moduleCatalog } from '../modules/moduleCatalog.ts'
import { moduleVolumes } from '../modules/moduleSelection.ts'
import { codeOnlyInContainer } from '../projects/codeSources.ts'
import type { ProjectSettings } from '../projects/ProjectSettings.ts'
import { confirmDestructiveAction } from './shared/confirmation.tsx'
import { connectToEngine } from './shared/engineConnection.tsx'
import { buildProject } from './shared/projectBuild/buildProject.tsx'
import { selectProject } from './shared/projectSelection.tsx'

const freshFlag: FlagDefinition = {
  name: 'fresh',
  description:
    'Build every layer of the image again instead of reusing what did not change. Use it when a tool in the image is broken.',
}

export async function confirmAndRebuild(
  engine: ContainerEngine,
  project: ProjectSettings,
  invocation: Invocation,
): Promise<number> {
  const codeLost = codeOnlyInContainer(project.codeSource)
  if ((await containerState(engine, project.name)) !== 'missing') {
    await confirmDestructiveAction({
      invocation,
      commandLine: `ampul rebuild ${project.name}`,
      title: `Rebuilding recreates ${project.name} from scratch.`,
      lost: [
        ...(codeLost ? [`The ${codeLost}`] : []),
        'Anything else you changed inside the container',
      ],
      kept: [
        ...(codeLost ? [] : ['The folders mounted in ~/work, which stay on this machine']),
        engine.cacheVolume(project.name).name === sharedCacheVolume
          ? 'The shared package cache (everything in ~/.cache)'
          : 'The package cache (everything in ~/.cache)',
        ...moduleVolumes(project, moduleCatalog()).map((volume) => volume.contents),
        'The project settings',
      ],
      yesLabel: 'Rebuild',
    })
  }
  return buildProject(engine, project, invocation.interactive, {
    fresh: invocation.flags.has(freshFlag.name),
  })
}

async function run(invocation: Invocation): Promise<number> {
  const engine = await connectToEngine(invocation.interactive)
  const project = await selectProject({
    invocation,
    engine,
    commandName: 'rebuild',
    question: 'Which project do you want to rebuild?',
  })
  return confirmAndRebuild(engine, project, invocation)
}

export const rebuildCommand: CommandDefinition = {
  name: 'rebuild',
  summary: 'Rebuild the image and recreate the container with fresh code',
  arguments: [
    {
      name: 'project',
      required: false,
      description: 'The project to rebuild. When left out, ampul rebuild lets you pick one.',
    },
  ],
  flags: [yesFlag, freshFlag],
  description: [
    'Builds the image again with the project’s current settings and pinned tool versions, replaces the container, sets it up and fetches the code again. Use it after ampul config, after pinning a new tool version, or when a container is broken.',
    'When the tools and their versions did not change, the image is not built again and only the container is replaced. Otherwise layers that did not change are reused, and only new versions are downloaded.',
    'Images no project uses any more are removed afterwards.',
    'The container is thrown away, and cloned repositories in ~/work with it: push your work first. The files of an isolated project go too. Mounted folders stay on this machine.',
  ],
  examples: [
    { command: 'ampul rebuild api', explanation: 'Rebuild api after confirming.' },
    {
      command: 'ampul rebuild api --yes',
      explanation: 'Rebuild without asking, for example from a script.',
    },
    {
      command: 'ampul rebuild api --fresh',
      explanation: 'Install every tool in the image again.',
    },
  ],
  seeAlso: ['config', 'setup'],
  run,
}
