import test from 'node:test'
import assert from 'node:assert/strict'
import {listingLink,applyChecks,shortlist} from './rules.mjs'
import {dealerBatch,updateDealers,searches,parseDealerPage} from './dealers.mjs'
import {cityDistance} from './location.mjs'
import {ownerBatch} from './marketcheck.mjs'
import {readFile} from 'node:fs/promises'
import PostalMime from 'postal-mime'
import {parseAlerts,reread,webhookAllowed,withMiles} from './alerts.mjs'
import {carTitle,titleMiles} from './titles.mjs'
import {reportLinks,summarizeReport,hasReport} from './reports.mjs'
import {parseCards,luxuryCards,readCards,readInventory,readLuxury,collapsed,parseLocalInventory,cruiserAd,detailReport,parseFranchise,readFranchise} from './inventory.mjs'
import {advance,view} from './track.mjs'

const vin='JTH12345678900001'
const second='JTH12345678900002'
const report='https://www.carfax.com/vehiclehistory/example'
const name='2017 Lexus IS 350 F Sport'
const nextData=pageProps=>'<script id="__NEXT_DATA__">'+JSON.stringify({props:{pageProps}})+'</script>'
const ad={vin,name,url:'/inventory/view/1',miles:'92,760',price:'$14,999',carfax:report}

test('dealer links require matching VINs and stay with the appropriate offer',()=>{
  assert.equal(cruiserAd({...ad,url:'https://example.org/inventory/car'}),undefined)
  assert.equal(cruiserAd({...ad,price:'$22,000'}),undefined)
  const direct=cruiserAd(ad)
  assert.equal(direct.clean,false)
  assert.equal(direct.price,14999)
  const data=nextData({vehicle:{results:{vin,carfaxurl:report}}})
  assert.equal(detailReport(data,vin),report)
  assert.equal(detailReport(data,second),undefined)
  const indexed={...direct,direct:false,source:'TrueCar',price:15300,url:'other',carfax:undefined}
  const other={...indexed,url:'unrelated',vin:second}
  const [row,unrelated]=view(advance(null,{items:[indexed,other,direct],checked:new Date().toISOString()},{}),[])
  assert.equal(row.price,15300)
  assert.equal(row.drop,undefined)
  assert.deepEqual(reportLinks(row),[['Open CARFAX report',report],['Dealer listing',direct.url]])
  assert.equal(hasReport(unrelated),false)
  assert.deepEqual(reportLinks(unrelated)[0],['See it on CARFAX','https://www.carfax.com/vehicle/'+second])
  assert.equal(reportLinks(unrelated)[1][0],'Search dealer website')
  assert.equal(hasReport({...row,carfax:'https://www.carfax.com.example.org/vehiclehistory/example'}),false)
  assert.deepEqual(reportLinks({owner:true}),[])
})

test('dealer cards prefer visible pricing and never borrow an adjacent report',()=>{
  const card=id=>'<div class="i08r-invMainCell row"><a aria-label="'+name+'" href="/vdp/'+id+'/details"></a>'+
    '<p class="i08r_optVin"><label>VIN</label>&nbsp;'+id+'</p>'+
    '<p class="i08r_optMileage"><label>Mileage</label>83,000</p>'+
    '<span class="price-2">$15,500</span><div data-sales-price="$14,000"></div></div>'
  const rows=parseCards(card(vin)+card(second)+'<a href="'+report+'"></a>','https://www.vccarsg.com/inventory')
  assert.deepEqual(rows.map(x=>[x.vin,x.price,x.carfax]),[[vin,15500,undefined],[second,15500,report]])
  const car={status:'active',condition:'Pre-owned',dealer:{city:'Marietta',state:'GA',name:'Dealer'},
    title:name,vin,mileage:82000,price:13900,url:'/inventory/'+vin}
  const inventory={results:[car,{...car,price:null},{...car,url:'/inventory/'+second}]}
  assert.equal(parseLocalInventory(nextData({inventory})).rows.length,1)
  assert.throws(()=>parseLocalInventory('layout changed'))
})

