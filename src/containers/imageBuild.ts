import type { ContainerEngine } from '../engine/ContainerEngine.ts'
import { moduleCatalog } from '../modules/moduleCatalog.ts'
import { describeConflict, selectionConflicts } from '../modules/mutualExclusion.ts'
import { Problem } from '../problems/Problem.ts'
import type { ProjectSettings } from '../projects/ProjectSettings.ts'
import type { TaskContext } from '../tasks/TaskRunner.ts'
import { buildContextDirectory } from './buildContext.ts'
import { writeContainerfile } from './containerfile.ts'
import {
  buildWarning,
  describeBuildInstruction,
  isOutOfMemoryMessage,
  parseBuildStep,
} from './imageBuildOutput.ts'
import { type ImageRecipe, imageRecipe, recipeReferences } from './imageRecipe.ts'
import { imageLabel } from './naming.ts'
import { recordProjectImages } from './projectImages.ts'

function imageBuildArguments(
  project: ProjectSettings,
  recipe: ImageRecipe,
  { fresh }: ImageBuildOptions,
): string[] {
  return [
    'build',
    '--file',
    writeContainerfile(project.name, recipe.containerfile),
    '--tag',
    recipe.reference,
    '--label',
    `${imageLabel}=true`,
    ...(fresh ? ['--build-arg', `FRESH_BUILD=${Date.now()}`] : []),
    ...recipe.buildArguments.flatMap((argument) => ['--build-arg', argument]),
    buildContextDirectory(project.name),
  ]
}

export interface ImageBuildOptions {
  // Builds every layer again, even when the image exists.
  fresh?: boolean
}

function requireNoConflict(project: ProjectSettings): void {
  const [conflict] = selectionConflicts(project, moduleCatalog())
  if (!conflict) return
  throw new Problem(`${describeConflict(conflict)} in ${project.name}`, {
    explanation: 'Only one of them can be installed in a project.',
    fixes: [{ description: 'Choose one of them', command: `ampul config ${project.name}` }],
  })
}

// Builds the image of the project's tools, unless it is there already.
export async function buildImage(
  engine: ContainerEngine,
  project: ProjectSettings,
  context: TaskContext,
  options: ImageBuildOptions = {},
): Promise<void> {
  requireNoConflict(project)
  const recipe = imageRecipe(project, await engine.sharesLayersThroughImages())
  // Recorded first, so another project's clean-up leaves the images alone from the start.
  recordProjectImages(project.name, recipeReferences(recipe))
  const isNeeded = async ({ reference }: ImageRecipe) =>
    options.fresh === true || !(await engine.imageExists(reference))
  if (!(await isNeeded(recipe))) {
    context.output(`Nothing changed: using the image ${recipe.reference}\n`)
    return
  }
  await engine.prepareImageBuild(context)
  try {
    if (recipe.sharedImage && (await isNeeded(recipe.sharedImage))) {
      await runImageBuild(engine, project, recipe.sharedImage, context, options)
    }
    await runImageBuild(engine, project, recipe, context, options)
  } finally {
    await engine.finishImageBuild()
  }
}

async function runImageBuild(
  engine: ContainerEngine,
  project: ProjectSettings,
  recipe: ImageRecipe,
  context: TaskContext,
  options: ImageBuildOptions,
): Promise<void> {
  const command = engine.imageBuildCommand(imageBuildArguments(project, recipe, options))
  let sawOutOfMemory = false
  const exitCode = await engine.stream(command.arguments, {
    environment: command.environment,
    onOutput: context.output,
    onLine: (line) => {
      context.outputLine(line)
      if (isOutOfMemoryMessage(line)) sawOutOfMemory = true
      const warning = buildWarning(line)
      if (warning) context.warn(warning)
      const step = parseBuildStep(line)
      if (step) {
        context.progress(step.number, step.total)
        context.detail(describeBuildInstruction(step.instruction, recipe.installs))
      }
    },
  })
  if (exitCode !== 0) throw imageBuildFailed(project, engine, sawOutOfMemory)
}

function imageBuildFailed(
  project: ProjectSettings,
  engine: ContainerEngine,
  sawOutOfMemory: boolean,
): Problem {
  if (sawOutOfMemory) {
    return new Problem('The image build ran out of memory', {
      explanation: `${engine.displayName} killed the build because it ran out of memory.`,
      fixes: [
        {
          description: 'Give the container engine more memory (see ampul doctor), then build again',
          command: `ampul rebuild ${project.name}`,
        },
      ],
    })
  }
  return new Problem('The image did not build', {
    explanation:
      'A step of the image build failed. The most common causes are a network problem while downloading a tool, or a checksum that no longer matches.',
    fixes: [
      { description: 'Read the output above, or the full log, to see which step failed' },
      { description: 'Build again once it is fixed', command: `ampul rebuild ${project.name}` },
    ],
  })
}
