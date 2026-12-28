import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ContainerRunContext } from '../engine/ContainerEngine.ts'
import { moduleForTests } from '../modules/moduleForTests.ts'
import type { ProjectSettings } from '../projects/ProjectSettings.ts'
import { appleRunArguments, forwardedSshAgentSocket } from './appleRunArguments.ts'

const project: ProjectSettings = {
  name: 'api',
  codeSource: { kind: 'repositories', repositories: [] },
  modules: [],
  moduleVersions: {},
  lan: { enabled: false, closedPorts: [] },
  ssh: false,
}

const context: ContainerRunContext = {
  image: 'ampul-tools:0123456789abcdef',
  isRootlessPodman: false,
  hostMounts: [
    { hostPath: '/Users/me/.ssh', containerPath: '/home/dev/.host/ssh', readOnly: true },
  ],
  modules: [],
  tunnelToken: 'abc',
  timeZone: 'Africa/Johannesburg',
  sharesHostNetwork: false,
  resources: { cpus: 4, memoryGigabytes: 8 },
  cacheVolume: 'ampul-api-cache',
  hostSshAgent: true,
}

function valuesOf(args: string[], flag: string): string[] {
  return args.filter((_, index) => args[index - 1] === flag)
}

const engineModule = moduleForTests('engine', {
  container: {
    privileged: true,
    volumes: [{ name: 'engine', path: '/var/lib/containers', contents: 'Images' }],
  },
})

describe('appleRunArguments', () => {
  it('sizes the container and uses only flags Apple’s container has', () => {
    const args = appleRunArguments(project, context)
    assert.deepEqual(args.slice(0, 3), ['run', '--detach', '--init'])
    assert.deepEqual(valuesOf(args, '--cpus'), ['4'])
    assert.deepEqual(valuesOf(args, '--memory'), ['8G'])
    for (const missing of ['--hostname', '--security-opt', '--privileged', '--userns=keep-id']) {
      assert.ok(!args.includes(missing), `${missing} is not a flag of container run`)
    }
    assert.equal(args.at(-1), 'ampul-tools:0123456789abcdef')
  })

  it('does not publish the tunnel port, which ampul reaches at the container’s address', () => {
    const args = appleRunArguments(project, context)
    assert.ok(!args.includes('--publish'))
    assert.ok(args.includes('AMPUL_TUNNEL_PORT=61000'))
    assert.ok(args.includes('AMPUL_TUNNEL_TOKEN=abc'))
  })

  it('mounts the project’s own cache, the host files and the time zone', () => {
    const [cache, ssh, ...others] = valuesOf(appleRunArguments(project, context), '--volume')
    assert.match(cache ?? '', /^ampul-api-cache:\/home\/[\w-]+\/\.cache$/)
    assert.equal(ssh, '/Users/me/.ssh:/home/dev/.host/ssh:ro')
    assert.deepEqual(others, [])
    assert.ok(appleRunArguments(project, context).includes('TZ=Africa/Johannesburg'))
  })

  it('forwards this machine’s SSH agent when there is one', () => {
    const withAgent = appleRunArguments(project, context)
    assert.ok(withAgent.includes('--ssh'))
    assert.ok(withAgent.includes(`SSH_AUTH_SOCK=${forwardedSshAgentSocket}`))
    const withoutAgent = appleRunArguments(project, { ...context, hostSshAgent: false })
    assert.ok(!withoutAgent.includes('--ssh'))
    assert.ok(!withoutAgent.some((value) => value.startsWith('SSH_AUTH_SOCK=')))
  })

  it('gives a privileged module every capability instead of --privileged', () => {
    assert.ok(!appleRunArguments(project, context).includes('--cap-add'))
    const args = appleRunArguments(project, { ...context, modules: [engineModule] })
    assert.deepEqual(valuesOf(args, '--cap-add'), ['ALL'])
    assert.deepEqual(valuesOf(args, '--masked-path'), ['NONE'])
    assert.deepEqual(valuesOf(args, '--read-only-path'), ['NONE'])
    assert.ok(args.includes('ampul-api-engine:/var/lib/containers'))
  })
})
