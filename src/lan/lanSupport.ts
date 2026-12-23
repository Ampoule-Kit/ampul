import type { ContainerEngine } from '../engine/ContainerEngine.ts'
import { moduleCatalog } from '../modules/moduleCatalog.ts'
import { privilegedModuleLabels } from '../modules/moduleSelection.ts'
import type { ModuleSelection } from '../modules/resolveSelection.ts'
import type { ProblemFix } from '../problems/Problem.ts'
import { isLinux, isMacOS } from '../system/platform.ts'
import { joinInProse } from '../text/prose.ts'

// How a project reaches devices on the network. On macOS, gvproxy, the network of the Podman
// machine, opens single ports on this machine and leads them to the container, so ports open
// and close while the container runs. On Linux, the container shares this machine's network,
// so every port an app listens on at all addresses belongs to this machine itself.
type LanMode = 'gvproxy' | 'shared-network'

export type LanSupport =
  | { available: true; mode: LanMode }
  | { available: false; reason: string; fixes: ProblemFix[] }

const rootfulMachineCommand =
  'podman machine stop && podman machine set --rootful && podman machine start'

function unavailable(reason: string, fixes: ProblemFix[] = []): LanSupport {
  return { available: false, reason, fixes }
}

// Apple's container puts each container on a private network of this Mac, and forwards no port
// in a way that keeps the address of the device that connects.
const appleContainerSupport: LanSupport = unavailable(
  'LAN access is not available with Apple container. It gives each container an address only this Mac can reach, and has no way to share a port with your network that keeps the address of the device that connects.',
  [
    {
      description:
        'To use LAN access, install Podman and set "runtime" to "podman" in your ampul settings',
      command: 'brew install podman',
    },
  ],
)

export async function lanSupport(engine: ContainerEngine): Promise<LanSupport> {
  if (!isMacOS && !isLinux) {
    return unavailable(
      'LAN access is not available on Windows. It needs Podman on macOS or Linux, which can share ports with your network while keeping the address of each device.',
    )
  }
  if (engine.runtime === 'apple') return appleContainerSupport
  if (engine.runtime !== 'podman') {
    return unavailable(
      isMacOS
        ? 'LAN access needs Podman, and ampul uses Docker. Docker Desktop hides the address of the device that connects.'
        : 'LAN access needs Podman, and ampul uses Docker.',
      [
        {
          description: 'Install Podman, then set "runtime" to "podman" in your ampul settings',
          command: isMacOS ? 'brew install podman' : 'sudo apt install podman',
        },
      ],
    )
  }
  if (isLinux) return { available: true, mode: 'shared-network' }
  if (await engine.isRootlessPodman()) {
    return unavailable(
      'LAN access needs the Podman machine to run as root (rootful), so that each project can have its own address inside it.',
      [{ description: 'Switch the Podman machine to rootful', command: rootfulMachineCommand }],
    )
  }
  return { available: true, mode: 'gvproxy' }
}

export function changesNeedRebuild(support: LanSupport): boolean {
  return support.available && support.mode === 'shared-network'
}

// A privileged tool, such as the container engine, changes the network it runs in. On a
// network shared with this machine, that would be this machine's own network.
export function sharedNetworkConflict(
  support: LanSupport,
  selection: ModuleSelection,
): string | undefined {
  if (!changesNeedRebuild(support)) return undefined
  const labels = privilegedModuleLabels(selection, moduleCatalog())
  if (labels.length === 0) return undefined
  return `On Linux, LAN access shares this machine's network with the container, and ${joinInProse(labels)} would change that network. Remove ${labels.length === 1 ? 'it' : 'them'} from the tools to turn on LAN access.`
}

export function sharesHostNetwork(
  support: LanSupport,
  project: ModuleSelection & { lan: { enabled: boolean } },
): boolean {
  return (
    project.lan.enabled && changesNeedRebuild(support) && !sharedNetworkConflict(support, project)
  )
}
