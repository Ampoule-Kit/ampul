import fs from 'node:fs'
import path from 'node:path'

// Replaces a file in one step, so a reader, or an ampul that is stopped halfway, never sees or
// leaves half a file. A symbolic link, such as settings kept in a dotfiles repository, stays.
export function writeFileAtomically(file: string, content: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const target = fs.existsSync(file) ? fs.realpathSync(file) : file
  const staging = `${target}.${process.pid}.tmp`
  try {
    fs.writeFileSync(staging, content)
    fs.renameSync(staging, target)
  } catch (error) {
    fs.rmSync(staging, { force: true })
    throw error
  }
}