const none=async()=>{}
test('dealer inventories read every page and reject an answer that repeats page one',async()=>{
  const card=id=>'<div class="i08r-invMainCell row"><a aria-label="'+name+'" href="/vdp/'+id+'/details"></a>'+
    '<p class="i08r_optVin"><label>VIN</label>'+id+'</p><p class="i08r_optMileage"><label>Mileage</label>83,000</p><span class="price-2">$15,500</span></div>'
  const asked=[]
  const pages=url=>{
    asked.push(new URL(url).searchParams)
    const page=Number(asked.at(-1).get('page')||1)
    return card(page===1?vin:second)+'<span class="pager-summary"> Page: '+page+' of 2 (2 vehicles) </span>'
  }
  const rows=await readCards('https://www.vccarsg.com/inventory',async url=>pages(url),none)
  assert.deepEqual(rows.map(r=>r.vin),[vin,second])
  assert.deepEqual(asked.map(q=>[q.get('pagesize'),q.get('page')]),[['96',null],['96','2']])
  const first=pages('https://www.vccarsg.com/inventory')
  await assert.rejects(readCards('https://www.vccarsg.com/inventory',async()=>first,none),/Page 2 did not load/)
})
test('a short inventory page is retried and an incomplete read is refused',async()=>{
  const site='https://www.atlantabestusedcars.com/cars'
  const car=n=>({status:'active',condition:'Pre-owned',dealer:{city:'Marietta',state:'GA',name:'Dealer'},title:name,
    vin:'JTH'+String(n).padStart(14,'0'),mileage:82000,price:13900,url:'/inventory/JTH'+String(n).padStart(14,'0')})
  const page=(from,count,total=30)=>nextData({inventory:{results:Array.from({length:count},(_,i)=>car(from+i)),meta:{total}}})
  const answers=[page(0,10),page(0,25),page(25,5)]
  assert.equal((await readInventory(site,[],async()=>answers.shift(),none)).length,30)
  assert.equal(answers.length,0)
  await assert.rejects(readInventory(site,[],async()=>page(0,0,30),none),/Only 0 of 30/)
  // Mid-refresh the site marks most of its stock for removal. Known cars wait one check before they go.
  const mixed=(...states)=>nextData({inventory:{results:states.map((state,i)=>({...car(i),...state})),meta:{total:states.length}}})
  const known=await readInventory(site,[],async()=>mixed({},{},{},{}),none)
  const during=await readInventory(site,known,async()=>mixed({},{status:'remove'},{price:null},{price:25000},{status:'remove'}),none)
  assert.deepEqual(during.map(r=>[r.vin.slice(-1),!!r.refreshing]),[['0',false],['1',true],['2',true]])
  const later=await readInventory(site,during,async()=>mixed({},{status:'remove'},{}),none)
  assert.deepEqual(later.map(r=>[r.vin.slice(-1),!!r.refreshing]),[['0',false],['2',false]])
  const old={items:Array(94).fill({})}
  assert.equal(collapsed(old,Array(35)),true)
  assert.equal(collapsed({...old,short:true},Array(35)),false)
  assert.equal(collapsed(old,Array(60)),false)
  assert.equal(collapsed(undefined,[]),false)
})
test('cars without a VIN on the results page are opened once and repriced after that',async()=>{
  const origin='https://www.gwinnettluxurymotors.com',path='/Inventory/Details/abcd'
  const card=(price,link=path)=>'<li class="vehicle-card flex"><a href="'+link+'"><h2 class="inventory-title"><span>'+name+'</span> <!--!--><span>AWD</span></h2></a>'+
    '<span class="dollar-symbol" b-1>$</span>'+price+'</div><div>Mileage</div> <div class="value">72,000</div><a href="'+report+'"></a></li>'
  const schema={name,vehicleIdentificationNumber:vin,url:origin+path,
    offers:{availability:'InStock',priceCurrency:'USD',price:15600},mileageFromOdometer:{value:72000,unitCode:'SMI'}}
  const detail='<script type="application/ld+json">'+JSON.stringify(schema)+'</script>'
  const opened=[]
  const request=async url=>{opened.push(url);return detail}
  const list=luxuryCards(card('15,600')+card('25,600','/Inventory/Details/ffff'))
  assert.equal(list[0].name,name+' AWD')
  const [row]=await readLuxury([],async()=>list,request,none)
  assert.deepEqual([row.vin,row.price,row.carfax],[vin,15600,report])
  assert.deepEqual(opened,[origin+path])
  const [later]=await readLuxury([row],async()=>luxuryCards(card('14,900')),request,none)
  assert.deepEqual([later.vin,later.price,opened.length],[vin,14900,1])
  assert.deepEqual(await readLuxury([],async()=>luxuryCards(card('15,600','/Inventory/Details/bbbb')),request,none),[])
  assert.throws(()=>luxuryCards('<div>changed</div>'))
})

