import { Box, Text } from 'ink'
import { useState } from 'react'
import { type LanSupport, sharedNetworkConflict } from '../../lan/lanSupport.ts'
import { moduleCatalog } from '../../modules/moduleCatalog.ts'
import { privilegedModuleLabels } from '../../modules/moduleSelection.ts'
import type { ProjectSettings } from '../../projects/ProjectSettings.ts'
import type { HostCapacity } from '../../projects/projectResources.ts'
import { describeTools, describeVersions } from '../../projects/projectSummary.ts'
import { joinInProse } from '../../text/prose.ts'
import { Question } from '../components/Question.tsx'
import { SelectList, type SelectOption } from '../components/SelectList.tsx'
import type { StepControls } from '../components/Wizard.tsx'
import { colorOrTerminalDefault, colors, symbols } from '../theme.ts'
import { isolatedWarning } from './isolatedWarning.ts'
import { type ProjectDraft, settingsFromDraft } from './ProjectDraft.ts'
import { plannedSteps } from './plannedSteps.ts'
import {
  codeSourceText,
  hasChanged,
  needsRebuild,
  networkText,
  resourcesText,
  sshText,
} from './settingsChanges.ts'

export type ProjectFormAction = 'create' | 'save' | 'save-and-rebuild'

export interface ReviewContext {
  mode: 'new' | 'config'
  runtimeDescription: string
  lanSupport: LanSupport
  host: HostCapacity | undefined
  originalSettings?: ProjectSettings
  editableSteps: { id: string; title: string }[]
  onAction: (action: ProjectFormAction, draft: ProjectDraft) => void
}

type ReviewChoice = ProjectFormAction | 'change' | 'cancel'

function SummaryRow({
  label,
  value,
  changed,
}: {
  label: string
  value: string
  changed?: boolean
}) {
  return (
    <Box>
      <Box width={10}>
        <Text color={colors.muted}>{label}</Text>
      </Box>
      <Text {...colorOrTerminalDefault(changed ? colors.warning : undefined)}>
        {value}
        {changed ? '  (changed)' : ''}
      </Text>
    </Box>
  )
}

function reviewChoices(
  mode: ReviewContext['mode'],
  rebuildNeeded: boolean,
): SelectOption<ReviewChoice>[] {
  if (mode === 'new') {
    return [
      { value: 'create', label: 'Create the project' },
      { value: 'change', label: 'Change an answer' },
      { value: 'cancel', label: 'Cancel', tone: 'danger' },
    ]
  }
  if (!rebuildNeeded) {
    return [
      {
        value: 'save',
        label: 'Save',
        description: 'Applies to the container right away, without a rebuild.',
      },
      { value: 'change', label: 'Change an answer' },
      { value: 'cancel', label: 'Discard the changes', tone: 'danger' },
    ]
  }
  return [
    {
      value: 'save-and-rebuild',
      label: 'Save and rebuild now',
      description:
        'Recreates the container with the new settings. Files stored only in the container are lost, including unpushed work in cloned repositories.',
    },
    {
      value: 'save',
      label: 'Save, rebuild later',
      description:
        'The changes apply the next time you run ampul rebuild. The container keeps running as it is.',
    },
    { value: 'change', label: 'Change an answer' },
    { value: 'cancel', label: 'Discard the changes', tone: 'danger' },
  ]
}

interface SummaryLine {
  label: string
  describe: (project: ProjectSettings) => string
}

function summaryLines(project: ProjectSettings, host: HostCapacity | undefined): SummaryLine[] {
  return [
    { label: 'Code', describe: codeSourceText },
    { label: 'Tools', describe: describeTools },
    ...(describeVersions(project) ? [{ label: 'Versions', describe: describeVersions }] : []),
    ...(host ? [{ label: 'Resources', describe: resourcesText(host) }] : []),
    { label: 'Network', describe: networkText },
    { label: 'SSH', describe: sshText },
  ]
}

export function ReviewStep({
  draft,
  jumpTo,
  cancel,
  context,
}: StepControls<ProjectDraft> & { context: ReviewContext }) {
  const [choosingAnswer, setChoosingAnswer] = useState(false)
  const project = settingsFromDraft(draft)
  const privilegedLabels = privilegedModuleLabels(project, moduleCatalog())
  const original = context.originalSettings
  const lanConflict = project.lan.enabled
    ? sharedNetworkConflict(context.lanSupport, project)
    : undefined

  if (choosingAnswer) {
    return (
      <Question title="Which answer do you want to change?">
        <SelectList
          options={context.editableSteps.map((step) => ({ value: step.id, label: step.title }))}
          onSelect={jumpTo}
          onCancel={() => setChoosingAnswer(false)}
        />
      </Question>
    )
  }

  return (
    <Question
      title={
        context.mode === 'new'
          ? `Ready to create ${project.name}`
          : `Save the changes to ${project.name}?`
      }
    >
      <Box flexDirection="column">
        {summaryLines(project, context.host).map(({ label, describe }) => (
          <SummaryRow
            key={label}
            label={label}
            value={describe(project)}
            changed={hasChanged(original, describe, project)}
          />
        ))}
        <SummaryRow label="Runtime" value={context.runtimeDescription} />
      </Box>
      {context.mode === 'new' && (
        <Box flexDirection="column" marginTop={1}>
          <Text bold>What happens next</Text>
          {plannedSteps(project).map((step, index) => (
            <Box key={step}>
              <Box width={3} flexShrink={0}>
                <Text color={colors.accent}>{index + 1}.</Text>
              </Box>
              <Text>{step}</Text>
            </Box>
          ))}
        </Box>
      )}
      {project.codeSource.kind === 'isolated' && (
        <Box marginTop={1}>
          <Text color={colors.warning}>
            {symbols.warning} {isolatedWarning}
          </Text>
        </Box>
      )}
      {lanConflict && (
        <Box marginTop={1}>
          <Text color={colors.warning}>
            {symbols.warning} LAN access stays off. {lanConflict}
          </Text>
        </Box>
      )}
      {privilegedLabels.length > 0 && (
        <Box marginTop={1}>
          <Text color={colors.warning}>
            {symbols.warning} {joinInProse(privilegedLabels)}{' '}
            {privilegedLabels.length === 1 ? 'needs' : 'need'} the container to run privileged.
          </Text>
        </Box>
      )}
      <Box marginTop={1} flexDirection="column">
        <SelectList<ReviewChoice>
          options={reviewChoices(
            context.mode,
            needsRebuild(original, project, context.lanSupport, context.host),
          )}
          onSelect={(choice) => {
            if (choice === 'change') setChoosingAnswer(true)
            else if (choice === 'cancel') cancel()
            else context.onAction(choice, draft)
          }}
          onCancel={() => setChoosingAnswer(true)}
          cancelLabel="change an answer"
        />
      </Box>
    </Question>
  )
}
