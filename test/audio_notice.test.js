'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../native/audio_notice.js'),'utf8');

function playing(t){
    t.mock.timers.enable({apis:['setTimeout']});
    class Daemon{}
    vm.runInNewContext(source,{Daemon,setTimeout,clearTimeout});
    const states=[];
    const player=Object.assign(new Daemon(),{cur:{},gen:1,ticking:true,videoOn:true,
        sawPlay:true,state:'playing',elapsed:30000,total:200000,replayingNow:()=>false,
        applyPlayerState:value=>states.push(value)});
    return {player,states,advance:ms=>t.mock.timers.tick(ms)}
}
test('brief stop reports cannot interrupt an advancing file',t=>{
    const {player,states,advance}=playing(t);
    player.onPlayerState('PLAYER_STATE_STOP');
    advance(200);player.elapsed+=200;advance(800);
    assert.deepEqual(states,[]);
    player.onPlayerState('PLAYER_STATE_STOP');
    advance(350);player.onPlayerState('PLAYER_STATE_PLAY');advance(800);
    assert.deepEqual(states,['PLAYER_STATE_PLAY'])
});
test('a persistent stop is forwarded once, without retrying the source',t=>{
    const {player,states,advance}=playing(t);
    player.onPlayerState('PLAYER_STATE_STOP');advance(500);
    player.onPlayerState('PLAYER_STATE_STOP');advance(149);
    assert.deepEqual(states,[]);
    advance(1);advance(3000);assert.deepEqual(states,['PLAYER_STATE_STOP'])
});
test('a call, pause, replacement track or terminated session invalidates a delayed stop',t=>{
    const {player,states,advance}=playing(t);
    for(const change of [{paused:true},{cur:{}},{gen:2},{ticking:false}]){
        player.onPlayerState('PLAYER_STATE_STOP');
        Object.assign(player,change);advance(700);player.paused=false
    }
    assert.deepEqual(states,[])
});
test('end of file and handoff reports are processed immediately',t=>{
    const {player,states,advance}=playing(t);
    player.videoOn=false;player.onPlayerState('PLAYER_STATE_STOP');
    player.videoOn=true;player.elapsed=player.total-500;player.onPlayerState('PLAYER_STATE_STOP');
    assert.equal(states.length,2);advance(800);assert.equal(states.length,2)
});
