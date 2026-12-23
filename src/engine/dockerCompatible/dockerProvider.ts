import { environmentVariable } from '../../system/environment.ts'
import { isLinux } from '../../system/platform.ts'
import type { ContainerEngine } from '../ContainerEngine.ts'

export type DockerProvider =
  | { kind: 'desktop' }
  | { kind: 'colima'; profile: string | undefined }
  | { kind: 'orbstack' }
  | { kind: 'rancher' }
  | { kind: 'rootless' }
  | { kind: 'service' }
  | { kind: 'unknown'; context: string }

const colimaContextPrefix = 'colima-'
const colimaSocket = /\.colima\/([^/]+)\/docker\.sock/
const systemSockets = new Set(['', 'unix:///var/run/docker.sock', 'unix:///run/docker.sock'])

const desktopHosts = ['/.docker/desktop/', '/.docker/run/', 'dockerDesktop']

function colimaProvider(context: string, host: string): DockerProvider | undefined {
  const socketProfile = colimaSocket.exec(host)?.[1]
  const isNamed = context.startsWith(colimaContextPrefix)
  if (context !== 'colima' && !isNamed && !socketProfile) return undefined
  const profile = isNamed ? context.slice(colimaContextPrefix.length) : socketProfile
  return { kind: 'colima', profile: profile === 'default' ? undefined : profile }
}

// Which product runs the Docker engine, from the name of the current Docker context and the
// address it connects to. Each product names its context, and keeps its socket, its own way.
export function dockerProvider(context: string, host: string, onLinux: boolean): DockerProvider {
  const colima = colimaProvider(context, host)
  if (colima) return colima
  if (context === 'orbstack' || host.includes('/.orbstack/')) return { kind: 'orbstack' }
  if (context === 'rancher-desktop' || host.includes('/.rd/')) return { kind: 'rancher' }
  if (context.startsWith('desktop-') || desktopHosts.some((part) => host.includes(part))) {
    return { kind: 'desktop' }
  }
  if (onLinux) {
    if (context === 'rootless' || host.includes('/run/user/')) return { kind: 'rootless' }
    if (systemSockets.has(host)) return { kind: 'service' }
    return { kind: 'unknown', context }
  }
  // On macOS and Windows, the default socket and named pipe belong to Docker Desktop.
  if (systemSockets.has(host) || host.startsWith('npipe:')) return { kind: 'desktop' }
  return { kind: 'unknown', context }
}

export async function detectDockerProvider(engine: ContainerEngine): Promise<DockerProvider> {
  const context =
    environmentVariable('DOCKER_CONTEXT') ??
    (await engine.capture(['context', 'show'])).stdout.trim()
  const host =
    environmentVariable('DOCKER_HOST') ??
    (context
      ? (
          await engine.capture([
            'context',
            'inspect',
            '--format',
            '{{.Endpoints.docker.Host}}',
            context,
          ])
        ).stdout.trim()
      : '')
  return dockerProvider(context, host, isLinux)
}
