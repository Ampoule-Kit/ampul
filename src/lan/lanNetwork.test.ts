import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { Problem } from '../problems/Problem.ts'
import { lanNetworkCreateArguments, machineNetworkFrom } from './lanNetwork.ts'

const route = '[{"dst":"default","gateway":"192.168.127.1","dev":"enp0s1","protocol":"dhcp"}]'
const address =
  '[{"ifname":"enp0s1","addr_info":[{"family":"inet","local":"192.168.127.2","prefixlen":24}]}]'

describe('machineNetworkFrom', () => {
  it('reads the interface, gateway and subnet of the Podman machine', () => {
    assert.deepEqual(machineNetworkFrom(route, address), {
      interfaceName: 'enp0s1',
      gateway: '192.168.127.1',
      subnetPrefix: '192.168.127',
    })
  })

  it('refuses networks it cannot place containers in', () => {
    assert.throws(() => machineNetworkFrom('[]', address), Problem)
    assert.throws(() => machineNetworkFrom(route, address.replace('24', '16')), Problem)
  })
})

describe('lanNetworkCreateArguments', () => {
  it('creates a macvlan network that prefers its own default route', () => {
    const args = lanNetworkCreateArguments(machineNetworkFrom(route, address))
    assert.deepEqual(args, [
      'network',
      'create',
      '--driver',
      'macvlan',
      '--opt',
      'parent=enp0s1',
      '--opt',
      'metric=50',
      '--subnet',
      '192.168.127.0/24',
      '--gateway',
      '192.168.127.1',
      '--ip-range',
      '192.168.127.100-192.168.127.199',
      '--label',
      'ampul.network=lan',
      'ampul-lan',
    ])
  })
})
