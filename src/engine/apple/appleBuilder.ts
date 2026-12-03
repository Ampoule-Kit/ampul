import type { HostCapacity } from '../../projects/projectResources.ts'
import type { ContainerEngine } from '../ContainerEngine.ts'
import { type AppleContainer, parseContainers } from './appleOutput.ts'

// Apple's container builds images in a separate virtual machine, the builder. Like every
// container it only hands memory back to macOS when it stops, so ampul stops it after a build it
// started. Each build asks for the same size: the builder keeps its build cache when it stops,
// but starts afresh, without it, at a different size.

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

// A builder started at a different size is created afresh, without the build cache of the old one.
export async function startBuilder(
  engine: ContainerEngine,
  resources: BuilderResources,
): Promise<{ exitCode: number; output: string }> {
  const { exitCode, stdout, stderr } = await engine.capture(builderStartArguments(resources))
  return { exitCode, output: `${stdout}${stderr}` }
}

export async function stopBuilder(engine: ContainerEngine): Promise<void> {
  await engine.capture(['builder', 'stop'])
}
