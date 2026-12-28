import type { HostMount } from '../containers/hostConfigMounts.ts'
import type { ModuleDefinition } from '../modules/ModuleDefinition.ts'
import { Problem } from '../problems/Problem.ts'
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
import { outputLines } from '../text/lines.ts'
import type { EngineFault, HealthCheck } from './engineDiagnosis.ts'
import type { EngineManagement } from './management/EngineManagement.ts'
import type { RuntimeControl } from './RuntimeControl.ts'
import { removalFailures } from './removalOutput.ts'
import { type RuntimeName, runtimeCommands, runtimeDisplayNames } from './runtimeNames.ts'
import type { RuntimeSelection } from './runtimeSelection.ts'

export interface ContainerRunContext {
  image: string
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

export interface ImageRemovalOptions {
  // With Podman this removes the containers that use the image too.
  evenWhenUsed: boolean
}

export interface VolumeSpecification {
  name: string
  label: string
}

export interface TunnelAddress {
  host: string
  port: number
}

export interface Reachability {
  reachable: boolean
  errorOutput: string
}

export interface ImageBuildCommand {
  arguments: string[]
  environment?: Record<string, string> | undefined
}

// How long an engine that is stuck may take to say whether it runs.
export const reachabilityTimeoutMilliseconds = 20_000
const versionPattern = /version ([\w.+-]+)/i

// One container engine, and how ampul does each thing it needs with it. Podman and Docker share
// most commands (DockerCompatibleEngine); Apple's container has its own (AppleContainerEngine).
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

  async clientVersion(): Promise<string> {
    const { stdout } = await this.capture(['--version'])
    return versionPattern.exec(stdout)?.[1] ?? 'unknown version'
  }

  abstract reachability(): Promise<Reachability>

  // Why the engine cannot be used right now, or undefined when it can.
  abstract diagnose(): Promise<EngineFault | undefined>

  // What ampul doctor checks besides whether the engine answers.
  abstract healthChecks(): Promise<HealthCheck[]>

  // How the runtime behind the engine stops and starts.
  abstract runtimeControl(): Promise<RuntimeControl>

  // What the container runtime screen shows and does.
  abstract management(): EngineManagement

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

  // The image the container was created from, as `run` takes it.
  abstract containerImage(container: string): Promise<string | undefined>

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

  abstract imageExists(reference: string): Promise<boolean>

  // The images with one of the labels that no container uses, besides the ones to keep.
  abstract unusedImages(labels: string[], referencesToKeep: string[]): Promise<string[]>

  // Whether the default tools are built as an image of their own, for the images of projects to
  // start from. Most engines share the layers of images that were built from the same steps.
  sharesLayersThroughImages(): Promise<boolean> {
    return Promise.resolve(false)
  }

  // Drops what builds of ampul images left in the engine's build cache, where that is
  // kept apart from the images and can be told from the cache of other builds.
  removeOldBuildCache(): Promise<void> {
    return Promise.resolve()
  }

  async ensureVolume(volume: VolumeSpecification): Promise<void> {
    const { exitCode } = await this.capture(['volume', 'inspect', volume.name])
    if (exitCode === 0) return
    const created = await this.capture(['volume', 'create', '--label', volume.label, volume.name])
    if (created.exitCode !== 0) {
      throw new Problem(`The volume ${volume.name} could not be created`, {
        outputTail: outputLines(created.stderr),
      })
    }
  }

  abstract identifiersWithLabel(kind: ResourceKind, label: string): Promise<string[]>

  // Each of these removes what it is given, and returns what the engine said about anything it
  // could not remove. Something that was gone already counts as removed.
  removeContainers(identifiers: string[]): Promise<string[]> {
    return this.remove(['rm', '--force'], identifiers)
  }

  abstract removeImages(identifiers: string[], options: ImageRemovalOptions): Promise<string[]>

  abstract removeVolumes(names: string[]): Promise<string[]>

  protected async remove(command: string[], identifiers: string[]): Promise<string[]> {
    if (identifiers.length === 0) return []
    const { exitCode, stdout, stderr } = await this.capture([...command, ...identifiers])
    return exitCode === 0 ? [] : removalFailures(stderr || stdout)
  }
}
