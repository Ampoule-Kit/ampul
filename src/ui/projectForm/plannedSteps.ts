import { imageName } from '../../containers/naming.ts'
import { moduleCatalog } from '../../modules/moduleCatalog.ts'
import { installationOrder } from '../../modules/moduleSelection.ts'
import type { CodeSource, ProjectSettings } from '../../projects/ProjectSettings.ts'
import { sshHostName } from '../../ssh/hostSshConfig.ts'
import { joinInProse, pluralize } from '../../text/prose.ts'

function setupStepDescription(project: ProjectSettings): string {
  const toolsWithSetup = installationOrder(project, moduleCatalog())
    .filter((module) => module.hasSetup)
    .map((module) => module.label)
  const toolSetup = toolsWithSetup.length > 0 ? `, then set up ${joinInProse(toolsWithSetup)}` : ''
  const sshHost = project.ssh
    ? ` Add the host ${sshHostName(project.name)} to your SSH config on this machine.`
    : ''
  return `Link your dotfiles, and your git and SSH config${toolSetup}.${sshHost}`
}

function codeStepDescription(source: CodeSource): string {
  if (source.kind === 'repositories') {
    return `Clone ${pluralize(source.repositories.length, 'repository', 'repositories')} into ~/work.`
  }
  if (source.kind === 'folders') {
    return `Mount ${pluralize(source.folders.length, 'folder')} from this machine into ~/work.`
  }
  if (source.kind === 'isolated') return 'Start with an empty ~/work, stored only in the container.'
  return 'Mount your home folder from this machine at ~/work.'
}

function containerStepDescription(project: ProjectSettings): string {
  return project.lan.enabled
    ? 'Create the container. Every port an app listens on in it is forwarded to localhost on this machine, and opened to your network when the app listens on all addresses.'
    : 'Create the container. Every port an app listens on in it is forwarded to localhost on this machine.'
}

export function plannedSteps(project: ProjectSettings): string[] {
  return [
    `Build the image ${imageName(project.name)}. The first build downloads every tool and takes a few minutes; later builds reuse the cache.`,
    containerStepDescription(project),
    setupStepDescription(project),
    codeStepDescription(project.codeSource),
  ]
}
