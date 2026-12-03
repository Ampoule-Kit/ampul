import { z } from 'zod'
import { outputLines } from '../containers/containerErrors.ts'
import { containerName } from '../containers/naming.ts'
import type { ContainerEngine } from '../engine/ContainerEngine.ts'
import { listPodmanMachines, preferredMachine } from '../engine/dockerCompatible/podmanMachine.ts'
import { Problem } from '../problems/Problem.ts'

export const lanNetworkName = 'ampul-lan'
export const lanNetworkLabel = 'ampul.network=lan'

// Containers on the LAN network take addresses from this part of the Podman machine's network,
// away from the gateway (.1), the machine itself (.2) and the host (.254).
const firstContainerHost = 100
const lastContainerHost = 199
const supportedPrefixLength = 24
// Replies to devices on the network must leave through the LAN network, or the Podman machine
// rewrites their source address and the device drops them. A default route with a lower metric
// than the bridge network's (100) makes sure of that, whatever order the networks attach in.
const preferredRouteMetric = 50

const routeSchema = z.array(z.object({ dev: z.string(), gateway: z.string().optional() }))
const addressSchema = z.array(
  z.object({ addr_info: z.array(z.object({ local: z.string(), prefixlen: z.number() })) }),
)
const networkInspectSchema = z.array(
  z.object({ subnets: z.array(z.object({ gateway: z.string().optional() })).optional() }),
)
const containerNetworksSchema = z.record(
  z.string(),
  z.object({ IPAddress: z.string().optional() }).loose(),
)

export interface MachineNetwork {
  interfaceName: string
  gateway: string
  subnetPrefix: string
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function networkProblem(detail: string, output = ''): Problem {
  return new Problem('ampul could not set up LAN access', {
    explanation: detail,
    outputTail: outputLines(output),
    fixes: [
      {
        description: 'Restart the Podman machine, then try again',
        command: 'podman machine stop && podman machine start',
      },
    ],
  })
}

export function machineNetworkFrom(routeJson: string, addressJson: string): MachineNetwork {
  const route = routeSchema.safeParse(parseJson(routeJson))
  const defaultRoute = route.success ? route.data[0] : undefined
  if (!defaultRoute?.gateway) {
    throw networkProblem('The Podman machine has no default route to its network.', routeJson)
  }
  const addresses = addressSchema.safeParse(parseJson(addressJson))
  const address = addresses.success ? addresses.data[0]?.addr_info[0] : undefined
  if (!address) {
    throw networkProblem(`The Podman machine has no address on ${defaultRoute.dev}.`, addressJson)
  }
  if (address.prefixlen !== supportedPrefixLength) {
    throw networkProblem(
      `The Podman machine's network is a /${address.prefixlen}, and LAN access needs a /${supportedPrefixLength}.`,
    )
  }
  const subnetPrefix = address.local.split('.').slice(0, 3).join('.')
  return { interfaceName: defaultRoute.dev, gateway: defaultRoute.gateway, subnetPrefix }
}

async function machineNetwork(engine: ContainerEngine): Promise<MachineNetwork> {
  const machine = preferredMachine(await listPodmanMachines(engine))
  if (!machine) throw networkProblem('There is no Podman machine.')
  const inMachine = (command: string) => engine.capture(['machine', 'ssh', machine.name, command])
  const route = await inMachine('ip -j -4 route show default')
  if (route.exitCode !== 0) {
    throw networkProblem('ampul could not read the Podman machine’s network.', route.stderr)
  }
  const routeDevice = routeSchema.safeParse(parseJson(route.stdout))
  const device = routeDevice.success ? routeDevice.data[0]?.dev : undefined
  const address = await inMachine(`ip -j -4 addr show dev ${device ?? 'missing'}`)
  return machineNetworkFrom(route.stdout, address.stdout)
}

export function lanNetworkCreateArguments(network: MachineNetwork): string[] {
  const { subnetPrefix } = network
  return [
    'network',
    'create',
    '--driver',
    'macvlan',
    '--opt',
    `parent=${network.interfaceName}`,
    '--opt',
    `metric=${preferredRouteMetric}`,
    '--subnet',
    `${subnetPrefix}.0/${supportedPrefixLength}`,
    '--gateway',
    network.gateway,
    '--ip-range',
    `${subnetPrefix}.${firstContainerHost}-${subnetPrefix}.${lastContainerHost}`,
    '--label',
    lanNetworkLabel,
    lanNetworkName,
  ]
}

export async function lanNetworkGateway(engine: ContainerEngine): Promise<string | undefined> {
  const { exitCode, stdout } = await engine.capture(['network', 'inspect', lanNetworkName])
  if (exitCode !== 0) return undefined
  const parsed = networkInspectSchema.safeParse(parseJson(stdout))
  return parsed.success ? parsed.data[0]?.subnets?.[0]?.gateway : undefined
}

export async function ensureLanNetwork(engine: ContainerEngine): Promise<void> {
  if ((await lanNetworkGateway(engine)) !== undefined) return
  const created = await engine.capture(lanNetworkCreateArguments(await machineNetwork(engine)))
  if (created.exitCode !== 0) {
    throw networkProblem('The LAN network could not be created.', created.stderr)
  }
}

async function containerNetworks(
  engine: ContainerEngine,
  projectName: string,
): Promise<Record<string, { IPAddress?: string | undefined }> | undefined> {
  const { exitCode, stdout } = await engine.capture([
    'container',
    'inspect',
    '--format',
    '{{json .NetworkSettings.Networks}}',
    containerName(projectName),
  ])
  if (exitCode !== 0) return undefined
  const parsed = containerNetworksSchema.safeParse(parseJson(stdout))
  return parsed.success ? parsed.data : {}
}

export async function containerLanAddress(
  engine: ContainerEngine,
  projectName: string,
): Promise<string | undefined> {
  const address = (await containerNetworks(engine, projectName))?.[lanNetworkName]?.IPAddress
  if (!address) return undefined
  return address
}

export async function connectToLan(engine: ContainerEngine, projectName: string): Promise<void> {
  const networks = await containerNetworks(engine, projectName)
  if (!networks || lanNetworkName in networks) return
  const { exitCode, stderr } = await engine.capture([
    'network',
    'connect',
    lanNetworkName,
    containerName(projectName),
  ])
  if (exitCode !== 0)
    throw networkProblem(`'${projectName}' could not join the LAN network.`, stderr)
}

export async function disconnectFromLan(
  engine: ContainerEngine,
  projectName: string,
): Promise<void> {
  const networks = await containerNetworks(engine, projectName)
  if (!networks || !(lanNetworkName in networks)) return
  await engine.capture(['network', 'disconnect', lanNetworkName, containerName(projectName)])
}

export async function removeLanNetwork(engine: ContainerEngine): Promise<void> {
  if ((await lanNetworkGateway(engine)) === undefined) return
  await engine.capture(['network', 'rm', lanNetworkName])
}
