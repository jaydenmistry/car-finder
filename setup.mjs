import { appOrigin, openAccounts, setupMinutes } from './accounts.mjs'
import { prepareData } from './paths.mjs'

await prepareData()
const origin=appOrigin(process.env.CAR_FINDER_ORIGIN,process.env.CAR_FINDER_PORT||8426)
const accounts=openAccounts(process.env.CAR_FINDER_OWNER_ID?.trim())
try{
  const link=accounts.makeLink(origin,process.argv.includes('--recover'))
  console.log('Private owner setup link. Open within '+setupMinutes+' minutes. Do not share.\n'+link)
}catch(error){
  console.error(error.message)
  process.exitCode=1
}finally{accounts.close()}
