import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { parseOwners } from './marketcheck.mjs'
import { parseCenter } from './location.mjs'
import { milesFrom, listingLink, screen, facebookLink, priority } from './rules.mjs'

const now=Date.parse('2026-12-28T10:00:00Z')
const item={name:'2016 Honda Accord Touring V6 Sedan',miles:150000,price:14999,
  seen:'2026-12-15',city:'Duluth, GA',lat:34.00286,lon:-84.1441,
  url:'https://www.facebook.com/marketplace/item/123/?ref=search',id:'test'}
test('distance from the default center',()=>{
  assert.equal(milesFrom(34.00286,-84.1441),0)
  assert.ok(Math.abs(milesFrom(33.85327,-84.22007)-11.2)<0.1)
})
test('direct links are normalized and unrelated domains are rejected',()=>{
  assert.equal(facebookLink(item.url),'https://www.facebook.com/marketplace/item/123')
  for(const url of ['javascript:alert(1)','https://fakefacebook.com/marketplace/item/123','https://facebook.com/share/1'])
    assert.equal(facebookLink(url),null)
})
test('reject missing data, out-of-range cars, suspicious titles and stale ads',()=>{
  for(const change of [{lat:35.2},{lat:null},{lon:null},{city:'Rome, NY'},{price:22000},{price:1},
    {miles:150001},{miles:0},{miles:null},{seen:'2026-11-20'},{seen:'missing'},{name:'Ford Focus Sedan'},
    ...['$3000 DOWN','mechanic special','rebuilt','flood','no title','needs an engine'].map(s=>({name:item.name+' '+s}))]){
    assert.equal(screen({...item,...change},now),null,JSON.stringify(change))
  }
  assert.equal(screen(item,now).clean,false)
  assert.equal(screen({...item,price:21999},now).body,'Sedan')
})
test('prioritize trim, budget and power with other attributes equal',()=>{
  const x=screen(item,now)
  assert.ok(priority(x)>priority({...x,price:18000}))
  assert.ok(priority(x)>priority({...x,name:'Honda Accord LX'}))
  assert.ok(priority(x)>priority({...x,body:'Coupe'}))
})
test('reviewed records have distinct sources, photos, title flags and caps',()=>{
  const data=JSON.parse(fs.readFileSync('review.json'))
  assert.equal(data.length,new Set(data.map(x=>x.url)).size)
  for(const x of data){
    assert.ok(x.miles<=150000 && (x.distance??0)<=60 && x.price<20000)
    if(x.file)assert.ok(fs.statSync(x.file).size>5000)
    else {
      assert.equal(x.owner,true)
      assert.equal(x.clean,false)
      assert.equal(listingLink(x.url).url,x.url)
      assert.match(x.photo,/^https:\/\/images\.craigslist\.org\//)
    }
    if(x.group==='picks')assert.ok(x.clean && x.source==='Facebook' && parseInt(x.mpg)>15 && x.hp>200)
    if(x.source==='Facebook')assert.equal(facebookLink(x.url),x.url)
  }
})

test('custom centers change the radius and reject invalid coordinates',()=>{
  const point=parseCenter(' 32.5, -84.2 ')
  assert.equal(milesFrom(32.5,-84.2,point),0)
  assert.equal(screen(item,now,point),null)
  for(const value of ['1,',' ,1','not-a-number,0','0,0,0','91,0','0,-181',[0,null]]){
    assert.throws(()=>parseCenter(value),/Search center/)
  }
})

test('include the outer thirty miles without expanding the age limit',()=>{
  const outer=screen({...item,lat:34.75},now)
  assert.ok(outer.distance>30 && outer.distance<=60)
  assert.equal(screen({...item,lat:34.9},now),null)
  assert.equal(screen({...item,seen:'2026-11-25'},now),null)
})

test('indexed ad links reject redirects, title brands and auction bids',()=>{
  const url='https://www.autotrader.com/cars-for-sale/vehicledetails.xhtml?listingId=12345'
  assert.equal(listingLink(url).url,'https://www.autotrader.com/cars-for-sale/vehicle/12345')
  assert.equal(listingLink('https://www.ebay.com/itm/1234?track=1').url,'https://www.ebay.com/itm/1234')
  assert.equal(screen({...item,url},now).source,'Autotrader')
  for(const patch of [{auction:true},{titleStatus:'branded'},{status:'sold'},{url:'https://ebay.com.evil.test/itm/1234'}])
    assert.equal(screen({...item,url,...patch},now),null)
})

test('owner details retain available specs without returning credentials or seller contact data',()=>{
  const ad={build:{make:'Honda',model:'Accord',trim:'Touring',engine:'2.0T',year:2019},
    price:15000,miles:90000,listing_url:'https://example.org/car',dealer:{city:'Duluth',state:'GA',phone:'private'},
    media:{photo_links:['https://example.org/photo','https://example.org/photo','https://example.org/private?api_key=fixture']}}
  const [listing]=parseOwners({listings:[ad]},'fixture')
  assert.equal(listing.trim,'Touring')
  assert.equal(listing.engine,'2.0T')
  assert.deepEqual(listing.photos,['https://example.org/photo'])
  assert.doesNotMatch(JSON.stringify(listing),/fixture|private|phone/)
})
