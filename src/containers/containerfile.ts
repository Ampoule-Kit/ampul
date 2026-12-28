import fs from 'node:fs'
import path from 'node:path'
import type { ModuleCatalog, ModuleInstall } from '../modules/ModuleDefinition.ts'
import { resourcePath } from '../resources/resourceDirectory.ts'
import { ampulPaths } from '../system/platform.ts'
import { inLayerOrder } from './layerOrder.ts'
import { buildStageLabel, containerHome } from './naming.ts'

export const downloadsStageName = 'downloads'
const downloadCacheMount = '--mount=type=cache,target=/var/cache/ampul'
const homePlaceholder = '{home}'
const prefetchedMarker = '/opt/ampul/downloads-prefetched'
const installedModulesFile = '/opt/ampul/installed-modules'
// Podman keeps a side stage, and the steps of a build that failed, as an image without a name.
const stageLabelInstruction = `LABEL ${buildStageLabel}=true`

function readImageFile(name: string): string {
  return fs.readFileSync(resourcePath('image', name), 'utf8').trim()
}

function installCommand(install: ModuleInstall): string {
  const versionArgument = install.hasVersionChoice ? ` ${install.versionId}` : ''
  return `/opt/ampul/install-module.sh ${install.id}${versionArgument}`
}

function moduleInstructions(
  install: ModuleInstall,
  index: number,
  installs: ModuleInstall[],
): string {
  const isFirstOfModule = installs.findIndex((other) => other.id === install.id) === index
  return [
    ...(isFirstOfModule ? [`COPY modules/${install.id}/ /opt/ampul/modules/${install.id}/`] : []),
    `RUN ${downloadCacheMount} ${installCommand(install)}`,
  ].join('\n')
}

// Downloads every tool's files while the install steps run: engines that can build stages at the
// same time do, and the others download several files at once before the first install.
function downloadsStage(installs: ModuleInstall[]): string | undefined {
  const withDownloads = installs.filter((install) => install.downloads.length > 0)
  if (withDownloads.length === 0) return undefined
  const targets = withDownloads.map((install) =>
    install.hasVersionChoice ? `${install.id}@${install.versionId}` : install.id,
  )
  return [
    `FROM base AS ${downloadsStageName}`,
    stageLabelInstruction,
    'COPY modules/ /opt/ampul/modules/',
    `RUN ${downloadCacheMount} /opt/ampul/prefetch-downloads.sh ${targets.join(' ')}`,
  ].join('\n')
}

function installedModulesInstruction(modules: ModuleInstall[]): string | undefined {
  if (modules.length === 0) return undefined
  const ids = [...new Set(modules.map((module) => module.id))].join(' ')
  return `RUN printf '%s\\n' ${ids} >${installedModulesFile}`
}

function withHome(value: string): string {
  return value.replaceAll(homePlaceholder, containerHome())
}

function environmentInstruction(modules: ModuleInstall[]): string | undefined {
  const variables = new Map<string, string>()
  for (const module of modules) {
    for (const [name, value] of Object.entries(module.environment)) {
      if (!variables.has(name)) variables.set(name, withHome(value))
    }
  }
  const pathEntries = [...new Set(modules.flatMap((module) => module.path.map(withHome)))]
  if (pathEntries.length > 0) variables.set('PATH', [...pathEntries, '${PATH}'].join(':'))
  if (variables.size === 0) return undefined
  const assignments = [...variables].map(([name, value]) => `${name}=${JSON.stringify(value)}`)
  return `ENV ${assignments.join(' \\\n    ')}`
}

export interface ImageOptions {
  // An SSH server for editors that work over SSH. It comes after the tools, so turning it on or off
  // rebuilds only the last few steps.
  ssh: boolean
}

type Section = string | undefined

function joinSections(sections: Section[]): string {
  return sections.filter(Boolean).join('\n\n') + '\n'
}

function toolSections(baseStage: string, installs: ModuleInstall[]): Section[] {
  const downloads = downloadsStage(installs)
  return [
    baseStage,
    downloads,
    `FROM base AS ampul\n${stageLabelInstruction}`,
    ...installs.map(moduleInstructions),
    // Makes the downloads stage part of the build, without any tool's layer depending on it.
    downloads && `COPY --from=${downloadsStageName} ${prefetchedMarker} ${prefetchedMarker}`,
  ]
}

// What comes after the tools: which ones there are, their environment and the user.
function projectSections(installs: ModuleInstall[], options: ImageOptions | undefined): Section[] {
  return [
    installedModulesInstruction(installs),
    environmentInstruction(installs),
    options?.ssh ? readImageFile('ssh.Containerfile') : undefined,
    readImageFile('user.Containerfile'),
  ]
}

export function containerfileFor(
  installs: ModuleInstall[],
  catalog: ModuleCatalog,
  options?: ImageOptions,
): string {
  return joinSections([
    ...toolSections(readImageFile('base.Containerfile'), inLayerOrder(installs, catalog)),
    ...projectSections(installs, options),
  ])
}

// An image with only tools, for the images of projects to start from.
export function sharedContainerfileFor(sharedInstalls: ModuleInstall[]): string {
  return joinSections(toolSections(readImageFile('base.Containerfile'), sharedInstalls))
}

export function containerfileOnSharedImage(
  sharedImage: string,
  ownInstalls: ModuleInstall[],
  allInstalls: ModuleInstall[],
  options?: ImageOptions,
): string {
  return joinSections([
    ...toolSections(`FROM ${sharedImage} AS base`, ownInstalls),
    ...projectSections(allInstalls, options),
  ])
}

export function writeContainerfile(projectName: string, content: string): string {
  const file = path.join(ampulPaths.cache, 'builds', `${projectName}.Containerfile`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content)
  return file
}
