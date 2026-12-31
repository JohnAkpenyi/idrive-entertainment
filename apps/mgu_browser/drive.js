'use strict';
const ParkGate=require('./park_gate');
function monitor(ctx,clock) {
    const gate=new ParkGate(clock), speed='de.bmw.infotainment.vehicle.Vehicle2', gear='de.bmw.infrastructure.VehicleInformation';
    let speedSub,gearSub,selector=null,selection=null;
    function invalidate(){selector=selection=null;gate.unavailable();}
    function setGear(){
        const votes=[selector,selection].filter(x=>x!==null);
        gate.updateGear(votes.length&&votes.every(Boolean)?'P':null);
    }
    ctx.signals.watch(speed,'1',{statusCarSpeed2:v=>gate.updateSpeed(v&&v.speedVehicleCentreOfGravity)},ctx.log,{pollMs:900}).then(s=>{speedSub=s},invalidate);
    ctx.signals.watch(gear,'1',{
        statusGearboxDrive:v=>{const g=v&&v.statusActualStageDrive;selector=g==='P'||g===1;setGear()},
        DataPowerTrain2:v=>{const g=v&&v.statusGearSelectionDrive;selection=g==='P'||g===3;setGear()}
    },ctx.log,{pollMs:1000}).then(s=>{gearSub=s},invalidate);
    return {gate, tick:()=>{
        if((speedSub&&!speedSub.available)||(gearSub&&!gearSub.available))invalidate();
        gate.setVisible(ctx.ui.isVisible('MAIN')&&(!ctx.ui.hasFocus||ctx.ui.hasFocus('MAIN')));
        return gate.check().allowed;
    }};
}
function move(buttons,index,direction) {
    const item=buttons[index];if(!item)return 0;
    let best=index,score=Infinity;
    for(let i=0;i<buttons.length;i++){
        const b=buttons[i],x=b.x+b.w/2-item.x-item.w/2,y=b.y+b.h/2-item.y-item.h/2;
        const vertical=direction==='up'||direction==='down';
        const along=(vertical?y:x)*(['up','left'].includes(direction)?-1:1);
        const across=Math.abs(vertical?x:y);
        if(along>4&&across<along*2.5&&along+across*2<score){best=i;score=along+across*2;}
    }
    return best;
}
module.exports={monitor,move};
