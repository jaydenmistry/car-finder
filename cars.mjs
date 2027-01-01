// What is known about a model line before looking at the individual car.
// Shared by the collector, the authenticated UI and portable builds.

// The limit is for the price before tax and dealer fees. Some sites quote a price with the fees in it, so those get extra room.
export const minPrice=3000,maxPrice=22000,feeRoom=2000
export const inBudget=r=>r.price>=minPrice&&r.price<maxPrice+(r.allIn?feeRoom:0)
export const modelYear=r=>Number(r.name.match(/\b(?:19|20)\d{2}\b/)?.[0])||0
const make=r=>r.name.match(/\b(lexus|infiniti|nissan|acura|toyota|honda|mazda|subaru|scion|mitsubishi|suzuki|isuzu|datsun)/i)?.[1].toLowerCase()||''
const engineText=r=>r.engine||r.modelEngine||''
export const isTurbo=r=>r.turbo===true||/turbo|\d\.\d\s?t\b/i.test(r.name+' '+engineText(r))
export const isHybrid=r=>r.hybrid===true||/hybrid|\b[A-Z]{2} ?\d{3}h\b/i.test(r.name+' '+engineText(r))
// "2L Inline-4", "3.5L V6", "Q50 3.0t" and "2.5i Premium" all state a size. "IS 350" does not.
export function liters(r){
  if(r.liters>0)return r.liters
  const text=[r.name,r.trim,engineText(r)].join(' ')
  const size=engineText(r).match(/\b(\d(?:\.\d)?) ?L\b/i)?.[1]||text.match(/\b([1-6]\.\d)(?: ?[tirxs])?\b/i)?.[1]
  // Every V6 in these models since 2008 is the same 3.5L.
  if(!size&&/\bV-?6\b/i.test(text)&&modelYear(r)>=2008&&/\b(?:Accord|TLX|TSX|Camry|Avalon)\b/.test(r.name))return 3.5
  return size?Number(size):0
}

