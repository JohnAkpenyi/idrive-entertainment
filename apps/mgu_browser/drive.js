'use strict';
const ParkGate=require('./park_gate');
function monitor(ctx,clock) {
    const gate=new ParkGate(clock), speed='de.bmw.infotainment.vehicle.Vehicle2', gear='de.bmw.infrastructure.VehicleInformation';
    let speedSub,gearSub,selector=null,selection=null;
    function invalidate(){selector=selection=null;gate.reversing=false;gate.unavailable();}
    function setGear(){
        const votes=[selector,selection].filter(x=>x!==null);
        // Both selector signals use 2 for reverse. Conflicting signals
        // suppress the picture but cannot authorise background audio.
        gate.reversing=votes.includes('R');
        gate.parkingShift=gate.reversing&&votes.includes('P');
        gate.forward=!gate.reversing&&votes.includes('D');
        gate.reverseConfirmed=gate.reversing&&votes.every(v=>v==='R');
        gate.updateGear(votes.length&&votes.every(v=>v==='P')?'P':null);
    }
    ctx.signals.watch(speed,'1',{statusCarSpeed2:v=>gate.updateSpeed(v&&v.speedVehicleCentreOfGravity)},ctx.log,{pollMs:900}).then(s=>{speedSub=s},invalidate);
    ctx.signals.watch(gear,'1',{
        statusGearboxDrive:v=>{const g=v&&v.statusActualStageDrive;selector=g==='P'||g===1?'P':g==='R'||g===2?'R':g==='D'||g===4?'D':'other';setGear()},
        DataPowerTrain2:v=>{
            const g=v&&v.statusGearSelectionDrive;
            // The powertrain field reports the engaged forward gear, not the selector enum.
            const forward=typeof g==='string'?/^_[1-9]$/.test(g):Number.isInteger(g)&&g>=5&&g<=13;
            selection=g==='P'||g===3?'P':g==='R'||g===2?'R':forward?'D':'other';setGear()
        }
    },ctx.log,{pollMs:1000}).then(s=>{gearSub=s},invalidate);
    // Call status only. A connected phone or an unknown reading isn't a call.
    let phoneSub;
    function callState(value){
        if(value&&typeof value==='object'){
            const keys=Object.keys(value);
            if(keys.length!==1)return;
            value=value[keys[0]]
        }
        if(typeof value==='string')value=['DISCONNECTED','INCOMING','ACTIVE','DIALING','HELD'].indexOf(value.toUpperCase());
        if(!Number.isInteger(value)||value<0||value>4||gate.inCall===(value!==0))return;
        gate.inCall=value!==0;
        if(gate.onCallChange)gate.onCallChange()
    }
    try{
        const phone='de.bmw.infotainment.connectivity.telephony.ConnectivityAggregator';
        Promise.resolve(ctx.signals.watch(phone,'1',{aggregatedCallState:callState},ctx.log,{pollMs:3000}))
            .then(s=>{phoneSub=s},()=>{})
    }catch(_){} // Some older kits reject an unknown optional interface.
    return {gate, tick:()=>{
        if(phoneSub&&phoneSub.available===false)gate.inCall=false;
        if((speedSub&&!speedSub.available)||(gearSub&&!gearSub.available))invalidate();
        gate.setVisible(!gate.inCall&&!gate.reversing&&ctx.ui.isVisible('MAIN')&&(!ctx.ui.hasFocus||ctx.ui.hasFocus('MAIN')));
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
