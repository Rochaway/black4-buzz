import test from 'node:test';import assert from 'node:assert/strict';import React from 'react';import {create,act} from 'react-test-renderer';
import {readFileSync} from 'node:fs';
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const manifest=JSON.parse(readFileSync(new URL('../../plugins/claude-subscription/manifest.json',import.meta.url),'utf8'));
const text=node=>typeof node==='string'?node:(node.children||[]).map(text).join('');
test('manifest installs Claude Code with Anthropic’s native installers, never npm, and with PowerShell on Windows',()=>{
 const p=Object.fromEntries(manifest.host.processes.map(x=>[x.id,x]));
 assert.equal(p.claude.program,'claude');
 assert.equal(p.install.program,'bash');assert.match(p.install.args.join(' '),/claude\.ai\/install\.sh/);
 assert.equal(p['install-windows'].program,'powershell');assert.match(p['install-windows'].args.at(-1),/claude\.ai\/install\.ps1/);
 assert(!JSON.stringify(manifest).includes('npm'));
});
for(const [platform,id] of [['MacIntel','install'],['Win32','install-windows']])test(`signed out on ${platform}, Install runs ${id}`,async()=>{
 Object.defineProperty(globalThis,'navigator',{value:{platform,userAgent:''},configurable:true});
 const {apply}=await import('../../plugins/claude-subscription/plugin.js?install-'+platform);
 let type,cleanup;const launches=[];
 apply({react:React,effect:f=>cleanup=f(),agents:{harness:{},register:t=>type=t},host:{serveMcp(){},spawn:async(pid,o={})=>{
  launches.push(pid);let resolve;const exited=new Promise(r=>resolve=r);
  if(pid!=='claude')queueMicrotask(()=>resolve(0));
  return{end:async()=>{o.onStdout?.(JSON.stringify({loggedIn:false}));resolve(1);},kill:async()=>resolve(1),exited};
 }}});
 let ui;await act(async()=>{ui=create(React.createElement(type.CreateConfiguration,{config:{model:'opus'},onChange(){},onReadyChange(){}}));});
 const install=ui.root.findAllByType('button').find(x=>text(x)==='Install');
 assert(install,'an Install button');
 await act(async()=>{install.props.onClick();});
 assert(launches.includes(id));assert(!launches.includes(id==='install'?'install-windows':'install'));
 if(platform==='Win32')assert.match(text(ui.toJSON()),/Quit Buzz and open it again/);
 await act(async()=>ui.unmount());cleanup();
});
