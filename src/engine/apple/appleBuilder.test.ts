import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  cpusFit,
  hostCapacity,
  memoryFit,
  projectResources,
  recommendedResources,
} from '../../projects/projectResources.ts'
import { builderStartArguments, recommendedBuilderResources } from './appleBuilder.ts'

const engineModule = { container: { privileged: true, volumes: [], memoryGigabytes: 8 } }
const plainModule = { container: { privileged: false, volumes: [] } }
const m1Pro = { cpus: 10, memoryGigabytes: 16 }

describe('builder size', () => {
  it('leaves this Mac two CPUs and half its memory, within limits', () => {
    assert.deepEqual(recommendedBuilderResources(m1Pro), { cpus: 8, memoryGigabytes: 6 })
    assert.deepEqual(recommendedBuilderResources({ cpus: 8, memoryGigabytes: 8 }), {
      cpus: 6,
      memoryGigabytes: 4,
    })
    assert.deepEqual(recommendedBuilderResources({ cpus: 24, memoryGigabytes: 128 }), {
      cpus: 8,
      memoryGigabytes: 8,
    })
  })

  it('starts the builder with the size given', () => {
    assert.deepEqual(builderStartArguments({ cpus: 8, memoryGigabytes: 6 }), [
      'builder',
      'start',
      '--cpus',
      '8',
      '--memory',
      '6G',
    ])
  })
})

describe('project resources', () => {
  it('recommends 4 CPUs and 4 GB, or more memory where a tool asks for it', () => {
    assert.deepEqual(recommendedResources([plainModule], m1Pro), { cpus: 4, memoryGigabytes: 4 })
    assert.deepEqual(recommendedResources([plainModule, engineModule], m1Pro), {
      cpus: 4,
      memoryGigabytes: 8,
    })
  })

  it('keeps within what this machine has', () => {
    const small = { cpus: 2, memoryGigabytes: 8 }
    assert.deepEqual(recommendedResources([engineModule], small), { cpus: 2, memoryGigabytes: 4 })
    assert.deepEqual(
      projectResources({ resources: { cpus: 16, memoryGigabytes: 64 } }, [], m1Pro),
      { cpus: 10, memoryGigabytes: 16 },
    )
  })

  it('warns about choices that leave macOS too little, and refuses ones the Mac lacks', () => {
    assert.deepEqual(
      [6, 8, 10, 12].map((cpus) => cpusFit(cpus, m1Pro)),
      ['fits', 'tight', 'tight', 'tooLarge'],
    )
    assert.deepEqual(
      [12, 14, 16, 18].map((memory) => memoryFit(memory, m1Pro)),
      ['fits', 'tight', 'tight', 'tooLarge'],
    )
  })

  it('uses the project’s own choice over the recommendation', () => {
    assert.deepEqual(
      projectResources({ resources: { cpus: 2, memoryGigabytes: 2 } }, [engineModule], m1Pro),
      { cpus: 2, memoryGigabytes: 2 },
    )
    assert.ok(hostCapacity().cpus >= 1)
  })
})
