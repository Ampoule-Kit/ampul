import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { formatBytes, unusedImages, unusedVolumes } from '../management/inventory.ts'
import {
  commandText,
  containerRows,
  engineCommands,
  imageRows,
  volumeRows,
} from './appleManagement.ts'
import { parseContainers, parseImages, parseStats, parseVolumes } from './appleOutput.ts'

function fixture(name: string): string {
  return fs.readFileSync(path.join(import.meta.dirname, 'fixtures', name), 'utf8')
}

const running = parseContainers(fixture('container-list-running.json'))
const stopped = parseContainers(fixture('container-list-stopped.json'))

describe('Apple container screen', () => {
  it('lists running containers first, with their usage and project', () => {
    const rows = containerRows([...stopped, ...running], parseStats(fixture('stats.json')))
    assert.deepEqual(
      rows.map((row) => row.id),
      ['probe', 'buildkit', 'p5'],
    )
    assert.equal(rows[0]?.projectName, 'probe')
    assert.match(rows[0]?.usage ?? '', /^3\.1 MB/)
    assert.equal(rows[1]?.usage, undefined)
    assert.equal(rows[1]?.isBuilder, true)
  })

  it('knows which images and volumes a container uses', () => {
    const images = imageRows(parseImages(fixture('image-list.json')), running)
    assert.deepEqual(
      images.map((row) => [row.name, row.usedBy]),
      [
        ['alpine', ['probe']],
        ['ampul-probe', []],
      ],
    )
    assert.deepEqual(
      unusedImages(images).map((row) => row.name),
      ['ampul-probe'],
    )

    const volumes = volumeRows(parseVolumes(fixture('volume-list.json')), running, () => 4096)
    assert.deepEqual(volumes[0]?.usedBy, ['probe'])
    assert.equal(volumes[0]?.sizeBytes, 4096)
    assert.equal(volumes[0]?.isAmpul, false)
    assert.deepEqual(unusedVolumes(volumes), [])
    assert.deepEqual(
      unusedVolumes(volumeRows(parseVolumes(fixture('volume-list.json')), [])).length,
      1,
    )
  })

  it('shows each command as it would be typed', () => {
    assert.equal(commandText(engineCommands.stopContainer('ampul-api')), 'container stop ampul-api')
    assert.equal(
      commandText(engineCommands.deleteContainer('ampul-api')),
      'container delete --force ampul-api',
    )
    assert.equal(commandText(engineCommands.pruneUnusedImages()), 'container image prune --all')
    assert.equal(
      commandText(engineCommands.startService()),
      'container system start --enable-kernel-install',
    )
  })

  it('formats sizes', () => {
    assert.equal(formatBytes(0), '0 B')
    assert.equal(formatBytes(4_192_247), '4 MB')
    assert.equal(formatBytes(1536), '1.5 KB')
    assert.equal(formatBytes(8 * 1024 ** 3), '8 GB')
  })
})
