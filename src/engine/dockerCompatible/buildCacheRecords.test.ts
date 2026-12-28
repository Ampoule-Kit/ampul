import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildLayerRecords } from './buildCacheRecords.ts'

function record(id: string, parent: string, type: string, description?: string): string {
  return [
    `ID:           ${id}`,
    ...(parent ? ['Parents:', ` - ${parent}`] : []),
    'Created at:   2026-12-28 06:01:48.050177299 +0000 UTC',
    'Reclaimable:  true',
    'Size:         150B',
    ...(description === undefined ? [] : [`Description:  ${description}`]),
    `Type:         ${type}`,
    '',
  ].join('\n')
}

test('build layers are the matching steps and the image layers below them', () => {
  const output = [
    record('step2', 'step1', 'regular', '[ampul 3/3] WORKDIR /home/dev'),
    record('step1', 'image2', 'regular', 'mount / from exec /opt/ampul/install-module.sh rust'),
    record('image2', 'image1', 'regular'),
    record('image1', 'ubuntu', 'regular'),
    record('ubuntu', '', 'regular', 'pulled from docker.io/library/ubuntu:26.04'),
    record('downloads', '', 'exec.cachemount', 'cached mount from exec /opt/ampul/install.sh'),
    record('other2', 'other1', 'regular', 'mount / from exec npm ci'),
    record('other1', '', 'regular'),
    'Reclaimable:  1GB',
  ].join('\n')
  assert.deepEqual(buildLayerRecords(output, /\/opt\/ampul\/|^\[ampul /).toSorted(), [
    'image1',
    'image2',
    'step1',
    'step2',
  ])
})

test('nothing is found in the build cache of others', () => {
  assert.deepEqual(buildLayerRecords(record('a', '', 'regular'), /ampul/), [])
})
