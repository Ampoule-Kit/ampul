import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { CapturedOutput } from '../../system/processes.ts'
import { DockerEngine } from './DockerEngine.ts'

type Answers = [command: string, stdout: string, exitCode?: number][]

// Answers each command that starts with one of the given texts, and records what was run.
class ScriptedDocker extends DockerEngine {
  readonly commands: string[] = []
  private readonly answers: Answers

  constructor(answers: Answers) {
    super({ name: 'docker', executable: 'docker', reason: '' })
    this.answers = answers
  }

  override capture(args: string[]): Promise<CapturedOutput> {
    const command = args.join(' ')
    this.commands.push(command)
    const answer = this.answers.find(([start]) => command.startsWith(start))
    return Promise.resolve({ exitCode: answer?.[2] ?? 0, stdout: answer?.[1] ?? '', stderr: '' })
  }
}

const labelledImages: Answers = [
  ['images --quiet --no-trunc --filter label=ampul.image', 'sha256:aaa\nsha256:bbb\nsha256:ccc\n'],
  ['images --quiet --no-trunc --filter label=ampul.project', 'sha256:old\nsha256:aaa\n'],
]
const labels = ['ampul.image', 'ampul.project']

describe('unusedImages', () => {
  it('leaves out the images of containers and the ones to keep', async () => {
    const engine = new ScriptedDocker([
      ...labelledImages,
      ['ps --all', 'c1\n'],
      // Podman writes the ID without sha256: in front.
      ['container inspect', 'aaa\n'],
      ['image inspect --format {{.Id}} ampul-tools:1', 'sha256:bbb\n'],
      ['image inspect --format {{range', 'ampul-tools:2\nampul-tools:3\n\nsha256:old\n'],
    ])
    assert.deepEqual(await engine.unusedImages(labels, ['ampul-tools:1']), [
      'ampul-tools:2',
      'ampul-tools:3',
      'sha256:old',
    ])
    assert.match(engine.commands.at(-1) ?? '', / ccc old$/)
  })

  it('finds nothing when the engine does not say which images are in use', async () => {
    const noList = new ScriptedDocker([...labelledImages, ['ps --all', '', 1]])
    assert.deepEqual(await noList.unusedImages(labels, []), [])
    const goneMeanwhile = new ScriptedDocker([
      ...labelledImages,
      ['ps --all', 'c1\nc2\n'],
      ['container inspect', 'aaa\n', 1],
    ])
    assert.deepEqual(await goneMeanwhile.unusedImages(labels, []), [])
  })

  it('only forces the removal of an image when asked to', async () => {
    const engine = new ScriptedDocker([])
    await engine.removeImages(['ccc'], { evenWhenUsed: false })
    await engine.removeImages(['ccc'], { evenWhenUsed: true })
    await engine.removeImages([], { evenWhenUsed: true })
    assert.deepEqual(engine.commands, ['rmi ccc', 'rmi --force ccc'])
  })
})

describe('image builds with Docker', () => {
  const context = {
    output: () => {},
    outputLine: () => {},
    detail: () => {},
    progress: () => {},
    warn: () => {},
  }

  it('compresses with zstd only for the image store that compresses', async () => {
    const containerd = new ScriptedDocker([
      ['info', '[["driver-type","io.containerd.snapshotter.v1"]]'],
    ])
    await containerd.prepareImageBuild(context)
    assert.ok(
      containerd
        .imageBuildCommand(['build', '.'])
        .arguments.includes('type=image,compression=zstd'),
    )
    const overlay = new ScriptedDocker([['info', '[["Backing Filesystem","extfs"]]']])
    await overlay.prepareImageBuild(context)
    assert.ok(!overlay.imageBuildCommand(['build', '.']).arguments.includes('--output'))
  })

  it('prunes only the build steps of ampul images', async () => {
    const engine = new ScriptedDocker([])
    await engine.removeOldBuildCache()
    const command = engine.commands.at(-1) ?? ''
    assert.match(command, /^builder prune --force --filter type=regular --filter description~=/)
    assert.match(command, /until=24h$/)
    const containerd = new ScriptedDocker([
      ['info', 'io.containerd.snapshotter.v1'],
      ['buildx du', 'ID: abc\nType: regular\nDescription: [ampul 2/2] WORKDIR /home/dev\n'],
    ])
    await containerd.removeOldBuildCache()
    assert.equal(
      containerd.commands.at(-1),
      'builder prune --force --all --filter type=regular --filter id~="^(abc)$"',
    )
  })
})
