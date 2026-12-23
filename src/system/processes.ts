import { type ChildProcess, spawn } from 'node:child_process'
import os from 'node:os'
import type { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { environmentWith } from './environment.ts'
import { LineSplitter } from './LineSplitter.ts'

export interface CapturedOutput {
  exitCode: number
  stdout: string
  stderr: string
}

export interface ProcessOptions {
  input?: string | Buffer | Readable | undefined
  environment?: Record<string, string> | undefined
  workingDirectory?: string | undefined
  timeoutMilliseconds?: number | undefined
  // Runs it in a session of its own, so what it leaves running, such as the virtual machine of
  // `podman machine start`, is not ended with this terminal or ampul's process group.
  detached?: boolean | undefined
}

export interface StreamingOptions extends ProcessOptions {
  onOutput?: ((chunk: string) => void) | undefined
  onLine?: ((line: string) => void) | undefined
}

const commandNotFoundExitCode = 127
// A shell reports a program that a signal ended as this plus the number of the signal.
const signalExitCodeBase = 128
const genericFailureExitCode = 1
const runningChildren = new Set<ChildProcess>()

function startProcess(
  executable: string,
  args: string[],
  options: ProcessOptions,
  stdio: 'pipe' | 'inherit',
): ChildProcess {
  const child = spawn(executable, args, {
    cwd: options.workingDirectory,
    env: environmentWith(options.environment),
    stdio: stdio === 'inherit' ? 'inherit' : ['pipe', 'pipe', 'pipe'],
    timeout: options.timeoutMilliseconds,
    detached: options.detached === true,
    windowsHide: true,
  })
  runningChildren.add(child)
  child.on('close', () => {
    runningChildren.delete(child)
  })
  return child
}

export function stopRunningProcesses(): void {
  for (const child of runningChildren) child.kill('SIGTERM')
}

function feedInput(child: ChildProcess, input: ProcessOptions['input']): void {
  if (!child.stdin) return
  child.stdin.on('error', () => {})
  if (input === undefined) {
    child.stdin.end()
  } else if (typeof input === 'string' || Buffer.isBuffer(input)) {
    child.stdin.end(input)
  } else {
    // An input that cannot be read ends the program too, instead of leaving it waiting for more.
    pipeline(input, child.stdin).catch(() => child.kill('SIGTERM'))
  }
}

function exitCodeOf(exitCode: number | null, signal: NodeJS.Signals | null): number {
  if (exitCode !== null) return exitCode
  return signal ? signalExitCodeBase + os.constants.signals[signal] : genericFailureExitCode
}

function waitForExit(
  child: ChildProcess,
  onStartFailure: (message: string) => void,
): Promise<number> {
  return new Promise((resolve) => {
    child.on('error', (error: NodeJS.ErrnoException) => {
      onStartFailure(
        error.code === 'ENOENT' ? `${child.spawnfile}: command not found` : error.message,
      )
      resolve(commandNotFoundExitCode)
    })
    child.on('close', (exitCode, signal) => resolve(exitCodeOf(exitCode, signal)))
  })
}

export async function captureCommand(
  executable: string,
  args: string[],
  options: ProcessOptions = {},
): Promise<CapturedOutput> {
  const child = startProcess(executable, args, options, 'pipe')
  let stdout = ''
  let stderr = ''
  child.stdout?.setEncoding('utf8').on('data', (chunk: string) => {
    stdout += chunk
  })
  child.stderr?.setEncoding('utf8').on('data', (chunk: string) => {
    stderr += chunk
  })
  feedInput(child, options.input)
  const exitCode = await waitForExit(child, (message) => {
    stderr += message
  })
  return { exitCode, stdout, stderr }
}

export async function streamCommand(
  executable: string,
  args: string[],
  options: StreamingOptions = {},
): Promise<number> {
  const child = startProcess(executable, args, options, 'pipe')
  const lines = new LineSplitter((line) => options.onLine?.(line))
  const receive = (chunk: string) => {
    options.onOutput?.(chunk)
    lines.push(chunk)
  }
  child.stdout?.setEncoding('utf8').on('data', receive)
  child.stderr?.setEncoding('utf8').on('data', receive)
  feedInput(child, options.input)
  const exitCode = await waitForExit(child, (message) => {
    receive(message + '\n')
  })
  lines.flush()
  return exitCode
}

export function runAttachedToTerminal(
  executable: string,
  args: string[],
  options: ProcessOptions = {},
): Promise<number> {
  const child = startProcess(executable, args, options, 'inherit')
  return waitForExit(child, (message) => {
    process.stderr.write(message + '\n')
  })
}
