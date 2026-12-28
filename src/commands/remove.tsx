import { Text } from 'ink'
import { type CommandDefinition, type Invocation, yesFlag } from '../cli/CommandDefinition.ts'
import { removeContainer } from '../containers/containerCreation.ts'
import { sharedCacheVolume } from '../containers/naming.ts'
import { forgetProjectImages, removeUnusedImages } from '../containers/projectImages.ts'
import { removeProjectVolumes } from '../containers/removal.ts'
import { moduleCatalog } from '../modules/moduleCatalog.ts'
import { moduleVolumes } from '../modules/moduleSelection.ts'
import { codeOnlyInContainer } from '../projects/codeSources.ts'
import { deleteProjectSettings, projectSettingsFile } from '../projects/projectStore.ts'
import { syncHostSshConfig } from '../ssh/hostSshConfig.ts'
import { displayPath } from '../system/platform.ts'
import { LogFile } from '../tasks/LogFile.ts'
import { runTasks } from '../ui/runTasks.tsx'
import { printElement } from '../ui/terminal.tsx'
import { colors, symbols } from '../ui/theme.ts'
import { confirmDestructiveAction } from './shared/confirmation.tsx'
import { connectToEngine } from './shared/engineConnection.tsx'
import { selectProject } from './shared/projectSelection.tsx'

async function run(invocation: Invocation): Promise<number> {
  const engine = await connectToEngine(invocation.interactive)
  const project = await selectProject({
    invocation,
    engine,
    commandName: 'rm',
    question: 'Which project do you want to remove?',
  })
  const cacheIsShared = engine.cacheVolume(project.name).name === sharedCacheVolume
  const codeLost = codeOnlyInContainer(project.codeSource)
  await confirmDestructiveAction({
    invocation,
    commandLine: `ampul rm ${project.name}`,
    title: `Removing ${project.name} cannot be undone.`,
    lost: [
      codeLost ? `The container, with the ${codeLost}` : 'The container',
      'The image, unless another project with the same tools uses it',
      ...moduleVolumes(project, moduleCatalog()).map((volume) => volume.contents),
      ...(cacheIsShared ? [] : ['Its package cache in ~/.cache']),
      `The settings in ${displayPath(projectSettingsFile(project.name))}`,
    ],
    kept: [
      ...(cacheIsShared ? ['The shared package cache, used by your other projects'] : []),
      'Every folder on this machine',
    ],
    yesLabel: `Remove ${project.name}`,
  })

  const result = await runTasks(
    [
      { title: 'Remove the container', run: () => removeContainer(engine, project.name) },
      {
        title: 'Remove the image, unless another project uses it',
        run: (context) => {
          forgetProjectImages(project.name)
          return removeUnusedImages(engine, context)
        },
      },
      {
        title: 'Remove the data the tools kept',
        run: (context) => removeProjectVolumes(engine, project.name, context),
      },
      {
        title: 'Remove the settings',
        run: () => {
          deleteProjectSettings(project.name)
          syncHostSshConfig(engine)
        },
      },
    ],
    new LogFile(project.name, 'remove'),
  )
  if (!result.succeeded) throw result.problem
  printElement(
    <Text>
      <Text color={colors.success}>{symbols.success}</Text> Removed {project.name}.
    </Text>,
  )
  return 0
}

export const removeCommand: CommandDefinition = {
  name: 'rm',
  aliases: ['remove'],
  summary: 'Remove a project: its container, image, data and settings',
  arguments: [
    {
      name: 'project',
      required: false,
      description: 'The project to remove. When left out, ampul rm lets you pick one.',
    },
  ],
  flags: [yesFlag],
  description: [
    'Deletes the project’s container (and with it the cloned repositories or isolated files in ~/work), its image unless another project uses it, the data of containers that ran inside it, and its settings. The shared package cache and every folder on this machine are kept. With Apple container, each project has its own package cache, which goes with it.',
    'It shows exactly what goes before asking you to confirm.',
  ],
  examples: [
    { command: 'ampul rm api', explanation: 'Remove api after confirming.' },
    { command: 'ampul rm api --yes', explanation: 'Remove api without asking.' },
  ],
  seeAlso: ['purge', 'ls'],
  run,
}
