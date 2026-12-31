'use strict';
// mgu-render/1 VIDEO and DROP_VIDEO. The pinned kit predates these commands.
const path='/dev/shm/mgu-video-entertainment';
const id=1;
function packet(type,body){
    const len=(body.length+3)&~3,b=Buffer.alloc(len+8);
    b.writeUInt32LE(type,0);b.writeUInt32LE(len,4);body.copy(b,8);return b
}
const key=Buffer.alloc(4);key.writeUInt32LE(id,0);
const attach=packet(13,Buffer.concat([key,Buffer.from(path+'\0')]));
const detach=packet(14,key);
function surface(display,stat){
    const inspect=stat||require('fs').statSync;
    let last=null;
    function drop(){
        if(last&&last.gpu.ready&&last.gpu.sock===last.sock)last.gpu._write(detach);
        last=null
    }
    function sync(){
        const g=display.gpu;
        let info;
        try{info=inspect(path)}catch(_){}
        if(!info||!info.isFile()||!g||!g.native||!g.ready||!display.active('MAIN')){
            drop();return false
        }
        if(!last||last.ino!==info.ino||last.sock!==g.sock||last.place!==display.place){
            drop();g._write(attach);last={gpu:g,sock:g.sock,ino:info.ino,place:display.place}
        }
        return true
    }
    function draw(c,height,width=1600){
        if(!last||last.gpu!==display.gpu||!last.gpu.ready||!display.active('MAIN'))return;
        c._grow(7);
        const i=c.n;c.u[i]=19;c.f[i+1]=0;c.f[i+2]=0;c.f[i+3]=width;
        c.f[i+4]=height;c.f[i+5]=0;c.u[i+6]=id;c.n+=7
    }
    return {drop,sync,draw}
}
module.exports=surface;
