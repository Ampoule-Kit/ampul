import type { ContainerEngine } from './ContainerEngine.ts'
import type { EngineFault } from './engineDiagnosis.ts'
import { engineFor } from './engineFactory.ts'
import { selectRuntime } from './runtimeSelection.ts'

export type EngineDiagnosis =
  | { ready: true; engine: ContainerEngine }
  | ({ ready: false; engine: ContainerEngine } & EngineFault)

export function createEngine(): ContainerEngine {
  return engineFor(selectRuntime())
}

export async function diagnoseEngine(engine: ContainerEngine): Promise<EngineDiagnosis> {
  const fault = await engine.diagnose()
  return fault ? { ready: false, engine, ...fault } : { ready: true, engine }
}
