import type { Problem, ProblemFix } from '../problems/Problem.ts'

export interface EngineRepair {
  offer: string
  progressTitle: string
  command: string[]
}

// Why an engine cannot be used right now, and what ampul can do about it.
export interface EngineFault {
  problem: Problem
  repair?: EngineRepair | undefined
  // The runtime is not running, and starting it would help, as with Docker Desktop closed.
  runtimeStopped?: boolean | undefined
}

export type HealthStatus = 'pass' | 'warn' | 'fail'

export interface HealthCheck {
  title: string
  status: HealthStatus
  detail: string
  fixes?: ProblemFix[] | undefined
}
