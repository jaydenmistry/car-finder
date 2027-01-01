// Lists an account keeps for itself. Only known fields of a manual ad are stored.
const urls=list=>{
  if(!Array.isArray(list)||list.length>500||!list.every(url=>typeof url==='string'&&url.length<=2000&&/^https:\/\//.test(url)))throw Error('Invalid list')
  return [...new Set(list)]
}
const text=['name','city','url','vin','body','source','group','seen','headline','note','engine','drive','gearbox','hpSource'],number=['price','miles','distance','guide','hp','liters']
function manual(ad){
  if(!ad||typeof ad!=='object')throw Error('Invalid ad')
  const row={manual:true,owner:ad.owner===true,clean:ad.clean===true}
  for(const key of text)if(typeof ad[key]==='string'&&ad[key].length<=2000)row[key]=ad[key]
  for(const key of number)if(Number.isFinite(ad[key]))row[key]=ad[key]
  if(row.vin&&!/^[A-HJ-NPR-Z0-9]{17}$/.test(row.vin))delete row.vin
  if(!/^https:\/\//.test(row.url||'')||!row.name||!(row.price>0)||!(row.miles>0))throw Error('Invalid ad')
  return row
}
export function savedLists({saved,owners,confirmed,custom,updated}){
  if(!Number.isSafeInteger(updated)||!Array.isArray(custom)||custom.length>100)throw Error('Invalid request')
  return {expected:updated,data:{saved:urls(saved),owners:urls(owners),confirmed:urls(confirmed),custom:custom.map(manual)}}
}
