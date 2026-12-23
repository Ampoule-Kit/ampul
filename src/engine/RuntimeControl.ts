import { findExecutable } from '../system/executables.ts'
import type { ContainerEngine } from './ContainerEngine.ts'

// Stopping and starting the container runtime itself: Apple container's service, the Podman
// machine, or whatever runs the Docker engine. Stopping stops every container first.

export type RuntimePower = 'stop' | 'start' | 'restart'

export type RuntimeStatus = 'running' | 'starting' | 'stopped'

export interface RuntimeStep {
  // As it would be typed: the program, then its arguments.
  command: string[]
  // Asks for a password, so it runs in the terminal instead of behind a progress line.
  needsTerminal: boolean
}

export interface RuntimeControl {
  // What stops and starts, as in "Stopping the Podman machine".
  readonly name: string
  readonly explanation: string
  // False where nothing runs besides the containers, as with Podman on Linux, or where ampul
  // does not know how to stop it: stopping then only stops the containers.
  readonly stopsRuntime: boolean
  readonly stopSteps: RuntimeStep[]
  // Undefined when ampul cannot start it; startHint then says how.
  readonly startSteps: RuntimeStep[] | undefined
  readonly startHint: string | undefined
  status: () => Promise<RuntimeStatus>
}

export function step(...command: string[]): RuntimeStep {
  return { command, needsTerminal: false }
}

export function stepWithPassword(...command: string[]): RuntimeStep {
  return { command, needsTerminal: true }
}

export function stepText(steps: RuntimeStep[]): string {
  return steps.map((each) => each.command.join(' ')).join(' && ')
}

// Every command stopping runs, the containers first, as it would be typed.
export function stopCommandText(
  engine: ContainerEngine,
  control: RuntimeControl,
  running: string[],
): string {
  const stopContainers =
    running.length > 0
      ? [[engine.commandName, ...engine.stopContainersArguments(running)].join(' ')]
      : []
  return [
    ...stopContainers,
    ...(control.stopSteps.length > 0 ? [stepText(control.stopSteps)] : []),
  ].join(' && ')
}

// The program behind a step: the engine's own command is run as ampul found it.
export function stepExecutable(engine: ContainerEngine, program: string): string {
  if (program === engine.commandName) return engine.selection.executable
  return findExecutable(program) ?? program
}

export async function reachableStatus(engine: ContainerEngine): Promise<RuntimeStatus> {
  return (await engine.reachability()).reachable ? 'running' : 'stopped'
}
