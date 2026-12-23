import type { PortsReport } from '../../../forwarding/forwarderFiles.ts'
import {
  changesNeedRebuild,
  type LanSupport,
  sharedNetworkConflict,
} from '../../../lan/lanSupport.ts'
import { loadProject } from '../../../projects/projectStore.ts'
import { rebuildCommandHint } from './LanStatus.tsx'

// Why LAN access cannot be turned on, or undefined when it can.
export function turningOnRefusal(projectName: string, lanSupport: LanSupport): string | undefined {
  if (lanSupport.available) return sharedNetworkConflict(lanSupport, loadProject(projectName))
  const [fix] = lanSupport.fixes
  return `${lanSupport.reason}${fix?.command ? `\nFix: ${fix.command}` : ''}`
}

interface LanToggle {
  enabled: boolean
  projectName: string
  isRunning: boolean
  report: PortsReport | undefined
  lanSupport: LanSupport
}

// What turning LAN access on or off did, and when it applies.
export function lanToggledText(toggle: LanToggle): string {
  const { enabled, projectName, isRunning, report, lanSupport } = toggle
  if (changesNeedRebuild(lanSupport)) {
    const state = enabled ? 'on' : 'off'
    return isRunning && report?.lan.shared === enabled
      ? `LAN access is ${state} again, which is how the container already runs, so nothing needs a rebuild.`
      : `LAN access is ${state} in the project’s settings. On Linux it changes how the container connects to the network, so it applies when you rebuild the project: ${rebuildCommandHint(projectName)}.`
  }
  if (!enabled) return 'LAN access is off. Only this machine reaches the apps now.'
  return isRunning
    ? 'LAN access is on. Ports your apps listen on at all addresses open to your network.'
    : 'LAN access is on. It applies when the project starts.'
}
