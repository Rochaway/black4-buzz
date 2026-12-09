register(async(delivery,conversation,runtime,settings)=>{
 if(disposed||delivery.signal.aborted||!delivery.current())return;
 let c,client,consumed=false,stopped=false,text='',answering=false;
 const stop=async()=>{stopped=true;await client?.close();};
 delivery.signal.addEventListener('abort',stop,{once:true});delivery.interruptible?.(stop);
 try{
  c=await context(delivery,conversation,runtime,settings);
  if(stopped||disposed||delivery.signal.aborted||!delivery.current())return;
  // No model of its own: the agent runs the one Antigravity picks for this
  // account (plans list different models), so nothing is set or confirmed.
  const model=delivery.model||delivery.config?.model||'',effort=delivery.effort||delivery.config?.effort;
  client=await rpc([],{cwd:c.cwd,allowTools:true,onUpdate:u=>{if(answering&&u?.sessionUpdate==='agent_message_chunk'&&u.content?.text){text+=u.content.text;if(text.length>8000000)void stop();}}});
  c.onActivity(()=>client.touch());
  if(stopped||disposed||delivery.signal.aborted){await stop();return;}
  await client.request('initialize',{protocolVersion:1,clientCapabilities:{}});
  const params={cwd:c.cwd,mcpServers:[{type:'http',name:'buzz',url:c.server.url,headers:c.server.headers}]};
  let session;
  try{session=c.previous?await client.request('session/load',{...params,sessionId:c.previous.id}):await client.request('session/new',params);}
  catch(error){if(/authentication required|not logged in/i.test(String(error.message||error)))throw new Error('Sign in to Google in this agent\u2019s Settings.');throw error;}
  const id=c.previous?.id||session?.sessionId;
  if(!id)throw new Error('Antigravity did not create a session.');
  // Antigravity confirms each choice in its answer; a model or Thinking level
  // it does not confirm stops the turn before anything is sent to a model.
  if(model){const selected=await client.request('session/set_config_option',{sessionId:id,configId:'model',value:model});
   if(!selected.configOptions?.some(o=>o.id==='model'&&o.currentValue===model))throw new Error('Antigravity did not confirm the model '+model+'.');}
  if(effort){const thought=await client.request('session/set_config_option',{sessionId:id,configId:'thought_level',value:effort});
   if(!thought.configOptions?.some(o=>o.id==='thought_level'&&o.currentValue===effort))throw new Error('Antigravity did not confirm the Thinking level '+effort+'.');}
  delivery.acknowledged?.();consumed=true;
  // session/load replays the whole conversation as agent_message_chunk updates (ACP): only
  // this prompt's answer is the reply, or every turn re-posts the thread's history before it.
  text='';answering=true;
  const result=await client.request('session/prompt',{sessionId:id,prompt:[{type:'text',text:c.system+'\n\n'+c.prompt.text}]},PROMPT_TIMEOUT);
  if(stopped||delivery.signal.aborted||!delivery.current())return;
  if(result.stopReason!=='end_turn')throw new Error('Antigravity stopped: '+result.stopReason);
  usageStore.record(delivery.agent, spec.provider, result.usage);
  c.remember(id);
  if(!c.finalSent()&&text.trim())await kit.reply(delivery.agent,conversation,text);
 }catch(error){runtime.sessions.delete(conversation.key);if(!stopped)throw error;}
 finally{delivery.signal.removeEventListener('abort',stop);if(stopped)runtime.sessions.delete(conversation.key);if(c&&!consumed)c.prompt.restore();try{await client?.close();}finally{await c?.server.close();}}
});
