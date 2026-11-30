import {
  tunnelContainerPort,
  tunnelPortVariable,
  tunnelPublishArgument,
  tunnelTokenVariable,
} from '../forwarding/tunnel.ts'
import type { ModuleDefinition } from '../modules/ModuleDefinition.ts'
import type { ProjectSettings } from '../projects/ProjectSettings.ts'
import { type HostMount, volumeArgument } from './hostConfigMounts.ts'
import {
  containerHome,
  containerName,
  imageName,
  moduleVolumeName,
  projectLabel,
  sharedCacheVolume,
} from './naming.ts'

export interface ContainerRunContext {
  isRootlessPodman: boolean
  hostMounts: HostMount[]
  modules: ModuleDefinition[]
  tunnelToken: string
  timeZone: string | undefined
  sharesHostNetwork: boolean
}

function identityArguments(project: ProjectSettings): string[] {
  return [
    '--name',
    containerName(project.name),
    '--hostname',
    project.name,
    '--label',
    `${projectLabel}=${project.name}`,
  ]
}

function sharedCacheArguments(): string[] {
  return ['--volume', `${sharedCacheVolume}:${containerHome()}/.cache`]
}

function userNamespaceArguments(context: ContainerRunContext): string[] {
  return context.isRootlessPodman ? ['--userns=keep-id'] : []
}

function hostMountArguments(context: ContainerRunContext): string[] {
  return context.hostMounts.flatMap((mount) => ['--volume', volumeArgument(mount)])
}

function moduleArguments(project: ProjectSettings, context: ContainerRunContext): string[] {
  const privileged = context.modules.some((module) => module.container.privileged)
  const volumes = context.modules.flatMap((module) => module.container.volumes)
  return [
    ...(privileged ? ['--privileged'] : []),
    ...volumes.flatMap((volume) => [
      '--volume',
      `${moduleVolumeName(project.name, volume.name)}:${volume.path}`,
    ]),
  ]
}

export function timeZoneArguments(timeZone: string | undefined): string[] {
  return timeZone === undefined ? [] : ['--env', `TZ=${timeZone}`]
}

// A container on this machine's network needs no tunnel: its ports are this machine's ports.
function networkArguments(context: ContainerRunContext): string[] {
  if (context.sharesHostNetwork) return ['--network', 'host']
  return [
    '--publish',
    tunnelPublishArgument(),
    '--env',
    `${tunnelPortVariable}=${tunnelContainerPort}`,
    '--env',
    `${tunnelTokenVariable}=${context.tunnelToken}`,
  ]
}

export function containerRunArguments(
  project: ProjectSettings,
  context: ContainerRunContext,
): string[] {
  return [
    'run',
    '--detach',
    '--init',
    ...identityArguments(project),
    '--security-opt',
    'label=disable',
    ...sharedCacheArguments(),
    ...userNamespaceArguments(context),
    ...hostMountArguments(context),
    ...moduleArguments(project, context),
    ...networkArguments(context),
    ...timeZoneArguments(context.timeZone),
    imageName(project.name),
  ]
}
