import { Box, Text, useInput } from 'ink'
import { useState } from 'react'
import type { AppleContainerEngine } from '../../../engine/apple/AppleContainerEngine.ts'
import {
  type BuilderResources,
  builderMatches,
  recommendedBuilderResources,
} from '../../../engine/apple/appleBuilder.ts'
import {
  type BuilderInfo,
  commandText,
  engineCommands,
  loadBuilderInfo,
} from '../../../engine/apple/appleManagement.ts'
import { formatBytes } from '../../../engine/management/inventory.ts'
import { hostCapacity, largestMemoryGigabytes } from '../../../projects/projectResources.ts'
import { Question } from '../../components/Question.tsx'
import { SelectList } from '../../components/SelectList.tsx'
import { useLiveData } from '../../components/useLiveData.ts'
import { colors, symbols } from '../../theme.ts'
import { CommandFooter, type ScreenAction, useScreenActions } from './engineActions.tsx'

const builderSizes: BuilderResources[] = [
  { cpus: 2, memoryGigabytes: 2 },
  { cpus: 4, memoryGigabytes: 4 },
  { cpus: 6, memoryGigabytes: 6 },
  { cpus: 8, memoryGigabytes: 8 },
  { cpus: 8, memoryGigabytes: 12 },
]

function sizeKey(size: BuilderResources): string {
  return `${size.cpus}/${size.memoryGigabytes}`
}

function sizeText(size: BuilderResources): string {
  return `${size.cpus} CPUs, ${size.memoryGigabytes} GB memory`
}

function builderSizeChoices(): { size: BuilderResources; recommended: boolean }[] {
  const host = hostCapacity()
  const recommended = recommendedBuilderResources(host)
  const fitting = builderSizes.filter(
    (size) => size.cpus <= host.cpus && size.memoryGigabytes <= largestMemoryGigabytes(host),
  )
  return [
    { size: recommended, recommended: true },
    ...fitting
      .filter((size) => sizeKey(size) !== sizeKey(recommended))
      .map((size) => ({ size, recommended: false })),
  ]
}

function startAction(size: BuilderResources): ScreenAction {
  return {
    key: 's',
    label: 'start',
    commands: [engineCommands.startBuilder(size)],
    done: `The builder runs with ${sizeText(size)}.`,
  }
}

function builderActions(info: BuilderInfo): ScreenAction[] {
  const { builder } = info
  const running = builder?.state === 'running'
  const actions: ScreenAction[] = [startAction(recommendedBuilderResources(hostCapacity()))]
  if (running) {
    actions.push({
      key: 't',
      label: 'stop',
      commands: [engineCommands.stopBuilder()],
      done: 'Stopped the builder. Its memory is back with macOS, and its build cache is kept.',
    })
  }
  if (builder) {
    actions.push({
      key: 'd',
      label: 'delete',
      commands: [engineCommands.deleteBuilder()],
      confirmation: {
        title: 'Delete the builder?',
        removes: [
          'The builder’s virtual machine',
          'Its build cache, so the next build of every project starts from the beginning',
        ],
        yesLabel: 'Delete',
      },
      done: 'Deleted the builder. The next build creates it again.',
    })
  }
  return actions
}

function BuilderStatus({ builder }: { builder: BuilderInfo['builder'] }) {
  if (!builder) {
    return <Text color={colors.muted}>There is no builder yet. The first build creates it.</Text>
  }
  const running = builder.state === 'running'
  return (
    <>
      <Text>
        <Text color={running ? colors.success : colors.muted}>
          {running ? symbols.running : symbols.stopped} {builder.state}
        </Text>
        {running && builder.address ? (
          <Text color={colors.muted}> at {builder.address}</Text>
        ) : null}
      </Text>
      <Text color={colors.muted}>
        {running ? 'Runs with' : 'Last ran with'} {builder.cpus} CPUs and{' '}
        {formatBytes(builder.memoryBytes)} memory.
      </Text>
    </>
  )
}

export function BuilderSection({
  engine,
  onBack,
}: {
  engine: AppleContainerEngine
  onBack: () => void
}) {
  const { data: info, error, refresh } = useLiveData(() => loadBuilderInfo(engine))
  const actions = useScreenActions(engine, commandText, refresh)
  const [choosingSize, setChoosingSize] = useState(false)
  const available = info ? builderActions(info) : []
  const builder = info?.builder

  useInput(
    (input, key) => {
      if (key.escape || input === 'q') {
        onBack()
        return
      }
      const action = available.find((candidate) => candidate.key === input)
      if (action?.key === 's') setChoosingSize(true)
      else if (action) actions.start(action)
    },
    { isActive: !actions.busy && !choosingSize },
  )

  if (choosingSize) {
    const choices = builderSizeChoices()
    return (
      <Question
        title="Start the builder with how many CPUs and how much memory?"
        explanation={`ampul builds with the recommended size. A builder started at another size is new, without the build cache, and so is the next one ampul starts. Runs: ${commandText(engineCommands.startBuilder(choices[0]?.size ?? recommendedBuilderResources(hostCapacity())))}`}
      >
        <SelectList<string>
          options={choices.map(({ size, recommended }) => ({
            value: sizeKey(size),
            label: sizeText(size),
            hint: [
              recommended ? 'recommended, used for builds' : '',
              builder && builderMatches(builder, size) ? 'running now' : '',
            ]
              .filter(Boolean)
              .join(' · '),
          }))}
          onSelect={(value) => {
            setChoosingSize(false)
            const chosen = choices.find((choice) => sizeKey(choice.size) === value)
            if (chosen) actions.start(startAction(chosen.size))
          }}
          onCancel={() => setChoosingSize(false)}
        />
      </Question>
    )
  }

  return (
    <Box flexDirection="column">
      <Text bold>Builder</Text>
      <Text color={colors.muted}>
        Images are built in a separate virtual machine. ampul starts it for each build with{' '}
        {sizeText(recommendedBuilderResources(hostCapacity()))}, and stops it afterwards to give the
        memory back.
      </Text>
      <Box flexDirection="column" marginTop={1}>
        {info === undefined && !error ? (
          <Text color={colors.muted}>Loading…</Text>
        ) : (
          <BuilderStatus builder={builder} />
        )}
      </Box>
      {error && <Text color={colors.danger}>{error}</Text>}
      {actions.view}
      {!actions.busy && <CommandFooter actions={available} extra={[]} commandText={commandText} />}
    </Box>
  )
}
