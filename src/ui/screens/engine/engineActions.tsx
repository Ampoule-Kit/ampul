import { Box, Text } from 'ink'
import { useState } from 'react'
import type { ContainerEngine } from '../../../engine/ContainerEngine.ts'
import { errorMessage } from '../../../problems/errorMessage.ts'
import { outputLines } from '../../../text/lines.ts'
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

const shownFailureLines = 4

export type CommandText = (args: readonly string[]) => string

function actionHints(actions: ScreenAction[]): KeyHint[] {
  return actions.map((action) => [action.key, action.label])
}

function shownCommands(action: ScreenAction, commandText: CommandText): string {
  return action.shown ?? action.commands.map((command) => commandText(command)).join(' && ')
}

export function inUseRefusal(name: string, usedBy: string[]): string | undefined {
  if (usedBy.length === 0) return undefined
  const containers = usedBy.length === 1 ? 'that container' : 'those containers'
  return `${name} is in use by ${usedBy.join(', ')}. Delete ${containers} first.`
}

// Runs the commands of an action until one fails. Returns what to tell the person.
async function runCommands(
  engine: ContainerEngine,
  action: ScreenAction,
  commandText: CommandText,
): Promise<Notice> {
  for (const command of action.commands) {
    const { exitCode, stdout, stderr } = await engine.capture(command)
    if (exitCode === 0) continue
    const output = outputLines(stderr || stdout).slice(-shownFailureLines)
    return {
      text: [`${commandText(command)} failed:`, ...output].join('\n'),
      color: colors.danger,
    }
  }
  return { text: action.done, color: colors.success }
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
    const finish = (outcome: Notice) => {
      setNotice(outcome)
      setRunning(undefined)
      onDone()
    }
    runCommands(engine, action, commandText).then(finish, (error: unknown) =>
      finish({ text: errorMessage(error), color: colors.danger }),
    )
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
