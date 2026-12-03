import { AppleContainerEngine } from './apple/AppleContainerEngine.ts'
import type { ContainerEngine } from './ContainerEngine.ts'
import { DockerCompatibleEngine } from './dockerCompatible/DockerCompatibleEngine.ts'
import type { RuntimeSelection } from './runtimeSelection.ts'

export function engineFor(selection: RuntimeSelection): ContainerEngine {
  return selection.name === 'apple'
    ? new AppleContainerEngine(selection)
    : new DockerCompatibleEngine(selection)
}
