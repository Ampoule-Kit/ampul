import type { ContainerEngine } from '../engine/ContainerEngine.ts'
import { stopPortForwarding } from '../forwarding/portForwarding.ts'
import { newTunnelToken } from '../forwarding/tunnel.ts'
import { lanSupport, sharesHostNetwork } from '../lan/lanSupport.ts'
import { moduleCatalog } from '../modules/moduleCatalog.ts'
import { installationOrder } from '../modules/moduleSelection.ts'
import { Problem } from '../problems/Problem.ts'
import type { ProjectSettings } from '../projects/ProjectSettings.ts'
import { hostCapacity, projectResources } from '../projects/projectResources.ts'
import { environmentVariable } from '../system/environment.ts'
import { hostTimeZone } from '../system/platform.ts'
import type { TaskContext } from '../tasks/TaskRunner.ts'
import { outputLines } from '../text/lines.ts'
import { unsharedFoldersIn, unsharedFoldersProblem } from './folderSharing.ts'
import { type HostMount, hostConfigMounts } from './hostConfigMounts.ts'
import { containerName, moduleVolumeName, projectLabel } from './naming.ts'
import { codeMounts, foldersMountedEmpty } from './projectCode.ts'
import { recordedProjectImages } from './projectImages.ts'

export async function removeContainer(engine: ContainerEngine, projectName: string): Promise<void> {
  await stopPortForwarding(projectName)
  requireContainersRemoved(await engine.removeContainers([containerName(projectName)]))
}

export function requireContainersRemoved(failures: string[]): void {
  if (failures.length === 0) return
  throw new Problem('A container could not be removed', { outputTail: failures })
}

export async function createContainer(
  engine: ContainerEngine,
  project: ProjectSettings,
  context: TaskContext,
): Promise<void> {
  const [image] = recordedProjectImages(project.name)
  if (image === undefined) throw new Error(`No image was built for ${project.name}`)
  const folderMounts = codeMounts(project)
  const modules = installationOrder(project, moduleCatalog())
  const cacheVolume = engine.cacheVolume(project.name)
  const moduleVolumes = modules.flatMap((module) =>
    module.container.volumes.map((volume) => ({
      name: moduleVolumeName(project.name, volume.name),
      label: `${projectLabel}=${project.name}`,
    })),
  )
  const [isRootlessPodman, configMounts, support] = await Promise.all([
    engine.isRootlessPodman(),
    hostConfigMounts(),
    lanSupport(engine),
    ...[cacheVolume, ...moduleVolumes].map((volume) => engine.ensureVolume(volume)),
  ])
  const runArguments = engine.runArguments(project, {
    image,
    isRootlessPodman,
    hostMounts: [...configMounts, ...folderMounts],
    modules,
    tunnelToken: newTunnelToken(),
    timeZone: hostTimeZone(),
    sharesHostNetwork: sharesHostNetwork(support, project),
    resources: projectResources(project, modules, hostCapacity()),
    cacheVolume: cacheVolume.name,
    hostSshAgent: environmentVariable('SSH_AUTH_SOCK') !== undefined,
  })
  const { exitCode, stderr } = await engine.capture(runArguments)
  context.output(stderr)
  if (exitCode !== 0) throw containerCreationFailed(engine, project, folderMounts, stderr)

  const emptyFolders = await foldersMountedEmpty(engine, project, folderMounts)
  if (emptyFolders.length > 0) throw unsharedFoldersProblem(engine, project, emptyFolders)
}

function containerCreationFailed(
  engine: ContainerEngine,
  project: ProjectSettings,
  folderMounts: HostMount[],
  errorOutput: string,
): Problem {
  const unsharedFolders = unsharedFoldersIn(
    errorOutput,
    folderMounts.map((mount) => mount.hostPath),
  )
  if (unsharedFolders.length > 0) {
    return unsharedFoldersProblem(engine, project, unsharedFolders, errorOutput)
  }
  return new Problem('The container could not be created', {
    outputTail: outputLines(errorOutput),
    fixes: [{ description: 'Try again', command: `ampul rebuild ${project.name}` }],
  })
}
