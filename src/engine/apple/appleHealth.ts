import { hostCapacity } from '../../projects/projectResources.ts'
import { displayPath } from '../../system/platform.ts'
import { bytesPerGigabyte } from '../../text/sizes.ts'
import type { HealthCheck } from '../engineDiagnosis.ts'
import type { AppleContainerEngine } from './AppleContainerEngine.ts'
import { builderState, recommendedBuilderResources } from './appleBuilder.ts'
import {
  defaultKernelPath,
  hasDefaultKernel,
  installKernelCommand,
  startServiceCommand,
} from './appleReadiness.ts'

export async function appleHealthChecks(engine: AppleContainerEngine): Promise<HealthCheck[]> {
  const { status } = await engine.systemStatus()
  const service: HealthCheck = status.running
    ? {
        title: 'Apple container service',
        status: 'pass',
        detail: `Running, version ${status.serverVersion ?? 'unknown'}.`,
      }
    : {
        title: 'Apple container service',
        status: 'fail',
        detail: `Not running (${status.status}).`,
        fixes: [{ description: 'Start it', command: startServiceCommand.join(' ') }],
      }
  if (!status.running) return [service]
  const kernel: HealthCheck = hasDefaultKernel(status)
    ? {
        title: 'Linux kernel',
        status: 'pass',
        detail: `Installed at ${displayPath(defaultKernelPath(status))}.`,
      }
    : {
        title: 'Linux kernel',
        status: 'fail',
        detail: 'None is installed, so no container can start.',
        fixes: [
          {
            description: 'Install the recommended kernel',
            command: installKernelCommand.join(' '),
          },
        ],
      }
  const wanted = recommendedBuilderResources(hostCapacity())
  const builder = await builderState(engine)
  const current = builder
    ? ` The builder is ${builder.state} with ${builder.cpus} CPUs and ${Math.round(builder.memoryBytes / bytesPerGigabyte)} GB.`
    : ''
  return [
    service,
    kernel,
    {
      title: 'Image builder',
      status: 'pass',
      detail: `ampul starts it with ${wanted.cpus} CPUs and ${wanted.memoryGigabytes} GB memory for each build, and stops it afterwards to give the memory back.${current}`,
    },
  ]
}
