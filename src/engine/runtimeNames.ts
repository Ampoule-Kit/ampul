export const runtimeNames = ['podman', 'docker', 'apple'] as const

export type RuntimeName = (typeof runtimeNames)[number]

export const runtimeDisplayNames: Record<RuntimeName, string> = {
  podman: 'Podman',
  docker: 'Docker',
  apple: 'Apple container',
}

// The command each runtime is used through.
export const runtimeCommands: Record<RuntimeName, string> = {
  podman: 'podman',
  docker: 'docker',
  apple: 'container',
}

// Apple's container runs Linux containers on macOS only.
export function runtimeRunsHere(name: RuntimeName, onMacOS: boolean): boolean {
  return name !== 'apple' || onMacOS
}
