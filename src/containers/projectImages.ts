import fs from 'node:fs'
import path from 'node:path'
import type { ContainerEngine } from '../engine/ContainerEngine.ts'
import { listProjectNames } from '../projects/projectStore.ts'
import { ampulPaths } from '../system/platform.ts'
import type { TaskContext } from '../tasks/TaskRunner.ts'
import { listedValues } from '../text/lines.ts'
import { imageLabel, projectLabel } from './naming.ts'

// The images each project was last built with, its own first, so a clean-up never takes the image of a project
// whose container is just being created, or could not be.

function imageRecord(projectName: string): string {
  return path.join(ampulPaths.cache, 'builds', `${projectName}.image`)
}

export function recordProjectImages(projectName: string, references: string[]): void {
  fs.mkdirSync(path.dirname(imageRecord(projectName)), { recursive: true })
  fs.writeFileSync(imageRecord(projectName), references.join('\n'))
}

export function forgetProjectImages(projectName: string): void {
  fs.rmSync(imageRecord(projectName), { force: true })
}

export function recordedProjectImages(projectName: string): string[] {
  try {
    return listedValues(fs.readFileSync(imageRecord(projectName), 'utf8'))
  } catch {
    return []
  }
}

// Images of ampul before 5.0.0 carry the label of their project instead.
const ampulImageLabels = [imageLabel, projectLabel]

// Removes the ampul images that no project and no container uses, such as those of earlier builds.
// It only saves disk space, so what could not be removed goes to the log and stops nothing.
export async function removeUnusedImages(
  engine: ContainerEngine,
  context: TaskContext,
): Promise<void> {
  context.detail('Removing images no project uses')
  const unused = await engine.unusedImages(
    ampulImageLabels,
    listProjectNames().flatMap(recordedProjectImages),
  )
  const failures = await engine.removeImages(unused, { evenWhenUsed: false })
  if (failures.length > 0) context.output(`${failures.join('\n')}\n`)
  await engine.removeOldBuildCache()
}
