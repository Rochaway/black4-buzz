// Claude's streaming protocol can carry system instructions without putting
// them on the Windows command line. Wait for initialize before sending a turn.
function claudePromptStream() {
 let pending = '', result, confirm;
 const initialized = new Promise(resolve => { confirm = resolve; });
 function read(chunk) {
  pending += chunk;
  let end;
  while ((end = pending.indexOf('\n')) >= 0) {
   const line = pending.slice(0, end).trim();
   pending = pending.slice(end + 1);
   if (!line) continue;
   if (line.length > 8000000) throw new Error('Claude protocol message exceeded limit');
   const message = JSON.parse(line);
   if (message.type === 'control_response' && message.response?.request_id === 'buzz-init') {
    confirm(message.response.subtype === 'success');
   }
   if (message.type === 'result') result = message;
  }
  if (pending.length > 8000000) throw new Error('Claude protocol message exceeded limit');
 }
 return { read, initialized, result: () => result };
}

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
  const stream = windows && c.system.length > 24000 ? claudePromptStream() : null;
  const promptArgs = stream
   ? ['--input-format','stream-json','--output-format','stream-json','--verbose','--system-prompt-snapshot','off']
   : ['--output-format','json','--system-prompt',c.system];
  const args=['-p',...promptArgs,'--permission-mode','dontAsk','--tools','default','--allowedTools','Read,Glob,Grep,Bash,Edit,Write,WebFetch,WebSearch,mcp__buzz','--strict-mcp-config','--mcp-config',JSON.stringify({mcpServers:{buzz:{type:'http',url:c.server.url,headers:Object.fromEntries(c.server.headers.map(h=>[h.name,h.value]))}}}),'--model',model];
  if(effort)args.push('--effort',effort);if(c.previous)args.push('--resume',c.previous.id);
  let stdout='', protocolError=false;
  process=await spawn(args,{cwd:c.cwd,onStdout:chunk=>{
   if(!stream){stdout+=chunk;if(stdout.length>8000000)void stop();return;}
   try{stream.read(chunk);}catch{protocolError=true;void close();}
  }});
  if(stopped||disposed||delivery.signal.aborted||!delivery.current()){await stop();return;}
  let input=c.prompt.text;
  if(stream){
   const frame={type:'control_request',request_id:'buzz-init',request:{subtype:'initialize',systemPrompt:c.system}};
   await process.write(JSON.stringify(frame)+'\n');
   let timer;
   try{
    const initialized=await Promise.race([stream.initialized,process.exited.then(()=>false),
     new Promise(resolve=>{timer=setTimeout(()=>resolve(false),30000);})]);
    if(stopped||disposed||delivery.signal.aborted||!delivery.current())return;
    if(!initialized||protocolError)throw new Error('Claude could not initialize the Buzz system instructions.');
   }finally{clearTimeout(timer);}
   input=JSON.stringify({type:'user',session_id:'',parent_tool_use_id:null,message:{role:'user',content:c.prompt.text}})+'\n';
  }
  delivery.acknowledged?.();await process.end(input);consumed=true;
  const code=await process.exited;if(stopped)return;if(code!==0||protocolError)throw new Error('Claude could not finish. Check your subscription connection in Settings.');
  const result=stream?stream.result():JSON.parse(stdout);if(!result||result.is_error||!result.session_id)throw new Error('Claude did not complete successfully.');
  usageStore.record(delivery.agent, spec.provider, result.usage);
  if (!delivery.signal.aborted && delivery.current()) c.remember(result.session_id);
  if(!c.finalSent()&&delivery.current()&&!delivery.signal.aborted&&result.result?.trim())await kit.reply(delivery.agent,conversation,result.result);
 }catch(error){runtime.sessions.delete(conversation.key);if(!stopped)throw error;}
 finally{delivery.signal.removeEventListener('abort',stop);if(stopped)runtime.sessions.delete(conversation.key);if(c&&!consumed)c.prompt.restore();try{await close();}finally{await c?.server.close();}}
});
