import { findExecutable } from '../system/executables.ts'
import { type RuntimeName, runtimeCommands } from './runtimeNames.ts'

export function findRuntimeExecutable(runtime: RuntimeName): string | undefined {
  return findExecutable(runtimeCommands[runtime])
}
