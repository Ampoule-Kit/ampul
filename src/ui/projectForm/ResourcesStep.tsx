import { useState } from 'react'
import { moduleCatalog } from '../../modules/moduleCatalog.ts'
import { installationOrder } from '../../modules/moduleSelection.ts'
import type { ProjectResources } from '../../projects/ProjectSettings.ts'
import {
  cpusFit,
  describeResources,
  type HostCapacity,
  memoryFit,
  type ResourceFit,
  recommendedResources,
  resourceChoices,
} from '../../projects/projectResources.ts'
import { Question } from '../components/Question.tsx'
import { SelectList, type SelectOption } from '../components/SelectList.tsx'
import type { StepControls } from '../components/Wizard.tsx'
import type { ProjectDraft } from './ProjectDraft.ts'

function draftRecommendedResources(draft: ProjectDraft, host: HostCapacity): ProjectResources {
  return recommendedResources(installationOrder(draft, moduleCatalog()), host)
}

interface ChoiceTexts {
  label: (amount: number) => string
  tight: (amount: number) => string
  tooLarge: string
}

function choiceOptions(
  fit: (amount: number) => ResourceFit,
  recommended: number,
  texts: ChoiceTexts,
): SelectOption<number>[] {
  return resourceChoices.map((amount) => {
    const amountFit = fit(amount)
    const isTooLarge = amountFit === 'tooLarge'
    const isTight = amountFit === 'tight'
    const descriptions = { tooLarge: texts.tooLarge, tight: texts.tight(amount), fits: undefined }
    const unavailableHint = isTooLarge ? 'too large' : undefined
    return {
      value: amount,
      label: texts.label(amount),
      hint: amount === recommended ? 'recommended' : unavailableHint,
      disabled: isTooLarge,
      tone: isTight ? 'warning' : undefined,
      description: descriptions[amountFit],
    }
  })
}

// The option to start on: the current value, or the largest choice below it that can be picked.
function initialChoice(options: SelectOption<number>[], current: number): number | undefined {
  return options.findLast((option) => !option.disabled && option.value <= current)?.value
}

export function ResourcesStep({
  draft,
  submit,
  back,
  host,
}: StepControls<ProjectDraft> & { host: HostCapacity }) {
  const recommended = draftRecommendedResources(draft, host)
  const current = draft.resources ?? recommended
  const [memoryGigabytes, setMemoryGigabytes] = useState<number | undefined>(undefined)

  if (memoryGigabytes === undefined) {
    const options = choiceOptions(
      (amount) => memoryFit(amount, host),
      recommended.memoryGigabytes,
      {
        label: (amount) => `${amount} GB`,
        tight: (amount) =>
          `Leaves macOS ${host.memoryGigabytes - amount} GB, and the Mac may slow down while the project runs.`,
        tooLarge: `This Mac has ${host.memoryGigabytes} GB memory.`,
      },
    )
    return (
      <Question
        title="How much memory should the container get?"
        explanation={`Apple container runs each project in its own virtual machine, and macOS gets the memory back only when the project stops. This Mac has ${host.memoryGigabytes} GB memory. Change it any time with ampul config; it applies when the container is rebuilt.`}
      >
        <SelectList<number>
          key="memory"
          initialValue={initialChoice(options, current.memoryGigabytes)}
          options={options}
          onSelect={setMemoryGigabytes}
          onCancel={back}
        />
      </Question>
    )
  }

  const options = choiceOptions((amount) => cpusFit(amount, host), recommended.cpus, {
    label: (amount) => `${amount} CPUs`,
    tight: (amount) =>
      `Leaves macOS ${host.cpus - amount === 1 ? '1 CPU' : `${host.cpus - amount} CPUs`}, and the Mac may slow down while the project is busy.`,
    tooLarge: `This Mac has ${host.cpus} CPUs.`,
  })
  return (
    <Question
      title="How many CPUs should the container get?"
      explanation={`This Mac has ${host.cpus} CPUs.`}
    >
      <SelectList<number>
        key="cpus"
        initialValue={initialChoice(options, current.cpus)}
        options={options}
        onSelect={(cpus) => {
          const chosen = { cpus, memoryGigabytes }
          const followsTools =
            chosen.cpus === recommended.cpus &&
            chosen.memoryGigabytes === recommended.memoryGigabytes
          submit({ resources: followsTools ? undefined : chosen })
        }}
        onCancel={() => setMemoryGigabytes(undefined)}
      />
    </Question>
  )
}

export function describeResourcesAnswer(draft: ProjectDraft, host: HostCapacity): string {
  return draft.resources
    ? describeResources(draft.resources)
    : `${describeResources(draftRecommendedResources(draft, host))} (recommended)`
}
