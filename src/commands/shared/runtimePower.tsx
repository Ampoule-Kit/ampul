import { setTimeout as wait } from 'node:timers/promises'
import { Text } from 'ink'
import { projectNameFromContainerName } from '../../containers/naming.ts'
import type { ContainerEngine } from '../../engine/ContainerEngine.ts'
import {
  type RuntimeControl,
  type RuntimeStep,
  stepExecutable,
} from '../../engine/runtimeControl.ts'
import { stopPortForwarding } from '../../forwarding/portForwarding.ts'
import { Problem } from '../../problems/Problem.ts'
import { runAttachedToTerminal, streamCommand } from '../../system/processes.ts'
import { LogFile } from '../../tasks/LogFile.ts'
import type { Task, TaskContext } from '../../tasks/TaskRunner.ts'
import { runTasks } from '../../ui/runTasks.tsx'
import type { RuntimePower } from '../../ui/screens/engine/RuntimeSection.tsx'
import { printElement } from '../../ui/terminal.tsx'
import { colors, symbols } from '../../ui/theme.ts'

// Stopping and starting the container runtime from ampul. Stopping ends every container first,
// with ampul's port forwarding, so nothing is left running; ampul then quits, as nothing it does
// works without the runtime. Steps that ask for a password run in the terminal.

const readyTimeoutMilliseconds = 180_000
const readyPollMilliseconds = 1000

type Stage = { task: Task } | { step: RuntimeStep }

function stepFailed(title: string, step: RuntimeStep): Problem {
  return new Problem(`${title} failed`, {
    fixes: [
      { description: 'Run it yourself to see what is wrong', command: step.command.join(' ') },
    ],
  })
}

function stepTask(engine: ContainerEngine, title: string, step: RuntimeStep): Task {
  return {
    title,
    run: async (context: TaskContext) => {
      const [program = '', ...args] = step.command
      const exitCode = await streamCommand(stepExecutable(engine, program), args, {
        onOutput: context.output,
        onLine: context.outputLine,
        detached: true,
      })
      if (exitCode !== 0) throw stepFailed(title, step)
    },
  }
}

async function runInTerminal(engine: ContainerEngine, title: string, step: RuntimeStep) {
  printElement(
    <Text>
      <Text bold>{title}</Text> <Text color={colors.muted}>runs {step.command.join(' ')}</Text>
    </Text>,
  )
  const [program = '', ...args] = step.command
  const exitCode = await runAttachedToTerminal(stepExecutable(engine, program), args)
  if (exitCode !== 0) throw stepFailed(title, step)
}

function runtimeStages(
  engine: ContainerEngine,
  title: string,
  steps: RuntimeStep[],
): (Stage & { title: string })[] {
  return steps.map((step) =>
    step.needsTerminal ? { step, title } : { task: stepTask(engine, title, step), title },
  )
}

// Runs tasks behind progress lines, and steps that ask for a password in the terminal, in order.
async function runStages(
  engine: ContainerEngine,
  stages: (Stage & { title: string })[],
  logFile: LogFile,
): Promise<void> {
  let batch: Task[] = []
  const runBatch = async () => {
    if (batch.length === 0) return
    const result = await runTasks(batch, logFile)
    batch = []
    if (!result.succeeded) throw result.problem
  }
  for (const stage of stages) {
    if ('task' in stage) {
      batch.push(stage.task)
    } else {
      await runBatch()
      await runInTerminal(engine, stage.title, stage.step)
    }
  }
  await runBatch()
}

function containerCount(count: number): string {
  return count === 1 ? '1 container' : `${count} containers`
}

async function waitUntilReady(engine: ContainerEngine): Promise<void> {
  const deadline = Date.now() + readyTimeoutMilliseconds
  let errorOutput = ''
  while (Date.now() < deadline) {
    const reachability = await engine.reachability()
    if (reachability.reachable) return
    errorOutput = reachability.errorOutput
    await wait(readyPollMilliseconds)
  }
  throw new Problem(`${engine.displayName} did not answer after starting`, {
    outputTail: errorOutput.split('\n'),
    fixes: [{ description: 'Check it with ampul doctor', command: 'ampul doctor' }],
  })
}

function stopStages(
  engine: ContainerEngine,
  control: RuntimeControl,
  running: string[],
): (Stage & { title: string })[] {
  const stopContainers = engine.stopContainersArguments(running)
  // Only the projects of this runtime: one on another, chosen with AMPUL_RUNTIME, keeps its ports.
  const projects = running.flatMap((name) => projectNameFromContainerName(name) ?? [])
  const stopForwarding = async () => {
    for (const project of projects) await stopPortForwarding(project)
  }
  return [
    {
      title: 'Stopping port forwarding',
      task: { title: 'Stopping port forwarding', run: stopForwarding },
    },
    ...(running.length > 0
      ? runtimeStages(engine, `Stopping ${containerCount(running.length)}`, [
          { command: [engine.commandName, ...stopContainers], needsTerminal: false },
        ])
      : []),
    ...runtimeStages(engine, `Stopping ${control.name}`, control.stopSteps),
  ]
}

function startStages(
  engine: ContainerEngine,
  control: RuntimeControl,
): (Stage & { title: string })[] {
  if (!control.startSteps) {
    throw new Problem(`ampul cannot start ${control.name}`, {
      explanation: control.explanation,
      fixes: control.startHint ? [{ description: control.startHint }] : [],
    })
  }
  const waiting = `Waiting for ${engine.displayName} to answer`
  return [
    ...runtimeStages(engine, `Starting ${control.name}`, control.startSteps),
    { title: waiting, task: { title: waiting, run: () => waitUntilReady(engine) } },
  ]
}

async function stopEverything(engine: ContainerEngine, control: RuntimeControl): Promise<string[]> {
  const running = await engine.runningContainers()
  await runStages(engine, stopStages(engine, control, running), new LogFile('engine', 'stop'))
  return running
}

export async function stopRuntime(engine: ContainerEngine, control: RuntimeControl) {
  const running = await stopEverything(engine, control)
  const stopped = [
    ...(running.length > 0 ? [containerCount(running.length)] : []),
    ...(control.stopsRuntime ? [control.name] : []),
  ]
  printElement(
    <Text>
      <Text color={colors.success}>{symbols.success}</Text>{' '}
      {stopped.length > 0 ? `Stopped ${stopped.join(' and ')}.` : 'Nothing was running.'}{' '}
      <Text color={colors.muted}>
        {control.stopsRuntime && control.startSteps
          ? 'Run ampul to start it again.'
          : 'Your projects are kept; ampul start brings one back.'}
      </Text>
    </Text>,
  )
}

export async function startRuntime(engine: ContainerEngine, control: RuntimeControl) {
  await runStages(engine, startStages(engine, control), new LogFile('engine', 'start'))
}

// Returns whether ampul should quit: it does after stopping the runtime, always.
export async function applyRuntimePower(
  engine: ContainerEngine,
  control: RuntimeControl,
  power: RuntimePower,
): Promise<boolean> {
  if (power === 'start') {
    await startRuntime(engine, control)
    return false
  }
  if (power === 'stop') {
    await stopRuntime(engine, control)
    return true
  }
  await stopEverything(engine, control)
  await startRuntime(engine, control)
  return false
}
