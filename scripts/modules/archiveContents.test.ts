import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseListing } from './archiveContents.ts'

describe('parseListing', () => {
  it('reads tar paths with spaces, and names links rather than their targets', () => {
    const listing = [
      'drwxr-xr-x root/root         0 2026-01-02 03:04 ./tool/',
      '-rwxr-xr-x root/root      1234 2026-01-02 03:04 ./tool/bin/my tool',
      'lrwxrwxrwx root/root         0 2026-01-02 03:04 tool/bin/link -> my tool',
      'hrwxr-xr-x root/root         0 2026-01-02 03:04 tool/bin/hard link to tool/bin/my tool',
      '',
    ].join('\n')
    assert.deepEqual(
      parseListing(listing, 'tar').map((entry) => entry.path),
      ['tool', 'tool/bin/my tool', 'tool/bin/link', 'tool/bin/hard'],
    )
  })

  it('reads zip listings, without their header and totals', () => {
    const listing = [
      'Archive:  tool.zip',
      'Zip file size: 330 bytes, number of entries: 1',
      '-rwxr-xr-x  3.0 unx        6 tx stor 26-Jan-02 03:04 bin/my tool',
      '1 file, 6 bytes uncompressed, 6 bytes compressed:  0.0%',
    ].join('\n')
    assert.deepEqual(parseListing(listing, 'zip'), [
      { permissions: '-rwxr-xr-x', path: 'bin/my tool' },
    ])
  })
})
