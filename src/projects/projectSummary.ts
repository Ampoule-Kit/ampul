import { readReport } from '../forwarding/forwarderFiles.ts'
import { formatPortKeyList } from '../lan/portKeys.ts'
import { moduleCatalog } from '../modules/moduleCatalog.ts'
import {
  describeModuleSelection,
  describeVersionChoices,
} from '../modules/selectionDescriptions.ts'
import type { ProjectSettings } from './ProjectSettings.ts'
import { formatPortList } from './ports.ts'

export function describeForwardedPorts(project: ProjectSettings): string {
  const report = readReport(project.name)
  if (!report) {
    return project.lan.enabled
      ? 'forwarded to localhost and opened to your network while it runs'
      : 'forwarded to localhost while it runs'
  }
  const parts = [
    report.forwarded.length > 0 ? `localhost ${formatPortList(report.forwarded)}` : '',
    report.lan.open.length > 0 ? `your network ${formatPortKeyList(report.lan.open)}` : '',
    report.unavailable.length > 0
      ? `${formatPortList(report.unavailable)} in use on this machine`
      : '',
  ].filter(Boolean)
  return parts.length > 0 ? parts.join('; ') : 'nothing listening yet'
}

export function describeTools(project: ProjectSettings): string {
  return describeModuleSelection(project, moduleCatalog())
}

export function describeVersions(project: ProjectSettings): string {
  return describeVersionChoices(project, moduleCatalog())
}
