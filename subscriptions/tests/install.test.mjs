import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import React from 'react';
import {create,act} from 'react-test-renderer';
import {apply} from '../../plugins/claude-subscription/plugin.js';
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const text=node=>typeof node==='string'?node:(node.children||[]).map(text).join('');
const manifest=JSON.parse(readFileSync(new URL('../../plugins/claude-subscription/manifest.json',import.meta.url),'utf8'));

test('Claude Code installs with Anthropic\'s native installer, never npm, on macOS and Windows',()=>{
 const processes=Object.fromEntries(manifest.host.processes.map(p=>[p.id,p]));
 assert.deepEqual(processes.install,{id:'install',program:'bash',args:['-c','curl -fsSL https://claude.ai/install.sh | bash']});
 assert.equal(processes['install-windows'].program,'powershell');
 const script=processes['install-windows'].args.at(-1);
 assert.match(script,/^\$ErrorActionPreference = 'Stop'; irm https:\/\/claude\.ai\/install\.ps1 \| iex;/);
 // The Windows installer leaves PATH alone: the command adds %USERPROFILE%\.local\bin for this user, once, null-safely.
 assert(script.includes(String.raw`.local\bin`));assert.match(script,/'User'\)/);
 assert(!manifest.host.processes.some(p=>p.program==='npm'));
 for(const p of manifest.host.processes)for(const a of p.args||[])assert(a.length<=1024);
});

for (const [platform,id,after] of [['MacIntel','install',/Connected to your Claude subscription/],['Win32','install-windows',/Quit Buzz and open it again/]]) {
 test(`Install on ${platform} runs ${id}`,async()=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  Object.defineProperty(globalThis,'navigator',{value:{platform,userAgent:''},configurable:true});
  try{
   let type,installed=false;const spawned=[];
   apply({react:React,effect:f=>f(),agents:{harness:{},register:t=>type=t},host:{serveMcp(){},spawn:async(process,o)=>{
    spawned.push(process);let resolve;const exited=new Promise(r=>resolve=r);
    if(process!=='claude'){installed=true;queueMicrotask(()=>resolve(0));return{end:async()=>{},kill:async()=>resolve(1),exited};}
    return{end:async()=>{if(!installed){resolve(1);return;}o.onStdout(JSON.stringify({loggedIn:true,authMethod:'claude.ai',email:'person@example.test'}));resolve(0);},kill:async()=>resolve(1),exited};
   }}});
   let ui;
   await act(async()=>{ui=create(React.createElement(type.CreateConfiguration,{config:{model:'opus'},onChange(){},onReadyChange(){}}));});
   const install=ui.root.findAllByType('button').find(x=>text(x)==='Install');
   assert(install,'an Install button while Claude Code is missing');
   await act(async()=>{install.props.onClick();});
   assert(spawned.includes(id));
   assert.match(text(ui.toJSON()?.children?ui.toJSON():{children:[JSON.stringify(ui.toJSON())]}),after);
   await act(async()=>ui.unmount());
  }finally{if(previous)Object.defineProperty(globalThis,'navigator',previous);else delete globalThis.navigator;}
 });
}

for(const accepts of [true,false]) test(`Windows keeps long Claude system instructions in initialize (accepted: ${accepts})`,async()=>{
 const previous=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 Object.defineProperty(globalThis,'navigator',{value:{platform:'Win32',userAgent:''},configurable:true});
 try{
  const bigSystem='S'.repeat(25000);
  let type,cleanup,seenArgs,seenStdin,seenInit,restored=false,acknowledged=false;
  apply({react:{createElement(){}},effect:f=>cleanup=f(),agents:{harness:{
   conversation:async()=>({key:'thread'}),turnPrompt:async()=>({text:'hi',cursor:'c',restore(){restored=true;}}),
   systemPrompt:async()=>bigSystem,tools:()=>async()=>({result:{}}),reply:async()=>{}
  },register:t=>type=t},host:{resolveDirectory:async()=>'C:\\Users\\test\\.buzz',serveMcp:async()=>({url:'http://127.0.0.1:1/mcp',headers:[],close:async()=>{}}),
   spawn:async(id,o)=>{seenArgs=o.args;let resolve;const exited=new Promise(r=>resolve=r);
    return{exited,kill:async()=>resolve(1),write:async line=>{
      seenInit=JSON.parse(line);
      const ack=JSON.stringify({type:'control_response',response:{subtype:accepts?'success':'error',request_id:seenInit.request_id}})+'\n';
      o.onStdout(ack.slice(0,9));o.onStdout(ack.slice(9));
    },end:async input=>{seenStdin=JSON.parse(input);o.onStdout(JSON.stringify({type:'result',session_id:'s1',result:'ok'})+'\n');resolve(0);}};}}});
  const run=type.run({agent:{key:'a'},config:{model:'opus'},signal:new AbortController().signal,current:()=>true,acknowledged(){acknowledged=true;}});
  if(accepts)await run;else await assert.rejects(run,/initialize/);
  assert(!seenArgs.includes('--system-prompt'),'large system prompt stays off Windows argv');
  assert(!seenArgs.includes(bigSystem));
  assert.deepEqual(seenInit.request,{subtype:'initialize',systemPrompt:bigSystem});
  assert.equal(acknowledged,accepts);
  assert.equal(restored,!accepts);
  if(accepts)assert.deepEqual(seenStdin.message,{role:'user',content:'hi'});
  else assert.equal(seenStdin,undefined);
  cleanup();
 }finally{if(previous)Object.defineProperty(globalThis,'navigator',previous);else delete globalThis.navigator;}
});
