import { Box, Text } from 'ink'
import { useState } from 'react'
import { imageName } from '../../containers/naming.ts'
import { changesNeedRebuild, type LanSupport, sharedNetworkConflict } from '../../lan/lanSupport.ts'
import { moduleCatalog } from '../../modules/moduleCatalog.ts'
import { installationOrder, privilegedModuleLabels } from '../../modules/moduleSelection.ts'
import { describeCodeSource } from '../../projects/codeSources.ts'
import type { CodeSource, ProjectSettings } from '../../projects/ProjectSettings.ts'
import {
  describeResources,
  type HostCapacity,
  projectResources,
} from '../../projects/projectResources.ts'
import { describeTools, describeVersions } from '../../projects/projectSummary.ts'
import { sshHostName } from '../../ssh/hostSshConfig.ts'
import { joinInProse, pluralize } from '../../text/prose.ts'
import { Question } from '../components/Question.tsx'
import { SelectList, type SelectOption } from '../components/SelectList.tsx'
import type { StepControls } from '../components/Wizard.tsx'
import { colorOrTerminalDefault, colors, symbols } from '../theme.ts'
import { type ProjectDraft, settingsFromDraft } from './ProjectDraft.ts'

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

function setupStepDescription(project: ProjectSettings): string {
  const toolsWithSetup = installationOrder(project, moduleCatalog())
    .filter((module) => module.hasSetup)
    .map((module) => module.label)
  const toolSetup = toolsWithSetup.length > 0 ? `, then set up ${joinInProse(toolsWithSetup)}` : ''
  const sshHost = project.ssh
    ? ` Add the host ${sshHostName(project.name)} to your SSH config on this machine.`
    : ''
  return `Link your dotfiles, and your git and SSH config${toolSetup}.${sshHost}`
}

function codeStepDescription(source: CodeSource): string {
  if (source.kind === 'repositories') {
    return `Clone ${pluralize(source.repositories.length, 'repository', 'repositories')} into ~/work.`
  }
  if (source.kind === 'folders') {
    return `Mount ${pluralize(source.folders.length, 'folder')} from this machine into ~/work.`
  }
  return 'Mount your home folder from this machine at ~/work.'
}

function containerStepDescription(project: ProjectSettings): string {
  return project.lan.enabled
    ? 'Create the container. Every port an app listens on in it is forwarded to localhost on this machine, and opened to your network when the app listens on all addresses.'
    : 'Create the container. Every port an app listens on in it is forwarded to localhost on this machine.'
}

function plannedSteps(project: ProjectSettings): string[] {
  return [
    `Build the image ${imageName(project.name)}. The first build downloads every tool and takes a few minutes; later builds reuse the cache.`,
    containerStepDescription(project),
    setupStepDescription(project),
    codeStepDescription(project.codeSource),
  ]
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
        'Recreates the container with the new settings. Unpushed work in cloned repositories is lost.',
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

function hasChanged(
  original: ProjectSettings | undefined,
  describe: (project: ProjectSettings) => string,
  current: ProjectSettings,
) {
  return original !== undefined && describe(original) !== describe(current)
}

function codeSourceText(settings: ProjectSettings): string {
  return describeCodeSource(settings.codeSource)
}

function networkText(settings: ProjectSettings): string {
  return settings.lan.enabled ? 'This machine and devices on your network' : 'Only this machine'
}

function sshText(settings: ProjectSettings): string {
  return settings.ssh ? `Yes, as ssh ${sshHostName(settings.name)}` : 'No'
}

function resourcesText(host: HostCapacity): (settings: ProjectSettings) => string {
  return (settings) =>
    describeResources(
      projectResources(settings, installationOrder(settings, moduleCatalog()), host),
    )
}

const textsThatNeedRebuild = [codeSourceText, describeTools, describeVersions, sshText]

export function needsRebuild(
  original: ProjectSettings | undefined,
  current: ProjectSettings,
  lanSupport: LanSupport,
  host?: HostCapacity,
) {
  const changesThatNeedRebuild = [
    ...textsThatNeedRebuild,
    ...(changesNeedRebuild(lanSupport) ? [networkText] : []),
    ...(host ? [resourcesText(host)] : []),
  ]
  return (
    original === undefined ||
    changesThatNeedRebuild.some((describe) => hasChanged(original, describe, current))
  )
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
        <SummaryRow
          label="Code"
          value={codeSourceText(project)}
          changed={hasChanged(original, codeSourceText, project)}
        />
        <SummaryRow
          label="Tools"
          value={describeTools(project)}
          changed={hasChanged(original, describeTools, project)}
        />
        {describeVersions(project) && (
          <SummaryRow
            label="Versions"
            value={describeVersions(project)}
            changed={hasChanged(original, describeVersions, project)}
          />
        )}
        {context.host && (
          <SummaryRow
            label="Resources"
            value={resourcesText(context.host)(project)}
            changed={hasChanged(original, resourcesText(context.host), project)}
          />
        )}
        <SummaryRow
          label="Network"
          value={networkText(project)}
          changed={hasChanged(original, networkText, project)}
        />
        <SummaryRow
          label="SSH"
          value={sshText(project)}
          changed={hasChanged(original, sshText, project)}
        />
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