test('matching one-accident reports remain reviewable after duplicate VIN matching',()=>{
  const row={...ad,miles:85000,price:14000,body:'Sedan',note:'',accidents:1,clean:true,group:'dealer'}
  const rows=view(advance(null,{checked:new Date().toISOString(),items:[row,{...row,url:'other'}]},{}),[])
  for(const car of rows){
    assert.equal(shortlist(car),false)
    assert.ok(shortlist(applyChecks(car,{minor:true})))
    assert.equal(shortlist(applyChecks(car,{minor:true,flagged:true})),false)
  }
})

test('franchise dealers give the store, the fees and the CARFAX link of each car',async()=>{
  const line=(label,value,isFinalPrice)=>({label,value,isFinalPrice})
  const car=(n,patch={})=>({type:'used',offSite:true,accountId:'roswell',year:2021,make:'LEXUS',model:'ES 350',trim:'350',vin:'JTH'+String(n).padStart(14,'0'),link:'/used/LEXUS/2021-ES-'+n+'.htm',
    bodyStyle:'Sedan',inventoryDate:'12/05/2026',stockNumber:'S'+n,images:[{uri:'https://pictures.dealer.com/a.jpg'}],
    attributes:[{name:'engine',value:'3.5L V-6'},{name:'odometer',value:'61,000 miles'}],trackingAttributes:[{name:'odometer',value:'61000'},{name:'driveLine',value:'Front-Wheel Drive'}],
    callout:[{href:report,imageSrc:'https://partnerstatic.carfax.com/img/valuebadge/1own.svg'}],pricing:{dprice:[line('Retail Value','$23,500'),line('<a href="#">Dealer Service Charge + Title Fee*</a>','$1,098'),line('Price','$22,998',true)]},...patch})
  const page=(inventory,totalCount=inventory.length)=>"<script>DDC.WS.state['ws-inv-data']['inventory-data-bus2'] = "+JSON.stringify({WIS:{inventory,pageInfo:{totalCount},
    accounts:{roswell:{name:'Nalley Toyota of "Roswell"',address:{city:'Roswell',state:'GA'}},away:{name:'Away',address:{city:'Macon',state:'GA'}}}}})+';</script>'
  const pricey={pricing:{dprice:[line('Doc Fee','$999'),line('Price','$22,999',true)]}},call={pricing:{dprice:[line('Price','PLEASE_CALL',true)]}}
  const {rows,total}=parseFranchise(page([car(1),car(2,pricey),car(3,call),car(4,{accountId:'away'}),car(5,{type:'new'}),car(6,{callout:[],make:'Ford',model:'Focus'})]),'Nalley')
  assert.equal(total,6)
  assert.deepEqual(rows.map(r=>[r.name,r.price,r.fees,r.allIn,r.miles,r.dealer,r.city,r.seen,r.body,r.drive,r.ownerCount,r.carfax,r.source]),
    [['2021 Lexus ES 350',22998,1098,true,61000,'Nalley Toyota of "Roswell"','Roswell','2026-12-05','Sedan','FWD',1,report,'Nalley']])
  assert.equal(rows[0].url,'https://www.nalleyacura.com/used/LEXUS/2021-ES-1.htm')
  assert.throws(()=>parseFranchise('layout changed','Nalley'),/layout changed/)
  const asked=[]
  const pages=async url=>{asked.push(new URL(url).searchParams);return page([car(asked.length)],2)}
  assert.equal((await readFranchise('Nalley',pages,none)).length,2)
  assert.deepEqual(asked.map(q=>[q.get('internetPrice'),q.get('start'),q.getAll('make').length]),[['3000-21999',null,9],['3000-21999','1',9]])
  await assert.rejects(readFranchise('Nalley',async()=>page([],40),none),/Only 0 of 40/)
})

