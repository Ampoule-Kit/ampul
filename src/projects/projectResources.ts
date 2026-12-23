import os from 'node:os'
import type { ModuleDefinition } from '../modules/ModuleDefinition.ts'
import { bytesPerGigabyte } from '../text/sizes.ts'
import type { ProjectResources, ProjectSettings } from './ProjectSettings.ts'

export interface HostCapacity {
  cpus: number
  memoryGigabytes: number
}

const recommendedCpus = 4
const recommendedMemoryGigabytes = 4
// macOS and the apps on it keep this much memory for themselves.
const memoryKeptForHostGigabytes = 4
// A project that leaves macOS fewer CPUs than this makes the Mac itself slow.
const cpusKeptForHost = 3
// The CPUs and memory a project can choose from, in steps of 2 up to 16.
export const resourceChoices = [2, 4, 6, 8, 10, 12, 14, 16] as const

// How a choice fits this Mac: it fits, it leaves macOS too little, or the Mac doesn't have it.
export type ResourceFit = 'fits' | 'tight' | 'tooLarge'

export function hostCapacity(): HostCapacity {
  return {
    cpus: os.availableParallelism(),
    memoryGigabytes: Math.round(os.totalmem() / bytesPerGigabyte),
  }
}

export function largestMemoryGigabytes(host: HostCapacity): number {
  return Math.max(1, host.memoryGigabytes - memoryKeptForHostGigabytes)
}

export function cpusFit(cpus: number, host: HostCapacity): ResourceFit {
  if (cpus > host.cpus) return 'tooLarge'
  return cpus > host.cpus - cpusKeptForHost ? 'tight' : 'fits'
}

export function memoryFit(memoryGigabytes: number, host: HostCapacity): ResourceFit {
  if (memoryGigabytes > host.memoryGigabytes) return 'tooLarge'
  return memoryGigabytes > largestMemoryGigabytes(host) ? 'tight' : 'fits'
}

// A recommendation leaves macOS the memory it keeps for itself.
function recommendedWithinHost(resources: ProjectResources, host: HostCapacity): ProjectResources {
  return {
    cpus: Math.max(1, Math.min(resources.cpus, host.cpus)),
    memoryGigabytes: Math.max(1, Math.min(resources.memoryGigabytes, largestMemoryGigabytes(host))),
  }
}

// A project's own choice may use all of this Mac, but no more than it has.
function chosenWithinHost(resources: ProjectResources, host: HostCapacity): ProjectResources {
  return {
    cpus: Math.max(1, Math.min(resources.cpus, host.cpus)),
    memoryGigabytes: Math.max(1, Math.min(resources.memoryGigabytes, host.memoryGigabytes)),
  }
}

export function recommendedResources(
  modules: readonly Pick<ModuleDefinition, 'container'>[],
  host: HostCapacity,
): ProjectResources {
  const memoryGigabytes = Math.max(
    recommendedMemoryGigabytes,
    ...modules.map((module) => module.container.memoryGigabytes ?? 0),
  )
  return recommendedWithinHost({ cpus: recommendedCpus, memoryGigabytes }, host)
}

export function projectResources(
  project: Pick<ProjectSettings, 'resources'>,
  modules: readonly Pick<ModuleDefinition, 'container'>[],
  host: HostCapacity,
): ProjectResources {
  return project.resources
    ? chosenWithinHost(project.resources, host)
    : recommendedResources(modules, host)
}

export function describeResources(resources: ProjectResources): string {
  const cpus = resources.cpus === 1 ? '1 CPU' : `${resources.cpus} CPUs`
  return `${cpus}, ${resources.memoryGigabytes} GB memory`
}
