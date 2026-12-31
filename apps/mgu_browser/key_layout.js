'use strict';

// Fixed key positions keep the same dial focus when case or symbols change.
const letters=['1234567890','qwertyuiop','asdfghjkl@','zxcvbnm.-_'];
const marks=['!@#$%^&*()','-_=+[]{}|~',":;/?<>.,'\"","\\`@#-_+./?"];
const upper=letters.map(line=>line.toUpperCase());
function rows(caps,symbols){return symbols?marks:caps?upper:letters}
function draw(button,box,options){
    const {x,y,w,h}=box,gap=10;
    const step=(w+gap)/10,dy=(h+gap)/5;
    rows(options.caps,options.symbols).forEach((row,r)=>{
        row.split('').forEach((ch,i)=>{
            button(x+i*step,y+r*dy,step-gap,dy-gap,ch,()=>options.insert(ch),'key-'+r+'-'+i,'#292f3b')
        })
    });
    const actions=[
        ['Cancel',options.cancel,1.35],
        [!options.symbols&&options.caps?'abc':'ABC',options.changeCase,1.15,!options.symbols&&options.caps],
        [options.symbols?'Letters':'#+=',options.changeLayer,1.2,options.symbols],
        ['Space',()=>options.insert(' '),2.25],
        ['Delete',options.erase,1.2],
        ['Clear',options.clear,1.1],
        [options.submitLabel,options.submit,1.75,true]
    ];
    // Right tilt selects the last target. Always keep submit last.
    let offset=0;
    actions.forEach(([label,run,units,active],i)=>{
        button(x+offset*step,y+4*dy,units*step-gap,dy-gap,label,run,'key-action-'+i,active?'#146654':'#303845');
        offset+=units
    })
}
module.exports={rows,draw};
