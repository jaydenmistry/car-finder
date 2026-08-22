// Install postal-mime in the separate Email Worker project. Configure the environment as described in DOKPLOY.md.
import PostalMime from 'postal-mime'

export default {
  async email(message,env){
    const allowed=(env.ALLOWED_SENDERS||'').toLowerCase().split(',').map(s=>s.trim()).filter(Boolean)
    if(!allowed.includes(message.from.toLowerCase())||message.rawSize>2000000){
      message.setReject('Unexpected sender or email size')
      return
    }
    const url=new URL('/hooks/alerts',env.CAR_FINDER_ORIGIN)
    if(url.protocol!=='https:')throw Error('Set the HTTPS dashboard origin')
    const parsed=await PostalMime.parse(message.raw)
    const body=JSON.stringify({text:parsed.text||'',html:parsed.html||''})
    if(new TextEncoder().encode(body).length>65536){
      message.setReject('Alert too large. Paste direct listing links instead.')
      return
    }
    const response=await fetch(url,{method:'POST',redirect:'error',body,
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+env.CAR_FINDER_ALERT_TOKEN}})
    if(!response.ok)throw Error('Alert import failed with status '+response.status)
  }
}
