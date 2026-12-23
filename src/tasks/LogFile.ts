import fs from 'node:fs'
import path from 'node:path'
import { ampulPaths } from '../system/platform.ts'

const logsKeptPerProject = 10

export class LogFile {
  readonly path: string
  // Stays open for as long as ampul runs, as a build writes to it thousands of times.
  private readonly descriptor: number

  constructor(scope: string, purpose: string) {
    const directory = path.join(ampulPaths.logs, scope)
    fs.mkdirSync(directory, { recursive: true })
    removeOldLogs(directory)
    const timestamp = new Date()
      .toISOString()
      .replaceAll(/[:.]/g, '-')
      .replace('T', '_')
      .slice(0, 19)
    this.path = path.join(directory, `${timestamp}-${purpose}.log`)
    this.descriptor = fs.openSync(this.path, 'a')
  }

  write(text: string): void {
    fs.writeSync(this.descriptor, text)
  }

  heading(title: string): void {
    this.write(`\n==> ${title}\n`)
  }
}

function removeOldLogs(directory: string): void {
  const logs = fs
    .readdirSync(directory)
    .filter((entry) => entry.endsWith('.log'))
    .toSorted()
  for (const oldLog of logs.slice(0, Math.max(0, logs.length - logsKeptPerProject + 1))) {
    fs.rmSync(path.join(directory, oldLog), { force: true })
  }
}
