import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { unusedImages, unusedVolumes } from '../management/inventory.ts'
import {
  dockerCommands,
  dockerContainerRows,
  dockerDiskUsageRows,
  dockerImageRows,
  dockerVolumeRows,
} from './DockerCompatibleManagement.ts'
import {
  parseDockerContainers,
  parseDockerDiskUsage,
  parseDockerImages,
  parseDockerStats,
  parseDockerVolumes,
} from './dockerOutput.ts'

// Trimmed from `docker container inspect`: a slash before the name, sha256: before the image.
const dockerContainers = JSON.stringify([
  {
    Id: 'a1',
    Name: '/ampul-api',
    State: { Status: 'running' },
    Image: 'sha256:1111aaaa2222bbbb',
    Config: { Image: 'ampul-api', Labels: { 'ampul.project': 'api' } },
    Mounts: [
      { Type: 'volume', Name: 'ampul-cache', Destination: '/home/me/.cache' },
      { Type: 'bind', Source: '/Users/me/.ssh', Destination: '/home/me/.ssh' },
    ],
  },
  {
    Id: 'b2',
    Name: '/postgres',
    State: { Status: 'exited' },
    Image: 'sha256:3333cccc4444dddd',
    Config: { Image: 'postgres:17', Labels: null },
    Mounts: null,
  },
])

// Trimmed from `podman container inspect`: no slash, no prefix, and ImageName.
const podmanContainers = JSON.stringify([
  {
    Id: 'c3',
    Name: 'ampul-web',
    State: { Status: 'running' },
    Image: '5555eeee6666ffff',
    ImageName: 'localhost/ampul-web:latest',
    Config: { Labels: { 'ampul.project': 'web' } },
    Mounts: [{ Type: 'volume', Name: 'ampul-cache' }],
  },
])

const dockerImages = JSON.stringify([
  { Id: 'sha256:1111aaaa2222bbbb', RepoTags: ['ampul-api:latest'], Size: 2_000_000_000 },
  { Id: 'sha256:3333cccc4444dddd', RepoTags: ['postgres:17', 'postgres:latest'], Size: 400_000 },
  { Id: 'sha256:7777000088889999', RepoTags: [], Size: 1000 },
  { Id: 'sha256:9999000088887777', RepoTags: null },
])

const volumes = JSON.stringify([
  { Name: 'ampul-cache', Labels: { 'ampul.cache': 'true' } },
  { Name: 'scratch', Labels: null },
])

describe('the container runtime screen with Podman and Docker', () => {
  const docker = parseDockerContainers(dockerContainers)
  const podman = parseDockerContainers(podmanContainers)

  it('reads the inspect output of Docker and Podman alike', () => {
    assert.deepEqual(
      docker.map((container) => [container.name, container.image, container.imageId]),
      [
        ['ampul-api', 'ampul-api', '1111aaaa2222bbbb'],
        ['postgres', 'postgres:17', '3333cccc4444dddd'],
      ],
    )
    assert.deepEqual(docker[0]?.volumeNames, ['ampul-cache'])
    assert.deepEqual(docker[1]?.labels, {})
    assert.deepEqual(
      podman.map((container) => [container.name, container.image, container.imageId]),
      [['ampul-web', 'localhost/ampul-web:latest', '5555eeee6666ffff']],
    )
  })

  it('lists running containers first, with their usage and project', () => {
    const stats = parseDockerStats('ampul-api\t512MiB / 7.6GiB\t1.50%\n')
    const rows = dockerContainerRows([...docker.toReversed(), ...podman], stats)
    assert.deepEqual(
      rows.map((row) => [row.id, row.isRunning, row.projectName]),
      [
        ['ampul-api', true, 'api'],
        ['ampul-web', true, 'web'],
        ['postgres', false, undefined],
      ],
    )
    assert.equal(rows[0]?.usage, '512MiB · 1.50% CPU')
    assert.equal(rows[1]?.image, 'ampul-web:latest')
  })

  it('lists each tag of an image, and an image without one by its ID', () => {
    const rows = dockerImageRows(parseDockerImages(dockerImages), docker)
    assert.deepEqual(
      rows.map((row) => [row.reference, row.name, row.tag, row.usedBy]),
      [
        ['777700008888', '<none>', '777700008888', []],
        ['999900008888', '<none>', '999900008888', []],
        ['ampul-api:latest', 'ampul-api', 'latest', ['ampul-api']],
        ['postgres:17', 'postgres', '17', ['postgres']],
        ['postgres:latest', 'postgres', 'latest', ['postgres']],
      ],
    )
    assert.equal(unusedImages(rows).length, 2)
  })

  it('knows which containers use each volume', () => {
    const rows = dockerVolumeRows(parseDockerVolumes(volumes), [...docker, ...podman])
    assert.deepEqual(
      rows.map((row) => [row.name, row.usedBy, row.isAmpul]),
      [
        ['ampul-cache', ['ampul-api', 'ampul-web'], true],
        ['scratch', [], false],
      ],
    )
    assert.deepEqual(
      unusedVolumes(rows).map((row) => row.name),
      ['scratch'],
    )
  })

  it('reads disk usage', () => {
    const rows = dockerDiskUsageRows(
      parseDockerDiskUsage('Images\t2\t2.1GB\t400MB (19%)\nLocal Volumes\t1\t30MB\t0B (0%)\n'),
    )
    assert.deepEqual(rows[1], {
      kind: 'local volumes',
      count: '1 in use',
      size: '30MB',
      reclaimable: '0B (0%)',
    })
  })

  it('ignores output it cannot read', () => {
    assert.deepEqual(parseDockerContainers('Error: no such container'), [])
    assert.deepEqual(parseDockerImages(''), [])
  })

  it('prunes every unused volume with either', () => {
    assert.deepEqual(dockerCommands('docker').pruneVolumes(), [
      'volume',
      'prune',
      '--all',
      '--force',
    ])
    assert.deepEqual(dockerCommands('podman').pruneVolumes(), ['volume', 'prune', '--force'])
    assert.equal(dockerCommands('podman').reclaimDisk, undefined)
  })
})
