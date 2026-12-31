/* Made-up drawings, for trying the editor out by itself and for its tests. They are never part of the app's editor. */
(function(root){
  'use strict';
  const scopes={works:'The plan covers both loading doors, the storage aisles and the staff entrance. A separate monitor covers the break room sink.',
    hotel:'Six floor drains behind the lobby bar are marked for inspection before opening.',
    warehouse:'Two alternating routes cover the exterior perimeter. Each group includes 40 stations.',
    office:'Monitor the kitchenette and the main entrance. Review marked locations with the site contact.'};
  function drawing(kind){
    let m;
    if(kind==='works'){
      // A complete mixed-use example, assembled only from editable primitives.
      const objects=[],pins=[];
      const add=(kind,x,y,w,d,label='',angle=0)=>objects.push({kind,x,y,w,d,label,angle});
      const wall=(x,y,l,angle=0,kind='wall',label='')=>add(kind,x,y,l,.42,label,angle);
      wall(24, .3, 47.6);wall(60,.3,24,0,'window','North windows');
      wall(.3,20,39.6,90);wall(71.7,19.8,39.6,90);
      wall(47,9,17.4,90);wall(47,32,15.5,90);
      wall(59.3,21,24.6);wall(54,39.7,14);wall(68.5,39.7,6.5);
      wall(63.2,39.7,4.4,0,'door','Staff entrance');
      wall(3,39.7,5.6);wall(11,39.7,10,0,'door','Receiving door');
      wall(23.5,39.7,15);wall(36,39.7,10,0,'door','Dispatch door');wall(44,39.7,6);
      add('room',23.6,20,46,39,'Receiving');add('room',59.4,10.6,23.6,20,'Break room');
      add('room',59.4,30.3,23.6,18,'Office');
      for(let j=0;j<3;j++){
        add('rack',11+j*12,14.4,18,4.3,'Pallet rack '+(j+1),90);
        for(let i=0;i<=j;i++)add('crate',18+j*9+(i%2)*3.2,29.7+Math.floor(i/2)*3.3,3,3,'Shipping crate');
      }
      add('counter',55,3,12,3.6,'Counter');add('sink',63.7,3,4.8,3.5,'Sink');add('fridge',68.2,3,3.5,3.8,'Refrigerator');
      add('table',59,13,9,4.2,'Lunch table');
      for(const x of [56,59,62])for(const y of [9.6,16.4])add('chair',x,y,2.1,2.1,'Chair',y>13?180:0);
      for(const x of [53.3,63]){add('desk',x,28.1,7.4,3.4,'Desk');add('chair',x,31.2,2.8,2.6,'Task chair',180)}
      add('plant',69.3,24,2.5,2.5,'Planter');add('shelf',53,38.4,8,1.7,'Files');
      function pin(type,x,y,where,note){pins.push({type,x,y,where,note,group:''})}
      pin('Multi-catch trap',4.4,38.1,'Receiving door, left side','Keep the dock approach clear.');
      pin('Multi-catch trap',42.5,38.1,'Dispatch door, right side','Confirm the door clears the trap.');
      pin('Multi-catch trap',1.3,7,'West wall beside the first rack','Check access with the dock lead.');
      pin('Insect monitor',45.7,6,'East end of the storage aisle','Check behind the end guard.');
      pin('Insect monitor',66.3,5.5,'Between sink and refrigerator','Confirm cabinet access.');
      pin('Inspection point',67.1,38.3,'Staff entrance, hinge side','Inspect the door sweep with the site lead.');
      m={title:'Mariner Works',area:'Receiving suite',width:72,depth:40,angle:-15,pitch:53,objects,pins};
    }else if(kind==='warehouse'){
      m=root.Planner.make('site','Northline Demo Packaging','Exterior perimeter','80 bait stations around the perimeter');
      m.pins.forEach((p,i)=>{p.group=i<40?'A':'B';p.note='Confirm the correct route before servicing.';});
    }else if(kind==='office'){
      m=root.Planner.make('office','Meridian Works','Office suite','two monitors by the sink and one trap near the entrance');
    }else{
      m=root.Planner.make('hotel','Velaire Hotel','Lobby bar','6 floor drains behind the bar');
      m.pins.forEach((p,i)=>{p.note='Position '+(i+1)+' from the left on the plan.';});
    }
    m.assumptions=['Fictional example. Positions and dimensions are illustrative.'];
    return m;
  }
  root.Examples=Object.freeze({
    drawing,
    map:kind=>root.Model.normalize({...drawing(kind),scope:scopes[kind],source:'Fictional example',demo:true}),
    proposals:['Mariner Works','Meridian Works','Northline Demo Packaging','Velaire Hotel']
  });
})(globalThis);
