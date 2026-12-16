import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { describe, it } from 'node:test'
import { aptSnapshotAt } from './baseImage.ts'
import { catalogContentHash, isSignedByAny, parseCatalogBundle } from './catalogBundle.ts'
import { isCatalogFilePath } from './catalogFormat.ts'
import { catalogSigningKeys } from './catalogSigningKeys.ts'

function keyPair() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  return { privateKey, publicKey: publicKey.export({ type: 'spki', format: 'pem' }) }
}

const file = (filePath: string, content = 'x') => ({
  path: filePath,
  mode: 0o644,
  contentBase64: Buffer.from(content).toString('base64'),
})

describe('catalog files', () => {
  it('allows only the modules folder and the base image file', () => {
    assert.ok(isCatalogFilePath('modules/catalog.json'))
    assert.ok(isCatalogFilePath('modules/node/install.sh'))
    assert.ok(isCatalogFilePath('image/base-image.json'))
    assert.ok(!isCatalogFilePath('image/install-module.sh'))
    assert.ok(!isCatalogFilePath('container/setup.sh'))
    assert.ok(!isCatalogFilePath('modules/../image/install-module.sh'))
    assert.ok(!isCatalogFilePath('modules//node/module.json'))
    assert.ok(!isCatalogFilePath('/modules/node/module.json'))
  })

  it('refuses a bundle with a file outside the catalog', () => {
    const bundle = {
      schema: 1,
      id: '20261216T000000Z',
      commit: '0'.repeat(40),
      files: [file('modules/catalog.json'), file('container/setup.sh')],
    }
    assert.throws(() => parseCatalogBundle(Buffer.from(JSON.stringify(bundle))))
  })
})

describe('catalog signatures', () => {
  const content = Buffer.from('{"schema":1}')

  it('accepts a signature by a trusted key', () => {
    const { privateKey, publicKey } = keyPair()
    const signature = sign(null, content, privateKey).toString('base64')
    assert.ok(isSignedByAny(content, signature, [keyPair().publicKey, publicKey]))
  })

  it('refuses changed content, other keys and garbage', () => {
    const { privateKey, publicKey } = keyPair()
    const signature = sign(null, content, privateKey).toString('base64')
    assert.ok(!isSignedByAny(Buffer.from('{"schema":2}'), signature, [publicKey]))
    assert.ok(!isSignedByAny(content, signature, [keyPair().publicKey]))
    assert.ok(!isSignedByAny(content, 'not a signature', [publicKey]))
  })

  it('trusts at least one valid ed25519 key', () => {
    assert.ok(catalogSigningKeys.length > 0)
    const { privateKey } = keyPair()
    const signature = sign(null, content, privateKey).toString('base64')
    assert.ok(!isSignedByAny(content, signature, catalogSigningKeys))
  })
})

describe('catalog content hash', () => {
  it('does not depend on file order', () => {
    const a = file('modules/a/module.json', 'a')
    const b = file('modules/b/module.json', 'b')
    assert.equal(catalogContentHash([a, b]), catalogContentHash([b, a]))
  })

  it('changes with content and mode', () => {
    const a = file('modules/a/install.sh', 'a')
    assert.notEqual(catalogContentHash([a]), catalogContentHash([{ ...a, mode: 0o755 }]))
    assert.notEqual(catalogContentHash([a]), catalogContentHash([file(a.path, 'b')]))
  })
})

describe('apt snapshot ids', () => {
  it('formats a time as an Ubuntu snapshot id', () => {
    assert.equal(aptSnapshotAt(new Date('2026-12-16T20:30:05.123Z')), '20261216T203005Z')
  })
})
