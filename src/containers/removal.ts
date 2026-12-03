import type { ContainerEngine } from '../engine/ContainerEngine.ts'
import { cacheLabel, imageName, projectLabel } from './naming.ts'

const ampulLabels = [projectLabel, cacheLabel]

export async function removeImage(engine: ContainerEngine, projectName: string): Promise<void> {
  await engine.removeImages([imageName(projectName)])
}

export async function removeProjectVolumes(
  engine: ContainerEngine,
  projectName: string,
): Promise<void> {
  await engine.removeVolumes(
    await engine.identifiersWithLabel('volumes', `${projectLabel}=${projectName}`),
  )
}

export async function removeEveryAmpulContainer(engine: ContainerEngine): Promise<void> {
  await engine.removeContainers(await engine.identifiersWithLabel('containers', projectLabel))
}

export async function removeEveryAmpulImage(engine: ContainerEngine): Promise<void> {
  for (const label of ampulLabels) {
    await engine.removeImages(await engine.identifiersWithLabel('images', label))
  }
}

export async function removeEveryAmpulVolume(engine: ContainerEngine): Promise<void> {
  for (const label of ampulLabels) {
    await engine.removeVolumes(await engine.identifiersWithLabel('volumes', label))
  }
}
