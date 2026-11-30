import { portKeyPattern } from '../projects/ProjectSettings.ts'
import { formatPortRange, portRanges } from '../projects/ports.ts'

export type PortProtocol = 'tcp' | 'udp'

export interface PortKey {
  port: number
  protocol: PortProtocol
}

const highestPort = 65_535

export function portKeyText(key: PortKey): string {
  return `${key.port}/${key.protocol}`
}

export function parsePortKey(text: string): PortKey | undefined {
  const match = portKeyPattern.exec(text)
  if (!match) return undefined
  const port = Number(match[1])
  if (port > highestPort) return undefined
  return { port, protocol: match[2] === 'udp' ? 'udp' : 'tcp' }
}

export function comparePortKeys(first: PortKey, second: PortKey): number {
  return first.port - second.port || first.protocol.localeCompare(second.protocol)
}

export function uniquePortKeys(keys: Iterable<PortKey>): PortKey[] {
  const byText = new Map<string, PortKey>()
  for (const key of keys) byText.set(portKeyText(key), key)
  return [...byText.values()].toSorted(comparePortKeys)
}

// Lists ports as port/protocol, with consecutive ports of one protocol joined into a range:
// 9100/tcp, 5683/udp, 40000-40005/udp.
export function formatPortKeyList(texts: string[]): string {
  const keys = texts.flatMap((text) => parsePortKey(text) ?? [])
  return (['tcp', 'udp'] as const)
    .flatMap((protocol) =>
      portRanges(keys.filter((key) => key.protocol === protocol).map((key) => key.port)).map(
        (range) => `${formatPortRange(range)}/${protocol}`,
      ),
    )
    .join(', ')
}
