import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, describe, it } from 'node:test'
import { recipeHash } from './imageRecipe.ts'

describe('recipeHash', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ampul-recipe-'))
  after(() => fs.rmSync(folder, { recursive: true, force: true }))
  fs.writeFileSync(path.join(folder, 'module.json'), '{}')
  const hashOf = (text = 'FROM base') => recipeHash([text], { 'modules/tool': folder })

  it('stays the same while nothing the image is built from changes', () => {
    const before = hashOf()
    assert.match(before, /^[0-9a-f]{16}$/)
    fs.writeFileSync(path.join(folder, 'setup.sh'), 'runs in the container, not in the build')
    assert.equal(hashOf(), before)
  })

  it('changes with the Containerfile and with every file the build uses', () => {
    const before = hashOf()
    assert.notEqual(hashOf('FROM other'), before)
    fs.writeFileSync(path.join(folder, 'install.sh'), 'echo installing')
    assert.notEqual(hashOf(), before)
  })
})