const truecar=(id,slug='is',town='Duluth')=>({__typename:'ConsumerSummaryListing',pricing:{listPrice:14900},conditionHistory:{isCleanTitle:true},
  vehicle:{vin:id,year:2017,condition:'USED',mileage:92000,make:{name:'Lexus',slug:'lexus'},model:{name:slug.toUpperCase(),slug},
    details:{dealerCity:town,dealerState:'GA',listedAt:'2026-08-12'}}})
const results=(rows,next)=>new Response(nextData({__APOLLO_STATE__:Object.fromEntries(rows.map((r,i)=>['row'+i,r]))})+(next?'page='+next:''))
test('truecar pages follow available next links, deduplicate and surface rate limits',async()=>{
  const offsets=[]
  const rows=await dealerBatch('lexus/is',async url=>{
    offsets.push(new URL(url).searchParams.get('page'))
    // The second page has no nearby cars and must not end the search.
    const page=offsets.length
    return results(page===2?[truecar(vin,'is','Savannah')]:page===3?[truecar(vin),truecar(second)]:[truecar(vin)],page<3&&page+1)
  },none)
  assert.deepEqual(offsets,[null,'2','3'])
  assert.deepEqual(rows.map(r=>r.vin),[vin,second])
  await assert.rejects(dealerBatch('lexus/is',async()=>new Response('',{status:429}),none),{status:429})
  assert.ok(cityDistance('Athens')<60)
})
test('a blocked truecar search continues later and retired searches give way to their model',async()=>{
  const old=Object.fromEntries(searches.map(key=>[key,{attempt:'2026-12-31T05',checked:'2026-12-31T05',items:[]}]))
  old['lexus/is:is-350']={attempt:'2026-12-31T09',items:[{url:'retired'}]}
  const asked=[]
  const load=async url=>{
    const {pathname,searchParams}=new URL(url)
    asked.push(pathname.split('/')[4]+' '+(searchParams.get('page')||1))
    if(asked.length===2)return new Response('',{status:403})
    return results([truecar(asked.length===1?vin:second)],asked.length===1&&2)
  }
  const blocked=await updateDealers(old,{pages:9,load,pause:none})
  assert.deepEqual(asked,['is 1','is 2'])
  assert.equal(blocked['lexus/is:is-350'].items.length,1)
  assert.equal(blocked['lexus/is'].items.length,0)
  assert.equal(blocked['lexus/is'].progress.page,2)
  const done=await updateDealers(blocked,{pages:1,load,pause:none})
  assert.deepEqual(asked,['is 1','is 2','is 2'])
  assert.deepEqual(done['lexus/is'].items.map(r=>r.vin),[vin,second])
  assert.equal(done['lexus/is'].progress,undefined)
  assert.equal(done['lexus/is:is-350'],undefined)
  // Reaching the page budget pauses a search without reporting a failure or dropping its earlier cars.
  const endless=async url=>results([truecar(vin)],Number(new URL(url).searchParams.get('page')||1)+1)
  const paused=await updateDealers({...done,'lexus/is':{...done['lexus/is'],attempt:''}},{pages:2,load:endless,pause:none})
  assert.deepEqual([paused['lexus/is'].progress.page,paused['lexus/is'].error,paused['lexus/is'].items.length],[3,undefined,2])
  // Pages read under an older price limit do not count toward the new one.
  const before=asked.length
  await updateDealers({...paused,'lexus/is':{...paused['lexus/is'],progress:{...paused['lexus/is'].progress,scope:'all pages'}}},{pages:1,load:async url=>{asked.push(url);return results([truecar(vin)])},pause:none})
  assert.ok(!asked[before].includes('page='))
})
test('truecar prices can include fees, which each ad says for itself',()=>{
  const offer=(id,listPrice,noExtraDealerFees)=>({...truecar(id),pricing:{listPrice},noExtraDealerFees})
  const rows=parseDealerPage(nextData({__APOLLO_STATE__:{a:offer(vin,22988,false),b:offer(second,19998,true),c:offer('JTH12345678900003',24000,true)}}),'lexus/is')
  assert.deepEqual(rows.map(r=>[r.price,r.allIn,r.fees]),[[22988,true,undefined],[19998,true,0]])
})

