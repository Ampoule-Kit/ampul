import type { DockerCompatibleEngine } from './DockerCompatibleEngine.ts'
import { DockerCompatibleManagement } from './DockerCompatibleManagement.ts'

export class DockerManagement extends DockerCompatibleManagement {
  readonly place = 'this machine'

  constructor(engine: DockerCompatibleEngine) {
    super(engine, 'docker')
  }
}
