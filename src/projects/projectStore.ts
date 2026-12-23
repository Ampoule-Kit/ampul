import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { withoutLegacyModules } from '../modules/legacyModules.ts'
import { errorMessage } from '../problems/errorMessage.ts'
import { asProblem, Problem } from '../problems/Problem.ts'
import { writeFileAtomically } from '../system/files.ts'
import { ampulPaths, displayPath } from '../system/platform.ts'
import { type ProjectSettings, projectSettingsSchema } from './ProjectSettings.ts'
import { isValidProjectName } from './projectNames.ts'

const settingsExtension = '.json'

export function projectSettingsFile(name: string): string {
  return path.join(ampulPaths.projects, name + settingsExtension)
}

// A name that is no project name, such as ../notes, is never looked up as a file.
export function projectExists(name: string): boolean {
  return isValidProjectName(name) && fs.existsSync(projectSettingsFile(name))
}

export function listProjectNames(): string[] {
  if (!fs.existsSync(ampulPaths.projects)) return []
  return fs
    .readdirSync(ampulPaths.projects)
    .filter((entry) => path.extname(entry) === settingsExtension)
    .map((entry) => path.basename(entry, settingsExtension))
    .filter(isValidProjectName)
    .toSorted()
}

export interface StoredProjects {
  projects: ProjectSettings[]
  // One for each project whose settings file cannot be read, so it does not hide the others.
  problems: Problem[]
}

export function readProjects(): StoredProjects {
  const projects: ProjectSettings[] = []
  const problems: Problem[] = []
  for (const name of listProjectNames()) {
    try {
      projects.push(loadProject(name))
    } catch (error) {
      problems.push(asProblem(error))
    }
  }
  return { projects, problems }
}

function unreadableSettings(name: string, reason: string): Problem {
  const settingsFile = displayPath(projectSettingsFile(name))
  return new Problem(`The settings of '${name}' are not valid`, {
    explanation: `${settingsFile}: ${reason}`,
    fixes: [
      {
        description: `Fix the file by hand, or delete it and set the project up again with ampul new ${name}`,
      },
    ],
  })
}

function readStoredSettings(name: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(projectSettingsFile(name), 'utf8'))
  } catch (error) {
    throw unreadableSettings(name, errorMessage(error))
  }
}

function loadCurrentSettings(name: string): ProjectSettings {
  const storedSettings = readStoredSettings(name)
  const current = projectSettingsSchema.safeParse(storedSettings)
  if (current.success) return withoutLegacyModules(current.data)
  throw unreadableSettings(name, z.prettifyError(current.error))
}

export function loadProject(name: string): ProjectSettings {
  if (projectExists(name)) return loadCurrentSettings(name)
  throw projectNotFound(name)
}

export function saveProject(settings: ProjectSettings): void {
  writeFileAtomically(projectSettingsFile(settings.name), JSON.stringify(settings, null, 2) + '\n')
}

export function deleteProjectSettings(name: string): void {
  fs.rmSync(projectSettingsFile(name), { force: true })
}

export function deleteAllProjectSettings(): void {
  fs.rmSync(ampulPaths.projects, { recursive: true, force: true })
}

function projectNotFound(name: string): Problem {
  const knownProjects = listProjectNames()
  return new Problem(`There is no project named '${name}'`, {
    explanation:
      knownProjects.length > 0
        ? `The projects on this machine are: ${knownProjects.join(', ')}.`
        : 'No projects exist on this machine yet.',
    fixes:
      knownProjects.length > 0
        ? [{ description: 'See every project and its status', command: 'ampul ls' }]
        : [{ description: 'Create your first project', command: 'ampul new' }],
  })
}
