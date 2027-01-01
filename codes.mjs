import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { encode } from 'uqr'

// Six digits that change every 30 seconds (RFC 6238), as shown by any authenticator app.
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export const newSecret=()=>Array.from(randomBytes(32),byte=>alphabet[byte%32]).join('')
export const stepAt=now=>Math.floor(now/30000)

export function codeAt(secret,step){
  const bits=Array.from(secret,letter=>alphabet.indexOf(letter).toString(2).padStart(5,'0')).join('')
  const counter=Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const hash=createHmac('sha1',Buffer.from(bits.match(/.{8}/g).map(byte=>parseInt(byte,2)))).update(counter).digest()
  const number=hash.readUInt32BE(hash.at(-1)&15)&0x7fffffff
  return String(number%1e6).padStart(6,'0')
}

// People type the space their app shows in the middle.
export function digits(input){
  const code=String(input??'').replace(/\s/g,'')
  return /^\d{6}$/.test(code)?code:undefined
}

// Clocks drift, so the codes just before and after also count. A code at or before the last used step does not.
export const matchStep=(secret,code,used=0,now=Date.now())=>[0,-1,1].map(drift=>stepAt(now)+drift)
  .find(step=>step>used&&timingSafeEqual(Buffer.from(codeAt(secret,step)),Buffer.from(code)))

export const setupLink=(secret,name)=>
  'otpauth://totp/Car%20Finder:'+encodeURIComponent(name)+'?secret='+secret+'&issuer=Car%20Finder'

// All dark squares in one SVG path, with the blank margin that scanners need.
export function qr(text){
  const {data,size}=encode(text,{ecc:'M',border:4})
  const path=data.flatMap((row,y)=>row.map((dark,x)=>dark?'M'+x+' '+y+'h1v1h-1z':'')).join('')
  return {size,path}
}
