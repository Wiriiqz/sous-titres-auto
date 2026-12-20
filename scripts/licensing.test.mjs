import test from 'node:test'
import assert from 'node:assert/strict'
import { licenseStatus, verifyProductKey } from '../apps/desktop/src/lib/licensing.ts'

test('licence désactivée et vérification locale de la signature', async () => {
  assert.equal(await licenseStatus(''), 'Désactivée')
  const keys = await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify'])
  const encode = bytes => Buffer.from(bytes).toString('base64url')
  const pub = encode(await crypto.subtle.exportKey('spki',keys.publicKey))
  const message = 'ST1.' + encode(JSON.stringify({product:'com.soustitres.app', id:'test'}))
  const signature = await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},keys.privateKey,Buffer.from(message))
  const key = message + '.' + encode(signature)
  assert(await verifyProductKey(key, pub))
  assert.equal(await verifyProductKey(key.replace('ST1.', 'ST1.X'), pub), false)
  assert.equal(await verifyProductKey('invalide', pub), false)
})
