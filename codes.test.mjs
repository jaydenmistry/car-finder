import { test } from 'node:test'
import assert from 'node:assert/strict'
import { codeAt, digits, matchStep, newSecret, qr, setupLink, stepAt } from './codes.mjs'

// "12345678901234567890" in base32, the key behind the published examples.
const secret='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

test('codes match the published RFC 6238 examples',()=>{
  for(const [seconds,code] of [[59,'287082'],[1111111109,'081804'],[1111111111,'050471'],
    [1234567890,'005924'],[2000000000,'279037'],[20000000000,'353130']])
    assert.equal(codeAt(secret,stepAt(seconds*1000)),code)
})

test('a code allows for clock drift and works once',()=>{
  const now=1111111111000,step=stepAt(now)
  assert.equal(matchStep(secret,codeAt(secret,step),0,now),step)
  assert.equal(matchStep(secret,codeAt(secret,step-1),0,now),step-1)
  assert.equal(matchStep(secret,codeAt(secret,step+1),0,now),step+1)
  for(const far of [step-2,step+2])assert.equal(matchStep(secret,codeAt(secret,far),0,now),undefined)
  assert.equal(matchStep(secret,codeAt(secret,step),step,now),undefined)
  assert.equal(matchStep(secret,codeAt(secret,step-1),step,now),undefined)
  assert.equal(matchStep(secret,codeAt(secret,step+1),step,now),step+1)
})

test('typed codes may contain spaces and nothing else',()=>{
  assert.equal(digits(' 005 924 '),'005924')
  for(const input of ['12345','1234567','12a456','١٢٣٤٥٦','',null,undefined,{},['123456','7']])assert.equal(digits(input),undefined)
})

test('each setup gets its own key and a link that authenticator apps can read',()=>{
  const keys=new Set(Array.from({length:50},newSecret))
  assert.equal(keys.size,50)
  for(const key of keys)assert.match(key,/^[A-Z2-7]{32}$/)
  const link=new URL(setupLink(secret,'@Guest & co'))
  assert.equal(link.protocol,'otpauth:')
  assert.equal(link.host,'totp')
  assert.equal(decodeURIComponent(link.pathname),'/Car Finder:@Guest & co')
  assert.deepEqual([...link.searchParams],[['secret',secret],['issuer','Car Finder']])
  // Some apps show a plus sign literally.
  assert.ok(!link.href.includes('+'))
  const {size,path}=qr(link.href)
  assert.ok(size>=29&&/^(?:M\d+ \d+h1v1h-1z)+$/.test(path))
  for(const [,x,y] of path.matchAll(/M(\d+) (\d+)/g))assert.ok(Math.min(x,y)>=4&&Math.max(x,y)<size-4)
})
