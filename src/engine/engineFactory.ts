import { AppleContainerEngine } from './apple/AppleContainerEngine.ts'
import type { ContainerEngine } from './ContainerEngine.ts'
import { DockerEngine } from './dockerCompatible/DockerEngine.ts'
import { PodmanEngine } from './dockerCompatible/PodmanEngine.ts'
import type { RuntimeName } from './runtimeNames.ts'
import type { RuntimeSelection } from './runtimeSelection.ts'

const engines: Record<RuntimeName, new (selection: RuntimeSelection) => ContainerEngine> = {
  apple: AppleContainerEngine,
  podman: PodmanEngine,
  docker: DockerEngine,
}

export function engineFor(selection: RuntimeSelection): ContainerEngine {
  return new engines[selection.name](selection)
}
