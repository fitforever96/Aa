// Made-up maps for the tests: the receiving suite of the examples, and a hall with as many shapes and points as a map can hold.
'use strict';
const fs=require('node:fs'),path=require('node:path');
const receiving=()=>JSON.parse(fs.readFileSync(path.join(__dirname,'../examples/Receiving.json'),'utf8'));
function crowded(){
 const width=420,depth=260,objects=[],pins=[];
 const add=(kind,x,y,w,d,label='',angle=0)=>objects.push({id:'o'+objects.length,kind,x,y,w,d,label,angle});
 add('wall',width/2,1,width,2);add('wall',width/2,depth-1,width,2);add('wall',1,depth/2,depth-4,2,'',90);add('wall',width-1,depth/2,depth-4,2,'',90);
 for(let i=0;i<8;i++){add('door',30+i*50,depth-3,14,1.2,'Dock '+(i+1));add('window',30+i*50,3,20,1)}
 for(let r=0;r<4;r++)for(let c=0;c<25;c++)add('rack',20+c*13.5,40+r*38,4.5,30,'Rack '+(r*25+c+1));
 for(let i=0;i<60;i++)add('crate',20+(i%20)*17,196+Math.floor(i/20)*9,5,5,'Pallet');
 for(let i=0;i<6;i++){add('room',385,22+i*36,56,32,'Office '+(i+1));for(let k=0;k<3;k++){add('desk',368+k*17,18+i*36,8,4,'Desk');add('chair',368+k*17,23+i*36,3,3,'Chair',180)}add('plant',408,34+i*36,3,3,'Planter');add('table',378,32+i*36,10,4,'Table')}
 for(let i=0;i<10;i++){add('conveyor',60+i*30,232,26,5,'Line');add('shelf',40+i*30,245,14,4,'Shelving')}
 for(let i=0;i<12;i++)add('column',30+i*28,186,2.4,2.4,'Column');
 while(objects.length<300)add('counter',20+(objects.length%30)*11,220+(Math.floor(objects.length/30)%3)*4,8,2.6,'Counter');
 const types=['Multi-catch trap','Insect monitor','Bait station','Inspection point'];
 for(let i=0;i<500;i++){const c=i%25,r=Math.floor(i/25);pins.push({id:'p'+i,type:types[(c+r)%4],x:10+c*14+(r%2)*3,y:8+r*12.6,where:'Location '+(i+1),note:'',group:i%2?'A':'B'})}
 return {version:1,id:'crowded',title:'Meridian Works',area:'Distribution hall',width,depth,angle:-16,pitch:52,demo:false,verified:false,scope:'',source:'Fictional example',assumptions:[],objects,pins};
}
/** A small room with two devices, one of them with everything a customer and an AI must never see. */
const diner=()=>({version:1,id:'dining',title:'Birch Street Diner',area:'Dining room',width:40,depth:30,angle:-16,pitch:52,demo:false,verified:false,scope:'',source:'Manual',assumptions:[],
 objects:[{id:'w1',kind:'wall',label:'',x:20,y:1,w:36,d:.4,angle:0},{id:'t1',kind:'table',label:'Window table',x:12,y:12,w:6,d:4,angle:0},{id:'d1',kind:'door',label:'Back door',x:30,y:29,w:4,d:.5,angle:0}],
 pins:[{id:'p1',type:'Monitor',where:'Beside the window table',note:'PRIVATE key under the mat',group:'A',x:8,y:18},{id:'p2',type:'Monitor',where:'',note:'',group:'',x:26,y:20}]});
module.exports={receiving,crowded,diner};
