register(async(delivery,conversation,runtime,settings)=>{
 if(disposed||delivery.signal.aborted||!delivery.current())return;
 let c,process,closing,consumed=false,stopped=false;
 const close=()=>closing??=process?.kill();
 const stop=async()=>{stopped=true;await close();};
 delivery.signal.addEventListener('abort',stop,{once:true});delivery.interruptible?.(stop);
 try{
  c=await context(delivery,conversation,runtime,settings);
  if(stopped||disposed||delivery.signal.aborted||!delivery.current())return;
  const model=delivery.model||delivery.config?.model||spec.defaultModel,effort=delivery.effort||delivery.config?.effort;
  // Windows caps CreateProcessW command lines at 32,767 chars; move very large system prompts to stdin there.
  const inlineSystem=windows&&c.system.length>24000;
  const args=['-p','--output-format','json','--permission-mode','dontAsk','--tools','default','--allowedTools','Read,Glob,Grep,Bash,Edit,Write,WebFetch,WebSearch,mcp__buzz','--strict-mcp-config','--mcp-config',JSON.stringify({mcpServers:{buzz:{type:'http',url:c.server.url,headers:Object.fromEntries(c.server.headers.map(h=>[h.name,h.value]))}}}),...(inlineSystem?[]:['--system-prompt',c.system]),'--model',model];
  if(effort)args.push('--effort',effort);if(c.previous)args.push('--resume',c.previous.id);
  let stdout='';process=await spawn(args,{cwd:c.cwd,onStdout:s=>{stdout+=s;if(stdout.length>8000000)void stop();}});
  if(stopped||disposed||delivery.signal.aborted){await stop();return;}
  delivery.acknowledged?.();await process.end(inlineSystem?c.system+'\n\n'+c.prompt.text:c.prompt.text);consumed=true;
  const code=await process.exited;if(stopped)return;if(code!==0)throw new Error('Claude could not finish. Check your subscription connection in Settings.');
  const result=JSON.parse(stdout);if(result.is_error||!result.session_id)throw new Error('Claude did not complete successfully.');
  if (!delivery.signal.aborted && delivery.current()) c.remember(result.session_id);
  if(!c.finalSent()&&delivery.current()&&!delivery.signal.aborted&&result.result?.trim())await kit.reply(delivery.agent,conversation,result.result);
 }catch(error){runtime.sessions.delete(conversation.key);if(!stopped)throw error;}
 finally{delivery.signal.removeEventListener('abort',stop);if(stopped)runtime.sessions.delete(conversation.key);if(c&&!consumed)c.prompt.restore();try{await close();}finally{await c?.server.close();}}
});
