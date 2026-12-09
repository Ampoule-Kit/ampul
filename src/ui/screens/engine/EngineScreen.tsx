import { Box } from 'ink'
import { useState } from 'react'
import { AppleContainerEngine } from '../../../engine/apple/AppleContainerEngine.ts'
import type { ContainerEngine } from '../../../engine/ContainerEngine.ts'
import type { EngineManagement } from '../../../engine/management/EngineManagement.ts'
import type { RuntimeControl } from '../../../engine/runtimeControl.ts'
import { Header } from '../../components/Header.tsx'
import { Question } from '../../components/Question.tsx'
import { RuntimeChip } from '../../components/RuntimeChip.tsx'
import { SelectList } from '../../components/SelectList.tsx'
import { useLiveData } from '../../components/useLiveData.ts'
import type { Finish } from '../../terminal.tsx'
import { BuilderSection } from './BuilderSection.tsx'
import { ContainersSection } from './ContainersSection.tsx'
import { ImagesSection } from './ImagesSection.tsx'
import { type RuntimePower, RuntimeSection } from './RuntimeSection.tsx'
import { VolumesSection } from './VolumesSection.tsx'

export type EngineSection = 'containers' | 'images' | 'volumes' | 'builder' | 'runtime'

export const engineSectionNames: EngineSection[] = [
  'containers',
  'images',
  'volumes',
  'builder',
  'runtime',
]

// What the person asked for on the way out: the runtime stopped, started or restarted, which
// the command that opened the screen does, as it may need the terminal.
export interface EngineScreenResult {
  power: RuntimePower | undefined
}

interface SectionOption {
  value: EngineSection
  label: string
  description: string
}

export function engineSections(engine: ContainerEngine, place: string): SectionOption[] {
  const sections: SectionOption[] = [
    {
      value: 'containers',
      label: 'Containers',
      description: `Every container on ${place}, ampul’s and others, with its state and what it uses. Start, stop, delete and read logs.`,
    },
    {
      value: 'images',
      label: 'Images',
      description: 'Images, their size and whether a container uses them. Delete and prune.',
    },
    {
      value: 'volumes',
      label: 'Volumes',
      description: 'Volumes, which container uses each, and which are ampul’s. Delete and prune.',
    },
  ]
  if (engine instanceof AppleContainerEngine) {
    sections.push({
      value: 'builder',
      label: 'Builder',
      description:
        'The virtual machine images are built in. Start it at a size, stop or delete it.',
    })
  }
  sections.push({
    value: 'runtime',
    label: 'Runtime',
    description: `${engine.displayName} itself: whether it runs, its version and disk usage. Start, stop or restart it.`,
  })
  return sections
}

export function EngineScreen({
  engine,
  management,
  control,
  initialSection,
  finish,
}: {
  engine: ContainerEngine
  management: EngineManagement
  control: RuntimeControl
  initialSection?: EngineSection | undefined
  finish: Finish<EngineScreenResult>
}) {
  const [section, setSection] = useState<EngineSection | undefined>(initialSection)
  const [lastSection, setLastSection] = useState<EngineSection>(initialSection ?? 'containers')
  const { data: status } = useLiveData(() => control.status())
  const back = () => setSection(undefined)
  const sections = engineSections(engine, management.place)

  const open = (chosen: EngineSection) => {
    setLastSection(chosen)
    setSection(chosen)
  }
  const props = { engine, management, onBack: back }

  return (
    <Box flexDirection="column">
      <Header
        title={engine.displayName}
        subtitle={`Everything ${engine.displayName} runs on ${management.place}. Lists follow it live. Esc goes back.`}
        aside={<RuntimeChip engineName={engine.displayName} status={status} />}
      />
      {section === undefined && (
        <Question title="What do you want to look at?">
          <SelectList<EngineSection>
            options={sections}
            initialValue={lastSection}
            onSelect={open}
            onCancel={() => finish({ power: undefined })}
          />
        </Question>
      )}
      {section === 'containers' && <ContainersSection {...props} />}
      {section === 'images' && <ImagesSection {...props} />}
      {section === 'volumes' && <VolumesSection {...props} />}
      {section === 'builder' && engine instanceof AppleContainerEngine && (
        <BuilderSection engine={engine} onBack={back} />
      )}
      {section === 'runtime' && (
        <RuntimeSection {...props} control={control} onPower={(power) => finish({ power })} />
      )}
    </Box>
  )
}
