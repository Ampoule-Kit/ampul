import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { AppleContainerEngine } from './apple/AppleContainerEngine.ts'
import { DockerCompatibleEngine } from './dockerCompatible/DockerCompatibleEngine.ts'
import { engineFor } from './engineFactory.ts'

const buildArguments = ['build', '--file', 'api.Containerfile', '--tag', 'ampul-api', '.']

describe('engineFor', () => {
  it('runs Podman and Docker through the same engine, and Apple container through its own', () => {
    const podman = engineFor({ name: 'podman', executable: '/bin/podman', reason: '' })
    const apple = engineFor({ name: 'apple', executable: '/bin/container', reason: '' })
    assert.ok(podman instanceof DockerCompatibleEngine)
    assert.ok(apple instanceof AppleContainerEngine)
    assert.equal(apple.commandName, 'container')
    assert.equal(apple.displayName, 'Apple container')
    assert.equal(apple.managesLanNetwork, false)
    assert.equal(apple.sizesEachContainer, true)
  })

  it('builds with Podman and Docker exactly as before', () => {
    const podman = engineFor({ name: 'podman', executable: 'podman', reason: '' })
    const docker = engineFor({ name: 'docker', executable: 'docker', reason: '' })
    assert.deepEqual(podman.imageBuildCommand(buildArguments), {
      arguments: buildArguments,
      environment: undefined,
    })
    assert.deepEqual(docker.imageBuildCommand(buildArguments), {
      arguments: ['build', '--progress=plain', ...buildArguments.slice(1)],
      environment: { DOCKER_BUILDKIT: '1' },
    })
  })

  it('builds with Apple container in plain output, at one builder size', () => {
    const apple = engineFor({ name: 'apple', executable: 'container', reason: '' })
    const { arguments: args } = apple.imageBuildCommand(buildArguments)
    assert.deepEqual(args.slice(0, 3), ['build', '--progress', 'plain'])
    assert.ok(args.includes('--cpus') && args.includes('--memory'))
    assert.deepEqual(args.slice(-5), buildArguments.slice(1))
  })

  it('shares one package cache with Podman and Docker, and keeps one per project with Apple', () => {
    const podman = engineFor({ name: 'podman', executable: 'podman', reason: '' })
    const apple = engineFor({ name: 'apple', executable: 'container', reason: '' })
    assert.deepEqual(podman.cacheVolume('api'), { name: 'ampul-cache', label: 'ampul.cache=true' })
    assert.deepEqual(apple.cacheVolume('api'), {
      name: 'ampul-api-cache',
      label: 'ampul.project=api',
    })
  })
})
