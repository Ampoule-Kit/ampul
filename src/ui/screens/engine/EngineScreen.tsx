import { Box } from 'ink'
import { useState } from 'react'
import type { AppleContainerEngine } from '../../../engine/apple/AppleContainerEngine.ts'
import { Header } from '../../components/Header.tsx'
import { Question } from '../../components/Question.tsx'
import { SelectList } from '../../components/SelectList.tsx'
import type { Finish } from '../../terminal.tsx'
import { BuilderSection } from './BuilderSection.tsx'
import { ContainersSection } from './ContainersSection.tsx'
import { ImagesSection } from './ImagesSection.tsx'
import { ServiceSection } from './ServiceSection.tsx'
import { VolumesSection } from './VolumesSection.tsx'

export type EngineSection = 'containers' | 'images' | 'volumes' | 'builder' | 'service'

const sections: { value: EngineSection; label: string; description: string }[] = [
  {
    value: 'containers',
    label: 'Containers',
    description:
      'Every container on this Mac, ampul’s and others, with its state, address, CPUs and memory. Start, stop, delete, reclaim disk space and read logs.',
  },
  {
    value: 'images',
    label: 'Images',
    description: 'Images, their size and whether a container uses them. Delete and prune.',
  },
  {
    value: 'volumes',
    label: 'Volumes',
    description:
      'Volumes, their size, which container uses each, and which are ampul’s. Delete and prune.',
  },
  {
    value: 'builder',
    label: 'Builder',
    description: 'The virtual machine images are built in. Start it at a size, stop or delete it.',
  },
  {
    value: 'service',
    label: 'Service',
    description:
      'The service behind every container: its status, version, kernel and disk usage. Start, stop or restart it.',
  },
]

export function EngineScreen({
  engine,
  initialSection,
  finish,
}: {
  engine: AppleContainerEngine
  initialSection?: EngineSection | undefined
  finish: Finish<undefined>
}) {
  const [section, setSection] = useState<EngineSection | undefined>(initialSection)
  const [lastSection, setLastSection] = useState<EngineSection>(initialSection ?? 'containers')
  const back = () => setSection(undefined)

  const open = (chosen: EngineSection) => {
    setLastSection(chosen)
    setSection(chosen)
  }

  return (
    <Box flexDirection="column">
      <Header
        title="Apple container"
        subtitle="Everything Apple’s container runs on this Mac. Lists follow it live. Esc goes back."
      />
      {section === undefined && (
        <Question title="What do you want to look at?">
          <SelectList<EngineSection>
            options={sections}
            initialValue={lastSection}
            onSelect={open}
            onCancel={() => finish(undefined)}
          />
        </Question>
      )}
      {section === 'containers' && <ContainersSection engine={engine} onBack={back} />}
      {section === 'images' && <ImagesSection engine={engine} onBack={back} />}
      {section === 'volumes' && <VolumesSection engine={engine} onBack={back} />}
      {section === 'builder' && <BuilderSection engine={engine} onBack={back} />}
      {section === 'service' && <ServiceSection engine={engine} onBack={back} />}
    </Box>
  )
}
