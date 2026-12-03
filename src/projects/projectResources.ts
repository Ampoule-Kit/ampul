import os from 'node:os'
import type { ModuleDefinition } from '../modules/ModuleDefinition.ts'
import type { ProjectResources, ProjectSettings } from './ProjectSettings.ts'

export interface HostCapacity {
  cpus: number
  memoryGigabytes: number
}

const recommendedCpus = 4
const recommendedMemoryGigabytes = 4
// macOS and the apps on it keep this much memory for themselves.
const memoryKeptForHostGigabytes = 4
const bytesPerGigabyte = 1024 ** 3

export function hostCapacity(): HostCapacity {
  return {
    cpus: os.availableParallelism(),
    memoryGigabytes: Math.round(os.totalmem() / bytesPerGigabyte),
  }
}

export function largestMemoryGigabytes(host: HostCapacity): number {
  return Math.max(1, host.memoryGigabytes - memoryKeptForHostGigabytes)
}

function withinHost(resources: ProjectResources, host: HostCapacity): ProjectResources {
  return {
    cpus: Math.max(1, Math.min(resources.cpus, host.cpus)),
    memoryGigabytes: Math.max(1, Math.min(resources.memoryGigabytes, largestMemoryGigabytes(host))),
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
  return withinHost({ cpus: recommendedCpus, memoryGigabytes }, host)
}

export function projectResources(
  project: Pick<ProjectSettings, 'resources'>,
  modules: readonly Pick<ModuleDefinition, 'container'>[],
  host: HostCapacity,
): ProjectResources {
  return project.resources
    ? withinHost(project.resources, host)
    : recommendedResources(modules, host)
}

export function describeResources(resources: ProjectResources): string {
  const cpus = resources.cpus === 1 ? '1 CPU' : `${resources.cpus} CPUs`
  return `${cpus}, ${resources.memoryGigabytes} GB memory`
}
