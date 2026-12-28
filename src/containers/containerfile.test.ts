import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { catalogForTests, moduleForTests, versionForTests } from '../modules/moduleForTests.ts'
import type { ModuleDownload } from '../modules/moduleSchema.ts'
import { moduleInstalls, selectionOf } from '../modules/moduleSelection.ts'
import {
  containerfileFor,
  containerfileOnSharedImage,
  sharedContainerfileFor,
} from './containerfile.ts'
import { containerHome } from './naming.ts'

describe('containerfileFor', () => {
  const catalog = catalogForTests([
    moduleForTests('runtime', { path: ['/opt/runtime/bin'] }),
    moduleForTests('editor', { requires: ['runtime'] }),
    moduleForTests('language', {
      environment: { LANGUAGE_HOME: '/opt/language', LANGUAGE_CACHE: '{home}/.cache/language' },
      path: ['/opt/language/bin'],
    }),
    moduleForTests('unused'),
  ])
  const containerfile = containerfileFor(
    moduleInstalls(selectionOf(['editor', 'language']), catalog),
    catalog,
  )

  it('installs each module in its own cached step, requirements first', () => {
    const runtimeStep = containerfile.indexOf('install-module.sh runtime')
    const editorStep = containerfile.indexOf('install-module.sh editor')
    assert.ok(runtimeStep > 0 && editorStep > runtimeStep)
    assert.match(containerfile, /COPY modules\/language\/ \/opt\/ampul\/modules\/language\//)
  })

  it('leaves out the modules that were not selected', () => {
    assert.doesNotMatch(containerfile, /install-module\.sh unused\b/)
  })

  it('merges the environment of the selected modules, with the home folder filled in', () => {
    assert.match(containerfile, /LANGUAGE_HOME="\/opt\/language"/)
    assert.match(containerfile, new RegExp(`LANGUAGE_CACHE="${containerHome()}/\\.cache/language"`))
    assert.match(containerfile, /PATH="\/opt\/runtime\/bin:\/opt\/language\/bin:\$\{PATH\}"/)
  })

  it('records the installed modules in installation order, for their start scripts', () => {
    const line = containerfile.split('\n').find((each) => each.includes('installed-modules'))
    assert.equal(line, "RUN printf '%s\\n' runtime editor language >/opt/ampul/installed-modules")
  })
})

describe('containerfileFor with SSH access', () => {
  const catalog = catalogForTests([moduleForTests('runtime', { path: ['/opt/runtime/bin'] })])
  const modules = moduleInstalls(selectionOf(['runtime']), catalog)

  it('installs the SSH server after the tools, and before the user is created', () => {
    const containerfile = containerfileFor(modules, catalog, { ssh: true })
    const toolStep = containerfile.indexOf('install-module.sh runtime')
    const sshStep = containerfile.indexOf('apt-install.sh openssh-server')
    const userStep = containerfile.indexOf('RUN /opt/ampul/create-user.sh')
    assert.ok(toolStep > 0 && sshStep > toolStep && userStep > sshStep)
    assert.match(containerfile, /COPY container\/ssh-session\.sh \/opt\/ampul\//)
  })

  it('leaves the SSH server out unless the project asks for it', () => {
    assert.doesNotMatch(containerfileFor(modules, catalog), /openssh-server/)
    assert.doesNotMatch(containerfileFor(modules, catalog, { ssh: false }), /openssh-server/)
  })
})

describe('containerfileFor with module versions', () => {
  const catalog = catalogForTests([
    moduleForTests('sdk', {
      hasVersionChoice: true,
      multipleVersions: true,
      versions: [versionForTests('10'), versionForTests('8')],
    }),
  ])
  const containerfile = containerfileFor(
    moduleInstalls(selectionOf(['sdk'], { sdk: ['10', '8'] }), catalog),
    catalog,
  )

  it('copies a module once and installs each of its versions in its own step', () => {
    assert.equal(containerfile.match(/COPY modules\/sdk\//g)?.length, 1)
    assert.match(containerfile, /install-module\.sh sdk 10\n/)
    assert.match(containerfile, /install-module\.sh sdk 8\n/)
    assert.match(containerfile, /printf '%s\\n' sdk >/)
  })
})

describe('containerfileFor with downloads', () => {
  const download: ModuleDownload = {
    url: 'https://example.com/{version}-{arch}.tar.gz',
    architectures: { arm64: 'arm64', amd64: 'x64' },
    installTo: '/opt/tool',
  }
  const catalog = catalogForTests([
    moduleForTests('packaged', { packages: ['packaged'] }),
    moduleForTests('tool', { downloads: [download] }),
    moduleForTests('sdk', {
      hasVersionChoice: true,
      versions: [versionForTests('10', { downloads: [download] })],
    }),
  ])

  it('downloads the files of every tool in a stage no install step depends on', () => {
    const containerfile = containerfileFor(
      moduleInstalls(selectionOf(['packaged', 'tool', 'sdk']), catalog),
      catalog,
    )
    assert.match(containerfile, /FROM base AS downloads\nLABEL ampul\.build-stage=/)
    assert.match(containerfile, /prefetch-downloads\.sh tool sdk@10\n/)
    const lastInstall = containerfile.lastIndexOf('install-module.sh sdk 10')
    assert.ok(containerfile.indexOf('COPY --from=downloads') > lastInstall)
  })

  it('leaves the stage out when no tool downloads anything', () => {
    const containerfile = containerfileFor(
      moduleInstalls(selectionOf(['packaged']), catalog),
      catalog,
    )
    assert.doesNotMatch(containerfile, /AS downloads|--from=downloads/)
  })
})

describe('containerfiles with the default tools in an image of their own', () => {
  const catalog = catalogForTests([
    moduleForTests('common', { path: ['/opt/common/bin'] }),
    moduleForTests('own', { path: ['/opt/own/bin'] }),
  ])
  const all = moduleInstalls(selectionOf(['common', 'own']), catalog)
  const [common, own] = [all.slice(0, 1), all.slice(1)]

  it('puts only tools in the shared image, and nothing about a project or its user', () => {
    const containerfile = sharedContainerfileFor(common)
    assert.match(containerfile, /install-module\.sh common\n/)
    assert.doesNotMatch(containerfile, /USER_NAME|installed-modules|\bown\b/)
  })

  it('starts from the shared image, and still describes every tool', () => {
    const containerfile = containerfileOnSharedImage('ampul-tools:1', own, all)
    assert.match(containerfile, /^FROM ampul-tools:1 AS base\n/)
    assert.doesNotMatch(containerfile, /install-module\.sh common/)
    assert.match(containerfile, /install-module\.sh own\n/)
    assert.match(containerfile, /printf '%s\\n' common own >/)
    assert.match(containerfile, /PATH="\/opt\/common\/bin:\/opt\/own\/bin:/)
  })
})
