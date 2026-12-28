import { createContainer, removeContainer } from '../../../containers/containerCreation.ts'
import {
  copyConfigIntoContainer,
  copyDotfilesIntoContainer,
  runContainerSetup,
} from '../../../containers/containerSetup.ts'
import { buildImage, type ImageBuildOptions } from '../../../containers/imageBuild.ts'
import { cloneRepositories } from '../../../containers/projectCode.ts'
import { removeUnusedImages } from '../../../containers/projectImages.ts'
import type { ContainerEngine } from '../../../engine/ContainerEngine.ts'
import { lanSupport, sharedNetworkConflict } from '../../../lan/lanSupport.ts'
import type { ProjectSettings } from '../../../projects/ProjectSettings.ts'
import { hasPublicSshKey, sshHostName, syncHostSshConfig } from '../../../ssh/hostSshConfig.ts'
import type { Task } from '../../../tasks/TaskRunner.ts'
import { pluralize } from '../../../text/prose.ts'

export function imageTask(
  engine: ContainerEngine,
  project: ProjectSettings,
  options: ImageBuildOptions,
): Task {
  return {
    title: 'Build the image',
    run: (context) => buildImage(engine, project, context, options),
  }
}

export function containerTask(engine: ContainerEngine, project: ProjectSettings): Task {
  return {
    title: 'Create the container',
    run: async (context) => {
      await removeContainer(engine, project.name)
      await createContainer(engine, project, context)
      await removeUnusedImages(engine, context)
      if (!project.lan.enabled) return
      const support = await lanSupport(engine)
      const conflict = sharedNetworkConflict(support, project)
      if (!support.available) context.warn(`LAN access stays off: ${support.reason}`)
      else if (conflict) context.warn(`LAN access stays off. ${conflict}`)
    },
  }
}

export function setupTask(engine: ContainerEngine, project: ProjectSettings): Task {
  return {
    title: 'Set up your dotfiles, tools, git and SSH',
    run: async (context) => {
      context.detail('Copying your dotfiles in')
      await copyConfigIntoContainer(engine, project, context)
      await runContainerSetup(engine, project, context)
      if (project.ssh) context.detail(`Adding ${sshHostName(project.name)} to your SSH config`)
      syncHostSshConfig(engine)
      if (project.ssh && !hasPublicSshKey()) {
        context.warn(
          `ssh ${sshHostName(project.name)} needs a public key in ~/.ssh, and there is none. Create one with ssh-keygen, then run ampul setup ${project.name}.`,
        )
      }
    },
  }
}

export function configOnlyTask(engine: ContainerEngine, project: ProjectSettings): Task {
  return {
    title: 'Push your latest dotfiles',
    run: async (context) => {
      context.detail('Copying your dotfiles in')
      await copyDotfilesIntoContainer(engine, project, context)
      await runContainerSetup(engine, project, context, { configOnly: true })
    },
  }
}

export function cloneTasks(
  engine: ContainerEngine,
  project: ProjectSettings,
  onCloneFailures: (repositories: string[]) => void,
): Task[] {
  const source = project.codeSource
  if (source.kind !== 'repositories') return []
  return [
    {
      title: `Clone ${pluralize(source.repositories.length, 'repository', 'repositories')} into ~/work`,
      run: async (context) => {
        const outcome = await cloneRepositories(engine, project, source.repositories, context)
        onCloneFailures(outcome.failedRepositories)
      },
    },
  ]
}
