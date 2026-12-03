import { Problem, type ProblemFix } from '../problems/Problem.ts'
import { ampulSettings } from '../settings/settingsStore.ts'
import { environmentVariable } from '../system/environment.ts'
import { findExecutable } from '../system/executables.ts'
import { ampulPaths, displayPath, isLinux, isMacOS } from '../system/platform.ts'
import {
  type RuntimeName,
  runtimeCommands,
  runtimeDisplayNames,
  runtimeNames,
  runtimeRunsHere,
} from './runtimeNames.ts'

export interface RuntimeSelection {
  name: RuntimeName
  executable: string
  reason: string
}

const runtimeEnvironmentVariable = 'AMPUL_RUNTIME'

function isRuntimeName(value: string): value is RuntimeName {
  return runtimeNames.some((runtimeName) => runtimeName === value)
}

function requestedRuntime(): { name: string; origin: string } | undefined {
  const fromEnvironment = environmentVariable(runtimeEnvironmentVariable)
  if (fromEnvironment) {
    return {
      name: fromEnvironment,
      origin: `the ${runtimeEnvironmentVariable} environment variable`,
    }
  }
  const { runtime } = ampulSettings()
  if (runtime === 'auto') return undefined
  return { name: runtime, origin: displayPath(ampulPaths.settings) }
}

// The runtimes ampul tries, in order, when none is chosen: Apple's container comes first on
// macOS, and is never used anywhere else.
export function automaticRuntimeOrder(onMacOS: boolean): RuntimeName[] {
  return onMacOS ? ['apple', 'podman', 'docker'] : ['podman', 'docker']
}

export type ExecutableFinder = (runtime: RuntimeName) => string | undefined

export function findRuntimeExecutable(runtime: RuntimeName): string | undefined {
  return findExecutable(runtimeCommands[runtime])
}

export function automaticRuntime(
  find: ExecutableFinder,
  onMacOS: boolean,
): RuntimeSelection | undefined {
  const apple = onMacOS ? find('apple') : undefined
  if (apple) {
    return {
      name: 'apple',
      executable: apple,
      reason: 'Apple container is installed; ampul prefers it on macOS.',
    }
  }
  const podman = find('podman')
  const docker = find('docker')
  if (podman) {
    const reason = docker
      ? 'Podman and Docker are both installed; ampul prefers Podman.'
      : 'Podman is installed.'
    return { name: 'podman', executable: podman, reason }
  }
  if (docker) {
    return { name: 'docker', executable: docker, reason: 'Docker is installed; Podman is not.' }
  }
  return undefined
}

export function selectRuntime(): RuntimeSelection {
  const requested = requestedRuntime()
  if (requested) return selectRequestedRuntime(requested.name, requested.origin)
  const selection = automaticRuntime(findRuntimeExecutable, isMacOS)
  if (selection) return selection
  throw noRuntimeInstalled()
}

function selectRequestedRuntime(name: string, origin: string): RuntimeSelection {
  const supported = isMacOS ? 'apple, podman or docker' : 'podman or docker'
  if (!isRuntimeName(name)) {
    throw new Problem(`'${name}' is not a container runtime ampul supports`, {
      explanation: `${origin} asks for '${name}'. ampul works with ${supported}.`,
      fixes: [{ description: `Set it to ${supported} in ${origin}` }],
    })
  }
  if (!runtimeRunsHere(name, isMacOS)) {
    throw new Problem('Apple container only runs on macOS', {
      explanation: `${origin} asks for apple, which is Apple’s container for Macs. ampul works with ${supported} here.`,
      fixes: [{ description: `Set it to ${supported} in ${origin}` }],
    })
  }
  const command = runtimeCommands[name]
  const executable = findExecutable(command)
  if (!executable) {
    throw new Problem(`${runtimeDisplayNames[name]} is not installed`, {
      explanation: `${origin} asks for ${name}, but there is no ${command} command on your PATH.`,
      fixes: [...installFixes(name), { description: `Or change ${origin}` }],
    })
  }
  return { name, executable, reason: `Chosen in ${origin}.` }
}

export function installFixes(runtime: RuntimeName): ProblemFix[] {
  if (runtime === 'apple') {
    return [
      {
        description: 'Install Apple container with Homebrew, then start its service',
        command: 'brew install container && container system start',
      },
    ]
  }
  if (runtime === 'podman') {
    if (isMacOS)
      return [{ description: 'Install Podman with Homebrew', command: 'brew install podman' }]
    if (isLinux) {
      return [
        {
          description: 'Install Podman from your distribution',
          command: 'sudo apt install podman',
        },
      ]
    }
    return [{ description: 'Install Podman Desktop from https://podman.io' }]
  }
  if (isLinux) {
    return [{ description: 'Install Docker Engine: https://docs.docker.com/engine/install/' }]
  }
  return [
    { description: 'Install Docker Desktop: https://www.docker.com/products/docker-desktop/' },
  ]
}

function noRuntimeInstalled(): Problem {
  const [first = 'podman', ...others] = automaticRuntimeOrder(isMacOS)
  const names = automaticRuntimeOrder(isMacOS).map((name) => runtimeDisplayNames[name])
  return new Problem('No container runtime is installed', {
    explanation: isMacOS
      ? `ampul runs every project in a container, so it needs ${names[0]} (preferred), ${names[1]} or ${names[2]} on this machine.`
      : 'ampul runs every project in a container, so it needs Podman (preferred) or Docker on this machine.',
    fixes: [
      ...installFixes(first),
      ...others.flatMap((name) => installFixes(name).map(asAlternative)),
    ],
  })
}

function asAlternative(fix: ProblemFix): ProblemFix {
  return {
    ...fix,
    description: `Or: ${fix.description.charAt(0).toLowerCase()}${fix.description.slice(1)}`,
  }
}
