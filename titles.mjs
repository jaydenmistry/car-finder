// Owners type their titles by hand: "2015 Ct200h Lexus", "CLEAN accord exl V6 2014". Find the year, make, model and trim
// in any order, spell them the way the ranking knows them and leave the sales talk out.
const models={
  Acura:'TLX|ILX|RLX|TSX|MDX|RDX|RSX|NSX|Integra|TL|RL',
  Honda:'Accord|Civic|Insight|Crosstour|CR-V|HR-V|CR-Z|S2000|Prelude|Pilot|Odyssey|Ridgeline|Passport',
  Toyota:'Camry Solara|Camry|Avalon|Corolla|Prius|Supra|Celica|Venza|Yaris|4Runner|RAV4|Highlander|Sienna|Tacoma|Tundra|Sequoia',
  Mazda:'Mazdaspeed3|Mazdaspeed6|Mazda2|Mazda3|Mazda5|Mazda6|MX-5 Miata|Miata|RX-8|CX-30|CX-50|CX-3|CX-5|CX-7|CX-9',
  Subaru:'WRX STI|WRX|Impreza|Legacy|Outback|Forester|Crosstrek|BRZ',
  Nissan:'Maxima|Altima|Sentra|Versa|Juke|Leaf|Rogue|Murano|Pathfinder|Xterra|Frontier|350Z|370Z|GT-R',
  Mitsubishi:'Lancer Evolution|Lancer|Eclipse|Galant|Outlander|Mirage',
  Scion:'tC|xB|FR-S'
}
// "rav 4", "CRV" and "mazda 6i" are RAV4, CR-V and Mazda6.
const loose=name=>name.replace(/[ -]/g,'[ -]?').replace(/([a-z])(?=\d)/gi,'$1[ -]?').replace(/^(Mazda\[ -\]\?\d)$/,'$1[is]?')
const known=Object.entries(models).flatMap(([make,list])=>list.split('|').map(model=>[new RegExp('\\b'+loose(model)+'\\b','i'),make,model]))
const makes=/\b(lexus|infiniti|acura|honda|toyota|mazda|subaru|nissan|mitsubishi|scion)\b/i
const lexus=/\b(IS|ES|GS|LS|RC|CT|HS|SC|RX|NX|GX|LX|UX)[ -]?(\d{3})[ -]?([htl])?\b/i
const infiniti=/\b(G25|G35|G37|M35|M37|M45|M56|Q40|Q45|Q50|Q60|Q70|QX\d0|EX35|FX35|FX50|JX35)([xhl])?\b/i
const proper=word=>word[0].toUpperCase()+word.slice(1).toLowerCase()
// Two-letter models could be any pair of letters, so they only count next to their make.
const sure=(model,make,named)=>model.length>2||make===named
function findModel(text,named){
  const lx=text.match(lexus),inf=text.match(infiniti)
  if(lx&&(!named||named==='Lexus')){
    const [found,line,size,end='']=lx
    return {found,make:'Lexus',model:line.toUpperCase()+' '+size+(/l/i.test(end)?' L':end.toLowerCase())}
  }
  if(inf&&(!named||named==='Infiniti'))return {found:inf[0],make:'Infiniti',model:inf[1].toUpperCase()+(/l/i.test(inf[2]||'')?'L':(inf[2]||'').toLowerCase())}
  for(const [pattern,make,model] of known){
    const hit=(!named||named===make)&&sure(model,make,named)&&text.match(pattern)
    if(hit)return {found:hit[0],make,model}
  }
}
const trims=/\b(?:ultra luxury|f[ -]?sport|grand touring|red sport|special edition|type[ -]?[sr]|a-?spec|sh-?awd|ex-?l|xle|xse|premium(?: plus)?|luxury|sport|limited|touring|technology|tech|advance|signature|reserve|platinum|nismo|journey|luxe|essential|sensory|hybrid|trd|sl|sr|sv|se|le|lx|ex|si|sti|gt|awd|4wd|fwd|rwd|v-?[68]|[1-6]\.\d ?[lt]?|turbo|sedan|coupe|wagon|hatchback|convertible|manual)\b/gi
const spelling=word=>{
  const w=word.toLowerCase().replace(/\s+/g,' ')
  if(/^f[ -]?sport$/.test(w))return 'F Sport'
  if(/^ex-?l$/.test(w))return 'EX-L'
  if(/^type/.test(w))return 'Type '+w.at(-1).toUpperCase()
  if(/^a-?spec$/.test(w))return 'A-Spec'
  if(/^sh/.test(w))return 'SH-AWD'
  if(/^\d/.test(w))return w.replace(' ','').replace('l','L').replace('t','T')
  if(/^v/.test(w))return w.replace('-','').toUpperCase()
  return w==='si'?'Si':w.length<4?w.toUpperCase():w.split(' ').map(proper).join(' ')
}
export function carTitle(text){
  const title=' '+String(text||'').replace(/[^\w.'-]+/g,' ')+' '
  const named=title.match(makes)?.[1],car=findModel(title,named&&proper(named))
  const year=title.match(/\b(19[89]\d|20[0-3]\d)\b/)?.[1]||title.match(/ '?(\d\d) (?=[a-z])/i)?.[1]
  const full=year?.length===2?(Number(year)<40?'20':'19')+year:year
  if(!full||!named&&!car)return
  const make=car?.make||proper(named)
  // An unusual model still has its name right after the make.
  const rest=title.replace(year,' ').replace(makes,' '),word=rest.match(/[a-z][\w-]{1,11}/i)?.[0]
  if(!car&&!word)return
  const model=car?.model||(word!==word.toLowerCase()?word:word.length<3?word.toUpperCase():proper(word))
  const extra=[...new Set([...rest.replace(car?.found||word,' ').matchAll(trims)].map(([word])=>spelling(word)))].slice(0,5)
  return [full,/^Mazda/.test(model)?'':make,model,...extra].filter(Boolean).join(' ')
}
// "2015 BMW, will trade for a Lexus" and "Wanted: Camry" are not ads for the car they name.
export const wrongAd=/\b(?:bmw|mercedes|benz|audi|volkswagen|vw|volvo|porsche|jaguar|ford|chevy|chevrolet|gmc|dodge|jeep|chrysler|cadillac|buick|hyundai|kia|tesla|wanted|wtb|parting)\b|\bpart out\b/i
// "111K" in a title is the mileage. "$13k" is not, and neither is a number no used car here would have.
export function titleMiles(text){
  const thousands=Number(String(text||'').match(/(?<![$\d.,])\b(\d{2,3}) ?k\b/i)?.[1])
  return thousands>=20&&thousands<=150?thousands*1000:undefined
}