test('owner searches reserve per page, stop at the cap and keep partial results',async()=>{
  const ad={vin,miles:76000,price:13000,build:{make:'Lexus',model:'IS',year:2017},
    dealer:{city:'Duluth',state:'GA'},vdp_url:'https://example.org/ad'}
  const offsets=[]
  const fetchPage=async url=>{
    const offset=Number(url.searchParams.get('start'))
    offsets.push(offset)
    return Response.json({num_found:201,listings:Array(50).fill({...ad,price:ad.price-offset})})
  }
  const result=await ownerBatch('fixture-key',()=>true,fetchPage)
  assert.deepEqual(offsets,[0,50,100])
  assert.equal(result.rows.length,1)
  assert.equal(result.rows[0].price,12900)
  let calls=0
  const limited=await ownerBatch('fixture-key',()=>++calls<2,fetchPage)
  assert.equal(limited.pages,1)
  assert.match(limited.notice,/limit/)
  const partial=await ownerBatch('fixture-key',()=>true,url=>url.searchParams.get('start')==='0'?fetchPage(url):Response.error())
  assert.equal(partial.pages,1)
  assert.match(partial.notice,/unavailable/)
})

test('saved searches accept only supported direct links and isolate multi-ad emails',()=>{
  const links=['https://www.carmax.com/car/12345','https://www.carvana.com/vehicle/12345',
    'https://www.carfax.com/vehicle/'+vin,'https://offerup.com/item/detail/12345',
    'https://www.clublexus.com/forums/lexus-vehicles-classifieds/12345-fs-lexus.html',
    'https://www.myg37.com/forums/g-s-fs/12345-g37.html']
  for(const url of links)assert.equal(listingLink(url+'?ref=test#extra')?.url,url)
  for(const url of ['https://example.org/ad','https://offerup.com/search','https://www.carmax.com.evil.org/car/1234',report])
    assert.equal(listingLink(url),null)
  assert.equal(webhookAllowed('short','Bearer short'),false)
  const url='https://www.autotrader.com/cars-for-sale/vehicle/1234'
  const owner='https://atlanta.craigslist.org/atl/cto/d/example/1234567890.html'
  const mail='<article><a href="'+url+'?q=test">'+name+'</a> $14,500 · 78,200 miles · Duluth, GA · Private seller</article>'
  const rows=parseAlerts({html:mail+mail+'<article><a href="'+owner+'">Link only</a></article>'})
  assert.equal(rows.length,2)
  assert.equal(rows[0].group,'owners')
  assert.equal(rows[0].price,14500)
  assert.equal(rows[0].clean,false)
  assert.ok(!rows[1].complete&&rows[1].owner)
  assert.ok(parseAlerts({text:owner+' '+url+' '+name+' $14,500 78,200 miles Duluth, GA'}).every(r=>!r.complete))
  assert.deepEqual(parseAlerts({text:url+' '+name+' Rebuilt $14,500'}),[])
})

