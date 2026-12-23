import type { ContainerEngine } from '../engine/ContainerEngine.ts'
import type { TaskContext } from '../tasks/TaskRunner.ts'
import { requireContainersRemoved } from './containerCreation.ts'
import { cacheLabel, imageName, projectLabel } from './naming.ts'

const ampulLabels = [projectLabel, cacheLabel]

// What the engine could not remove does not stop the rest: it shows as a warning.
function warnAbout(what: string, failures: string[], context: TaskContext): void {
  if (failures.length > 0) context.warn(`${what} could not be removed: ${failures.join(' ')}`)
}

export async function removeImage(
  engine: ContainerEngine,
  projectName: string,
  context: TaskContext,
): Promise<void> {
  warnAbout('The image', await engine.removeImages([imageName(projectName)]), context)
}

export async function removeProjectVolumes(
  engine: ContainerEngine,
  projectName: string,
  context: TaskContext,
): Promise<void> {
  const names = await engine.identifiersWithLabel('volumes', `${projectLabel}=${projectName}`)
  warnAbout('A volume', await engine.removeVolumes(names), context)
}

export async function removeEveryAmpulContainer(engine: ContainerEngine): Promise<void> {
  const identifiers = await engine.identifiersWithLabel('containers', projectLabel)
  requireContainersRemoved(await engine.removeContainers(identifiers))
}

export async function removeEveryAmpulImage(
  engine: ContainerEngine,
  context: TaskContext,
): Promise<void> {
  for (const label of ampulLabels) {
    const identifiers = await engine.identifiersWithLabel('images', label)
    warnAbout('An image', await engine.removeImages(identifiers), context)
  }
}

export async function removeEveryAmpulVolume(
  engine: ContainerEngine,
  context: TaskContext,
): Promise<void> {
  for (const label of ampulLabels) {
    const names = await engine.identifiersWithLabel('volumes', label)
    warnAbout('A volume', await engine.removeVolumes(names), context)
  }
}
