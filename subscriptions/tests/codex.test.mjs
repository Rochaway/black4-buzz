import test from 'node:test';import assert from 'node:assert/strict';import {apply} from '../../plugins/codex-subscription/plugin.js';
import manifest from '../../plugins/codex-subscription/manifest.json' with {type:'json'};
const MODELS={models:[{slug:'gpt-a',display_name:'GPT-A',visibility:'list',supported_reasoning_levels:[{effort:'low'},{effort:'high'}]},{slug:'hidden',visibility:'hide',supported_reasoning_levels:[]}]};
/** A Codex that answers `login status`, `debug models` and `exec` turns as JSON lines, recording each launch. */
function codex({fail=false,signedIn=true}={}){
 const launches=[],stdins=[],replies=[];let type,cleanup,closed=0;
 apply({react:{createElement(){}},effect:f=>cleanup=f(),agents:{harness:{conversation:async()=>({key:'thread'}),turnPrompt:async()=>({text:'hello',cursor:'c',restore(){}}),systemPrompt:async()=>'Buzz instructions',tools:()=>async()=>({result:{}}),reply:async(a,c,t)=>replies.push(t)},register:t=>type=t},
  host:{resolveDirectory:async()=>'/tmp',serveMcp:async()=>({url:'http://127.0.0.1:1/mcp',headers:[{name:'Authorization',value:'Bearer "x"'}],close:async()=>closed++}),spawn:async(id,o)=>{
  launches.push({id,...o});let resolve;const exited=new Promise(r=>resolve=r);const out=e=>o.onStdout?.(JSON.stringify(e)+'\n');
  return {exited,kill:async()=>resolve(1),write:async()=>{},end:async input=>{
   const a=o.args||[];
   if(a[0]==='login'&&a[1]==='status'){if(signedIn)o.onStdout('Logged in using ChatGPT\n');resolve(signedIn?0:1);return;}
   if(a[0]==='debug'){o.onStdout(JSON.stringify(MODELS));resolve(0);return;}
   stdins.push(input);out({type:'thread.started',thread_id:'thread-1'});out({type:'item.completed',item:{type:'error',message:'a config warning'}});
   if(fail){out({type:'turn.failed',error:{message:'unexpected status 401 Unauthorized'}});resolve(1);return;}
   out({type:'item.completed',item:{type:'agent_message',text:'thinking out loud'}});out({type:'item.completed',item:{type:'agent_message',text:'done'}});out({type:'turn.completed'});resolve(0);
  }};}}});
 return {get type(){return type;},launches,stdins,replies,get closed(){return closed;},cleanup:()=>cleanup()};
}
const turn=(t,config={model:'gpt-a',effort:'high'})=>t.type.run({agent:{key:'agent'},config,signal:new AbortController().signal,current:()=>true});
test('a Codex turn runs codex exec with Buzz tools, instructions on stdin, and resumes its thread next time',async()=>{
 const t=codex();await turn(t);await turn(t);
 const [first,second]=t.launches;
 assert.equal(first.id,'codex');assert.deepEqual(first.args.slice(0,2),['exec','--json']);
 assert(first.args.includes('--dangerously-bypass-approvals-and-sandbox'));
 assert(first.args.includes('mcp_servers.buzz.url="http://127.0.0.1:1/mcp"'));
 assert(first.args.includes('mcp_servers.buzz.http_headers={"Authorization"="Bearer \\"x\\""}'));
 assert.deepEqual(first.args.slice(first.args.indexOf('-m'),first.args.indexOf('-m')+2),['-m','gpt-a']);
 assert(first.args.includes('model_reasoning_effort="high"'));
 assert.equal(first.args.at(-1),'-');assert(!first.args.some(a=>a.includes('Buzz instructions')),'instructions never on the command line');
 assert.equal(t.stdins[0],'Buzz instructions\n\nhello');
 assert.deepEqual(second.args.slice(0,3),['exec','resume','--json']);assert.deepEqual(second.args.slice(-2),['thread-1','-']);
 assert.deepEqual(t.replies,['done','done']);assert.equal(t.closed,2);
 assert(t.launches.every(l=>l.env.OPENAI_API_KEY===null&&l.env.CODEX_API_KEY===null),'the subscription pays, never a key');
 t.cleanup();
});
test('a refused sign-in says to sign in with ChatGPT, and nothing is replied',async()=>{
 const t=codex({fail:true});await assert.rejects(turn(t),/not signed in. Sign in with ChatGPT/);assert.deepEqual(t.replies,[]);t.cleanup();
});
test('manifest installs Codex with OpenAI’s standalone installers, never npm, and with PowerShell on Windows',()=>{
 const p=Object.fromEntries(manifest.host.processes.map(x=>[x.id,x]));
 assert.equal(p.codex.program,'codex');
 assert.match(p.install.args.join(' '),/chatgpt\.com\/codex\/install\.sh/);
 assert.equal(p['install-windows'].program,'powershell');assert.match(p['install-windows'].args.at(-1),/chatgpt\.com\/codex\/install\.ps1/);
 assert(!JSON.stringify(manifest).includes('npm'));
 for(const x of manifest.host.processes)for(const a of x.args||[])assert(a.length<=1024);
});
