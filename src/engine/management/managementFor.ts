import { AppleContainerEngine } from '../apple/AppleContainerEngine.ts'
import { AppleManagement } from '../apple/appleManagement.ts'
import type { ContainerEngine } from '../ContainerEngine.ts'
import { DockerCompatibleEngine } from '../dockerCompatible/DockerCompatibleEngine.ts'
import { DockerCompatibleManagement } from '../dockerCompatible/dockerManagement.ts'
import type { EngineManagement } from './EngineManagement.ts'

export function managementFor(engine: ContainerEngine): EngineManagement {
  if (engine instanceof AppleContainerEngine) return new AppleManagement(engine)
  if (engine instanceof DockerCompatibleEngine) return new DockerCompatibleManagement(engine)
  throw new Error(`ampul cannot manage ${engine.displayName}`)
}