// Factory horsepower by badge, years and engine size. Zero means the badge names a single engine.
// Turbo Mazda ratings assume premium fuel. The VIN decoder is a fallback, since it can return the
// output of another engine in the same model line.
const factoryRatings=[
  [/\bIS ?250/,2006,2015,0,204],[/\bIS ?350/,2006,2016,0,306],[/\bIS ?350/,2017,2020,0,311],
  [/\bIS ?300/,2001,2005,0,215],[/\bIS ?300/,2016,2017,3.5,255],[/\bIS ?300/,2018,2020,3.5,260],[/\bIS ?(?:200t|300)/,2016,2020,0,241],
  [/\bES ?300h/,2013,2018,0,200],[/\bES ?300h/,2019,2025,0,215],[/\bES ?300/,1999,2003,0,210],[/\bES ?330/,2004,2006,0,225],
  [/\bES ?350/,2007,2009,0,272],[/\bES ?350/,2010,2018,0,268],[/\bES ?350/,2019,2025,0,302],
  [/\bGS ?450h/,2007,2018,0,338],[/\bGS ?350/,2007,2011,0,303],[/\bGS ?350/,2013,2015,0,306],[/\bGS ?350/,2016,2020,0,311],
  [/\bGS ?300/,1998,2005,0,220],[/\bGS ?300/,2006,2006,0,245],[/\bGS ?(?:200t|300)/,2016,2019,0,241],[/\bGS ?430/,2001,2007,0,290],[/\bGS ?460/,2008,2011,0,342],
  [/\bLS ?430/,2001,2006,0,290],[/\bLS ?460/,2007,2012,0,380],[/\bLS ?460/,2013,2017,0,386],
  [/\bRC ?300/,2016,2017,3.5,255],[/\bRC ?300/,2018,2025,3.5,260],[/\bRC ?(?:200t|300)/,2016,2025,0,241],[/\bRC ?350/,2015,2016,0,306],[/\bRC ?350/,2017,2025,0,311],
  [/\bCT ?200h/,2011,2017,0,134],[/\bHS ?250h/,2010,2012,0,187],[/\bSC ?430/,2002,2005,0,300],[/\bSC ?430/,2006,2010,0,288],
  [/\bQ[57]0\b.*\bRed Sport\b/,2016,2024,0,400],[/\b(?:Q50|Q70|M35h?)\b.*\bHybrid\b/,2012,2019,0,360],[/\bM35h/,2012,2013,0,360],
  [/\bQ[56]0\b/,2014,2015,3.7,328],[/\bQ[56]0\b/,2016,2024,3,300],[/\bQ[56]0\b/,2016,2019,2,208],
  [/\bG25/,2011,2012,0,218],[/\bG35/,2003,2004,0,260],[/\bG35/,2005,2006,0,280],[/\bG35/,2007,2008,0,306],[/\bG37/,2008,2013,0,328],
  [/\bM35/,2006,2008,0,275],[/\bM35/,2009,2010,0,303],[/\bM37/,2011,2013,0,330],[/\bM45/,2006,2010,0,325],[/\bM56/,2011,2013,0,420],
  [/\bQ70/,2014,2019,3.7,330],[/\bQ70/,2014,2019,5.6,420],
  [/\bTLX\b/,2015,2020,2.4,206],[/\bTLX\b/,2015,2020,3.5,290],[/\bTLX\b/,2021,2025,2,272],[/\bTLX\b/,2021,2025,3,355],
  [/\bTL\b.*\bSH-AWD\b/,2009,2014,0,305],[/\bTL\b/,2009,2014,0,280],[/\bTL\b.*\bType[- ]S\b/,2007,2008,0,286],[/\bTL\b/,2004,2005,0,270],[/\bTL\b/,2006,2008,0,258],
  [/\bILX\b/,2013,2015,2,150],[/\bILX\b/,2013,2022,2.4,201],[/\bTSX\b/,2004,2005,0,200],[/\bTSX\b/,2006,2008,0,205],[/\bTSX\b/,2009,2014,3.5,280],[/\bTSX\b/,2009,2014,0,201],
  [/\bRLX\b.*\bHybrid\b/,2014,2020,0,377],[/\bRLX\b/,2014,2020,0,310],[/\bIntegra\b.*\bType S\b/,2024,2026,0,320],[/\bIntegra\b/,2023,2026,0,200],
  [/\bAccord\b.*\bHybrid\b/,2014,2015,0,196],[/\bAccord\b.*\bHybrid\b/,2017,2022,0,212],[/\bAccord\b.*\bHybrid\b/,2023,2026,0,204],
  [/\bAccord\b/,2018,2026,1.5,192],[/\bAccord\b/,2018,2022,2,252],[/\bAccord\b/,2008,2012,3.5,271],[/\bAccord\b/,2013,2017,3.5,278],
  [/\bAccord\b.*\bSport\b/,2013,2017,2.4,189],[/\bAccord\b/,2013,2017,2.4,185],[/\bAccord\b.*\bEX/,2008,2012,2.4,190],[/\bAccord\b/,2008,2012,2.4,177],
  [/\bAccord\b/,2003,2007,3,244],[/\bAccord\b/,2003,2007,2.4,166],
  [/\bCivic\b.*\bType R\b/,2017,2021,0,306],[/\bCivic\b.*\bSi\b/,2006,2011,0,197],[/\bCivic\b.*\bSi\b/,2012,2013,0,201],[/\bCivic\b.*\bSi\b/,2014,2020,0,205],[/\bCivic\b.*\bSi\b/,2022,2026,0,200],
  [/\bCivic\b/,2016,2026,1.5,174],[/\bCivic\b/,2016,2026,2,158],[/\bCivic\b/,2006,2015,1.8,140],
  [/\bCamry\b.*\bHybrid\b/,2007,2011,0,187],[/\bCamry\b.*\bHybrid\b/,2012,2017,0,200],[/\bCamry\b.*\bHybrid\b/,2018,2024,0,208],
  [/\bCamry\b/,2007,2017,3.5,268],[/\bCamry\b/,2018,2024,3.5,301],[/\bCamry\b/,2010,2011,2.5,169],[/\bCamry\b/,2012,2017,2.5,178],[/\bCamry\b/,2018,2024,2.5,203],[/\bCamry\b/,2002,2009,2.4,158],
  [/\bAvalon\b.*\bHybrid\b/,2013,2018,0,200],[/\bAvalon\b.*\bHybrid\b/,2019,2022,0,215],[/\bAvalon\b/,2005,2018,3.5,268],[/\bAvalon\b/,2019,2022,3.5,301],
  [/\bMazda ?6\b.*\b(?:Grand Touring|Signature|Reserve|Turbo|Carbon)\b/i,2018,2021,0,250],[/\bMazda ?6\b/i,2018,2021,0,187],[/\bMazda ?6\b/i,2014,2017,0,184],[/\bMazda ?6\b/i,2009,2013,2.5,170],
  [/\bMazdaspeed ?3\b/i,2007,2013,0,263],[/\bMazda ?3\b.*\bTurbo\b/i,2021,2026,0,250],[/\bMazda ?3\b/i,2010,2013,2.5,167],[/\bMazda ?3\b/i,2014,2018,2.5,184],[/\bMazda ?3\b/i,2019,2023,2.5,186],[/\bMazda ?3\b/i,2012,2018,2,155],
  [/\bMiata|MX-5\b/,2006,2015,0,167],[/\bMiata|MX-5\b/,2016,2018,0,155],[/\bMiata|MX-5\b/,2019,2026,0,181],
  [/\bLegacy\b.*\bGT\b/,2010,2012,0,265],[/\bLegacy\b.*\bGT\b/,2005,2009,0,243],[/\bLegacy\b/,2010,2019,3.6,256],[/\bLegacy\b/,2020,2025,2.4,260],
  [/\bLegacy\b/,2010,2012,2.5,170],[/\bLegacy\b/,2013,2014,2.5,173],[/\bLegacy\b/,2015,2019,2.5,175],[/\bLegacy\b/,2020,2025,2.5,182],
  [/\bSTI\b/i,2004,2007,0,300],[/\bSTI\b/i,2008,2018,0,305],[/\bSTI\b/i,2019,2021,0,310],[/\bWRX\b/,2002,2005,0,227],[/\bWRX\b/,2006,2008,0,227],[/\bWRX\b/,2009,2014,0,265],[/\bWRX\b/,2015,2021,0,268],[/\bWRX\b/,2022,2026,0,271],
  [/\bMaxima\b/,2004,2006,0,265],[/\bMaxima\b/,2007,2008,0,255],[/\bMaxima\b/,2009,2014,0,290],[/\bMaxima\b/,2016,2023,0,300],
  [/\bAltima\b/,2007,2018,3.5,270],[/\bAltima\b/,2007,2012,2.5,175],[/\bAltima\b/,2013,2018,2.5,182],[/\bAltima\b/,2019,2025,2.5,188],[/\bAltima\b/,2019,2025,2,236],
  [/\bSentra\b/,2013,2019,1.8,130],[/\bSentra\b/,2020,2026,2,149],[/\bVersa\b/,2020,2025,1.6,122],
  [/\b350Z\b/i,2003,2006,0,287],[/\b350Z\b/i,2007,2009,0,306],[/\b370Z\b/i,2009,2020,0,332]
]
export function factoryPower(r){
  const year=modelYear(r),size=liters(r),hybrid=isHybrid(r)
  return factoryRatings.find(([badge,from,to,engine])=>year>=from&&year<=to&&(!engine||engine===size)&&badge.test(r.name)&&
    // "Accord 2.0" is a turbo or a hybrid. Only match the entry that says which.
    (!hybrid||/hybrid|\dh/i.test(badge.source)))?.[4]
}

