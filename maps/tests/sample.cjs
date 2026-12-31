// Render a fictional two-area PDF directly from the built editor. No external network or provider calls.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||undefined});
 try{
  const page=await browser.newPage({viewport:{width:1450,height:900}});
  await page.goto(pathToFileURL(path.join(__dirname,'../dist/index.html')).href);
  const {content,sections}=await page.evaluate(async()=>{
   await document.fonts.ready;
   const m=JSON.parse(localStorage.getItem('ps3d.v1')).all[0],a=Model.normalize(m);
   const b=Model.normalize({...Planner.draft('An exterior warehouse with six bait stations around the perimeter.'),demo:true,title:a.title,area:'Building perimeter',source:'Fictional example',scope:'Six proposed exterior stations cover the north and south walls and both ends of the building. We will confirm access and exact placement during the site walk.'});
   b.pins=[[43,20,'North wall, west end'],[195,20,'North wall, east end'],[216,60,'East wall, facing staff parking'],[192,93,'South wall, east loading area'],[45,93,'South wall, west loading area'],[22,60,'West wall, facing the tree line']].map(([x,y,where])=>({id:Model.id(),x,y,type:'Bait station',where,group:'',note:''}));
   b.assumptions=['Fictional example. Verify the perimeter on site.'];
   const maps=[a,b];
   for(const m of maps){const errors=Model.check(m);if(errors.length)throw Error(errors[0])}
   const bytes=await MapPDF.create({maps,proposalTitle:a.title,render:MapScene.render});
   let out='';for(let i=0;i<bytes.length;i+=8192)out+=String.fromCharCode(...bytes.subarray(i,i+8192));
   return {content:btoa(out),sections:maps};
  });
  const dest=process.argv[2]||'Placement-Map-Sample.pdf';
  fs.writeFileSync(dest,Buffer.from(content,'base64'));
  if(process.argv[3]){fs.mkdirSync(process.argv[3],{recursive:true});sections.forEach((m,i)=>fs.writeFileSync(path.join(process.argv[3],['Receiving','Perimeter'][i]+'.json'),JSON.stringify(m,null,2)))}
  console.log('Saved',dest);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
