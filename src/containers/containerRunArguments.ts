import type { ContainerRunContext } from '../engine/ContainerEngine.ts'
import { tunnelPublishArgument } from '../forwarding/tunnel.ts'
import type { ProjectSettings } from '../projects/ProjectSettings.ts'
import {
  containerHome,
  containerName,
  imageName,
  projectLabel,
  sharedCacheVolume,
} from './naming.ts'
import {
  hostMountArguments,
  moduleArguments,
  timeZoneArguments,
  tunnelEnvironmentArguments,
} from './sharedRunArguments.ts'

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

// A container on this machine's network needs no tunnel: its ports are this machine's ports.
function networkArguments(context: ContainerRunContext): string[] {
  if (context.sharesHostNetwork) return ['--network', 'host']
  return ['--publish', tunnelPublishArgument(), ...tunnelEnvironmentArguments(context)]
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
    ...moduleArguments(project, context, ['--privileged']),
    ...networkArguments(context),
    ...timeZoneArguments(context.timeZone),
    imageName(project.name),
  ]
}
