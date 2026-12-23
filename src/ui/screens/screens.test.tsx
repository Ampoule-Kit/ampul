import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { renderToString } from 'ink'
import type { ReactElement } from 'react'
import type { RuntimeControl } from '../../engine/RuntimeControl.ts'
import { OutputLines } from '../components/OutputLines.tsx'
import { CodeSourceStep } from '../projectForm/CodeSourceStep.tsx'
import { emptyDraft } from '../projectForm/ProjectDraft.ts'
import { ResourcesStep } from '../projectForm/ResourcesStep.tsx'
import { VersionsStep } from '../projectForm/VersionsStep.tsx'
import { HomeScreen } from './HomeScreen.tsx'
import { PortsScreen } from './ports/PortsScreen.tsx'

const columns = 100
const ignore = () => {}
const answers = {
  submit: ignore,
  back: ignore,
  jumpTo: ignore,
  finish: ignore,
  cancel: ignore,
}
const control: RuntimeControl = {
  name: 'Docker',
  explanation: '',
  stopsRuntime: false,
  stopSteps: [],
  startSteps: undefined,
  startHint: undefined,
  status: () => Promise.resolve('running'),
}

function textOf(element: ReactElement): string {
  return renderToString(element, { columns })
}

describe('the screens', () => {
  it('show the projects with the state of their containers', () => {
    const text = textOf(
      <HomeScreen
        projects={[
          {
            name: 'api',
            codeSource: { kind: 'pass-through' },
            modules: [],
            moduleVersions: {},
            lan: { enabled: false, closedPorts: [] },
            ssh: false,
          },
        ]}
        states={new Map([['api', 'running']])}
        runtimeDescription="Docker 29"
        engineName="Docker"
        control={control}
        finish={ignore}
      />,
    )
    assert.match(text, /❯ api +● running/)
    assert.match(text, /s stop/)
  })

  it('list the versions of the selected tools under the name of each', () => {
    const draft = { ...emptyDraft('api'), modules: ['node'] }
    const text = textOf(<VersionsStep draft={draft} {...answers} />)
    assert.match(text, /Which versions should they have\?/)
    assert.match(text, /Node\.js/)
    assert.match(text, /22 LTS|24 LTS|26/)
  })

  it('offer the memory this machine has', () => {
    const text = textOf(
      <ResourcesStep
        draft={{ ...emptyDraft('api'), modules: [] }}
        {...answers}
        host={{ cpus: 4, memoryGigabytes: 6 }}
      />,
    )
    assert.match(text, /How much memory should the container get\?/)
    assert.match(text, /too large/)
  })

  it('offer an isolated work folder', () => {
    const draft = { ...emptyDraft('api'), codeSourceKind: 'isolated' as const }
    const text = textOf(<CodeSourceStep draft={draft} {...answers} />)
    assert.match(text, /❯ Isolated/)
    assert.match(text, /~\/work starts empty/)
  })

  it('say why a project cannot be reached from the network', () => {
    const text = textOf(
      <PortsScreen
        projectName="no-such-project"
        isRunning={false}
        lanSupport={{ available: false, reason: 'LAN access needs Podman.', fixes: [] }}
        finish={ignore}
      />,
    )
    assert.match(text, /LAN access not available +LAN access needs Podman\./)
  })

  it('cut off each line of output at the edge of the terminal', () => {
    const text = textOf(<OutputLines lines={['short', 'x'.repeat(columns * 2)]} prefix="│ " />)
    const lines = text.split('\n')
    assert.equal(lines.length, 2)
    assert.equal(lines[0], '│ short')
    assert.equal(lines[1]?.length, columns)
  })
})
