'use strict';
// Explains why the browser backend cannot be reached, from the status the
// runtime launcher writes. Read-only; '' when there is nothing to report.
const fs=require('fs');
const STATUS='/run/mgu-browser/status.json';
function explain(io){
    io=io||fs;let s=null;
    try{const text=io.readFileSync(STATUS,'utf8');if(text.length<4096)s=JSON.parse(text);}catch(e){s=null;}
    if(!s||typeof s.state!=='string'){
        try{io.statSync('/var/opt/mgu-browser/current')}catch(e){return 'Install the Browser runtime from MGU Store.'}
        return 'Browser service is starting.'
    }
    const age=Date.now()-Date.parse(s.at);
    if(!Number.isFinite(age)||age>90000||age< -30000)return 'Browser status expired. Check MGU Store.';
    switch(s.state){
        case 'preparing':return 'Preparing the browser runtime…';
        case 'setup_failed':return 'Browser setup failed. Check MGU Store.';
        case 'waiting_for_app':return 'Restart iDrive to register the app.';
        case 'starting':return 'Starting the browser…';
        case 'backend_launch_failed':return 'Browser failed to start. Check MGU Store.';
        case 'backend_exited':return 'Browser stopped. Restarting…';
        case 'stopped':return 'Browser stopped. Restart iDrive.';
        case 'running':return 'Connecting to the browser…';
    }
    return '';
}
module.exports={explain,STATUS};
