import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { formatPortKeyList, parsePortKey } from './portKeys.ts'

describe('port keys', () => {
  it('reads port/protocol text', () => {
    assert.deepEqual(parsePortKey('9100/tcp'), { port: 9100, protocol: 'tcp' })
    assert.deepEqual(parsePortKey('5683/udp'), { port: 5683, protocol: 'udp' })
    assert.equal(parsePortKey('70000/udp'), undefined)
    assert.equal(parsePortKey('9100'), undefined)
  })

  it('lists ports with consecutive ones joined into ranges', () => {
    assert.equal(
      formatPortKeyList(['5683/udp', '9100/tcp', '40001/udp', '40000/udp', '40002/udp']),
      '9100/tcp, 5683/udp, 40000-40002/udp',
    )
  })
})
