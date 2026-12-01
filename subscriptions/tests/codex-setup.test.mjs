import test from 'node:test';import assert from 'node:assert/strict';import React from 'react';import {create,act} from 'react-test-renderer';
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const text=node=>typeof node==='string'?node:(node.children||[]).map(text).join('');
const MODELS={models:[{slug:'gpt-a',display_name:'GPT-A',visibility:'list',supported_reasoning_levels:[{effort:'low'}]},{slug:'hidden',visibility:'hide'}]};
async function setup(platform,{signedIn}){
 Object.defineProperty(globalThis,'navigator',{value:{platform,userAgent:''},configurable:true});
 const {apply}=await import('../../plugins/codex-subscription/plugin.js?'+platform+signedIn);
 let type,cleanup,ready=false;const launches=[];
 apply({react:React,effect:f=>cleanup=f(),agents:{harness:{},register:t=>type=t},host:{serveMcp(){},spawn:async(id,o={})=>{
  launches.push({id,args:o.args||[]});let resolve;const exited=new Promise(r=>resolve=r);
  if(id!=='codex')queueMicrotask(()=>resolve(0));
  return{end:async()=>{const a=o.args;if(a[0]==='debug'){o.onStdout(JSON.stringify(MODELS));resolve(0);}else{if(signedIn)o.onStdout('Logged in using ChatGPT');resolve(signedIn?0:1);}},kill:async()=>resolve(1),exited};
 }}});
 let ui;await act(async()=>{ui=create(React.createElement(type.CreateConfiguration,{config:{model:''},onChange(){},onReadyChange:v=>ready=v}));});
 return {ui,launches,cleanup,get ready(){return ready;},type};
}
test('signed in with ChatGPT, a new Codex agent is ready on the models the sign-in lists',async()=>{
 const s=await setup('MacIntel',{signedIn:true});
 assert.equal(s.ready,true);
 assert.deepEqual(s.type.models({config:{}}).models.map(m=>m.id),['gpt-a']);
 assert(s.launches.some(l=>l.args.join(' ')==='login status'));
 await act(async()=>s.ui.unmount());s.cleanup();
});
for(const [platform,id] of [['MacIntel','install'],['Win32','install-windows']])test(`signed out on ${platform}, Install runs ${id}`,async()=>{
 const s=await setup(platform,{signedIn:false});
 assert.equal(s.ready,false);
 assert(s.ui.root.findAllByType('button').some(x=>text(x)==='Sign in with ChatGPT'));
 const install=s.ui.root.findAllByType('button').find(x=>text(x)==='Install');
 await act(async()=>{install.props.onClick();});
 assert(s.launches.some(l=>l.id===id));assert(!s.launches.some(l=>l.id===(id==='install'?'install-windows':'install')));
 if(platform==='Win32')assert.match(text(s.ui.toJSON()),/Quit Buzz and open it again/);
 await act(async()=>s.ui.unmount());s.cleanup();
});
