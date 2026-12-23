import { type RuntimeControl, step } from '../RuntimeControl.ts'
import type { AppleContainerEngine } from './AppleContainerEngine.ts'
import { serviceExplanation, startServiceCommand } from './appleReadiness.ts'

export function appleControl(engine: AppleContainerEngine): RuntimeControl {
  return {
    name: 'Apple container’s service',
    explanation: serviceExplanation,
    stopsRuntime: true,
    stopSteps: [step('container', 'system', 'stop')],
    startSteps: [step(...startServiceCommand)],
    startHint: undefined,
    status: async () => ((await engine.systemStatus()).status.running ? 'running' : 'stopped'),
  }
}
