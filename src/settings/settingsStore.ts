import fs from 'node:fs'
import path from 'node:path'
import { runtimeCommands } from '../engine/runtimeNames.ts'
import { findExecutable } from '../system/executables.ts'
import { ampulPaths, isMacOS } from '../system/platform.ts'
import { legacyAutomaticRuntime, parseSettingsFile, serializeSettings } from './settingsParsing.ts'
import { type AmpulSettings, defaultSettings } from './settingsSchema.ts'

let cachedSettings: AmpulSettings | undefined

export function settingsFileExists(): boolean {
  return fs.existsSync(ampulPaths.settings)
}

export function ampulSettings(): AmpulSettings {
  cachedSettings ??= settingsFileExists() ? loadSettings() : defaultSettings
  return cachedSettings
}

function loadSettings(): AmpulSettings {
  const parsed = parseSettingsFile(fs.readFileSync(ampulPaths.settings, 'utf8'))
  const runtime = legacyAutomaticRuntime(
    parsed.storedVersion,
    parsed.settings,
    isMacOS,
    (name) => findExecutable(runtimeCommands[name]) !== undefined,
  )
  const settings = { ...parsed.settings, runtime }
  if (parsed.needsRewrite || runtime !== parsed.settings.runtime) saveSettings(settings)
  return settings
}

export function saveSettings(settings: AmpulSettings): void {
  fs.mkdirSync(path.dirname(ampulPaths.settings), { recursive: true })
  fs.writeFileSync(ampulPaths.settings, serializeSettings(settings))
  cachedSettings = settings
}
