import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { catalogForTests, moduleForTests, versionForTests } from '../modules/moduleForTests.ts'
import { moduleInstalls, selectionOf } from '../modules/moduleSelection.ts'
import { inLayerOrder, sharedAndOwn } from './layerOrder.ts'

describe('inLayerOrder', () => {
  const catalog = catalogForTests([
    moduleForTests('extra-editor'),
    moduleForTests('editor', { selectedByDefault: true, requires: ['runtime', 'search'] }),
    moduleForTests('search'),
    moduleForTests('runtime', {
      hasVersionChoice: true,
      versions: [versionForTests('26'), versionForTests('24')],
    }),
    moduleForTests('assistant', { selectedByDefault: true }),
    moduleForTests('package-manager', { requires: ['runtime'] }),
  ])

  function order(modules: string[], runtime = '26'): string[] {
    const installs = moduleInstalls(selectionOf(modules, { runtime: [runtime] }), catalog)
    return inLayerOrder(installs, catalog).map(({ id, versionId }) =>
      versionId === 'default' ? id : `${id}@${versionId}`,
    )
  }

  it('puts the default tools first, and those with a choice of versions after the others', () => {
    assert.deepEqual(order(['extra-editor', 'editor', 'assistant']), [
      'search',
      'assistant',
      'runtime@26',
      'editor',
      'extra-editor',
    ])
  })

  it('gives projects with other tools or versions the same first layers', () => {
    const first = order(['extra-editor', 'editor', 'assistant'])
    const second = order(['editor', 'assistant', 'package-manager'], '24')
    assert.deepEqual(first.slice(0, 2), second.slice(0, 2))
    assert.deepEqual(second.slice(2), ['runtime@24', 'editor', 'package-manager'])
  })

  it('splits the default tools and what they need from the tools of the project', () => {
    const installs = moduleInstalls(selectionOf(['extra-editor', 'editor']), catalog)
    const { shared, own } = sharedAndOwn(installs, catalog)
    assert.deepEqual(
      shared.map((install) => install.id),
      ['search', 'runtime', 'editor'],
    )
    assert.deepEqual(
      own.map((install) => install.id),
      ['extra-editor'],
    )
  })
})