test('titles typed by owners become the year, make, model and trim the ranking knows',()=>{
  const titles={
    '2015 Ct200h Lexus':'2015 Lexus CT 200h','Lexus rx350 2015 FWD':'2015 Lexus RX 350 FWD','2010 Lexus LS460L AWD COLD AC no codes':'2010 Lexus LS 460 L AWD',
    '2000 Lexus ES300 111K 1 owner BEAUTIFUL car inside like NEW':'2000 Lexus ES 300','2016 lexus is 200t f sport':'2016 Lexus IS 200t F Sport',
    'CLEAN accord exl V6 2014!!':'2014 Honda Accord EX-L V6','2012 toyota camry XLE v6 **LOW MILES** 98k':'2012 Toyota Camry XLE V6','2016 Mazda 6i Touring':'2016 Mazda6 Touring',
    '2011 INFINITI G37X AWD':'2011 Infiniti G37x AWD','2018 Q50 3.0t Luxe':'2018 Infiniti Q50 3.0T Luxe','2008 Acura TL Type-S':'2008 Acura TL Type S','2015 ACURA TLX V6 SH-AWD ADVANCE':'2015 Acura TLX V6 SH-AWD Advance',
    '2014 wrx sti':'2014 Subaru WRX STI','Mazda6 GT 2014':'2014 Mazda6 GT','Infinity G35 coupe 2006':'2006 Infiniti G35 Coupe','2013 Nissan Maxima 3.5 SV w/ Premium Pkg':'2013 Nissan Maxima 3.5 SV Premium','05 Lexus ES330':'2005 Lexus ES 330','2013 Honda Fit Sport':'2013 Honda Fit Sport','2013 honda fit':'2013 Honda Fit','lexus 2012':undefined
  }
  for(const [typed,name] of Object.entries(titles)){
    assert.equal(carTitle(typed),name)
    if(name)assert.equal(carTitle(name),name,'Reading it again changes nothing')
  }
  for(const typed of ['Lexus for sale','2010 TL tech','camry 150k','2019 BMW 330i','',undefined])assert.equal(carTitle(typed),undefined,typed)
  assert.deepEqual(['2012 TL 98K','150k miles','$13k obo','2.5k down','350k','asking 9k'].map(titleMiles),[98000,150000,undefined,undefined,undefined,undefined])
})

