import fs from 'node:fs'
import path from 'node:path'
import { repositoryRoot } from './repository.ts'

const permissionBits = 0o777

export interface RepositoryFile {
  // Relative to the repository, with forward slashes on every platform.
  path: string
  mode: number
  contentBase64: string
}

export function filesUnder(folder: string): string[] {
  return fs
    .readdirSync(path.join(repositoryRoot, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(repositoryRoot, path.join(entry.parentPath, entry.name)))
    .map((relativePath) => relativePath.split(path.sep).join('/'))
}

export function readRepositoryFile(relativePath: string): RepositoryFile {
  const absolutePath = path.join(repositoryRoot, relativePath)
  return {
    path: relativePath,
    mode: fs.statSync(absolutePath).mode & permissionBits,
    contentBase64: fs.readFileSync(absolutePath).toString('base64'),
  }
}
