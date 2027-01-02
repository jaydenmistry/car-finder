// Forwards mail to your own inbox and hands alert emails to Car Finder, which does the reading.
// Settings, described in DOKPLOY.md: FORWARD_TO, ALLOWED_SENDERS and CAR_FINDER_ORIGIN as text, CAR_FINDER_ALERT_TOKEN as a secret.
export default {
  async email(message, env) {
    const note = (...text) => console.log('Car Finder:', ...text)
    const sender = message.from.toLowerCase(), inbox = (env.FORWARD_TO || '').trim()
    // "@alerts.craigslist.org" allows every address there. Each saved search sends from its own.
    const allowed = (env.ALLOWED_SENDERS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean)
      .some(s => s.startsWith('@') ? sender.endsWith(s) : s === sender)
    const email = allowed && message.rawSize < 1000000 ? await new Response(message.raw).arrayBuffer() : null

    // Deliver first, so a problem with the import never costs you an email.
    if (!inbox || inbox.toLowerCase() === message.to.toLowerCase()) {
      note('FORWARD_TO has to be your own inbox')
      if (!email) return message.setReject('This address is not set up yet.')
    } else await message.forward(inbox)

    if (!email) return note('forwarded only,', message.from, 'is not in ALLOWED_SENDERS')
    try {
      const response = await fetch(new URL('/hooks/alerts', env.CAR_FINDER_ORIGIN), {
        method: 'POST', body: email, redirect: 'manual', signal: AbortSignal.timeout(10000),
        headers: { 'Content-Type': 'message/rfc822', Authorization: 'Bearer ' + env.CAR_FINDER_ALERT_TOKEN }
      })
      note('import answered', response.status, await response.text())
    } catch (error) {
      note('import failed,', error.message)
    }
  }
}
