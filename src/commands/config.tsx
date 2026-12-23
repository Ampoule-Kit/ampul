import { Text } from 'ink'
import type { CommandDefinition, Invocation } from '../cli/CommandDefinition.ts'
import { containerState } from '../containers/containerState.ts'
import { ensurePortForwarding } from '../forwarding/portForwarding.ts'
import { lanSupport } from '../lan/lanSupport.ts'
import { Problem } from '../problems/Problem.ts'
import { UserCancelled } from '../problems/UserCancelled.ts'
import { hostCapacity } from '../projects/projectResources.ts'
import { saveProject } from '../projects/projectStore.ts'
import { draftFromSettings, settingsFromDraft } from '../ui/projectForm/ProjectDraft.ts'
import {
  ProjectForm,
  type ProjectFormResult,
  ProjectFormSummary,
} from '../ui/projectForm/ProjectForm.tsx'
import { needsRebuild } from '../ui/projectForm/settingsChanges.ts'
import { printElement, showInteractiveScreen } from '../ui/terminal.tsx'
import { colors, symbols } from '../ui/theme.ts'
import { confirmAndRebuild } from './rebuild.tsx'
import { connectToEngine } from './shared/engineConnection.tsx'
import { selectProject } from './shared/projectSelection.tsx'
import { describeRuntime } from './shared/runtimeDescription.ts'

async function run(invocation: Invocation): Promise<number> {
  if (!invocation.interactive) {
    throw new Problem('ampul config needs an interactive terminal', {
      explanation:
        'It walks through the project’s settings, and no terminal is attached to answer.',
    })
  }
  const engine = await connectToEngine(true)
  const original = await selectProject({
    invocation,
    engine,
    commandName: 'config',
    question: 'Which project do you want to change?',
  })
  const [runtimeDescription, support] = await Promise.all([
    describeRuntime(engine),
    lanSupport(engine),
  ])
  const host = engine.sizesEachContainer ? hostCapacity() : undefined

  const result = await showInteractiveScreen<ProjectFormResult | undefined>(
    (finish) => (
      <ProjectForm
        initialDraft={draftFromSettings(original)}
        askForName={false}
        review={{ mode: 'config', runtimeDescription, originalSettings: original }}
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
          askForName={false}
          host={host}
          runtime={engine.runtime}
        />
      ) : null,
  )
  if (!result) throw new UserCancelled()

  const updated = settingsFromDraft(result.draft)
  saveProject(updated)
  if (result.action === 'save-and-rebuild') {
    return confirmAndRebuild(engine, updated, { ...invocation, flags: new Set(['yes']) })
  }
  if ((await containerState(engine, updated.name)) === 'running') {
    await ensurePortForwarding(engine, updated.name)
  }
  if (!needsRebuild(original, updated, support, host)) {
    printElement(
      <Text>
        <Text color={colors.success}>{symbols.success}</Text> Saved and applied.{' '}
        <Text color={colors.muted}>
          See who can reach each port with{' '}
          <Text color={colors.accent}>ampul ports {updated.name}</Text>
        </Text>
      </Text>,
    )
    return 0
  }
  printElement(
    <Text>
      <Text color={colors.success}>{symbols.success}</Text> Saved.{' '}
      <Text color={colors.muted}>
        Apply the changes with <Text color={colors.accent}>ampul rebuild {updated.name}</Text>
      </Text>
    </Text>,
  )
  return 0
}

export const configCommand: CommandDefinition = {
  name: 'config',
  summary:
    'Change where a project’s code comes from, its tools, its CPUs and memory, who can reach its apps, or SSH access',
  arguments: [
    {
      name: 'project',
      required: false,
      description: 'The project to change. When left out, ampul config lets you pick one.',
    },
  ],
  flags: [],
  description: [
    'Opens the same form as ampul new, filled in with the project’s current settings. The review at the end marks what changed.',
    'Changes to the code, tools, CPUs, memory or SSH access apply when the container is rebuilt. You can rebuild right away from the review, or later with ampul rebuild.',
    'A change to who can reach the apps (LAN access) applies to the container right away on macOS. On Linux, it applies when the container is rebuilt.',
  ],
  examples: [
    {
      command: 'ampul config api',
      explanation: 'Add or remove tools in api.',
    },
  ],
  seeAlso: ['rebuild', 'new'],
  run,
}
