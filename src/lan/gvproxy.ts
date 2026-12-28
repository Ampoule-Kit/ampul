import { z } from 'zod'
import { containerName } from '../containers/naming.ts'
import type { ContainerEngine } from '../engine/ContainerEngine.ts'
import type { PortKey } from './portKeys.ts'

// gvproxy is the network of the Podman machine on macOS. Its API, which the Podman machine
// itself uses to publish ports, listens on the gateway of that network, so ampul reaches it
// from inside the container. The script takes the gateway, then the action, then one JSON
// body per port, and prints one line per body: the HTTP status and gvproxy's answer.
const apiScript = `
gateway=$1 action=$2
shift 2
api="http://$gateway/services/forwarder"
if [ "$action" = all ]; then
  exec curl -sS --max-time 5 "$api/all"
fi
answer=$(mktemp)
for body in "$@"; do
  status=$(curl -sS --max-time 5 -o "$answer" -w '%{http_code}' -X POST -d "$body" "$api/$action" 2>"$answer")
  printf '%s\\t%s\\n' "\${status:-000}" "$(tr '\\n\\t' '  ' <"$answer")"
done
rm -f "$answer"
`

const forwardListSchema = z.array(
  z.object({ local: z.string(), remote: z.string(), protocol: z.string() }),
)

export type GvproxyForward = z.infer<typeof forwardListSchema>[number]

export interface GvproxyOutcome {
  succeeded: boolean
  message: string
}

const successfulStatus = /^2\d\d$/

export type GvproxyListener = Omit<GvproxyForward, 'remote'>

// A port open to the network listens on every address of this machine and leads to the same
// port at the container's address.
export function networkForward(key: PortKey, remoteAddress: string): GvproxyForward {
  return {
    local: `0.0.0.0:${key.port}`,
    remote: `${remoteAddress}:${key.port}`,
    protocol: key.protocol,
  }
}

function parseOutcomes(output: string, count: number): GvproxyOutcome[] {
  const lines = output.split('\n').filter((line) => line.length > 0)
  return Array.from({ length: count }, (_, index) => {
    const [status = '', ...rest] = (lines[index] ?? '').split('\t')
    const message = rest.join(' ').trim()
    return {
      succeeded: successfulStatus.test(status),
      message: message || (status ? `gvproxy answered ${status}` : 'gvproxy did not answer'),
    }
  })
}

function parseForwards(output: string): GvproxyForward[] {
  try {
    const parsed = forwardListSchema.safeParse(JSON.parse(output))
    return parsed.success ? parsed.data : []
  } catch {
    return []
  }
}

export interface GvproxyClient {
  expose: (forwards: GvproxyForward[]) => Promise<GvproxyOutcome[]>
  unexpose: (listeners: GvproxyListener[]) => Promise<GvproxyOutcome[]>
  forwards: () => Promise<GvproxyForward[]>
}

export function gvproxyClient(
  engine: ContainerEngine,
  projectName: string,
  network: string,
  gateway: string,
): GvproxyClient {
  const container = containerName(projectName)
  const run = async (action: string, bodies: string[]) => {
    const scriptArguments = ['bash', '-c', apiScript, 'gvproxy', gateway, action, ...bodies]
    const inContainer = await engine.capture(['exec', container, ...scriptArguments])
    if (inContainer.exitCode === 0) return inContainer.stdout
    // The container has stopped: run the same request from a short-lived container on the
    // same network, so ports are not left open on this machine.
    const image = await engine.containerImage(container)
    if (image === undefined) return ''
    const helper = await engine.capture([
      'run',
      '--rm',
      '--network',
      network,
      '--entrypoint',
      scriptArguments[0] ?? 'bash',
      image,
      ...scriptArguments.slice(1),
    ])
    return helper.stdout
  }
  const changeAll = async (action: string, bodies: string[]) => {
    if (bodies.length === 0) return []
    return parseOutcomes(await run(action, bodies), bodies.length)
  }
  return {
    expose: (forwards) =>
      changeAll(
        'expose',
        forwards.map((forward) => JSON.stringify(forward)),
      ),
    unexpose: (listeners) =>
      changeAll(
        'unexpose',
        listeners.map(({ local, protocol }) => JSON.stringify({ local, protocol })),
      ),
    forwards: async () => parseForwards(await run('all', [])),
  }
}
