import type { HostCapacity } from '../../projects/projectResources.ts'
import type { TaskContext } from '../../tasks/TaskRunner.ts'
import type { ContainerEngine } from '../ContainerEngine.ts'
import { type AppleContainer, parseContainers } from './appleOutput.ts'

// Apple's container builds images in a separate virtual machine, the builder. It keeps the CPUs
// and memory it was started with, and like every container it only hands memory back to macOS
// when it stops, so ampul starts it with what a build needs and stops it again afterwards.

export interface BuilderResources {
  cpus: number
  memoryGigabytes: number
}

const bytesPerGigabyte = 1024 ** 3
const fewestBuilderCpus = 2
const mostBuilderCpus = 8
const cpusKeptForHost = 2
const leastBuilderMemoryGigabytes = 4
const mostBuilderMemoryGigabytes = 8
const memoryKeptForHostGigabytes = 2

function clamp(value: number, lowest: number, highest: number): number {
  return Math.min(Math.max(value, lowest), highest)
}

export function recommendedBuilderResources(host: HostCapacity): BuilderResources {
  return {
    cpus: clamp(host.cpus - cpusKeptForHost, fewestBuilderCpus, mostBuilderCpus),
    memoryGigabytes: clamp(
      Math.floor(host.memoryGigabytes / 2) - memoryKeptForHostGigabytes,
      leastBuilderMemoryGigabytes,
      mostBuilderMemoryGigabytes,
    ),
  }
}

export function builderStartArguments(resources: BuilderResources): string[] {
  return [
    'builder',
    'start',
    '--cpus',
    String(resources.cpus),
    '--memory',
    `${resources.memoryGigabytes}G`,
  ]
}

export async function builderState(engine: ContainerEngine): Promise<AppleContainer | undefined> {
  const { exitCode, stdout } = await engine.capture(['builder', 'status', '--format', 'json'])
  return exitCode === 0 ? parseContainers(stdout)[0] : undefined
}

export function builderMatches(builder: AppleContainer, resources: BuilderResources): boolean {
  return (
    builder.state === 'running' &&
    builder.cpus === resources.cpus &&
    builder.memoryBytes === resources.memoryGigabytes * bytesPerGigabyte
  )
}

export async function deleteBuilder(engine: ContainerEngine): Promise<void> {
  await engine.capture(['builder', 'stop'])
  await engine.capture(['builder', 'delete', '--force'])
}

// Leaves the builder running with the given resources. Returns whether it had to start it.
export async function startBuilder(
  engine: ContainerEngine,
  resources: BuilderResources,
  context?: TaskContext,
): Promise<{ started: boolean; exitCode: number; output: string }> {
  const current = await builderState(engine)
  if (current && builderMatches(current, resources))
    return { started: false, exitCode: 0, output: '' }
  // A builder keeps the resources it was created with, so a different size means a new one.
  if (current) await deleteBuilder(engine)
  context?.detail(
    `Starting the image builder with ${resources.cpus} CPUs and ${resources.memoryGigabytes} GB memory`,
  )
  const { exitCode, stdout, stderr } = await engine.capture(builderStartArguments(resources))
  return { started: true, exitCode, output: `${stdout}${stderr}` }
}

export async function stopBuilder(engine: ContainerEngine): Promise<void> {
  await engine.capture(['builder', 'stop'])
}
