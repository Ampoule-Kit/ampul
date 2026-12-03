import type { ContainerRunContext } from '../engine/ContainerEngine.ts'
import {
  tunnelContainerPort,
  tunnelPortVariable,
  tunnelTokenVariable,
} from '../forwarding/tunnel.ts'
import type { ProjectSettings } from '../projects/ProjectSettings.ts'
import { timeZoneArguments } from './containerRunArguments.ts'
import { volumeArgument } from './hostConfigMounts.ts'
import {
  containerHome,
  containerName,
  imageName,
  moduleVolumeName,
  projectLabel,
} from './naming.ts'

// Where `container run --ssh` puts the socket of this machine's SSH agent in the container.
export const forwardedSshAgentSocket = '/var/host-services/ssh-auth.sock'
export const hostSshAgentVariable = 'AMPUL_HOST_SSH_AGENT'

// Apple's container has no --privileged. These give the container every capability and leave
// /proc and /sys as they are, which is what a container engine inside it needs.
export const privilegedArguments = [
  '--cap-add',
  'ALL',
  '--masked-path',
  'NONE',
  '--read-only-path',
  'NONE',
]

function resourceArguments(context: ContainerRunContext): string[] {
  return [
    '--cpus',
    String(context.resources.cpus),
    '--memory',
    `${context.resources.memoryGigabytes}G`,
  ]
}

function moduleArguments(project: ProjectSettings, context: ContainerRunContext): string[] {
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

// The container uses this machine's SSH agent, when there is one, instead of starting its own.
function sshArguments(context: ContainerRunContext): string[] {
  if (!context.hostSshAgent) return []
  return [
    '--ssh',
    '--env',
    `SSH_AUTH_SOCK=${forwardedSshAgentSocket}`,
    '--env',
    `${hostSshAgentVariable}=1`,
  ]
}

// Each container has its own address, which this machine reaches directly, so the tunnel port
// is not published: ampul connects to the container's address instead.
function tunnelArguments(context: ContainerRunContext): string[] {
  return [
    '--env',
    `${tunnelPortVariable}=${tunnelContainerPort}`,
    '--env',
    `${tunnelTokenVariable}=${context.tunnelToken}`,
  ]
}

export function appleRunArguments(
  project: ProjectSettings,
  context: ContainerRunContext,
): string[] {
  return [
    'run',
    '--detach',
    '--init',
    '--name',
    containerName(project.name),
    '--label',
    `${projectLabel}=${project.name}`,
    ...resourceArguments(context),
    '--volume',
    `${context.cacheVolume}:${containerHome()}/.cache`,
    ...context.hostMounts.flatMap((mount) => ['--volume', volumeArgument(mount)]),
    ...moduleArguments(project, context),
    ...sshArguments(context),
    ...tunnelArguments(context),
    ...timeZoneArguments(context.timeZone),
    imageName(project.name),
  ]
}
