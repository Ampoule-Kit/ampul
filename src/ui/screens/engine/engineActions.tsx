import { Box, Text } from 'ink'
import { useState } from 'react'
import type { ContainerEngine } from '../../../engine/ContainerEngine.ts'
import { ConfirmPrompt } from '../../components/ConfirmPrompt.tsx'
import { Description } from '../../components/Description.tsx'
import { type KeyHint, KeyHints } from '../../components/KeyHints.tsx'
import { Spinner } from '../../components/Spinner.tsx'
import { colors, symbols, type ThemeColor } from '../../theme.ts'

// One thing a section of the container runtime screen can do, and the engine commands it runs.
// A destructive action names what it removes and waits for a yes; an action that must not run
// says why instead. An action that is handed off, such as stopping the runtime, leaves the
// screen and is done by whoever opened it.
export interface ScreenAction {
  key: string
  label: string
  commands: string[][]
  confirmation?: { title: string; removes: string[]; yesLabel: string } | undefined
  refusal?: string | undefined
  // The command line to show instead of the engine commands.
  shown?: string | undefined
  handOff?: (() => void) | undefined
  done: string
}

interface Notice {
  text: string
  color: ThemeColor
}

export interface ActionState {
  busy: boolean
  start: (action: ScreenAction) => void
  view: React.ReactNode
}

export type CommandText = (args: readonly string[]) => string

export function actionHints(actions: ScreenAction[]): KeyHint[] {
  return actions.map((action) => [action.key, action.label])
}

export function shownCommands(action: ScreenAction, commandText: CommandText): string {
  return action.shown ?? action.commands.map((command) => commandText(command)).join(' && ')
}

export function useScreenActions(
  engine: ContainerEngine,
  commandText: CommandText,
  onDone: () => void,
): ActionState {
  const [pending, setPending] = useState<ScreenAction>()
  const [running, setRunning] = useState<ScreenAction>()
  const [notice, setNotice] = useState<Notice>()

  const execute = (action: ScreenAction) => {
    setPending(undefined)
    if (action.handOff) {
      action.handOff()
      return
    }
    setRunning(action)
    setNotice(undefined)
    void (async () => {
      for (const command of action.commands) {
        const { exitCode, stdout, stderr } = await engine.capture(command)
        if (exitCode !== 0) {
          const output = (stderr || stdout).trim().split('\n').slice(-4).join('\n')
          setNotice({
            text: `${commandText(command)} failed:\n${output}`,
            color: colors.danger,
          })
          setRunning(undefined)
          onDone()
          return
        }
      }
      setNotice({ text: action.done, color: colors.success })
      setRunning(undefined)
      onDone()
    })()
  }

  const start = (action: ScreenAction) => {
    if (action.refusal) {
      setNotice({ text: action.refusal, color: colors.warning })
      return
    }
    if (action.confirmation) {
      setNotice(undefined)
      setPending(action)
      return
    }
    execute(action)
  }

  let view: React.ReactNode = null
  if (pending?.confirmation) {
    const { title, removes, yesLabel } = pending.confirmation
    view = (
      <Box flexDirection="column" marginTop={1}>
        <Text color={colors.danger} bold>
          {symbols.warning} {title}
        </Text>
        {removes.map((item) => (
          <Text key={item} color={colors.danger}>
            {'  '}
            {symbols.bullet} {item}
          </Text>
        ))}
        <Text color={colors.muted}>Runs: {shownCommands(pending, commandText)}</Text>
        <ConfirmPrompt
          yesLabel={yesLabel}
          noLabel="Keep"
          dangerous
          onAnswer={(yes) => {
            if (yes) execute(pending)
            else setPending(undefined)
          }}
        />
      </Box>
    )
  } else if (running) {
    view = (
      <Box marginTop={1}>
        <Spinner />
        <Text> {shownCommands(running, commandText)}</Text>
      </Box>
    )
  } else if (notice) {
    view = <Description color={notice.color}>{notice.text}</Description>
  }

  return { busy: pending !== undefined || running !== undefined, start, view }
}

// Lists the commands behind the keys of the focused row, so people can run them themselves.
export function CommandFooter({
  actions,
  extra,
  commandText,
}: {
  actions: ScreenAction[]
  extra: KeyHint[]
  commandText: CommandText
}) {
  return (
    <Box flexDirection="column">
      {actions.length > 0 && (
        <Box flexDirection="column" marginTop={1}>
          {actions.map((action) => (
            <Text key={action.key} color={colors.muted}>
              <Text bold>{action.key}</Text> {action.label}
              {'  '}
              <Text color={colors.accent}>{shownCommands(action, commandText)}</Text>
            </Text>
          ))}
        </Box>
      )}
      <KeyHints hints={[...extra, ...actionHints(actions), ['esc', 'back']]} />
    </Box>
  )
}
