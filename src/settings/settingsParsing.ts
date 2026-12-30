import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import type { RuntimeName } from '../engine/runtimeNames.ts'
import { errorMessage } from '../problems/errorMessage.ts'
import { Problem, type ProblemFix } from '../problems/Problem.ts'
import { ampulPaths, displayPath } from '../system/platform.ts'
import { ampulVersion } from '../version.ts'
import { type AmpulSettings, settingsFileSchema } from './settingsSchema.ts'

export interface ParsedSettingsFile {
  settings: AmpulSettings
  needsRewrite: boolean
  storedVersion: string | undefined
}

const firstVersionWithAppleContainer = [3, 0, 0]
const firstVersionWithPodmanFirst = [5, 0, 1]

function versionParts(version: string): number[] {
  return version.split('.').map((part) => Math.trunc(Number(part)) || 0)
}

function isBefore(version: string, first: number[]): boolean {
  const parts = versionParts(version)
  for (const [index, part] of first.entries()) {
    const own = parts[index] ?? 0
    if (own !== part) return own < part
  }
  return false
}

// What "auto" meant has changed twice. Before 3.0.0 it meant Podman, then Docker. From 3.0.0 to
// 5.0.0, on macOS, it meant Apple's container first. It now means Podman, then Docker, then
// Apple's container. A file from an earlier version keeps what "auto" chose for it, so the
// projects of anyone already using a runtime stay where they are.
export function legacyAutomaticRuntime(
  storedVersion: string | undefined,
  settings: AmpulSettings,
  onMacOS: boolean,
  isInstalled: (runtime: RuntimeName) => boolean,
): AmpulSettings['runtime'] {
  if (!onMacOS || settings.runtime !== 'auto' || storedVersion === undefined) {
    return settings.runtime
  }
  if (!isBefore(storedVersion, firstVersionWithPodmanFirst)) return settings.runtime
  const appleFirst = !isBefore(storedVersion, firstVersionWithAppleContainer)
  if (appleFirst && isInstalled('apple')) return 'apple'
  if (isInstalled('podman')) return 'podman'
  if (isInstalled('docker')) return 'docker'
  return settings.runtime
}

const storedVersionSchema = z.object({ ampulVersion: z.string() })

function settingsFileContent(settings: AmpulSettings): Record<string, unknown> {
  return { ampulVersion, ...settings }
}

export function serializeSettings(settings: AmpulSettings): string {
  return JSON.stringify(settingsFileContent(settings), null, 2) + '\n'
}

function settingsFileName(): string {
  return displayPath(ampulPaths.settings)
}

function startOverFix(): ProblemFix {
  return {
    description: 'Or delete it, and ampul sets you up again the next time it runs',
    command: `rm ${settingsFileName()}`,
  }
}

function notJson(reason: string): Problem {
  return new Problem(`${settingsFileName()} is not valid JSON`, {
    explanation: reason,
    fixes: [{ description: 'Fix the file by hand' }, startOverFix()],
  })
}

function invalidSettings(reason: string): Problem {
  return new Problem(`${settingsFileName()} has settings that are not valid`, {
    explanation: reason,
    fixes: [{ description: 'Fix the settings listed above' }, startOverFix()],
  })
}

function incompatibleSettings(storedVersion: string | undefined, reason: string): Problem {
  const writtenBy = storedVersion ? `ampul ${storedVersion}` : 'an unknown version of ampul'
  return new Problem(`${settingsFileName()} does not work with ampul ${ampulVersion}`, {
    explanation: `It was written by ${writtenBy}, and its settings no longer match the ones this version uses.\n${reason}`,
    fixes: [
      { description: 'Fix your settings so they match this version, as listed above' },
      startOverFix(),
    ],
  })
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch (error) {
    throw notJson(errorMessage(error))
  }
}

function storedVersionOf(content: unknown): string | undefined {
  const parsed = storedVersionSchema.safeParse(content)
  return parsed.success ? parsed.data.ampulVersion : undefined
}

export function parseSettingsFile(text: string): ParsedSettingsFile {
  const content = parseJson(text)
  const parsed = settingsFileSchema.safeParse(content)
  if (!parsed.success) {
    const storedVersion = storedVersionOf(content)
    const reason = z.prettifyError(parsed.error)
    throw storedVersion === ampulVersion
      ? invalidSettings(reason)
      : incompatibleSettings(storedVersion, reason)
  }
  const { ampulVersion: _storedVersion, ...settings } = parsed.data
  return {
    settings,
    needsRewrite: !isDeepStrictEqual(content, settingsFileContent(settings)),
    storedVersion: storedVersionOf(content),
  }
}
