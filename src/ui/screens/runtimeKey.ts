import type { RuntimeStatus } from '../../engine/runtimeControl.ts'

// The key on ampul's home screen that stops and starts the container runtime.
export const runtimeKey = 'S'

// How long a first press of the runtime key waits for the second that stops the runtime.
export const armedMilliseconds = 3000

export type RuntimeKeyOutcome = 'arm' | 'stop' | 'start' | 'ignore'

// The runtime key starts a stopped runtime at once, and stops a running one when pressed twice.
export function runtimeKeyOutcome(
  status: RuntimeStatus,
  armed: boolean,
  canStart: boolean,
): RuntimeKeyOutcome {
  if (status === 'running') return armed ? 'stop' : 'arm'
  if (status === 'stopped' && canStart) return 'start'
  return 'ignore'
}
