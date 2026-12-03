import fs from 'node:fs'
import path from 'node:path'
import { Problem } from '../../problems/Problem.ts'
import { displayPath, homeDirectory } from '../../system/platform.ts'
import type { AppleContainerEngine } from './AppleContainerEngine.ts'
import type { AppleSystemStatus } from './appleOutput.ts'

export const startServiceCommand = ['container', 'system', 'start', '--enable-kernel-install']
export const installKernelCommand = ['container', 'system', 'kernel', 'set', '--recommended']

const serviceExplanation =
  'Apple’s container runs each container in its own small virtual machine, managed by a service that runs in the background on your Mac.'

const defaultAppRoot = path.join(
  homeDirectory,
  'Library',
  'Application Support',
  'com.apple.container',
)

function kernelArchitecture(status: AppleSystemStatus): string {
  if (status.architecture === 'arm64' || status.architecture === 'amd64') return status.architecture
  return process.arch === 'arm64' ? 'arm64' : 'amd64'
}

export function defaultKernelPath(status: AppleSystemStatus): string {
  return path.join(
    status.appRoot ?? defaultAppRoot,
    'kernels',
    `default.kernel-${kernelArchitecture(status)}`,
  )
}

export function hasDefaultKernel(status: AppleSystemStatus): boolean {
  return fs.existsSync(defaultKernelPath(status))
}

export interface AppleDiagnosis {
  problem: Problem
  repair: { offer: string; progressTitle: string; command: string[] }
}

export function stoppedServiceDiagnosis(
  status: AppleSystemStatus,
  errorOutput: string,
): AppleDiagnosis {
  return {
    problem: new Problem('Apple’s container service is not running', {
      explanation: `${serviceExplanation} It is ${status.status === 'unknown' ? 'not answering' : `not running (container system status says ${status.status})`}.`,
      outputTail: errorOutput ? errorOutput.split('\n') : [],
      fixes: [
        {
          description: 'Start it, installing the Linux kernel it needs if it is missing',
          command: startServiceCommand.join(' '),
        },
      ],
    }),
    repair: {
      offer: 'Start Apple’s container service now',
      progressTitle: 'Starting Apple’s container service',
      command: startServiceCommand,
    },
  }
}

export function missingKernelDiagnosis(status: AppleSystemStatus): AppleDiagnosis {
  return {
    problem: new Problem('Apple’s container has no Linux kernel', {
      explanation: `Each container boots a Linux kernel in its virtual machine, and there is none at ${displayPath(defaultKernelPath(status))}.`,
      fixes: [
        {
          description: 'Download and install the recommended kernel',
          command: installKernelCommand.join(' '),
        },
      ],
    }),
    repair: {
      offer: 'Install the recommended kernel now',
      progressTitle: 'Installing the Linux kernel for Apple’s container',
      command: installKernelCommand,
    },
  }
}

export async function diagnoseAppleEngine(
  engine: AppleContainerEngine,
): Promise<AppleDiagnosis | undefined> {
  const { status, errorOutput } = await engine.systemStatus()
  if (!status.running) return stoppedServiceDiagnosis(status, errorOutput)
  if (!hasDefaultKernel(status)) return missingKernelDiagnosis(status)
  return undefined
}
