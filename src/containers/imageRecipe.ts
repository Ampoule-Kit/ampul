import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { loadBaseImage } from '../catalog/baseImage.ts'
import { catalogDirectory, catalogPath } from '../catalog/catalogDirectory.ts'
import type { ModuleInstall } from '../modules/ModuleDefinition.ts'
import { moduleCatalog } from '../modules/moduleCatalog.ts'
import { moduleInstalls } from '../modules/moduleSelection.ts'
import type { ProjectSettings } from '../projects/ProjectSettings.ts'
import { resourcePath } from '../resources/resourceDirectory.ts'
import { containerOwnerIds } from '../system/platform.ts'
import {
  containerfileFor,
  containerfileOnSharedImage,
  sharedContainerfileFor,
} from './containerfile.ts'
import { sharedAndOwn } from './layerOrder.ts'
import { containerUser, imageRepository } from './naming.ts'

export interface ImageRecipe {
  // Named after a hash of everything below and of every file the image is built from. Projects
  // with the same tools get the same name, and an image that exists needs no build.
  reference: string
  containerfile: string
  buildArguments: string[]
  installs: ModuleInstall[]
  // The image this one starts from, where the default tools are an image of their own.
  sharedImage?: ImageRecipe
}

const referenceDigits = 16

function baseArguments(): string[] {
  const { image, aptSnapshot } = loadBaseImage(catalogDirectory())
  return [`UBUNTU_IMAGE=${image}`, `APT_SNAPSHOT=${aptSnapshot}`]
}

function userArguments(): string[] {
  const owner = containerOwnerIds()
  return [`USER_NAME=${containerUser()}`, `USER_UID=${owner.uid}`, `USER_GID=${owner.gid}`]
}

function filesIn(folder: string): string[] {
  return fs
    .readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .toSorted()
}

function isInImage(file: string): boolean {
  // base-image.json reaches the build as arguments, and .dockerignore leaves setup.sh out.
  return !file.endsWith('base-image.json') && path.basename(file) !== 'setup.sh'
}

export function recipeHash(texts: string[], folders: Record<string, string>): string {
  const hash = createHash('sha256')
  for (const text of texts) hash.update(`${text}\0`)
  for (const [name, folder] of Object.entries(folders)) {
    for (const file of filesIn(folder).filter(isInImage)) {
      hash.update(`${name}/${path.relative(folder, file).split(path.sep).join('/')}\0`)
      hash.update(fs.readFileSync(file))
      hash.update('\0')
    }
  }
  return hash.digest('hex').slice(0, referenceDigits)
}

function recipeOf(
  containerfile: string,
  buildArguments: string[],
  installs: ModuleInstall[],
): ImageRecipe {
  const moduleFolders = Object.fromEntries(
    installs.map(({ id }) => [`modules/${id}`, catalogPath('modules', id)]),
  )
  const hash = recipeHash([containerfile, ...buildArguments], {
    image: resourcePath('image'),
    container: resourcePath('container'),
    ...moduleFolders,
  })
  return { reference: `${imageRepository}:${hash}`, containerfile, buildArguments, installs }
}

export function imageRecipe(project: ProjectSettings, onSharedImage: boolean): ImageRecipe {
  const catalog = moduleCatalog()
  const installs = moduleInstalls(project, catalog)
  const options = { ssh: project.ssh }
  if (!onSharedImage) {
    return recipeOf(
      containerfileFor(installs, catalog, options),
      [...baseArguments(), ...userArguments()],
      installs,
    )
  }
  const { shared, own } = sharedAndOwn(installs, catalog)
  const sharedImage = recipeOf(sharedContainerfileFor(shared), baseArguments(), shared)
  const containerfile = containerfileOnSharedImage(sharedImage.reference, own, installs, options)
  return { ...recipeOf(containerfile, userArguments(), own), sharedImage }
}

export function recipeReferences(recipe: ImageRecipe): string[] {
  return [recipe.reference, ...(recipe.sharedImage ? [recipe.sharedImage.reference] : [])]
}
