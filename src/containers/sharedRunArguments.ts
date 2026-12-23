import type { ContainerRunContext } from '../engine/ContainerEngine.ts'
import {
  tunnelContainerPort,
  tunnelPortVariable,
  tunnelTokenVariable,
} from '../forwarding/tunnel.ts'
import type { ProjectSettings } from '../projects/ProjectSettings.ts'
import { volumeArgument } from './hostConfigMounts.ts'
import { moduleVolumeName } from './naming.ts'

// The arguments of `run` that every container engine takes in the same form.

export function hostMountArguments(context: ContainerRunContext): string[] {
  return context.hostMounts.flatMap((mount) => ['--volume', volumeArgument(mount)])
}

export function moduleArguments(
  project: ProjectSettings,
  context: ContainerRunContext,
  privilegedArguments: string[],
): string[] {
  const privileged = context.modules.some((module) => module.container.privileged)
  const volumes = context.modules.flatMap((module) => module.container.volumes)
  return [
    ...(privileged ? privilegedArguments : []),
    ...volumes.flatMap((volume) => [
      '--volume',
      `${moduleVolumeName(project.name, volume.name)}:${volume.path}`,
    ]),
  ]
}

export function tunnelEnvironmentArguments(context: ContainerRunContext): string[] {
  return [
    '--env',
    `${tunnelPortVariable}=${tunnelContainerPort}`,
    '--env',
    `${tunnelTokenVariable}=${context.tunnelToken}`,
  ]
}

export function timeZoneArguments(timeZone: string | undefined): string[] {
  return timeZone === undefined ? [] : ['--env', `TZ=${timeZone}`]
}
