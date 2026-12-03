import { moduleCatalog } from '../../modules/moduleCatalog.ts'
import { installationOrder } from '../../modules/moduleSelection.ts'
import type { ProjectResources } from '../../projects/ProjectSettings.ts'
import {
  describeResources,
  type HostCapacity,
  largestMemoryGigabytes,
  recommendedResources,
} from '../../projects/projectResources.ts'
import { Question } from '../components/Question.tsx'
import { SelectList, type SelectOption } from '../components/SelectList.tsx'
import type { StepControls } from '../components/Wizard.tsx'
import type { ProjectDraft } from './ProjectDraft.ts'

const recommendedValue = 'recommended'

const sizes: ProjectResources[] = [
  { cpus: 2, memoryGigabytes: 4 },
  { cpus: 4, memoryGigabytes: 4 },
  { cpus: 4, memoryGigabytes: 8 },
  { cpus: 6, memoryGigabytes: 8 },
  { cpus: 6, memoryGigabytes: 12 },
  { cpus: 8, memoryGigabytes: 16 },
]

function sizeValue(resources: ProjectResources): string {
  return `${resources.cpus}/${resources.memoryGigabytes}`
}

export function sizesThatFit(host: HostCapacity): ProjectResources[] {
  return sizes.filter(
    (size) => size.cpus <= host.cpus && size.memoryGigabytes <= largestMemoryGigabytes(host),
  )
}

export function draftRecommendedResources(
  draft: ProjectDraft,
  host: HostCapacity,
): ProjectResources {
  return recommendedResources(installationOrder(draft, moduleCatalog()), host)
}

function resourceOptions(draft: ProjectDraft, host: HostCapacity): SelectOption<string>[] {
  const recommended = draftRecommendedResources(draft, host)
  return [
    {
      value: recommendedValue,
      label: `Recommended for these tools: ${describeResources(recommended)}`,
      description:
        'Follows the tools you pick: a project with the container engine gets 8 GB memory.',
    },
    ...sizesThatFit(host).map((size) => ({
      value: sizeValue(size),
      label: describeResources(size),
    })),
  ]
}

export function ResourcesStep({
  draft,
  submit,
  back,
  host,
}: StepControls<ProjectDraft> & { host: HostCapacity }) {
  return (
    <Question
      title="How many CPUs and how much memory should the container get?"
      explanation={`Apple container runs each project in its own virtual machine, and macOS gets the memory back only when the project stops. This Mac has ${host.cpus} CPUs and ${host.memoryGigabytes} GB memory. Change it any time with ampul config; it applies when the container is rebuilt.`}
    >
      <SelectList<string>
        initialValue={draft.resources ? sizeValue(draft.resources) : recommendedValue}
        options={resourceOptions(draft, host)}
        onSelect={(value) => {
          const chosen = sizes.find((size) => sizeValue(size) === value)
          submit({ resources: chosen })
        }}
        onCancel={back}
      />
    </Question>
  )
}

export function describeResourcesAnswer(draft: ProjectDraft, host: HostCapacity): string {
  return draft.resources
    ? describeResources(draft.resources)
    : `${describeResources(draftRecommendedResources(draft, host))} (recommended)`
}
