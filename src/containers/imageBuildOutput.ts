import type { ModuleInstall } from '../modules/ModuleDefinition.ts'
import { downloadsStageName } from './containerfile.ts'

export interface BuildStep {
  number: number
  total: number
  instruction: string
}

const podmanStepPattern = /STEP (\d+)\/(\d+): (.*)$/
// BuildKit's plain output: Docker writes [stage n/m], Apple's container [os/arch stage n/m].
const dockerStepPattern = /^#\d+ \[(?:[\w-]+\/[\w/-]+\s+)?(?<stage>[\w-]*)\s+(\d+)\/(\d+)\] (.*)$/
const moduleInstallPattern = /install-module\.sh ([\w-]+)(?: ([\w.-]+))?/
const outOfMemoryPattern = /out of memory|signal: killed|exit code: 137/i
// The image's own scripts mark a warning for ampul to show, such as image/apt-install.sh.
const warningPattern = /ampul warning: (.*)$/

export function parseBuildStep(line: string): BuildStep | undefined {
  const podmanStep = podmanStepPattern.exec(line)
  const dockerStep = podmanStep ? undefined : dockerStepPattern.exec(line)
  // BuildKit runs this stage beside the install steps, whose progress is the one to show.
  if (dockerStep?.groups?.['stage'] === downloadsStageName) return undefined
  const [stepNumber, stepTotal, instruction] = podmanStep?.slice(1) ?? dockerStep?.slice(2) ?? []
  if (stepNumber === undefined || stepTotal === undefined) return undefined
  return { number: Number(stepNumber), total: Number(stepTotal), instruction: instruction ?? '' }
}

export function buildWarning(line: string): string | undefined {
  const warning = warningPattern.exec(line)?.[1]?.trim()
  return warning === '' ? undefined : warning
}

export function isOutOfMemoryMessage(line: string): boolean {
  return outOfMemoryPattern.test(line)
}

export function describeBuildInstruction(
  instruction: string,
  modules: readonly Pick<
    ModuleInstall,
    'id' | 'label' | 'hasVersionChoice' | 'versionId' | 'versionLabel'
  >[],
): string {
  const [, installedModuleId, installedVersionId] = moduleInstallPattern.exec(instruction) ?? []
  const installedModule = modules.find(
    (module) =>
      module.id === installedModuleId &&
      (installedVersionId === undefined || module.versionId === installedVersionId),
  )
  if (installedModule) {
    const version = installedModule.hasVersionChoice ? ` ${installedModule.versionLabel}` : ''
    return `Installing ${installedModule.label}${version}`
  }
  const keyword = instruction.split(' ')[0]?.toUpperCase()
  if (keyword === 'FROM') return 'Preparing the Ubuntu base image'
  if (instruction.includes('prefetch-downloads.sh')) return 'Downloading the tools'
  if (keyword === 'COPY') return 'Copying the install scripts'
  if (instruction.includes('apt-get install')) return 'Installing the Ubuntu basics'
  if (instruction.includes('openssh-server')) return 'Installing the SSH server'
  if (instruction.includes('create-user.sh')) return 'Creating your user'
  return 'Configuring the image'
}
