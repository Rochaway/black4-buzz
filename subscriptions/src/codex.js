// One turn is one `codex exec --json` (or `exec resume` of the conversation's
// thread), with Buzz's tools as Codex's `buzz` MCP server. Buzz's instructions
// and the turn go in on stdin, never on the command line, which Windows caps
// at 32,767 characters. The reply is Codex's last agent message.
register(async(delivery,conversation,runtime,settings)=>{
 if(disposed||delivery.signal.aborted||!delivery.current())return;
 let c,process,closing,consumed=false,stopped=false;
 const close=()=>closing??=process?.kill();
 const stop=async()=>{stopped=true;await close();};
 delivery.signal.addEventListener('abort',stop,{once:true});delivery.interruptible?.(stop);
 try{
  c=await context(delivery,conversation,runtime,settings);
  if(stopped||disposed||delivery.signal.aborted||!delivery.current())return;
  const model=delivery.model||delivery.config?.model||accountModel,effort=delivery.effort||delivery.config?.effort;
  const toml=s=>JSON.stringify(String(s));
  const args=['exec',...(c.previous?['resume']:[]),'--json','--skip-git-repo-check','--dangerously-bypass-approvals-and-sandbox',
   '-c','mcp_servers.buzz.url='+toml(c.server.url),
   '-c','mcp_servers.buzz.http_headers={'+c.server.headers.map(h=>toml(h.name)+'='+toml(h.value)).join(',')+'}'];
  if(model)args.push('-m',model);if(effort)args.push('-c','model_reasoning_effort='+toml(effort));
  if(c.previous)args.push(c.previous.id);args.push('-');
  let buffer='',thread='',text='',failure='',usage;
  const line=l=>{let e;try{e=JSON.parse(l);}catch{return;}
   if(e.type==='thread.started'&&e.thread_id)thread=e.thread_id;
   else if(e.type==='item.completed'&&e.item?.type==='agent_message'&&typeof e.item.text==='string')text=e.item.text;
   else if(e.type==='turn.completed')usage=e.usage;
   else if(e.type==='turn.failed')failure=e.error?.message||'the turn failed';
   else if(e.type==='error'&&e.message)failure=e.message;};
  process=await spawn(args,{cwd:c.cwd,onStdout:s=>{buffer+=s;if(buffer.length>8000000){void stop();return;}let i;while((i=buffer.indexOf('\n'))>=0){const l=buffer.slice(0,i);buffer=buffer.slice(i+1);if(l.trim())line(l);}}});
  if(stopped||disposed||delivery.signal.aborted){await stop();return;}
  delivery.acknowledged?.();await process.end(c.system+'\n\n'+c.prompt.text);consumed=true;
  const code=await process.exited;if(stopped)return;if(buffer.trim())line(buffer);
  if(failure||code!==0)throw new Error(/401|unauthori[sz]ed|sign in|log ?in/i.test(failure)?'Codex is not signed in. Sign in with ChatGPT in this agent’s Settings.':'Codex could not finish'+(failure?': '+failure.slice(0,300):'. Check your ChatGPT sign-in in Settings.'));
  if(!thread)throw new Error('Codex did not start a session.');
  usageStore.record(delivery.agent, spec.provider, usage);
  if(!delivery.signal.aborted&&delivery.current())c.remember(thread);
  if(!c.finalSent()&&delivery.current()&&!delivery.signal.aborted&&text.trim())await kit.reply(delivery.agent,conversation,text);
 }catch(error){runtime.sessions.delete(conversation.key);if(!stopped)throw error;}
 finally{delivery.signal.removeEventListener('abort',stop);if(stopped)runtime.sessions.delete(conversation.key);if(c&&!consumed)c.prompt.restore();try{await close();}finally{await c?.server.close();}}
});
