// The one place that reads the environment.
/* oxlint-disable node/no-process-env */
export function environmentVariable(name: string): string | undefined {
  const value = process.env[name]
  return value === undefined || value === '' ? undefined : value
}

export function isEnvironmentFlagSet(name: string): boolean {
  return environmentVariable(name) !== undefined
}

// The environment of a program ampul starts: its own, with changes.
export function environmentWith(changes: Record<string, string> = {}): NodeJS.ProcessEnv {
  return { ...process.env, ...changes }
}
