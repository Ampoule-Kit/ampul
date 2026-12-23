import { Box, Text, useAnimation } from 'ink'
import { useEffect, useState } from 'react'
import type { TaskRunner, TaskRunSnapshot, TaskState } from '../../tasks/TaskRunner.ts'
import { formatDuration } from '../formatting.ts'
import { colorOrTerminalDefault, colors, symbols } from '../theme.ts'
import { OutputLines } from './OutputLines.tsx'
import { Spinner } from './Spinner.tsx'

const visibleOutputLines = 5
const progressBarWidth = 24
const refreshIntervalMilliseconds = 100

// Follows the runner, redrawing at most ten times a second however fast its tasks print.
function useThrottledSnapshot(runner: TaskRunner): TaskRunSnapshot {
  const [snapshot, setSnapshot] = useState(() => runner.snapshot())
  useEffect(() => {
    let hasChanged = true
    const refresh = () => {
      if (!hasChanged) return
      hasChanged = false
      setSnapshot(runner.snapshot())
    }
    const unsubscribe = runner.subscribe(() => {
      hasChanged = true
      if (!runner.isTaskRunning) refresh()
    })
    const timer = setInterval(refresh, refreshIntervalMilliseconds)
    return () => {
      unsubscribe()
      clearInterval(timer)
    }
  }, [runner])
  return snapshot
}

function ProgressBar({ completed, total }: { completed: number; total: number }) {
  const filled = Math.round((Math.min(completed, total) / Math.max(total, 1)) * progressBarWidth)
  return (
    <Text>
      <Text color={colors.accent}>{'█'.repeat(filled)}</Text>
      <Text color={colors.muted}>{'░'.repeat(progressBarWidth - filled)}</Text>
      <Text color={colors.muted}>
        {' '}
        {completed}/{total}
      </Text>
    </Text>
  )
}

const elapsedTimeRefreshMilliseconds = 1000

function ElapsedTime() {
  const { time: elapsedMilliseconds } = useAnimation({ interval: elapsedTimeRefreshMilliseconds })
  return <Text color={colors.muted}>{formatDuration(elapsedMilliseconds)}</Text>
}

function finishedDuration(task: TaskState): string | undefined {
  if (task.startedAt === undefined || task.finishedAt === undefined) return undefined
  return formatDuration(task.finishedAt - task.startedAt)
}

function StatusIcon({ status }: { status: TaskState['status'] }) {
  if (status === 'running') return <Spinner />
  if (status === 'succeeded') return <Text color={colors.success}>{symbols.success}</Text>
  if (status === 'failed') return <Text color={colors.danger}>{symbols.failure}</Text>
  return <Text color={colors.muted}>{symbols.pending}</Text>
}

function TaskRow({ task }: { task: TaskState }) {
  const isRunning = task.status === 'running'
  const duration = finishedDuration(task)
  return (
    <Box flexDirection="column">
      <Box gap={1}>
        <StatusIcon status={task.status} />
        <Text
          {...colorOrTerminalDefault(task.status === 'pending' ? colors.muted : undefined)}
          bold={isRunning}
        >
          {task.title}
        </Text>
        {isRunning && <ElapsedTime />}
        {duration && <Text color={colors.muted}>{duration}</Text>}
      </Box>
      {isRunning && (task.progress !== undefined || task.detail !== undefined) && (
        <Box marginLeft={2} gap={2}>
          {task.progress && <ProgressBar {...task.progress} />}
          {task.detail && <Text color={colors.accent}>{task.detail}</Text>}
        </Box>
      )}
      {isRunning && task.recentOutput.length > 0 && (
        <Box flexDirection="column" marginLeft={2}>
          <OutputLines lines={task.recentOutput.slice(-visibleOutputLines)} prefix="│ " muted />
        </Box>
      )}
    </Box>
  )
}

export function TaskProgressView({ runner }: { runner: TaskRunner }) {
  const snapshot = useThrottledSnapshot(runner)
  return (
    <Box flexDirection="column">
      {snapshot.tasks.map((task) => (
        <TaskRow key={task.title} task={task} />
      ))}
      {snapshot.warnings.length > 0 && (
        <Box flexDirection="column" marginTop={1}>
          {snapshot.warnings.map((warning) => (
            <Text key={warning} color={colors.warning}>
              {symbols.warning} {warning}
            </Text>
          ))}
        </Box>
      )}
    </Box>
  )
}
