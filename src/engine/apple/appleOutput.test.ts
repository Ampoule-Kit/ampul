import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { tokenFromEnvironment } from '../../forwarding/tunnel.ts'
import {
  matchesLabelFilter,
  parseContainers,
  parseDiskUsage,
  parseImages,
  parseStats,
  parseSystemStatus,
  parseVolumes,
  shortImageReference,
  unusedImageReferences,
} from './appleOutput.ts'

// Real output of container 1.7.1, with home folders and secrets replaced.
function fixture(name: string): string {
  return fs.readFileSync(path.join(import.meta.dirname, 'fixtures', name), 'utf8')
}

describe('Apple container output', () => {
  it('reads a project container: address, resources, mounts and environment', () => {
    const [container] = parseContainers(fixture('project-inspect.json'))
    assert.ok(container)
    assert.equal(container.id, 'ampul-apple-e2e')
    assert.equal(container.state, 'running')
    assert.equal(container.address, '192.168.64.19')
    assert.equal(container.cpus, 4)
    assert.equal(container.memoryBytes, 8 * 1024 ** 3)
    assert.deepEqual(container.labels, { 'ampul.project': 'apple-e2e' })
    assert.equal(container.isBuilder, false)
    assert.deepEqual(
      container.mounts.filter((mount) => mount.volumeName).map((mount) => mount.volumeName),
      ['ampul-apple-e2e-cache', 'ampul-apple-e2e-engine'],
    )
    assert.equal(
      container.mounts.find((mount) => mount.destination === '/home/me/work/site')?.kind,
      'virtiofs',
    )
    assert.equal(tokenFromEnvironment(container.environment.join('\n')), 'test-token')
  })

  it('lists stopped containers without an address, and marks the image builder', () => {
    const containers = parseContainers(fixture('container-list-stopped.json'))
    assert.deepEqual(
      containers.map((container) => [container.id, container.state, container.address]),
      [
        ['p5', 'stopped', undefined],
        ['buildkit', 'stopped', undefined],
      ],
    )
    assert.deepEqual(
      containers.map((container) => container.isBuilder),
      [false, true],
    )
  })

  it('reads a running container from container ls', () => {
    const [container] = parseContainers(fixture('container-list-running.json'))
    assert.equal(container?.address, '192.168.64.2')
    assert.equal(container?.image, 'docker.io/library/alpine:latest')
  })

  it('returns nothing for output that is not a list of containers', () => {
    assert.deepEqual(parseContainers('Error: container not found: nope'), [])
    assert.deepEqual(parseContainers('[{"id": 1}]'), [])
    assert.deepEqual(parseContainers('[]'), [])
  })

  it('reads memory and CPU use from container stats', () => {
    const [stats] = parseStats(fixture('stats.json'))
    assert.equal(stats?.id, 'probe')
    assert.equal(stats?.memoryUsageBytes, 3_264_512)
    assert.equal(stats?.memoryLimitBytes, 2 * 1024 ** 3)
    assert.ok(stats?.cpuFraction !== undefined && stats.cpuFraction < 1)
  })

  it('reads images with their name, tag, size and labels', () => {
    const images = parseImages(fixture('image-list.json'))
    assert.deepEqual(
      images.map((image) => [image.name, image.tag, image.sizeBytes]),
      [
        ['alpine', 'latest', 4_192_247],
        ['ampul-probe', 'latest', 4_192_929],
      ],
    )
    assert.equal(images[1]?.labels['ampul.project'], 'probe')
    assert.equal(shortImageReference('docker.io/library/ampul-api:latest'), 'ampul-api:latest')
    assert.equal(shortImageReference('ghcr.io/apple/builder:0.13'), 'ghcr.io/apple/builder:0.13')
  })

  it('reads volumes with their labels and disk image', () => {
    const [volume] = parseVolumes(fixture('volume-list.json'))
    assert.equal(volume?.name, 'probe-vol')
    assert.deepEqual(volume?.labels, { 'ampul.test': '1' })
    assert.match(volume?.imagePath ?? '', /volumes\/probe-vol\/volume\.img$/)
  })

  it('tells a running service from one that is not registered', () => {
    const running = parseSystemStatus(fixture('system-status-running.json'))
    assert.equal(running.running, true)
    assert.equal(running.serverVersion, '1.7.1')
    assert.equal(running.architecture, 'arm64')
    assert.match(running.appRoot ?? '', /com\.apple\.container\/$/)
    const stopped = parseSystemStatus(fixture('system-status-stopped.json'))
    assert.equal(stopped.running, false)
    assert.equal(stopped.status, 'unregistered')
    assert.equal(parseSystemStatus('not json').running, false)
  })

  it('finds the labelled images no container uses, besides the ones to keep', () => {
    const images = parseImages(fixture('image-list.json'))
    const containers = parseContainers(fixture('container-list-stopped.json'))
    const probe = 'ampul-probe:latest'
    assert.deepEqual(unusedImageReferences(images, [], ['a'], []), [probe])
    assert.deepEqual(unusedImageReferences(images, containers, ['a'], []), [])
    assert.deepEqual(unusedImageReferences(images, [], ['a'], [probe]), [])
    assert.deepEqual(unusedImageReferences(images, [], ['ampul.image'], []), [])
  })

  it('reads disk usage', () => {
    const usage = parseDiskUsage(fixture('system-df.json'))
    assert.equal(usage?.images.total, 3)
    assert.equal(usage?.images.reclaimableBytes, 306_212_864)
    assert.equal(parseDiskUsage(''), undefined)
  })

  it('matches label filters the way Podman and Docker do', () => {
    const labels = { 'ampul.project': 'api' }
    assert.equal(matchesLabelFilter(labels, 'ampul.project'), true)
    assert.equal(matchesLabelFilter(labels, 'ampul.project=api'), true)
    assert.equal(matchesLabelFilter(labels, 'ampul.project=web'), false)
    assert.equal(matchesLabelFilter(labels, 'ampul.cache'), false)
  })
})
