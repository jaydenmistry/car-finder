// Imported only by the isolated test server. No external identity or vehicle requests.
import assert from 'node:assert/strict'
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { digest } from '../github.mjs'

const users={
  owner:{login:'ExampleOwner',id:101},
  member:{login:'Guest',id:202},
  unknown:{login:'Other',id:303}
}
// What the VIN decoder knows. The last twelve characters are made up.
const sedan={BodyClass:'Sedan/Saloon'}
const decodes={
  '19UUB5F5XMA016123':{...sedan,Make:'ACURA',Model:'TLX',ModelYear:'2021',Trim:'TLX TECH A',DisplacementL:'2.0',EngineCylinders:'4',Turbo:'Yes'},
  '1N4AA6AP4HC400000':{...sedan,Make:'NISSAN',Model:'Maxima',ModelYear:'2017',Trim:'SL',DisplacementL:'3.5',EngineCylinders:'6',TransmissionStyle:'Continuously Variable Transmission (CVT)'},
  '1N4AL3AP5GC400000':{...sedan,Make:'NISSAN',Model:'Altima',ModelYear:'2016',Trim:'S',DisplacementL:'2.5',EngineCylinders:'4'},
  'JTHBE1BL3EA000002':{...sedan,Make:'LEXUS',Model:'GS',ModelYear:'2014',Trim:'350',DisplacementL:'3.5',EngineCylinders:'6',DriveType:'RWD/Rear-Wheel Drive'}
}
globalThis.fetch=async (input,options)=>{
  const url=String(input)
  if(url==='https://github.com/login/oauth/access_token'){
    const body=options.body
    assert.equal(body.get('client_secret'),'fixture-secret')
    assert.equal(body.get('redirect_uri'),process.env.CAR_FINDER_ORIGIN+'/auth/github/callback')
    const [role,challenge]=body.get('code').split('.')
    assert.equal(digest(body.get('code_verifier')),challenge)
    return Response.json({access_token:'mock-'+role})
  }
  if(url==='https://api.github.com/user'){
    const role=options.headers.Authorization.split('Bearer mock-')[1]
    return Response.json(users[role])
  }
  if(url==='https://discord.com/api/webhooks/123/fixture-token'){
    appendFileSync(join(process.env.CAR_FINDER_DATA_DIR,'discord.log'),options.body+'\n')
    return new Response(null,{status:204})
  }
  if(url.startsWith('https://vpic.nhtsa.dot.gov/')){
    return Response.json({Results:options.body.get('data').split(';').filter(VIN=>decodes[VIN]).map(VIN=>({VIN,...decodes[VIN]}))})
  }
  if(url.startsWith('https://web.push.apple.com/')){
    appendFileSync(join(process.env.CAR_FINDER_DATA_DIR,'push.log'),JSON.stringify({url,body:Buffer.from(options.body).toString('base64url')})+'\n')
    return new Response(null,{status:url.endsWith('/broken')?403:201})
  }
  if(url.toLowerCase()==='https://api.github.com/users/guest')
    return Response.json({type:'User',...users.member})
  throw Error('Unexpected request')
}
