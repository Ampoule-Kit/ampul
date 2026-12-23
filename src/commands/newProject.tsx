import type { CommandDefinition, Invocation } from '../cli/CommandDefinition.ts'
import { containerState } from '../containers/containerState.ts'
import { containerName } from '../containers/naming.ts'
import type { ContainerEngine } from '../engine/ContainerEngine.ts'
import { lanSupport } from '../lan/lanSupport.ts'
import { Problem } from '../problems/Problem.ts'
import { UserCancelled } from '../problems/UserCancelled.ts'
import { projectNameFormatProblem } from '../projects/projectNames.ts'
import { hostCapacity } from '../projects/projectResources.ts'
import { projectExists, saveProject } from '../projects/projectStore.ts'
import { emptyDraft, settingsFromDraft } from '../ui/projectForm/ProjectDraft.ts'
import {
  ProjectForm,
  type ProjectFormResult,
  ProjectFormSummary,
} from '../ui/projectForm/ProjectForm.tsx'
import { showInteractiveScreen } from '../ui/terminal.tsx'
import { connectToEngine } from './shared/engineConnection.tsx'
import { buildProject } from './shared/projectBuild/buildProject.tsx'
import { describeRuntime } from './shared/runtimeDescription.ts'

function validateGivenName(name: string): void {
  const formatProblem = projectNameFormatProblem(name)
  if (formatProblem)
    throw new Problem(`'${name}' cannot be a project name`, { explanation: formatProblem })
  if (projectExists(name)) {
    throw new Problem(`A project named '${name}' already exists`, {
      fixes: [
        { description: 'Change its settings instead', command: `ampul config ${name}` },
        { description: 'Or pick another name', command: 'ampul new' },
      ],
    })
  }
}

async function requireFreeContainerName(engine: ContainerEngine, name: string): Promise<void> {
  if ((await containerState(engine, name)) === 'missing') return
  throw new Problem(`A container named ${containerName(name)} already exists`, {
    explanation: 'It has no ampul settings, so it was probably left behind by an earlier install.',
    fixes: [
      { description: 'Remove it', command: `${engine.commandName} rm -f ${containerName(name)}` },
      { description: 'Or pick another name', command: 'ampul new' },
    ],
  })
}

function requireTerminal(): Problem {
  return new Problem('ampul new needs an interactive terminal', {
    explanation:
      'It asks a few questions about the project, and no terminal is attached to answer them.',
    fixes: [{ description: 'Run it in a terminal window', command: 'ampul new' }],
  })
}

async function run(invocation: Invocation): Promise<number> {
  if (!invocation.interactive) throw requireTerminal()
  const [givenName] = invocation.positionals
  if (givenName) validateGivenName(givenName)

  const engine = await connectToEngine(true)
  const [runtimeDescription, support] = await Promise.all([
    describeRuntime(engine),
    lanSupport(engine),
  ])
  const askForName = !givenName
  const host = engine.sizesEachContainer ? hostCapacity() : undefined

  const result = await showInteractiveScreen<ProjectFormResult | undefined>(
    (finish) => (
      <ProjectForm
        initialDraft={emptyDraft(givenName)}
        askForName={askForName}
        review={{ mode: 'new', runtimeDescription }}
        lanSupport={support}
        host={host}
        runtime={engine.runtime}
        finish={finish}
      />
    ),
    (answer) =>
      answer ? (
        <ProjectFormSummary
          draft={answer.draft}
          askForName={askForName}
          host={host}
          runtime={engine.runtime}
        />
      ) : null,
  )
  if (!result) throw new UserCancelled()

  const project = settingsFromDraft(result.draft)
  await requireFreeContainerName(engine, project.name)
  saveProject(project)
  return buildProject(engine, project, true)
}

export const newProjectCommand: CommandDefinition = {
  name: 'new',
  summary: 'Create a project container, answering a few questions on the way',
  arguments: [
    {
      name: 'name',
      required: false,
      description: 'The project name. When left out, ampul new suggests one from the code.',
    },
  ],
  flags: [],
  description: [
    'Opens a short guided form: where the code comes from (git repositories to clone, folders on this machine to mount, your whole home folder passed through, or nothing: an isolated, empty work folder), the project name, the tools it gets, how many CPUs and how much memory it gets (with Apple container), who can reach its apps: only this machine, or devices on your network too (LAN access), and whether you connect to it over SSH, for editors such as Zed and VS Code. It shows what is about to happen before anything is built.',
    'It then builds the image, creates the container, links your dotfiles in, sets up the tools, git and SSH, and clones or mounts the code into ~/work. Every step shows its progress, and the full output is kept in a log file.',
    'Repositories that need a password or passphrase are cloned afterwards in the terminal, where git can ask for it.',
    'Cloned repositories live only in the container. Push your work before ampul rebuild or ampul rm, which both throw them away. The files of an isolated project live only in the container too, and are deleted the same way. Mounted folders stay on this machine.',
  ],
  examples: [
    { command: 'ampul new', explanation: 'Create a project, choosing everything in the form.' },
    { command: 'ampul new api', explanation: 'Create a project called api.' },
  ],
  seeAlso: ['start', 'config', 'rebuild'],
  run,
}