test('a Craigslist alert gives everything but the mileage, which finishes the car',async()=>{
  const mail=await PostalMime.parse(await readFile('tests/craigslist-alert.eml'))
  const read=rows=>rows.map(r=>[r.name,r.price,r.miles,r.city,r.owner,!!r.complete])
  const expected=[['2016 Lexus IS 350 F Sport',16500,undefined,'duluth',true,false],['2012 Acura TL',9800,98000,'marietta',true,true],
    ['2014 Honda Accord EX-L V6',11900,undefined,'atlanta',true,false],[undefined,7000,undefined,'cumming',true,false]]
  // The ad with a monthly price, the second post of the same car and the one 90 miles away are left out.
  for(const version of [{text:mail.text,html:mail.html},{text:mail.text},{html:mail.html}])assert.deepEqual(read(parseAlerts(version)),expected)
  // The link to the whole search says who is selling. Without it the ad counts as private.
  const sellers=text=>new Set(parseAlerts({text}).map(r=>r.owner))
  assert.deepEqual([sellers(mail.text.replace('purveyor=owner','purveyor=dealer')),sellers(mail.text.replace('purveyor=owner',''))],[new Set([false]),new Set([true])])
  const [lexus,,,unnamed]=parseAlerts(mail),done=withMiles({...lexus,seen:'2027-01-01'},88000)
  assert.deepEqual([done.complete,done.miles,done.group,done.body,done.seen,done.clean],[true,88000,'owners','Sedan','2027-01-01',false])
  for(const miles of [180000,500,88000.5,'88000',null])assert.equal(withMiles(lexus,miles),undefined)
  assert.equal(withMiles(unnamed,88000),undefined)
  // An older Worker sends picked-out fields. The town and a missing name still follow from the link.
  const url='https://www.craigslist.org/view/d/peachtree-corners-2015-ct200h-lexus/Aq7rT2vKpLmX9sWd4ZbN1c'
  const [older]=parseAlerts({listings:[{url,price:13500,owner:false}]})
  assert.deepEqual([older.name,older.city,older.price],['2015 Lexus CT 200h','peachtree corners',13500])
  assert.deepEqual(parseAlerts({listings:[{url:url.replace('ct200h','rebuilt'),price:13500}]}),[])
  // Ads stored before an update are read again. Their dates stay, reposts and other makes go, and a second time changes nothing.
  const stored=(slug,fields)=>({url:url.replace('peachtree-corners-2015-ct200h-lexus',slug),source:'Craigslist',owner:false,seen:'2027-01-01',track:{first:'then'},...fields})
  const old=[stored('marietta-2000-lexus-es-1-owner',{name:'2000 Lexus ES300 111K 1 owner BEAUTIFUL',price:6999}),stored('marietta-2000-lexus-es-1-owner-again',{name:'2000 Lexus ES300 111K 1 owner BEAUTIFUL',price:6999}),
    stored('rex-2012-acura-mdx',{name:'2012 ACURA MDX -',price:7500}),stored('dallas-2017-ford-fiesta',{price:5000}),stored('atlanta-2019-lexus-is',{price:15000,seller:'dealer'})]
  const again=reread(old),kept=[...again.values()].filter(Boolean)
  assert.deepEqual(kept.map(r=>[r.name,r.city,r.miles,r.owner,!!r.complete,r.seen,r.track.first]),[['2000 Lexus ES 300','marietta',111000,true,true,'2027-01-01','then'],
    ['2012 Acura MDX','rex',undefined,true,false,'2027-01-01','then'],['2019 Lexus IS','atlanta',undefined,false,false,'2027-01-01','then']])
  assert.deepEqual([again.size,[...again.values()].filter(row=>row===null).length],[5,2])
  assert.deepEqual([...reread(kept).values()],kept)
  assert.equal(parseAlerts({listings:[null,7,{url,title:{},name:[],where:5,city:{},price:'x',miles:{}}]})[0].name,'2015 Lexus CT 200h')
  // Other cars that only mention one of these, and people looking for one, are not ads for it.
  const post=(title,slug)=>parseAlerts({text:title+'\nhttps://www.craigslist.org/view/d/atlanta-'+slug+'/Aq7rT2vKpLmX9sWd4ZbN1c\n- $9,000'})
  for(const [title,slug] of [['2015 BMW 328i will trade for lexus is350','2015-bmw-328i'],['2012 Ford Fusion not a camry','2012-ford-fusion'],['Wanted: 2015 Toyota Camry','wanted-2015-toyota-camry'],['2009 maxima needs engine','2009-maxima']])assert.deepEqual(post(title,slug),[],title)
  assert.deepEqual(post('$500 under book 2013 Lexus GS350','2013-lexus-gs350').map(r=>[r.name,r.price,r.city]),[['2013 Lexus GS 350',9000,'atlanta']])
})

test('report text checks the VIN before summarizing and avoids common negative phrases',()=>{
  const text=vin+' 21 service history records. 2 previous owners. Last reported odometer reading: 78,213. No accidents or damage reported to CARFAX.'
  const result=summarizeReport(text,vin)
  assert.equal(result.length,4)
  assert.match(result.join(' '),/21.*2.*78,213/)
  assert.deepEqual(summarizeReport(text,second),['VIN mismatch. Check that this report is for the same vehicle.'])
  assert.match(summarizeReport('Accident reported. Salvage title issued.',vin).join(' '),/Possible accident.*Potential title/)
})
