import { Text } from 'ink'
import type { CommandDefinition, Invocation } from '../cli/CommandDefinition.ts'
import { ampulPaths, displayPath } from '../system/platform.ts'
import { LogFile } from '../tasks/LogFile.ts'
import { pluralize } from '../text/prose.ts'
import { runTasks } from '../ui/runTasks.tsx'
import { printElement } from '../ui/terminal.tsx'
import { colors, symbols } from '../ui/theme.ts'
import { ensureContainerRunning } from './shared/containerAccess.tsx'
import { connectToEngine } from './shared/engineConnection.tsx'
import { configOnlyTask, setupTask } from './shared/projectBuild/buildTasks.ts'
import { selectProject } from './shared/projectSelection.tsx'

async function run(invocation: Invocation): Promise<number> {
  const engine = await connectToEngine(invocation.interactive)
  const project = await selectProject({
    invocation,
    engine,
    commandName: 'setup',
    question: 'Which project do you want to set up again?',
  })
  await ensureContainerRunning(engine, project)
  const configOnly = invocation.flags.has('config-only')
  const task = configOnly ? configOnlyTask(engine, project) : setupTask(engine, project)
  const result = await runTasks([task], new LogFile(project.name, 'setup'))
  if (!result.succeeded) throw result.problem
  printElement(
    <Text>
      <Text color={result.warnings.length > 0 ? colors.warning : colors.success}>
        {result.warnings.length > 0 ? symbols.warning : symbols.success}
      </Text>{' '}
      {configOnly ? 'Dotfiles pushed' : 'Setup finished'}
      {result.warnings.length > 0 ? ` with ${pluralize(result.warnings.length, 'warning')}` : ''}.
    </Text>,
  )
  return 0
}

export const setupCommand: CommandDefinition = {
  name: 'setup',
  summary: 'Copy your dotfiles in again and rerun the setup, keeping the container',
  arguments: [
    {
      name: 'project',
      required: false,
      description: 'The project to set up. When left out, ampul setup lets you pick one.',
    },
  ],
  flags: [
    {
      name: 'config-only',
      short: 'c',
      description:
        'Only push your latest dotfiles and link them, overwriting the files in their place. Tool setups, git and SSH are left alone.',
    },
  ],
  description: [
    `Copies your dotfiles from ${displayPath(ampulPaths.dotfiles)} into the container and links each file into the home folder at the same place, so dotfiles/.bashrc becomes ~/.bashrc. It then runs each tool’s own setup script (modules/<tool>/setup.sh), and links the git and SSH config of this machine.`,
    'Nothing else is touched, so the code in ~/work and running processes are safe. Links to dotfiles you deleted are removed. Run it after changing your dotfiles or your SSH config.',
    'With --config-only, only the dotfiles are copied in, replacing the copy in the container. Each one is linked into the home folder, and any file, folder or link already at its place is overwritten. The tools’ setup scripts, git and SSH are skipped, so it is the quickest way to try a config change.',
    'Adding or removing a tool needs ampul config, then ampul rebuild.',
  ],
  examples: [
    { command: 'ampul setup api', explanation: 'Refresh the dotfiles, tools, git and SSH in api.' },
    {
      command: 'ampul setup -c api',
      explanation: 'Only push your latest dotfiles to api, overwriting what is there.',
    },
  ],
  seeAlso: ['rebuild'],
  run,
}
