import type { HostMount } from '../containers/hostConfigMounts.ts'
import type { ModuleDefinition } from '../modules/ModuleDefinition.ts'
import type { ProjectResources, ProjectSettings } from '../projects/ProjectSettings.ts'
import {
  type CapturedOutput,
  captureCommand,
  type ProcessOptions,
  runAttachedToTerminal,
  type StreamingOptions,
  streamCommand,
} from '../system/processes.ts'
import type { TaskContext } from '../tasks/TaskRunner.ts'
import { type RuntimeName, runtimeCommands, runtimeDisplayNames } from './runtimeNames.ts'
import type { RuntimeSelection } from './runtimeSelection.ts'

export interface ContainerRunContext {
  isRootlessPodman: boolean
  hostMounts: HostMount[]
  modules: ModuleDefinition[]
  tunnelToken: string
  timeZone: string | undefined
  sharesHostNetwork: boolean
  resources: ProjectResources
  cacheVolume: string
  hostSshAgent: boolean
}

export interface LabelledContainer {
  name: string
  status: string
}

export type ResourceKind = 'containers' | 'images' | 'volumes'

export interface VolumeSpecification {
  name: string
  label: string
}

export interface TunnelAddress {
  host: string
  port: number
}

export interface ImageBuildCommand {
  arguments: string[]
  environment?: Record<string, string> | undefined
}

// One container engine, and how ampul does each thing it needs with it. Podman and Docker share
// their commands (DockerCompatibleEngine); Apple's container has its own (AppleContainerEngine).
// Code outside src/engine asks the engine instead of building engine commands itself.
export abstract class ContainerEngine {
  readonly selection: RuntimeSelection

  constructor(selection: RuntimeSelection) {
    this.selection = selection
  }

  get runtime(): RuntimeName {
    return this.selection.name
  }

  get displayName(): string {
    return runtimeDisplayNames[this.runtime]
  }

  // The command to show people, such as in the fixes of a problem.
  get commandName(): string {
    return runtimeCommands[this.runtime]
  }

  // Whether ampul's LAN network (Podman's ampul-lan) can exist in this engine.
  abstract readonly managesLanNetwork: boolean

  // Whether each container gets CPUs and memory of its own, which a project then chooses.
  abstract readonly sizesEachContainer: boolean

  capture(args: string[], options?: ProcessOptions): Promise<CapturedOutput> {
    return captureCommand(this.selection.executable, args, options)
  }

  stream(args: string[], options?: StreamingOptions): Promise<number> {
    return streamCommand(this.selection.executable, args, options)
  }

  attach(args: string[]): Promise<number> {
    return runAttachedToTerminal(this.selection.executable, args)
  }

  abstract clientVersion(): Promise<string>

  abstract reachability(): Promise<{ reachable: boolean; errorOutput: string }>

  isRootlessPodman(): Promise<boolean> {
    return Promise.resolve(false)
  }

  // The engine's own word for the state of a container, or undefined when there is none.
  abstract containerStatus(container: string): Promise<string | undefined>

  abstract labelledContainers(label: string): Promise<LabelledContainer[]>

  // The names of every running container, ampul's and others.
  abstract runningContainers(): Promise<string[]>

  // Stops the given running containers, or every running one where the engine can say so.
  abstract stopContainersArguments(names: string[]): string[]

  abstract containerId(container: string): Promise<string | undefined>

  // The environment the container was created with, one NAME=value per line.
  abstract containerEnvironment(container: string): Promise<string>

  abstract sharesHostNetwork(container: string): Promise<boolean>

  // Where this machine reaches the tunnel port of a running container.
  abstract tunnelAddress(container: string): Promise<TunnelAddress>

  abstract runArguments(project: ProjectSettings, context: ContainerRunContext): string[]

  abstract cacheVolume(projectName: string): VolumeSpecification

  abstract imageBuildCommand(buildArguments: string[]): ImageBuildCommand

  // Gets the engine ready to build, and tidies up after; most engines need neither.
  prepareImageBuild(_context: TaskContext): Promise<void> {
    return Promise.resolve()
  }

  finishImageBuild(): Promise<void> {
    return Promise.resolve()
  }

  async ensureVolume(volume: VolumeSpecification): Promise<void> {
    const { exitCode } = await this.capture(['volume', 'inspect', volume.name])
    if (exitCode !== 0)
      await this.capture(['volume', 'create', '--label', volume.label, volume.name])
  }

  abstract identifiersWithLabel(kind: ResourceKind, label: string): Promise<string[]>

  async removeContainers(identifiers: string[]): Promise<void> {
    if (identifiers.length > 0) await this.capture(['rm', '--force', ...identifiers])
  }

  abstract removeImages(identifiers: string[]): Promise<void>

  abstract removeVolumes(names: string[]): Promise<void>
}
