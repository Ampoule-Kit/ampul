import { loadBaseImage } from '../catalog/baseImage.ts'
import { catalogDirectory } from '../catalog/catalogDirectory.ts'
import type { ContainerEngine } from '../engine/ContainerEngine.ts'
import type { ModuleInstall } from '../modules/ModuleDefinition.ts'
import { moduleCatalog } from '../modules/moduleCatalog.ts'
import { moduleInstalls } from '../modules/moduleSelection.ts'
import { describeConflict, selectionConflicts } from '../modules/mutualExclusion.ts'
import { Problem } from '../problems/Problem.ts'
import type { ProjectSettings } from '../projects/ProjectSettings.ts'
import { containerOwnerIds } from '../system/platform.ts'
import type { TaskContext } from '../tasks/TaskRunner.ts'
import { buildContextDirectory } from './buildContext.ts'
import { writeContainerfile } from './containerfile.ts'
import {
  buildWarning,
  describeBuildInstruction,
  isOutOfMemoryMessage,
  parseBuildStep,
} from './imageBuildOutput.ts'
import { containerUser, imageName, projectLabel } from './naming.ts'

function imageBuildArguments(project: ProjectSettings, modules: ModuleInstall[]): string[] {
  const owner = containerOwnerIds()
  const { image, aptSnapshot } = loadBaseImage(catalogDirectory())
  return [
    'build',
    '--file',
    writeContainerfile(project.name, modules, { ssh: project.ssh }),
    '--tag',
    imageName(project.name),
    '--label',
    `${projectLabel}=${project.name}`,
    '--build-arg',
    `UBUNTU_IMAGE=${image}`,
    '--build-arg',
    `APT_SNAPSHOT=${aptSnapshot}`,
    '--build-arg',
    `USER_NAME=${containerUser()}`,
    '--build-arg',
    `USER_UID=${owner.uid}`,
    '--build-arg',
    `USER_GID=${owner.gid}`,
    buildContextDirectory(project.name),
  ]
}

export async function buildImage(
  engine: ContainerEngine,
  project: ProjectSettings,
  context: TaskContext,
): Promise<void> {
  let sawOutOfMemory = false
  const catalog = moduleCatalog()
  const [conflict] = selectionConflicts(project, catalog)
  if (conflict) {
    throw new Problem(`${describeConflict(conflict)} in ${project.name}`, {
      explanation: 'Only one of them can be installed in a project.',
      fixes: [{ description: 'Choose one of them', command: `ampul config ${project.name}` }],
    })
  }
  const modules = moduleInstalls(project, catalog)
  const command = engine.imageBuildCommand(imageBuildArguments(project, modules))
  await engine.prepareImageBuild(context)
  let exitCode: number
  try {
    exitCode = await engine.stream(command.arguments, {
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
          context.detail(describeBuildInstruction(step.instruction, modules))
        }
      },
    })
  } finally {
    await engine.finishImageBuild()
  }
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
