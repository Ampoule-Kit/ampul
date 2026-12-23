import { changesNeedRebuild, type LanSupport } from '../../lan/lanSupport.ts'
import { moduleCatalog } from '../../modules/moduleCatalog.ts'
import { installationOrder } from '../../modules/moduleSelection.ts'
import { describeCodeSource } from '../../projects/codeSources.ts'
import type { ProjectSettings } from '../../projects/ProjectSettings.ts'
import {
  describeResources,
  type HostCapacity,
  projectResources,
} from '../../projects/projectResources.ts'
import { describeTools, describeVersions } from '../../projects/projectSummary.ts'
import { sshHostName } from '../../ssh/hostSshConfig.ts'
import { networkAccessLabel } from './networkAccessLabel.ts'

export function hasChanged(
  original: ProjectSettings | undefined,
  describe: (project: ProjectSettings) => string,
  current: ProjectSettings,
): boolean {
  return original !== undefined && describe(original) !== describe(current)
}

export function codeSourceText(settings: ProjectSettings): string {
  return describeCodeSource(settings.codeSource)
}

export function networkText(settings: ProjectSettings): string {
  return networkAccessLabel(settings.lan.enabled)
}

export function sshText(settings: ProjectSettings): string {
  return settings.ssh ? `Yes, as ssh ${sshHostName(settings.name)}` : 'No'
}

export function resourcesText(host: HostCapacity): (settings: ProjectSettings) => string {
  return (settings) =>
    describeResources(
      projectResources(settings, installationOrder(settings, moduleCatalog()), host),
    )
}

const textsThatNeedRebuild = [codeSourceText, describeTools, describeVersions, sshText]

export function needsRebuild(
  original: ProjectSettings | undefined,
  current: ProjectSettings,
  lanSupport: LanSupport,
  host?: HostCapacity,
): boolean {
  const changesThatNeedRebuild = [
    ...textsThatNeedRebuild,
    ...(changesNeedRebuild(lanSupport) ? [networkText] : []),
    ...(host ? [resourcesText(host)] : []),
  ]
  return (
    original === undefined ||
    changesThatNeedRebuild.some((describe) => hasChanged(original, describe, current))
  )
}
