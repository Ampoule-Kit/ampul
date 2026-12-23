import { Box, Text, useInput } from 'ink'
import { useEffect, useState } from 'react'
import { type EngineManagement, logLineCount } from '../../../engine/management/EngineManagement.ts'
import { hintWhen, KeyHints } from '../../components/KeyHints.tsx'
import { OutputLines } from '../../components/OutputLines.tsx'
import { useListHeight } from '../../components/useListHeight.ts'
import { useLiveData } from '../../components/useLiveData.ts'
import { colors } from '../../theme.ts'

function LogLines({ lines, height }: { lines: string[] | undefined; height: number }) {
  if (lines === undefined) return <Text color={colors.muted}>Loading…</Text>
  if (lines.length === 0) {
    return (
      <Text color={colors.muted}>
        Nothing yet. ampul’s containers write little here; their logs are in /tmp/ampul inside.
      </Text>
    )
  }
  return <OutputLines lines={lines.slice(-height)} />
}

export function ContainerLogs({
  management,
  id,
  onBack,
}: {
  management: EngineManagement
  id: string
  onBack: () => void
}) {
  const [boot, setBoot] = useState(false)
  const { data: lines, refresh } = useLiveData(() => management.readLogs(id, boot))
  // biome-ignore lint/correctness/useExhaustiveDependencies: reloads when boot changes
  useEffect(refresh, [boot, refresh])
  const height = useListHeight(12, logLineCount)
  useInput((input, key) => {
    if (key.escape || input === 'q') onBack()
    else if (input === 'b' && management.hasBootLog) setBoot((current) => !current)
  })
  return (
    <Box flexDirection="column">
      <Text bold>
        {boot ? 'Boot log' : 'Output'} of {id}
      </Text>
      <LogLines lines={lines} height={height} />
      <Text color={colors.muted}>
        Runs:{' '}
        <Text color={colors.accent}>
          {management.commandText(management.commands.containerLogs(id, boot))}
        </Text>
      </Text>
      <KeyHints
        hints={[
          ...hintWhen(management.hasBootLog, ['b', boot ? 'show the output' : 'show the boot log']),
          ['esc', 'back'],
        ]}
      />
    </Box>
  )
}
