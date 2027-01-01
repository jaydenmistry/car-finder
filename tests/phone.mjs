import assert from 'node:assert/strict'
import { createDecipheriv, createECDH, hkdfSync, randomBytes } from 'node:crypto'

// A phone: it keeps the private key and can open what the server sends.
export function phone(name,host='web.push.apple.com'){
  const keys=createECDH('prime256v1'),auth=randomBytes(16)
  keys.generateKeys()
  return {
    input:{endpoint:'https://'+host+'/'+name,keys:{p256dh:keys.getPublicKey('base64url'),auth:auth.toString('base64url')}},
    open(body){
      const salt=body.subarray(0,16),from=body.subarray(21,86),sealed=body.subarray(86)
      const derive=(secret,salt,info,length)=>Buffer.from(hkdfSync('sha256',secret,salt,info,length))
      const shared=derive(keys.computeSecret(from),auth,Buffer.concat([Buffer.from('WebPush: info\0'),keys.getPublicKey(),from]),32)
      const cipher=createDecipheriv('aes-128-gcm',derive(shared,salt,'Content-Encoding: aes128gcm\0',16),derive(shared,salt,'Content-Encoding: nonce\0',12))
      cipher.setAuthTag(sealed.subarray(-16))
      const text=Buffer.concat([cipher.update(sealed.subarray(0,-16)),cipher.final()])
      assert.equal(text.at(-1),2)
      return JSON.parse(text.subarray(0,-1))
    }
  }
}
