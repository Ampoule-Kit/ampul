import os from 'node:os'

const wiredOrWirelessPrefix = 'en'
const linkLocalPrefix = '169.254.'

function isBuiltIn(interfaceName: string): boolean {
  return interfaceName.startsWith(wiredOrWirelessPrefix)
}

// The IPv4 addresses devices on the network can use to reach this machine. Built-in network
// interfaces come first, so the address people expect, such as the Wi-Fi one, leads the list.
export function machineNetworkAddresses(): string[] {
  const entries = Object.entries(os.networkInterfaces()).flatMap(([name, addresses]) =>
    (addresses ?? [])
      .filter(
        (address) =>
          address.family === 'IPv4' &&
          !address.internal &&
          !address.address.startsWith(linkLocalPrefix),
      )
      .map((address) => ({ name, address: address.address })),
  )
  return entries
    .toSorted((first, second) => Number(isBuiltIn(second.name)) - Number(isBuiltIn(first.name)))
    .map((entry) => entry.address)
}
