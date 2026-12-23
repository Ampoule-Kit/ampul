import { useInput } from 'ink'
import { type ReactNode, useEffect, useState } from 'react'
import type { RuntimeControl, RuntimeStatus } from '../../engine/RuntimeControl.ts'
import { Description } from '../components/Description.tsx'
import { hintWhen, type KeyHint } from '../components/KeyHints.tsx'
import { RuntimeChip } from '../components/RuntimeChip.tsx'
import { useLiveData } from '../components/useLiveData.ts'
import type { Finish } from '../terminal.tsx'
import { colors, symbols } from '../theme.ts'
import type { HomeChoice } from './homeChoice.ts'
import { armedMilliseconds, runtimeKey, runtimeKeyOutcome } from './runtimeKey.ts'

export interface RuntimeToggle {
  hints: KeyHint[]
  notice: ReactNode
  chip: ReactNode
}

function RuntimeNotice({
  engineName,
  control,
  status,
  isArmed,
  runningProjects,
}: {
  engineName: string
  control: RuntimeControl
  status: RuntimeStatus
  isArmed: boolean
  runningProjects: string[]
}) {
  if (isArmed) {
    const what = control.stopsRuntime ? `every container and ${control.name}` : 'every container'
    const projects =
      runningProjects.length > 0 ? ` Running projects: ${runningProjects.join(', ')}.` : ''
    return (
      <Description color={colors.warning}>
        {`${symbols.warning} Press ${runtimeKey} again to stop ${what}, then quit.${projects} Any other key keeps it running.`}
      </Description>
    )
  }
  if (status === 'stopped') {
    const howToStart = control.startSteps
      ? `Press ${runtimeKey} to start ${control.name}.`
      : (control.startHint ?? '')
    return (
      <Description color={colors.danger}>
        {`${engineName} is not running, so nothing here works until it starts. ${howToStart}`}
      </Description>
    )
  }
  if (status === 'starting') {
    return <Description color={colors.warning}>{`${control.name} is starting…`}</Description>
  }
  return null
}

// The key on the home screen that stops and starts the container runtime.
export function useRuntimeToggle(
  engineName: string,
  control: RuntimeControl,
  runningProjects: string[],
  finish: Finish<HomeChoice>,
): RuntimeToggle {
  const { data: polled } = useLiveData(() => control.status())
  // ampul only shows this screen once it reached the runtime.
  const status = polled ?? 'running'
  const [armed, setArmed] = useState(false)

  useEffect(() => {
    if (!armed) return undefined
    const timer = setTimeout(() => setArmed(false), armedMilliseconds)
    return () => clearTimeout(timer)
  }, [armed])

  useInput((input) => {
    if (input !== runtimeKey) {
      setArmed(false)
      return
    }
    const outcome = runtimeKeyOutcome(status, armed, control.startSteps !== undefined)
    if (outcome === 'arm') setArmed(true)
    else if (outcome === 'stop') finish({ action: 'runtime-stop' })
    else if (outcome === 'start') finish({ action: 'runtime-start' })
  })

  const isArmed = armed && status === 'running'
  const stopLabel = control.stopsRuntime ? `stop ${engineName}` : 'stop every container'
  const hints: KeyHint[] = [
    ...hintWhen(status === 'running', [runtimeKey, stopLabel]),
    ...hintWhen(status === 'stopped' && control.startSteps !== undefined, [
      runtimeKey,
      `start ${engineName}`,
    ]),
  ]

  const notice = (
    <RuntimeNotice
      engineName={engineName}
      control={control}
      status={status}
      isArmed={isArmed}
      runningProjects={runningProjects}
    />
  )
  const chip = (
    <RuntimeChip
      engineName={engineName}
      status={polled}
      armedLabel={isArmed ? `${runtimeKey} again to stop` : undefined}
    />
  )
  return { hints, notice, chip }
}
