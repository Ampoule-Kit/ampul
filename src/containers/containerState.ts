import type { ContainerEngine } from '../engine/ContainerEngine.ts'
import { containerName, projectLabel, projectNameFromContainerName } from './naming.ts'

export type ContainerState = 'running' | 'stopped' | 'paused' | 'missing'

function toContainerState(runtimeStatus: string): ContainerState {
  const status = runtimeStatus.trim().toLowerCase()
  if (status === 'running') return 'running'
  if (status === 'paused') return 'paused'
  if (!status) return 'missing'
  return 'stopped'
}

export async function containerState(
  engine: ContainerEngine,
  projectName: string,
): Promise<ContainerState> {
  const status = await engine.containerStatus(containerName(projectName))
  return status === undefined ? 'missing' : toContainerState(status)
}

export async function allContainerStates(
  engine: ContainerEngine,
): Promise<Map<string, ContainerState>> {
  const states = new Map<string, ContainerState>()
  for (const { name, status } of await engine.labelledContainers(projectLabel)) {
    const projectName = projectNameFromContainerName(name)
    if (projectName) states.set(projectName, toContainerState(status))
  }
  return states
}

export const containerStateLabels: Record<ContainerState, string> = {
  running: 'running',
  stopped: 'stopped',
  paused: 'paused',
  missing: 'no container',
}
