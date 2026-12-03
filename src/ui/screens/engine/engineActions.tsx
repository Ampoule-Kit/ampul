import { Box, Text } from 'ink'
import { useState } from 'react'
import type { AppleContainerEngine } from '../../../engine/apple/AppleContainerEngine.ts'
import { commandText } from '../../../engine/apple/appleManagement.ts'
import { ConfirmPrompt } from '../../components/ConfirmPrompt.tsx'
import { Description } from '../../components/Description.tsx'
import { type KeyHint, KeyHints } from '../../components/KeyHints.tsx'
import { Spinner } from '../../components/Spinner.tsx'
import { colors, symbols, type ThemeColor } from '../../theme.ts'

// One thing a section of the Apple container screen can do, and the `container` commands it
// runs. A destructive action names what it removes and waits for a yes; an action that must
// not run says why instead.
export interface ScreenAction {
  key: string
  label: string
  commands: string[][]
  confirmation?: { title: string; removes: string[]; yesLabel: string } | undefined
  refusal?: string | undefined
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

export function actionHints(actions: ScreenAction[]): KeyHint[] {
  return actions.map((action) => [action.key, action.label])
}

export function useScreenActions(engine: AppleContainerEngine, onDone: () => void): ActionState {
  const [pending, setPending] = useState<ScreenAction>()
  const [running, setRunning] = useState<ScreenAction>()
  const [notice, setNotice] = useState<Notice>()

  const execute = (action: ScreenAction) => {
    setPending(undefined)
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

  const shownCommands = (action: ScreenAction) =>
    action.commands.map((command) => commandText(command)).join(' && ')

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
        <Text color={colors.muted}>Runs: {shownCommands(pending)}</Text>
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
        <Text> {shownCommands(running)}</Text>
      </Box>
    )
  } else if (notice) {
    view = <Description color={notice.color}>{notice.text}</Description>
  }

  return { busy: pending !== undefined || running !== undefined, start, view }
}

// Lists the commands behind the keys of the focused row, so people can run them themselves.
export function CommandFooter({ actions, extra }: { actions: ScreenAction[]; extra: KeyHint[] }) {
  return (
    <Box flexDirection="column">
      {actions.length > 0 && (
        <Box flexDirection="column" marginTop={1}>
          {actions.map((action) => (
            <Text key={action.key} color={colors.muted}>
              <Text bold>{action.key}</Text> {action.label}
              {'  '}
              <Text color={colors.accent}>
                {action.commands.map((command) => commandText(command)).join(' && ')}
              </Text>
            </Text>
          ))}
        </Box>
      )}
      <KeyHints hints={[...extra, ...actionHints(actions), ['esc', 'back']]} />
    </Box>
  )
}
