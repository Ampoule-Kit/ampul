import { ampulSettings } from '../settings/settingsStore.ts'

export const projectLabel = 'ampul.project'
export const cacheLabel = 'ampul.cache'
export const imageLabel = 'ampul.image'
export const buildStageLabel = 'ampul.build-stage'
// Images are named after what they hold, not after a project, so projects can share one.
export const imageRepository = 'ampul-tools'
export const sharedCacheVolume = 'ampul-cache'

const resourcePrefix = 'ampul-'

export function containerName(projectName: string): string {
  return resourcePrefix + projectName
}

export function moduleVolumeName(projectName: string, volumeName: string): string {
  return `${resourcePrefix}${projectName}-${volumeName}`
}

export function projectNameFromContainerName(name: string): string | undefined {
  return name.startsWith(resourcePrefix) ? name.slice(resourcePrefix.length) : undefined
}

export function containerUser(): string {
  return ampulSettings().containerUser
}

export function containerHome(): string {
  return `/home/${containerUser()}`
}

export function containerCodeDirectory(): string {
  return `${containerHome()}/work`
}