// Reliability starts with the order of Consumer Reports' survey of five to ten-year-old cars, as
// published at wcpo.com. Infiniti, Mitsubishi and Suzuki are outside the published top ten.
const brands={lexus:19,toyota:18,scion:17,mazda:17,acura:16,honda:16,subaru:13,nissan:12,infiniti:11,mitsubishi:11}
const bulletin='https://static.nhtsa.gov/odi/'
const cvt=r=>r.gearbox?r.gearbox==='CVT':!/\bmanual\b/i.test(r.name+' '+(r.transmission||''))
const from=(r,first,last)=>modelYear(r)>=first&&modelYear(r)<=last
// Only defects confirmed by a recall, bulletin, warranty extension or settlement cost points.
const nissanCVT={cost:7,text:'Nissan settled claims over this CVT and extended its coverage to 84 months or 84,000 miles.',
  ask:'Ask for CVT fluid receipts and feel for shudder or delay on the test drive.'}
const defects=[
  {...nissanCVT,test:r=>cvt(r)&&(/\bAltima\b/.test(r.name)&&from(r,2013,2016)||/\bSentra\b/.test(r.name)&&from(r,2013,2017)||/\bVersa\b/.test(r.name)&&from(r,2012,2017)||/\bJuke\b/i.test(r.name)&&from(r,2013,2017)),
    source:bulletin+'tsbs/2019/MC-10167413-0001.pdf'},
  {...nissanCVT,test:r=>cvt(r)&&(/\bAltima\b/.test(r.name)&&from(r,2017,2018)||/\b(?:Sentra|Versa)\b/.test(r.name)&&from(r,2018,2019)),
    source:bulletin+'tsbs/2023/MC-10246457-0001.pdf'},
  {...nissanCVT,test:r=>cvt(r)&&(/\bMaxima\b/.test(r.name)&&from(r,2016,2018)||/\bMurano\b/.test(r.name)&&from(r,2015,2018)),
    source:'https://www.classaction.org/news/nissan-settlement-resolves-class-action-lawsuit-over-alleged-murano-maxima-transmission-defect'},
  {...nissanCVT,test:r=>cvt(r)&&(/\bRogue\b/.test(r.name)&&from(r,2014,2018)||/\bPathfinder\b/.test(r.name)&&from(r,2015,2018)),
    source:bulletin+'tsbs/2022/MC-10211969-0001.pdf'},
  {cost:2,test:r=>cvt(r)&&(/\bAltima\b/.test(r.name)&&modelYear(r)>=2019||/\b(?:Sentra|Versa)\b/.test(r.name)&&modelYear(r)>=2020||/\bMaxima\b/.test(r.name)&&modelYear(r)>=2019),
    text:'Nissan extended CVT coverage on earlier model years. This one has no such program.',
    ask:'Ask for CVT fluid receipts and feel for shudder or delay on the test drive.',source:bulletin+'tsbs/2023/MC-10246457-0001.pdf'},
  {cost:5,test:r=>/\bAltima\b/.test(r.name)&&from(r,2019,2020)&&liters(r)===2,
    text:'Engine bearings can fail on this VC-Turbo engine. Recall 25V-437 covers some cars.',
    ask:'Check the VIN for recall 25V-437 before you visit.',source:bulletin+'rcl/2025/RCLRPT-25V437-4669.pdf'},
  {cost:4,test:r=>/\b(?:Q50|Q60)\b/.test(r.name)&&from(r,2016,2018)&&liters(r)===3,
    text:'Turbo bearings can leak oil. Infiniti covers the turbos for 10 years or 120,000 miles on these years.',
    ask:'Ask an Infiniti dealer to check the VIN for turbo coverage and past replacements.',source:bulletin+'tsbs/2025/MC-11014069-0001.pdf'},
  {cost:2,test:r=>/\b(?:G35|G37|M35|M37|350Z|370Z)/i.test(r.name)&&from(r,2007,2012),
    text:'An oil gallery gasket can fail on Nissan V6 engines of this era and lower oil pressure.',
    ask:'Ask whether the gallery gasket was replaced, and have oil pressure checked warm.',source:'https://www.motor.com/wp-content/uploads/2016/01/4_FOREIGN_SERVICE_0116.pdf'},
  {cost:4,test:r=>liters(r)===1.5&&(/\bAccord\b/.test(r.name)&&from(r,2018,2026)||/\bCivic\b/.test(r.name)&&from(r,2016,2026)||/\bCR-V\b/.test(r.name)&&from(r,2017,2026)||/\bIntegra\b/.test(r.name)&&from(r,2023,2026)),
    text:'Head gaskets can fail on this 1.5L turbo. Honda covers the original gasket for 10 years or 150,000 miles.',
    ask:'Ask Honda to check the VIN for head gasket coverage, and look for lost coolant.',
    source:'https://www.theautopian.com/heres-why-honda-is-more-than-doubling-warranty-coverage-on-its-1-5t-and-hybrid-engine-head-gaskets/'},
  {cost:2,test:r=>isHybrid(r)&&(/\bAccord\b/.test(r.name)&&from(r,2018,2026)||/\bCR-V\b/.test(r.name)&&from(r,2020,2026)),
    text:'Honda extended head gasket coverage on this hybrid to 10 years or 150,000 miles.',
    ask:'Ask Honda to check the VIN for head gasket coverage.',
    source:'https://www.theautopian.com/heres-why-honda-is-more-than-doubling-warranty-coverage-on-its-1-5t-and-hybrid-engine-head-gaskets/'},
  {cost:4,test:r=>/\bAccord\b/.test(r.name)&&from(r,2008,2012)&&liters(r)===3.5,
    text:'This V6 can burn oil and misfire. The settlement coverage has ended.',
    ask:'Ask how much oil it uses between changes and whether the spark plugs fouled.',
    source:'https://topclassactions.com/lawsuit-settlements/lawsuit-news/honda-engine-misfire-class-action-settlement-gets-final-ok/'},
  {cost:2,test:r=>/\bTLX\b/.test(r.name)&&from(r,2015,2017)&&liters(r)===3.5,
    text:'Early 9-speed automatics can shift harshly. Acura released software updates, and some 2015 cars were recalled.',
    ask:'Ask for proof of the transmission software update, and check for recall 16V-640 on a 2015.',source:bulletin+'tsbs/2020/MC-10179400-0001.pdf'},
  {cost:5,test:r=>liters(r)===2.4&&(/\bCamry\b/.test(r.name)&&from(r,2007,isHybrid(r)?2011:2009)||/\bSolara\b/.test(r.name)&&from(r,2007,2008)||/\bRAV4\b/.test(r.name)&&from(r,2006,2008)||/\b(?:Corolla|Matrix)\b/.test(r.name)&&from(r,2009,2013)||/\btC\b/.test(r.name)&&from(r,2007,2010)||/\bxB\b/.test(r.name)&&from(r,2008,2015)),
    text:'This 2.4L engine can burn oil heavily. Toyota’s repair program has ended.',
    ask:'Check the dipstick yourself and ask how much oil it uses between changes.',source:bulletin+'tsbs/2015/MC-10134484-9999.pdf'},
  {cost:4,test:r=>/\bLS ?460/.test(r.name)&&from(r,2007,2012)||/\bGS ?430/.test(r.name)&&from(r,2006,2007)||/\bGS ?450h/.test(r.name)&&from(r,2007,2011)||/\bGS ?460/.test(r.name)&&from(r,2008,2011),
    text:'The brake actuator can fail, and Lexus’s 10-year coverage has ended for these years.',
    ask:'Ask whether the brake actuator was replaced, and check for ABS or brake warning lights.',source:bulletin+'tsbs/2018/MC-10142887-9999.pdf'},
  {cost:3,test:r=>/\bIS ?250\b/.test(r.name)&&from(r,2006,2010),
    text:'Carbon buildup causes rough idle on early IS 250 engines. Lexus ran a repair program in 2012.',
    ask:'Ask a Lexus dealer whether the pistons or top end were serviced for carbon.',
    source:'https://clublexus.com/articles/how-to-tuesday-dealing-with-carbon-buildup-in-your-is-250'},
  {cost:2,test:r=>isHybrid(r)&&(/\bCamry\b/.test(r.name)&&(from(r,2012,2014)||from(r,2017,2017))||/\bAvalon\b/.test(r.name)&&(from(r,2013,2015)||from(r,2017,2018))||/\bES ?300h\b/.test(r.name)&&from(r,2013,2016)),
    text:'The brake booster can fail on this hybrid. Toyota covers it for up to 10 years or 150,000 miles.',
    ask:'Ask a dealer to check the VIN for the brake booster program.',
    source:r=>bulletin+(/\bES\b/.test(r.name)?from(r,2016,2016)?'tsbs/2022/MC-10211785-9999.pdf':'tsbs/2019/MC-10165999-9999.pdf':
      modelYear(r)>=2017?'tsbs/2022/MC-10206520-9999.pdf':'tsbs/2019/MC-10166001-9999.pdf')},
  {cost:3,test:r=>/\bMazda ?6\b/i.test(r.name)&&from(r,2018,2020)&&factoryPower(r)===250||/\bCX-9\b/.test(r.name)&&from(r,2016,2020)||/\bCX-5\b/.test(r.name)&&from(r,2019,2020)&&isTurbo(r),
    text:'The cylinder head can leak coolant on this turbo engine. Mazda covers the repair for 10 years or 120,000 miles.',
    ask:'Ask Mazda to check the VIN for program CSP11, and look for coolant near the exhaust manifold.',source:bulletin+'tsbs/2024/MC-11011136-0001.pdf'},
  {cost:7,test:r=>/\bWRX\b/.test(r.name)&&from(r,2006,2014)||/\bSTI\b/i.test(r.name)&&from(r,2004,2021),
    text:'Pistons and rod bearings are a known weak point of this 2.5L turbo. Subaru settled claims on 2012 to 2017 cars.',
    ask:'Pay for a compression and leak-down test, and avoid tuned engines.',
    source:'https://topclassactions.com/lawsuit-settlements/closed-settlements/subaru-engine-failure-class-action-settlement'},
  {cost:3,test:r=>cvt(r)&&(/\b(?:Legacy|Outback)\b/.test(r.name)&&(from(r,2010,2019)||from(r,2020,2020)&&liters(r)===2.4)||/\bImpreza\b/.test(r.name)&&from(r,2012,2020)&&!/\bWRX\b/.test(r.name)||
      /\bCrosstrek\b/.test(r.name)&&from(r,2013,2019)||/\bForester\b/.test(r.name)&&from(r,2014,2020))||/\bWRX\b/.test(r.name)&&from(r,2015,2018)&&r.gearbox==='CVT',
    text:'Subaru extended CVT coverage on these cars to 10 years or 100,000 miles.',
    ask:'Ask Subaru to check the VIN for remaining CVT coverage, and ask for fluid records.',
    source:r=>bulletin+(modelYear(r)<=2015?'tsbs/2017/MC-10125885-9999.pdf':modelYear(r)<=2017?'tsbs/2018/MC-10146475-9999.pdf':
      modelYear(r)===2018?'tsbs/2018/MC-10150931-9999.pdf':'tsbs/2025/MC-11019956-0001.pdf')}
]
export function reliability(r){
  const base=brands[make(r)]??12
  const known=defects.filter(d=>d.test(r))
  const cost=Math.min(10,known.reduce((sum,d)=>sum+d.cost,0))
  // Complete service records are the best evidence that a weak point was looked after.
  const points=Math.max(0,Math.min(20,base-cost+(r.checks?.service?3:0)))
  return {points,known:known.map(({text,ask,source})=>({text,ask,source:typeof source==='function'?source(r):source})),
    label:points>=17?'Excellent':points>=14?'Good':points>=10?'Average':'Known weak points'}
}
