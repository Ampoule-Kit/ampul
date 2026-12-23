import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { z } from 'zod'
import { errorCode } from '../system/errorCodes.ts'
import { writeFileAtomically } from '../system/files.ts'
import { ampulPaths } from '../system/platform.ts'

const clockSlackMilliseconds = 10_000
const lockSchema = z.object({ pid: z.int(), containerId: z.string() })
const reportSchema = z.object({
  forwarded: z.array(z.int()),
  unavailable: z.array(z.int()),
  sockets: z
    .array(z.object({ address: z.string(), port: z.int(), protocol: z.enum(['tcp', 'udp']) }))
    .default([]),
  lan: z
    .object({
      enabled: z.boolean(),
      shared: z.boolean().default(false),
      address: z.string().optional(),
      error: z.string().optional(),
      open: z.array(z.string()),
      unavailable: z.array(z.string()),
    })
    .default({ enabled: false, shared: false, open: [], unavailable: [] }),
})

export type ForwarderLock = z.infer<typeof lockSchema>
export type PortsReport = z.infer<typeof reportSchema>

function lockFile(projectName: string): string {
  return path.join(ampulPaths.forwarding, `${projectName}.pid`)
}

function reportFile(projectName: string): string {
  return path.join(ampulPaths.forwarding, `${projectName}.json`)
}

function readJson<T>(file: string, schema: z.ZodType<T>): T | undefined {
  try {
    const parsed = schema.safeParse(JSON.parse(fs.readFileSync(file, 'utf8')))
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

export function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return errorCode(error) === 'EPERM'
  }
}

// After a restart of this machine, the process ID in a lock can belong to any other program.
function isFromBeforeBoot(file: string): boolean {
  const bootedAt = Date.now() - os.uptime() * 1000
  const stats = fs.statSync(file, { throwIfNoEntry: false })
  return stats !== undefined && stats.mtimeMs < bootedAt - clockSlackMilliseconds
}

export function readLiveLock(projectName: string): ForwarderLock | undefined {
  const file = lockFile(projectName)
  const lock = readJson(file, lockSchema)
  return lock && isProcessAlive(lock.pid) && !isFromBeforeBoot(file) ? lock : undefined
}

export function claimLock(projectName: string, containerId: string): boolean {
  fs.mkdirSync(ampulPaths.forwarding, { recursive: true })
  const content = JSON.stringify({ pid: process.pid, containerId })
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(lockFile(projectName), content, { flag: 'wx' })
      return true
    } catch (error) {
      if (errorCode(error) !== 'EEXIST') throw error
      if (readLiveLock(projectName)) return false
      fs.rmSync(lockFile(projectName), { force: true })
    }
  }
  return false
}

export function releaseLock(projectName: string): void {
  const lock = readJson(lockFile(projectName), lockSchema)
  if (lock?.pid !== process.pid) return
  fs.rmSync(reportFile(projectName), { force: true })
  fs.rmSync(lockFile(projectName), { force: true })
}

export function removeForwarderFiles(projectName: string): void {
  fs.rmSync(reportFile(projectName), { force: true })
  fs.rmSync(lockFile(projectName), { force: true })
}

export function writeReport(projectName: string, report: PortsReport): void {
  writeFileAtomically(reportFile(projectName), JSON.stringify(report) + '\n')
}

export function readReport(projectName: string): PortsReport | undefined {
  if (!readLiveLock(projectName)) return undefined
  return readJson(reportFile(projectName), reportSchema)
}

export function projectsWithForwarders(): string[] {
  try {
    return fs
      .readdirSync(ampulPaths.forwarding)
      .filter((entry) => entry.endsWith('.pid'))
      .map((entry) => entry.slice(0, -'.pid'.length))
  } catch {
    return []
  }
}
