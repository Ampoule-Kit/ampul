import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { includeLine, sshHostsConfig, withAmpulInclude } from './hostSshConfig.ts'

describe('sshHostsConfig', () => {
  it('reaches each project through the container engine, as the container user', () => {
    const config = sshHostsConfig(['api', 'web'], '/opt/homebrew/bin/container', 'dev')
    assert.match(config, /^Host ampul-api\n {2}User dev\n/m)
    assert.match(
      config,
      / {2}ProxyCommand \/opt\/homebrew\/bin\/container exec --interactive --user root ampul-web \/opt\/ampul\/ssh-session\.sh\n/,
    )
    assert.match(config, / {2}UserKnownHostsFile \/dev\/null\n/)
  })

  it('quotes an engine path with spaces, and escapes % for ssh', () => {
    const config = sshHostsConfig(['api'], 'C:\\Program Files\\100% podman.exe', 'dev')
    assert.match(config, /ProxyCommand "C:\\Program Files\\100%% podman\.exe" exec/)
  })

  it('keeps only the comment when no project has SSH access', () => {
    assert.doesNotMatch(sshHostsConfig([], '/usr/bin/podman', 'dev'), /Host /)
  })
})

describe('withAmpulInclude', () => {
  const file = '/home/me/.config/ampul/ssh_config'

  it('puts the Include above the first Host', () => {
    const updated = withAmpulInclude('Host github.com\n  User git\n', file)
    assert.ok(updated.indexOf(includeLine(file)) < updated.indexOf('Host github.com'))
    assert.match(updated, /\n\nHost github\.com\n {2}User git\n$/)
  })

  it('adds it only once', () => {
    const once = withAmpulInclude('Host github.com\n', file)
    assert.equal(withAmpulInclude(once, file), once)
  })

  it('starts a config that does not exist yet', () => {
    assert.equal(withAmpulInclude('', file).trimEnd().split('\n').at(-1), includeLine(file))
  })

  it('quotes a path with spaces', () => {
    assert.equal(includeLine('/home/my name/ssh_config'), 'Include "/home/my name/ssh_config"')
  })
})
