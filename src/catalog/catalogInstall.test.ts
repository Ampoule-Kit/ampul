import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, describe, it } from 'node:test'

// ampulPaths is read when platform.ts loads, so the state folder is moved before importing.
const stateRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ampul-catalog-'))
process.env['XDG_STATE_HOME'] = stateRoot
after(() => fs.rmSync(stateRoot, { recursive: true, force: true }))

const { installCatalog } = await import('./catalogInstall.ts')
const { installedCatalog, installedCatalogDirectory } = await import('./catalogDirectory.ts')
const { ampulPaths } = await import('../system/platform.ts')

const repositoryRoot = path.resolve(import.meta.dirname, '..', '..')

function repositoryBundle(id: string, change: (files: Map<string, string>) => void = () => {}) {
  const files = new Map<string, string>()
  for (const entry of fs.readdirSync(path.join(repositoryRoot, 'modules'), {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile()) continue
    const absolutePath = path.join(entry.parentPath, entry.name)
    files.set(path.relative(repositoryRoot, absolutePath), fs.readFileSync(absolutePath, 'utf8'))
  }
  files.set(
    'image/base-image.json',
    fs.readFileSync(path.join(repositoryRoot, 'image', 'base-image.json'), 'utf8'),
  )
  change(files)
  return {
    schema: 1,
    id,
    commit: '0'.repeat(40),
    files: [...files].map(([filePath, content]) => ({
      path: filePath,
      mode: 0o644,
      contentBase64: Buffer.from(content).toString('base64'),
    })),
  }
}

describe('installing a catalog', () => {
  it('installs a catalog, then replaces it with the next one', () => {
    installCatalog(repositoryBundle('20261201T000000Z'))
    assert.equal(installedCatalog()?.id, '20261201T000000Z')
    installCatalog(repositoryBundle('20261202T000000Z'))
    assert.equal(installedCatalog()?.id, '20261202T000000Z')
    assert.deepEqual(fs.readdirSync(ampulPaths.catalog).toSorted(), [
      '20261202T000000Z',
      'installed.json',
    ])
    assert.ok(
      fs.existsSync(path.join(installedCatalogDirectory('20261202T000000Z'), 'modules', 'node')),
    )
  })

  it('keeps the installed catalog when the new one is broken', () => {
    const broken = repositoryBundle('20261203T000000Z', (files) => {
      files.set('modules/catalog.json', '{"sections": []}')
    })
    assert.throws(() => installCatalog(broken), /does not list/)
    assert.equal(installedCatalog()?.id, '20261202T000000Z')
    assert.ok(!fs.existsSync(installedCatalogDirectory('20261203T000000Z')))
  })
})
