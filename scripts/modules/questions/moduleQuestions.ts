import fs from 'node:fs'
import path from 'node:path'
import { moduleExists, moduleFilePath, readCatalog } from '../moduleSources.ts'
import { askUntilValid } from '../prompts.ts'

const validModuleId = /^[a-z][a-z0-9-]*$/
const validSimpleName = /^[A-Za-z0-9_.-]+$/

export function moduleIdProblem(moduleId: string): string | undefined {
  if (!validModuleId.test(moduleId)) {
    return 'Use lowercase letters, digits and dashes, starting with a letter.'
  }
  if (fs.existsSync(path.dirname(moduleFilePath(moduleId))))
    return `modules/${moduleId} already exists.`
  return undefined
}

export function simpleNameProblem(text: string): string | undefined {
  return validSimpleName.test(text)
    ? undefined
    : 'Use letters, digits, dots, dashes and underscores.'
}

export async function askSection(): Promise<string> {
  const titles = readCatalog().sections.map((section) => section.title)
  console.log('Which section of the list does it belong in?')
  for (const [index, title] of titles.entries()) console.log(`  ${index + 1}) ${title}`)
  const answer = await askUntilValid(
    'Choose a number, or type the name of a new section',
    () => undefined,
  )
  return titles[Number(answer) - 1] ?? answer
}

export async function askModuleIds(question: string): Promise<string[]> {
  const answer = await askUntilValid(
    `${question}, space-separated (- for none)`,
    (text) => {
      const unknown = text
        .split(/\s+/)
        .filter((moduleId) => moduleId !== '-' && !moduleExists(moduleId))
      return unknown.length > 0
        ? `No such modules: ${unknown.join(', ')}. They are the folder names in modules/.`
        : undefined
    },
    '-',
  )
  return answer.split(/\s+/).filter((moduleId) => moduleId !== '-')
}
