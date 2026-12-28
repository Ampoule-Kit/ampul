import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  describeBuildInstruction,
  isOutOfMemoryMessage,
  parseBuildStep,
} from './imageBuildOutput.ts'

describe('image build output', () => {
  it('reads the step counter of Podman, Docker and Apple container', () => {
    assert.deepEqual(parseBuildStep('[2/2] STEP 7/46: RUN /opt/ampul/install-module.sh runtime'), {
      number: 7,
      total: 46,
      instruction: 'RUN /opt/ampul/install-module.sh runtime',
    })
    assert.deepEqual(
      parseBuildStep('#9 [ampul  4/40] COPY modules/runtime/ /opt/ampul/modules/runtime/'),
      {
        number: 4,
        total: 40,
        instruction: 'COPY modules/runtime/ /opt/ampul/modules/runtime/',
      },
    )
    assert.deepEqual(
      parseBuildStep('#12 [linux/arm64 ampul 5/8] RUN /opt/ampul/install-module.sh node 26'),
      { number: 5, total: 8, instruction: 'RUN /opt/ampul/install-module.sh node 26' },
    )
    assert.equal(parseBuildStep('#2 [internal] load build definition from Dockerfile'), undefined)
    assert.equal(parseBuildStep('Get:15 http://ports.ubuntu.com resolute InRelease'), undefined)
  })

  it('leaves out the steps of the downloads stage, which runs beside the installs', () => {
    assert.equal(
      parseBuildStep('#9 [downloads 2/2] RUN /opt/ampul/prefetch-downloads.sh runtime'),
      undefined,
    )
    assert.equal(
      parseBuildStep('#9 [linux/arm64 downloads 1/2] COPY modules/ /opt/ampul/modules/'),
      undefined,
    )
  })

  it('names the module a step installs', () => {
    const modules = [
      {
        id: 'runtime',
        label: 'Runtime',
        hasVersionChoice: false,
        versionId: 'default',
        versionLabel: '1.0',
      },
      { id: 'sdk', label: 'SDK', hasVersionChoice: true, versionId: '8', versionLabel: '8 LTS' },
      { id: 'sdk', label: 'SDK', hasVersionChoice: true, versionId: '10', versionLabel: '10 LTS' },
    ]
    assert.equal(
      describeBuildInstruction(
        'RUN --mount=type=cache /opt/ampul/install-module.sh runtime',
        modules,
      ),
      'Installing Runtime',
    )
    assert.equal(
      describeBuildInstruction(
        'RUN --mount=type=cache /opt/ampul/install-module.sh sdk 10',
        modules,
      ),
      'Installing SDK 10 LTS',
    )
    assert.equal(
      describeBuildInstruction('FROM ubuntu AS base', modules),
      'Preparing the Ubuntu base image',
    )
    assert.equal(
      describeBuildInstruction('RUN /opt/ampul/apt-install.sh openssh-server', modules),
      'Installing the SSH server',
    )
  })

  it('notices when the build ran out of memory', () => {
    assert.ok(isOutOfMemoryMessage('process "/bin/sh" did not complete: exit code: 137'))
    assert.ok(!isOutOfMemoryMessage('exit code: 1'))
  })
})
