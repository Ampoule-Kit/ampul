import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { type LanSupport, sharedNetworkConflict, sharesHostNetwork } from './lanSupport.ts'

const linux: LanSupport = { available: true, mode: 'shared-network' }
const macOS: LanSupport = { available: true, mode: 'gvproxy' }
const withEngine = { modules: ['container-engine'], moduleVersions: {} }
const withNode = { modules: ['node'], moduleVersions: { node: ['26'] } }

describe('LAN access on a network shared with this machine', () => {
  it('refuses privileged tools, which would change this machine’s network', () => {
    assert.match(sharedNetworkConflict(linux, withEngine) ?? '', /Container engine/)
    assert.equal(sharedNetworkConflict(linux, withNode), undefined)
    assert.equal(sharedNetworkConflict(macOS, withEngine), undefined)
  })

  it('shares the network only on Linux, with LAN access on and no conflict', () => {
    assert.equal(sharesHostNetwork(linux, { ...withNode, lan: { enabled: true } }), true)
    assert.equal(sharesHostNetwork(linux, { ...withNode, lan: { enabled: false } }), false)
    assert.equal(sharesHostNetwork(linux, { ...withEngine, lan: { enabled: true } }), false)
    assert.equal(sharesHostNetwork(macOS, { ...withNode, lan: { enabled: true } }), false)
  })
})
