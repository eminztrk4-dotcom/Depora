import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reserve } from './reserve.ts'

test('ST-01: iki sıralı talep toplam 10 panel ayırır', () => {
  const first = reserve(10, 0, 8)
  const second = reserve(10, first.allocated, 8)
  assert.deepEqual(first, { allocated: 8, shortage: 0 })
  assert.deepEqual(second, { allocated: 2, shortage: 6 })
  assert.equal(first.allocated + second.allocated, 10)
})
test('serbest panel kalmadığında talebin tamamı açıktır', () => {
  assert.deepEqual(reserve(10, 10, 8), { allocated: 0, shortage: 8 })
})
test('geçersiz adet ve tutarsız stok reddedilir', () => {
  for (const args of [[10,11,8],[-1,0,1],[1,-1,2],[1,0,0],[1,0,1.5],[NaN,0,1]] as const)
    assert.throws(() => reserve(args[0], args[1], args[2]), RangeError)
})
