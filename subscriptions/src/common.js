const {agents, host, react: R} = ctx, h = R.createElement, kit = agents.harness;
if (!kit || !host.spawn || !host.serveMcp) throw new Error('Update Buzz desktop to use subscription agents.');
const processes = new Set(), runtimes = new Map(), listeners = new Set();
let disposed = false, checking = null, loginProcess = null, loginOutput = '';
const providerName={claude:'Claude',grok:'Grok',gemini:'Gemini',codex:'Codex'}[spec.provider];
// Windows has neither bash nor npm's shims for Buzz to start, so a provider may install there with PowerShell instead.
const windows=/^Win/i.test(globalThis.navigator?.userAgentData?.platform ?? globalThis.navigator?.platform ?? '');
let account = {state:'unchecked', message:'Check your subscription account on this computer.'};
let observedQuota = null, readingQuota = null;
let choices = spec.provider === 'claude' ? ['opus','sonnet','fable'].map(id=>({id,label:id,efforts:['low','medium','high','xhigh','max']})) : [];
// The model the account runs when an agent names none: Antigravity's own pick
// for it (its session's current model), known once the account is checked.
// Plans list different models, so a new Gemini agent names none.
let accountModel = '';
const unnamedModel = () => ['gemini','codex'].includes(spec.provider) ? '' : spec.defaultModel;
// The subscription pays, never a key or a cloud project that happens to be in the environment.
const env = {claude:{ANTHROPIC_API_KEY:null,ANTHROPIC_AUTH_TOKEN:null,ANTHROPIC_BASE_URL:null,CLAUDE_CODE_OAUTH_TOKEN:null,CLAUDE_CODE_USE_BEDROCK:null,CLAUDE_CODE_USE_VERTEX:null,CLAUDE_CODE_USE_FOUNDRY:null},
 grok:{XAI_API_KEY:null,GROK_API_KEY:null},
 gemini:{GEMINI_API_KEY:null,GOOGLE_API_KEY:null,AGY_ADC_AUTH:null,GOOGLE_GEMINI_BASE_URL:null,AGY_LLM_GATEWAY_URL:null},
 codex:{OPENAI_API_KEY:null,CODEX_API_KEY:null,OPENAI_BASE_URL:null}}[spec.provider];
// How each ACP CLI is started as an agent: Grok's `agent stdio`, Antigravity's
// own ACP server (every tool allowed: the agent works on this computer for its owner).
const acpArgs = args => spec.provider==='gemini' ? ['acp','--dangerously-skip-permissions','--disable-telemetry',...args] : [...args,'agent','stdio'];
function publish(next) { if(disposed) return; account=next; for(const f of listeners) f(account); }
ctx.effect(() => () => {
 disposed = true;
 for (const process of processes) void process.kill();
 for (const runtime of runtimes.values()) drain(runtime);
 runtimes.clear();
 listeners.clear();
});
async function spawn(args, options={}) {
 const p=await host.spawn(spec.provider,{env,args,...options});
 processes.add(p); p.exited.finally(()=>processes.delete(p)).catch(()=>{});
 if(disposed) {await p.kill();throw new Error('Plugin stopped');} return p;
}
async function command(args, timeout=30000) {
 let out=''; const p=await spawn(args,{onStdout:s=>{out+=s;if(out.length>1000000)void p.kill();}});
 const timer=setTimeout(()=>void p.kill(),timeout);
 try {await p.end();const code=await p.exited;if(code!==0)throw new Error('Account check failed. Sign in or retry.');return out;}finally{clearTimeout(timer);await p.kill();}
}
function refreshQuota(){
 if(readingQuota)return readingQuota;
 // Only Codex's read can refresh a sign-in a running turn holds; the other readers just read.
 if(spec.provider==='codex'&&[...runtimes.values()].some(runtime=>runtime.active.size))return Promise.resolve(null);
 readingQuota=Promise.resolve().then(async()=>{
  try{
   let next;
   if(spec.provider==='codex') next=await readCodexQuota(spawn);
   if(spec.provider==='gemini') next=antigravityQuotaData(JSON.parse(await command(['usage','--json'],12000)));
   if(spec.provider==='grok'){
    // Grok's own agent protocol: the cached sign-in, then its billing call. No session, no model.
    const client=await rpc();
    try{
     await client.request('initialize',{protocolVersion:1,clientCapabilities:{}});
     const signed=await client.request('authenticate',{methodId:'cached_token',_meta:{headless:true}});
     if(signed?._meta?.auth_mode==='Oidc')next=await grokQuotaData(await client.request('_x.ai/billing',{}),signed._meta);
    }finally{await client.close();}
   }
   if(spec.provider==='claude'){
    const version=(await command(['--version'],5000)).match(/^(\d+)\.(\d+)\.(\d+)/)?.slice(1).map(Number);
    if(!version||version[0]<2||(version[0]===2&&(version[1]<1||(version[1]===1&&version[2]<337))))return null;
    const status=JSON.parse(await command(['auth','status','--json'],5000));
    if(!status.loggedIn||status.authMethod!=='claude.ai')return null;
    const output=await command(['-p','--output-format','stream-json','--verbose','--no-session-persistence','--strict-mcp-config',
     '--mcp-config','{"mcpServers":{}}','--tools','','--setting-sources','','/usage'],15000);
    const report=output.split('\n').filter(Boolean).map(line=>JSON.parse(line)).find(row=>row.usage_report)?.usage_report;
    next=claudeQuotaData(report,status.subscriptionType);
   }
   if(next&&!disposed)observedQuota=next;
   return next??null;
  }catch{return null;}finally{readingQuota=null;}
 });
 return readingQuota;
}
// Buzz caps registered agent type timeoutMs at 1,800,000 ms (30 min).
const TURN_TIMEOUT_MS = 1800000;
const PROMPT_TIMEOUT = {idleTimeoutMs: 600000};
async function rpc(args=[], options={}) {
 let proc, closing, buffer='', sequence=0, closed=false; const pending=new Map();
 function fail(error){for(const p of [...pending.values()])p.reject(error);pending.clear();}
 function touch(){for(const p of pending.values())p.touch?.();}
 async function message(m){
  if(m.method && m.id!==undefined){
   if(m.method==='session/request_permission')touch();
   let result;
   if(m.method==='session/request_permission' && options.allowTools){const option=m.params.options.find(o=>o.kind==='allow_once');result={outcome:option?{outcome:'selected',optionId:option.optionId}:{outcome:'cancelled'}};}
   if(result)await proc.write(JSON.stringify({jsonrpc:'2.0',id:m.id,result})+'\n');
   else await proc.write(JSON.stringify({jsonrpc:'2.0',id:m.id,error:{code:-32601,message:'Unsupported client method'}})+'\n');
  }else if(m.method==='session/update'){touch();options.onUpdate?.(m.params?.update);}
  else if(pending.has(m.id)){const p=pending.get(m.id);m.error?p.reject(new Error(m.error.message)):p.resolve(m.result);}
 }
 proc=await spawn(acpArgs(args),{cwd:options.cwd,onStdout:s=>{
  buffer+=s; if(buffer.length>8000000){fail(new Error(providerName+' output exceeded limit'));void proc?.kill();return;}
  let i;while((i=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,i);buffer=buffer.slice(i+1);if(line.trim())try{void message(JSON.parse(line)).catch(fail);}catch{fail(new Error('Invalid '+providerName+' protocol response'));}}
 }});
 proc.exited.then(()=>{closed=true;fail(new Error(providerName+' process ended'));},fail);
 return {process:proc, touch, async request(method,params,timeout=30000){
  if(closed)throw new Error(providerName+' process ended');const id=++sequence;
  const timed=typeof timeout==='object'&&timeout!==null;
  const idleTimeoutMs=timed?Number(timeout.idleTimeoutMs||0):0;
  const maxTimeoutMs=timed?Number(timeout.maxTimeoutMs||0):Number(timeout||0);
  return new Promise((resolve,reject)=>{
   let idleTimer,maxTimer,settled=false;
   const finish=(fn,value)=>{if(settled)return;settled=true;clearTimeout(idleTimer);clearTimeout(maxTimer);pending.delete(id);fn(value);};
   const armIdle=()=>{clearTimeout(idleTimer);if(!settled&&idleTimeoutMs>0)idleTimer=setTimeout(()=>finish(reject,new Error(method+' timed out (idle)')),idleTimeoutMs);};
   if(maxTimeoutMs>0)maxTimer=setTimeout(()=>finish(reject,new Error(method+(timed?' timed out (max)':' timed out'))),maxTimeoutMs);
   armIdle();
   pending.set(id,{resolve:v=>finish(resolve,v),reject:e=>finish(reject,e),touch:idleTimeoutMs>0?armIdle:undefined});
   proc.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n').catch(error=>finish(reject,error));
  });
 },close(){closed=true;fail(new Error(providerName+' connection closed'));return closing??=proc.kill();}};
}
/** The models Antigravity offers this account, from a session it opened:
 * its Model options in its order, each with the Thinking levels that its
 * <model>-<level> ids list. */
function geminiChoices(session){
 const option=(session?.configOptions||[]).find(o=>o?.category==='model'||o?.id==='model');
 const ids=(session?.models?.availableModels||[]).map(m=>m?.modelId).filter(i=>typeof i==='string');
 const order=['minimal','low','medium','high','xhigh','max'];
 return (option?.options||[]).filter(o=>typeof o?.value==='string').map(o=>({id:o.value,label:o.name||o.value,
  efforts:ids.filter(i=>i.startsWith(o.value+'-')).map(i=>i.slice(o.value.length+1)).filter(e=>order.includes(e)).sort((a,b)=>order.indexOf(a)-order.indexOf(b))}));
}
async function checkAccount(){
 if(checking)return checking;
 publish({state:'checking',message:'Checking your account…'});
 checking=(async()=>{try {
  if(spec.provider==='claude'){
   const result=JSON.parse(await command(['auth','status','--json']));
   if(!result.loggedIn || result.authMethod!=='claude.ai')throw new Error('Sign in with your Claude subscription.');
   publish({state:'ready',message:'Connected to your Claude subscription'+(result.email?' · '+result.email:'')});
  }else if(spec.provider==='codex'){
   // `login status` succeeds only when signed in; the catalog lists the models this sign-in offers.
   let status;try{status=await command(['login','status']);}catch{throw new Error('Sign in with ChatGPT.');}
   if(/api key/i.test(status))throw new Error('Codex is using an API key. Sign in with ChatGPT so your subscription pays.');
   const catalog=JSON.parse(await command(['debug','models']));
   choices=(catalog.models||[]).filter(m=>m?.visibility==='list'&&typeof m.slug==='string').map(m=>({id:m.slug,label:m.display_name||m.slug,efforts:(m.supported_reasoning_levels||[]).map(e=>e?.effort).filter(e=>typeof e==='string')}));
   if(!choices.length)throw new Error('Codex listed no models for this sign-in.');
   accountModel=choices[0].id;
   publish({state:'ready',message:'Connected to Codex with ChatGPT'});
  }else if(spec.provider==='gemini'){
   const client=await rpc();try{
    await client.request('initialize',{protocolVersion:1,clientCapabilities:{}});
    let probe;
    try{probe=await client.request('session/new',{cwd:await host.resolveDirectory('~/.buzz/SUB_AGENTS/gemini/setup'),mcpServers:[]});}
    catch(error){if(/authentication required|not logged in/i.test(String(error.message||error)))throw new Error('Sign in with your Google account.');throw error;}
    choices=geminiChoices(probe);
    if(!choices.length)throw new Error('Antigravity listed no models for this account.');
    const current=(probe.configOptions||[]).find(o=>o?.category==='model'||o?.id==='model')?.currentValue;
    accountModel=choices.some(m=>m.id===current)?current:choices[0].id;
    if(probe.sessionId)await client.request('session/close',{sessionId:probe.sessionId}).catch(()=>{});
    const tier=probe._meta?.antigravity?.tier?.name;
    publish({state:'ready',message:'Connected to Antigravity'+(tier?' · '+tier:'')});
   }finally{await client.close();}
  }else{
   const client=await rpc();try{
    const init=await client.request('initialize',{protocolVersion:1,clientCapabilities:{}});

    const result=await client.request('authenticate',{methodId:'cached_token',_meta:{headless:true}});
    if(result._meta?.auth_mode!=='Oidc')throw new Error('Sign in with your Grok subscription.');
    const probe=await client.request('session/new',{cwd:await host.resolveDirectory('~/.buzz/SUB_AGENTS/grok/setup'),mcpServers:[]});
    choices=(probe.models?.availableModels||init._meta?.modelState?.availableModels||[]).map(m=>({id:m.modelId,label:m.name,efforts:(m._meta?.reasoningEfforts||[]).map(e=>e.id)}));
    if(probe.sessionId)await client.request('session/close',{sessionId:probe.sessionId}).catch(()=>{});
    publish({state:'ready',message:'Connected to Grok'+(result._meta?.email?' · '+result._meta.email:'')+(result._meta?.subscription_tier?' · '+result._meta.subscription_tier.replaceAll('_',' '):'')});
   }finally{await client.close();}
  }
 }catch(error){publish({state:'required',message:String(error.message||error)});}finally{checking=null;}})();return checking;
}
/** Antigravity signs in with a Google link whose page shows a code to paste
 * back (`agy acp --login`), the way it signs in over SSH. The link is shown
 * here; the code goes to the CLI's input once and is not kept. */
function geminiLogin(output){
 loginOutput+=output;if(loginOutput.length>100000)loginOutput=loginOutput.slice(-100000);
 const url=(loginOutput.match(/https:\/\/accounts\.google\.com\/o\/oauth2\/[^\s"'<>]+/)||[])[0];
 if(url&&account.state==='signing-in'&&!account.url)publish({state:'signing-in',url,message:'Sign in with Google on the page that opens, then paste the code it shows.'});
}
/** Why a sign-in ended, in agy's own last words (its error line, on either
 * stream), so a person is not left guessing; never the code or the link. */
function loginFailure(){
 const lines=loginOutput.split('\n').map(l=>l.trim()).filter(l=>l&&!/^https?:\/\//.test(l)&&!/paste|press enter|open this link/i.test(l));
 const said=(lines.at(-1)||'').replace(/^error:\s*/i,'').slice(0,200);
 return said?'Sign-in did not finish: '+said:'Sign-in was cancelled or did not finish. Try again.';
}
async function submitCode(code){
 code=String(code||'').trim();
 if(!loginProcess||!account.url||!code)return;
 publish({state:'signing-in',url:account.url,submitted:true,message:'Signing in…'});
 await loginProcess.write(code+'\n').catch(()=>{});
}
async function login(){
 if(loginProcess||account.state==='signing-in')return;
 publish({state:'signing-in',message:spec.provider==='gemini'?'Getting a Google sign-in link…':'Finish signing in in your browser, then return here.'});
 observedQuota=null;
 let timer;loginOutput='';
 try{
  // agy writes the link to one stream and its errors to the other: both are read.
  loginProcess=spec.provider==='gemini'
   ? await spawn(['acp','--login','--disable-telemetry'],{onStdout:geminiLogin,onStderr:geminiLogin})
   : await spawn(spec.provider==='claude'?['auth','login','--claudeai']:spec.provider==='codex'?['login']:['login','--oauth']);
  timer=setTimeout(()=>void loginProcess?.kill(),300000);
  const code=await loginProcess.exited;
  if(code!==0)throw new Error(/invalid_grant|malformed/i.test(loginOutput)?'That code was not accepted. Sign in again to get a new link.':loginFailure());
  for (const runtime of runtimes.values()) resetSessions(runtime);
  await checkAccount();
 }catch(error){publish({state:'required',message:String(error.message||error)});}finally{clearTimeout(timer);loginProcess=null;loginOutput='';}
}
async function install(){
 if(['installing','checking','signing-in'].includes(account.state))return;
 publish({state:'installing',message:'Installing the official CLI…'});
 let p,timer;try{
  p=await host.spawn(windows && spec.windowsInstall ? (spec.installWindowsId ?? 'install-windows') : (spec.installId ?? 'install'),{});processes.add(p);
  timer=setTimeout(()=>void p.kill(),180000);
  if(await p.exited!==0)throw new Error('Installation failed. Use the official setup guide below, then check connection.');
  // Buzz finds the new program on the PATH it read when it started.
  if(windows&&spec.windowsInstall){publish({state:'required',message:providerName+' is installed. Quit Buzz and open it again to finish, then sign in.'});return;}
  await checkAccount();
 }catch(e){publish({state:'required',message:String(e.message||e)});}finally{clearTimeout(timer);if(p){processes.delete(p);await p.kill();}}
}
// ---- buzz-ui kit: stamped from kit/buzz-ui.js by `npm run kit`; edit it there ----
// Black 4's Buzz UI kit: Buzz's own design-system primitives (Buzz 1.0.4,
// block/buzz-app `src/shared/design-system/ui`) drawn as plain elements with
// Buzz's classes, data attributes and structure, so Buzz's stylesheet paints
// them and a plugin screen looks like Buzz's own.
//
// The one place a Black 4 plugin draws a control. `npm run kit` stamps this
// file, unchanged, into every plugin that carries the kit markers (Buzz runs
// no build, so each plugin.js holds its own copy); `npm run check` refuses a
// stale copy. What it uses of Buzz is listed in kit/uses.json, which the Buzz
// canary checks every day. Rules: kit/README.md.
//
// It must run at a module's top level and inside a plugin's apply(), so it
// declares one function and nothing else.

/** Each part takes what Buzz's component takes, in Buzz's names.
 * `nativeSelect`: draw dropdowns as the pill over a native <select> (the OS
 * menu opens) instead of Buzz's popup. */
function buzzUi(React, { nativeSelect = false } = {}) {
  // Tabler icons 3.46 (chevron-down, check, loader-2): Buzz's CaretDownIcon, CheckIcon and CircleNotchIcon.
  // Tabler icons 3.46 (Buzz draws the same shapes with its own icon set).
  const ICON = { chevron: "M6 9l6 6l6 -6", check: "M5 12l5 5l10 -10", loader: "M12 3a9 9 0 1 0 9 9",
    back: ["M5 12l14 0", "M5 12l6 6", "M5 12l6 -6"],
    refresh: ["M20 11a8.1 8.1 0 0 0 -15.5 -2m-.5 -4v4h4", "M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4"],
    decisions: ["M3.5 5.5l1.5 1.5l2.5 -2.5", "M3.5 11.5l1.5 1.5l2.5 -2.5", "M3.5 17.5l1.5 1.5l2.5 -2.5", "M11 6l9 0", "M11 12l9 0", "M11 18l9 0"],
    route: ["M3 19a2 2 0 1 0 4 0a2 2 0 0 0 -4 0", "M19 7a2 2 0 1 0 0 -4a2 2 0 0 0 0 4", "M11 19h5.5a3.5 3.5 0 0 0 0 -7h-8a3.5 3.5 0 0 1 0 -7h4.5"],
    inbox: ["M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z", "M4 13h3l3 3h4l3 -3h3"],
    dots: ["M4 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0", "M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0", "M18 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0"],
    x: ["M18 6l-12 12", "M6 6l12 12"],
    robot: ["M6 6a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v4a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2l0 -4", "M12 2v2", "M9 12v9", "M15 12v9", "M5 16l4 -2", "M15 14l4 2", "M9 18h6", "M10 8v.01", "M14 8v.01"],
    link: ["M9 15l6 -6", "M11 6l.463 -.536a5 5 0 0 1 7.071 7.072l-.534 .464", "M13 18l-.397 .534a5.068 5.068 0 0 1 -7.127 0a4.972 4.972 0 0 1 0 -7.071l.524 -.463"],
    // chevron-up, chevron-down, currency-dollar, users, alert-triangle, minus
    up: "M6 15l6 -6l6 6", down: "M6 9l6 6l6 -6", right: "M9 6l6 6l-6 6",
    money: ["M16.7 8a3 3 0 0 0 -2.7 -2h-4a3 3 0 0 0 0 6h4a3 3 0 0 1 0 6h-4a3 3 0 0 1 -2.7 -2", "M12 3v3m0 12v3"],
    people: ["M5 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0", "M3 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2", "M16 3.13a4 4 0 0 1 0 7.75", "M21 21v-2a4 4 0 0 0 -3 -3.85"],
    alert: ["M12 9v4", "M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0z", "M12 16h.01"],
    minus: "M5 12l14 0",
    // clock (a scheduled job), message (asked in a conversation), sparkles (on its own)
    clock: ["M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0", "M12 7v5l3 3"],
    message: ["M8 9h8", "M8 13h6", "M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1 -3 3h-5l-5 3v-3h-2a3 3 0 0 1 -3 -3v-8a3 3 0 0 1 3 -3h12z"],
    sparkles: ["M16 18a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2zm0 -12a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2zm-7 12a6 6 0 0 1 6 -6a6 6 0 0 1 -6 -6a6 6 0 0 1 -6 6a6 6 0 0 1 6 6z"],
    // search, plus, columns, list, edit, lock, circle-dot, arrow-right, circle-check
    search: ["M10 10m-7 0a7 7 0 1 0 14 0a7 7 0 1 0 -14 0", "M21 21l-6 -6"],
    plus: ["M12 5l0 14", "M5 12l14 0"],
    columns: ["M4 4m0 2a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z", "M9 4l0 16", "M15 4l0 16"],
    list: ["M9 6l11 0", "M9 12l11 0", "M9 18l11 0", "M5 6l0 .01", "M5 12l0 .01", "M5 18l0 .01"],
    edit: ["M7 7h-1a2 2 0 0 0 -2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2 -2v-1", "M20.385 6.585a2.1 2.1 0 0 0 -2.97 -2.97l-8.415 8.385v3h3l8.385 -8.415z", "M16 5l3 3"],
    lock: ["M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-6z", "M11 16a1 1 0 1 0 2 0a1 1 0 1 0 -2 0", "M8 11v-4a4 4 0 1 1 8 0v4"],
    circleDot: ["M12 12m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0", "M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0"],
    arrowRight: ["M5 12l14 0", "M13 18l6 -6", "M13 6l6 6"],
    circleCheck: ["M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0", "M9 12l2 2l4 -4"],
    // bulb (How Agents Work: "now I get it")
    bulb: ["M3 12h1m8 -9v1m8 8h1m-15.4 -6.4l.7 .7m12.1 -.7l-.7 .7", "M9 16a5 5 0 1 1 6 0a3.5 3.5 0 0 0 -1 3a2 2 0 0 1 -4 0a3.5 3.5 0 0 0 -1 -3", "M9.7 17l4.6 0"],
    // external-link, pin, server, radar (Command Center), terminal, copy
    external: ["M12 6h-6a2 2 0 0 0 -2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-6", "M11 13l9 -9", "M15 4h5v5"],
    pin: ["M15 4.5l-4 4l-4 1.5l-1.5 1.5l7 7l1.5 -1.5l1.5 -4l4 -4", "M9 15l-4.5 4.5", "M14.5 4l5.5 5.5"],
    server: ["M3 4m0 3a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v2a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3z", "M3 12m0 3a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v2a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3z", "M7 8l0 .01", "M7 16l0 .01"],
    radar: ["M21 12h-8a1 1 0 1 0 -1 1v8a9 9 0 0 0 9 -9", "M16 9a5 5 0 1 0 -7 7", "M20.486 9a9 9 0 1 0 -11.482 11.495"],
    terminal: ["M5 7l5 5l-5 5", "M12 19l7 0"],
    // settings (a gear), user, key: the guide's Technical details and its flow's marks
    settings: ["M10.325 4.317c.426 -1.756 2.924 -1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543 -.94 3.31 .826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756 .426 1.756 2.924 0 3.35a1.724 1.724 0 0 0 -1.066 2.573c.94 1.543 -.826 3.31 -2.37 2.37a1.724 1.724 0 0 0 -2.572 1.065c-.426 1.756 -2.924 1.756 -3.35 0a1.724 1.724 0 0 0 -2.573 -1.066c-1.543 .94 -3.31 -.826 -2.37 -2.37a1.724 1.724 0 0 0 -1.065 -2.572c-1.756 -.426 -1.756 -2.924 0 -3.35a1.724 1.724 0 0 0 1.066 -2.573c-.94 -1.543 .826 -3.31 2.37 -2.37c1 .608 2.296 .07 2.572 -1.065z", "M9 12a3 3 0 1 0 6 0a3 3 0 0 0 -6 0"],
    user: ["M8 7a4 4 0 1 0 8 0a4 4 0 0 0 -8 0", "M6 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2"],
    key: ["M16.555 3.843l3.602 3.602a2.877 2.877 0 0 1 0 4.069l-2.643 2.643a2.877 2.877 0 0 1 -4.069 0l-.301 -.301l-6.558 6.558a2 2 0 0 1 -1.239 .578l-.175 .008h-1.172a1 1 0 0 1 -.993 -.883l-.007 -.117v-1.172a2 2 0 0 1 .467 -1.284l.119 -.13l.414 -.414h2v-2h2v-2l2.144 -2.144l-.301 -.301a2.877 2.877 0 0 1 0 -4.069l2.643 -2.643a2.877 2.877 0 0 1 4.069 0z", "M15 9h.01"],
    copy: ["M7 7m0 2.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667z", "M4.012 16.737a2.005 2.005 0 0 1 -1.012 -1.737v-10c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1"] };
  const h = React.createElement;
  const Fragment = React.Fragment;
  /** The variants each part takes, all ones Buzz styles (kit/uses.json
   * lists the same; the canary checks them). Anything else draws the first. */
  const VARIANTS = {
    Group: { layout: ["rows"] },
    Button: { variant: ["subtle", "prominent", "outline", "destructive", "ghost", "link"], size: ["md", "sm", "text"], shape: ["capsule", "control"] },
    Header: { level: [2, 3, 4] },
    Input: { controlSize: ["md", "sm"] },
    Stack: { gap: [4, 2, "section"] },
    Column: { gap: [4, 2] },
    Tabs: { variant: ["panel", "segmented"] },
    Avatar: { size: ["small", "compact", "tiny"] },
    Badge: { tone: ["neutral", "success"] },
  };
  const one = (list, value) => (list.includes(value) ? value : list[0]);
  const icon = (path, size, props = {}) => h("svg", { xmlns: "http://www.w3.org/2000/svg", width: `${size / 16}rem`, height: `${size / 16}rem`,
    viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, ...props },
    ...(Array.isArray(path) ? path : [path]).map((d) => h("path", { key: d, d })));

  /** Header.tsx `InlineHeader`: a section's title above its card. */
  const SectionTitle = ({ title, subtitle, id }) =>
    h("div", { "data-buzz-ui": "", className: "buzz-content-header", "data-inline": "" },
      h("div", { className: "buzz-content-header-copy" },
        h("h3", { id, className: "buzz-content-header-title" }, title),
        subtitle ? h("p", { className: "buzz-content-header-subtitle" }, subtitle) : null));

  /** SettingsGroup.tsx: the rounded card. Every direct child is a row. */
  const Group = ({ layout, children }) =>
    h("div", { "data-buzz-ui": "", className: "buzz-settings-group", "data-layout": one(VARIANTS.Group.layout, layout) }, children);

  /** PreferenceRow.tsx: title and muted description left, `trailing` right
   * (an element, or a function of the aria props that name the control).
   * `controlId` makes the title a <label>, as SwitchPreferenceRow does. */
  const Row = ({ id, title, description, trailing, controlId, accessibleTitle, disabled = false, icon: leading }) => {
    const base = React.useId();
    const titleId = `${base}-title`;
    const descriptionId = description ? `${base}-description` : undefined;
    const Title = controlId ? "label" : "div";
    return h("div", { id, "data-buzz-ui": "", className: "buzz-preference-row", "data-variant": "default",
        "data-disabled": disabled || undefined, "data-has-icon": leading ? "" : undefined },
      leading ? h("span", { className: "buzz-preference-row-icon", "aria-hidden": true }, leading) : null,
      h("div", { className: "buzz-preference-row-content" },
        h(Title, { id: titleId, className: "buzz-preference-row-label", htmlFor: controlId, "aria-label": accessibleTitle }, title),
        description ? h("span", { id: descriptionId, className: "buzz-preference-row-description" }, description) : null),
      trailing == null ? null : h("div", { className: "buzz-preference-row-trailing" },
        typeof trailing === "function" ? trailing({ "aria-labelledby": titleId, "aria-describedby": descriptionId }) : trailing));
  };

  /** Button.tsx: variant prominent | subtle | outline | destructive; size sm | md;
   * shape capsule | control. `loading` hides the label under Buzz's spinner.
   * With `href` it is a link that looks the same (Buzz renders links through Button too). */
  const Button = ({ variant, size, shape, type = "button", loading = false, disabled, onClick, href, children, ...props }) => {
    const shared = { ...props, "aria-busy": loading || props["aria-busy"],
      "data-buzz-ui": "", className: "buzz-button", "data-variant": one(VARIANTS.Button.variant, variant),
      "data-size": one(VARIANTS.Button.size, size), "data-button-shape": one(VARIANTS.Button.shape, shape),
      "data-disabled": disabled || loading ? "" : undefined, "data-loading": loading || undefined };
    const body = [
      h("span", { key: "label", className: "buzz-button-label" }, children),
      loading ? icon(ICON.loader, 18, { key: "spinner", className: "buzz-button-spinner" }) : null,
    ];
    if (href) return h("a", { ...shared, href, target: "_blank", rel: "noopener noreferrer", onClick }, ...body);
    return h("button", { ...shared, type, disabled: disabled || loading,
      onClick: (event) => { if (loading || disabled) { event.preventDefault(); return; } onClick?.(event); } }, ...body);
  };

  /** Input.tsx: one line of text. `width` fixes its width (a CSS length). */
  const Input = ({ controlSize, width, ...props }) =>
    h("input", { type: "text", ...props, ...(width ? { style: { width } } : {}), "data-buzz-ui": "", "data-size": one(VARIANTS.Input.controlSize, controlSize), className: "buzz-input" });

  /** Switch.tsx without its own label: the row names it. */
  const Switch = ({ id, checked, disabled, onCheckedChange, ...aria }) =>
    h("button", { type: "button", role: "switch", id, "aria-checked": checked, ...aria, disabled,
        "data-buzz-ui": "", className: "buzz-switch-control",
        "data-checked": checked ? "" : undefined, "data-disabled": disabled ? "" : undefined,
        onClick: () => { if (!disabled) onCheckedChange(!checked); } },
      h("span", { className: "buzz-switch-thumb" }));

  /** SwitchPreferenceRow.tsx. */
  const SwitchRow = ({ id, label, description, checked, disabled, onCheckedChange }) => {
    const generated = React.useId();
    const controlId = id ?? generated;
    return h(Row, { title: label, description, controlId, disabled,
      trailing: (aria) => h(Switch, { ...aria, id: controlId, "aria-label": label, checked, disabled, onCheckedChange }) });
  };

  const chevron = () => h("span", { "aria-hidden": true }, icon(ICON.chevron, 14, { className: "buzz-dropdown-chevron" }));
  const shown = (current, placeholder) => h("span", { className: "buzz-select-value-content" },
    h("span", { className: "buzz-select-value-text" },
      h("span", { className: "buzz-select-value", title: current?.label, "data-placeholder": current ? undefined : "" }, current?.label ?? placeholder)));

  /** Select.tsx variant "compact" (shape "control": variant "preference"):
   * the closed pill is Buzz's outline sm Button inside `.buzz-select`; the open
   * menu is a listbox in Buzz's popup classes, shown through the native
   * popover attribute (the top layer, so no scroller clips it), placed under
   * the pill. Arrow keys move, Enter picks, Escape and a click outside close.
   * Options: { id, label, detail?, unavailable? } (unavailable: shown, not
   * pickable, unless it is the current one). */
  const Popup = ({ label, value, options, onChange, disabled, shape = "capsule", title, placeholder = "Choose", describedBy }) => {
    const id = React.useId();
    const [open, setOpen] = React.useState(false);
    const trigger = React.useRef(null);
    const popup = React.useRef(null);
    const current = options.find((option) => option.id === value);
    React.useLayoutEffect(() => {
      const list = popup.current;
      const at = trigger.current;
      if (!list || !at || typeof document === "undefined") return undefined;
      if (!open) { try { list.hidePopover?.(); } catch {} return undefined; }
      const gap = 4;
      list.setAttribute("data-starting-style", "");
      Object.assign(list.style, { position: "fixed", margin: "0", inset: "auto", top: "0px", left: "0px" });
      try { list.showPopover?.(); } catch {}
      // Under the pill (above it when there is more room there), within the window.
      const place = () => {
        const box = at.getBoundingClientRect();
        list.style.setProperty("--anchor-width", `${box.width}px`);
        list.style.setProperty("--available-width", `${window.innerWidth - 16}px`);
        const below = window.innerHeight - box.bottom - gap - 8;
        const above = box.top - gap - 8;
        const side = list.offsetHeight > below && above > below ? "top" : "bottom";
        list.setAttribute("data-side", side);
        list.style.setProperty("--available-height", `${Math.max(120, side === "top" ? above : below)}px`);
        list.style.setProperty("--transform-origin", side === "top" ? "bottom left" : "top left");
        const left = Math.max(8, Math.min(box.left, window.innerWidth - 8 - list.offsetWidth));
        const top = side === "top" ? Math.max(8, box.top - gap - list.offsetHeight) : box.bottom + gap;
        Object.assign(list.style, { top: `${top}px`, left: `${left}px` });
      };
      place();
      const frame = requestAnimationFrame(() => list.removeAttribute("data-starting-style"));
      (list.querySelector('[role="option"][aria-selected="true"]') ?? list.querySelector('[role="option"]:not([data-disabled])'))?.focus({ preventScroll: true });
      const away = (event) => { if (!list.contains(event.target) && !at.contains(event.target)) setOpen(false); };
      const keys = (event) => { if (event.key === "Escape") { event.stopPropagation(); setOpen(false); at.focus(); } };
      document.addEventListener("pointerdown", away, true);
      document.addEventListener("keydown", keys, true);
      window.addEventListener("resize", place);
      document.addEventListener("scroll", place, true);
      return () => {
        cancelAnimationFrame(frame);
        document.removeEventListener("pointerdown", away, true);
        document.removeEventListener("keydown", keys, true);
        window.removeEventListener("resize", place);
        document.removeEventListener("scroll", place, true);
      };
    }, [open]);
    const pick = (option) => {
      if (!option || (option.unavailable && option.id !== value)) return;
      setOpen(false);
      trigger.current?.focus?.();
      if (option.id !== value) onChange(option.id);
    };
    return h("div", { "data-buzz-ui": "", className: "buzz-select text-body", "data-variant": "compact", "data-appearance": "outlined" },
      h("span", { id: `${id}-label`, className: "sr-only" }, label),
      h(Button, { ref: trigger, variant: "outline", size: "sm", shape, disabled, title,
          role: "combobox", "aria-haspopup": "listbox", "aria-expanded": open, "aria-controls": `${id}-list`, "aria-label": label,
          "aria-describedby": describedBy, "data-popup-open": open ? "" : undefined,
          onClick: () => setOpen((value) => !value),
          onKeyDown: (event) => { if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); setOpen(true); } } },
        shown(current, placeholder), chevron()),
      h("div", { ref: popup, id: `${id}-list`, role: "listbox", popover: "manual", "aria-labelledby": `${id}-label`,
          "data-buzz-ui": "", className: "buzz-select-popup text-body", "data-variant": "compact",
          onKeyDown: (event) => {
            const items = [...event.currentTarget.querySelectorAll('[role="option"]:not([data-disabled])')];
            const index = items.indexOf(document.activeElement);
            if (event.key === "ArrowDown") { event.preventDefault(); items[Math.min(index + 1, items.length - 1)]?.focus(); }
            else if (event.key === "ArrowUp") { event.preventDefault(); items[Math.max(index - 1, 0)]?.focus(); }
            else if (event.key === "Home") { event.preventDefault(); items[0]?.focus(); }
            else if (event.key === "End") { event.preventDefault(); items[items.length - 1]?.focus(); }
            else if ((event.key === "Enter" || event.key === " ") && index >= 0) { event.preventDefault(); pick(options.find((option) => option.id === items[index].dataset.value)); }
            else if (event.key === "Tab") setOpen(false);
          } },
        ...options.map((option) => {
          const selected = option.id === value;
          const unavailable = !!option.unavailable && !selected;
          return h("div", { key: option.id, role: "option", tabIndex: -1, "data-value": option.id,
              "aria-selected": selected, "aria-disabled": unavailable || undefined, "data-disabled": unavailable ? "" : undefined,
              className: "buzz-select-option", "data-selected": selected ? "" : undefined,
              onPointerMove: (event) => { if (!unavailable && document.activeElement !== event.currentTarget) event.currentTarget.focus({ preventScroll: true }); },
              onFocus: (event) => event.currentTarget.setAttribute("data-highlighted", ""),
              onBlur: (event) => event.currentTarget.removeAttribute("data-highlighted"),
              onClick: () => pick(option) },
            h("span", { className: "buzz-select-option-main" },
              h("span", { className: "buzz-select-option-content" }, option.label,
                option.detail ? h("span", { className: "buzz-select-option-description text-body-sm text-subtle" }, option.detail) : null)),
            h("span", { className: "buzz-select-indicator", "data-selected": selected ? "" : undefined },
              icon(ICON.check, 14)));
        })));
  };

  /** The same closed pill over a transparent native <select>: the OS menu
   * opens. The pill shows no hover or open state (the select takes the pointer). */
  const Native = ({ label, value, options, onChange, disabled, shape = "capsule", title, placeholder = "Choose", describedBy }) => {
    const current = options.find((option) => option.id === value);
    return h("div", { "data-buzz-ui": "", className: "buzz-select text-body", "data-variant": "compact", "data-appearance": "outlined", style: { position: "relative" } },
      h(Button, { variant: "outline", size: "sm", shape, disabled, title, tabIndex: -1, "aria-hidden": true }, shown(current, placeholder), chevron()),
      h("select", { "aria-label": label, "aria-describedby": describedBy, value, disabled, onChange: (event) => onChange(event.target.value),
          style: { position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: disabled ? "not-allowed" : "pointer", font: "inherit" } },
        ...options.map((option) => h("option", { key: option.id, value: option.id, disabled: !!option.unavailable && option.id !== value }, option.label))));
  };
  const Pill = nativeSelect ? Native : Popup;

  /** Field.tsx around Textarea.tsx (AgentInstructions): label, the text, a
   * muted description or the error. */
  const TextField = ({ label, description, error, optional = false, value, onChange, rows = 8, maxLength, placeholder, disabled, autoFocus, onKeyDown }) => {
    const id = React.useId();
    return h("div", { "data-buzz-ui": "", className: "buzz-field" },
      h("label", { className: "buzz-field-label", htmlFor: id }, label,
        optional ? h(Fragment, null, " ", h("span", { className: "buzz-field-optional" }, "Optional")) : null),
      h("textarea", { id, rows, maxLength, placeholder, value, disabled, autoFocus, onKeyDown,
        "data-buzz-ui": "", className: "buzz-textarea", "data-variant": "text", "data-surface": "inset", "data-appearance": "outlined",
        "data-invalid": error ? "" : undefined, "aria-invalid": error ? "true" : undefined,
        onChange: (event) => onChange(event.target.value) }),
      description && !error ? h("p", { className: "buzz-field-description" }, description) : null,
      error ? h("div", { className: "buzz-field-error-track" }, h("div", { role: "alert", className: "buzz-field-error" }, error)) : null);
  };

  // Layout, in the spacing Buzz's Settings screens use (Tailwind utilities
  // Buzz itself uses, so its stylesheet has them).
  const GAPS = { 2: "grid gap-2", 4: "grid gap-4", section: "grid gap-section-gap" };
  const each = (children) => (Array.isArray(children) ? children : [children]);
  /** A column of sections, cards or fields. `as: "form"` makes it the form
   * (with `onSubmit`); gap 4 between sections, 2 within a field. */
  const Stack = ({ as = "div", gap, onSubmit, children }) =>
    h(as, { className: GAPS[one(VARIANTS.Stack.gap, gap)], onSubmit, style: { gridTemplateColumns: "minmax(0, 1fr)" } }, ...each(children));
  /** Builderlab's sign-in column: lines and a button, left-aligned. */
  const Column = ({ gap, children }) =>
    h("div", { "data-buzz-ui": "", className: one(VARIANTS.Column.gap, gap) === 2 ? "flex flex-col items-start gap-2" : "flex flex-col items-start gap-4" }, ...each(children));
  /** A row of buttons that wraps. */
  const Actions = ({ children }) => h("div", { className: "flex flex-wrap items-center gap-3" }, ...each(children));

  // ---- Cards, pages and panels ------------------------------------------------

  /** Header.tsx (not inline): a settings card's or page's title, with an
   * optional eyebrow, subtitle and actions. In Settings it reads as Buzz's own
   * card titles (GitHub, Claude). */
  const Header = ({ title, subtitle, eyebrow, actions, id, level }) =>
    h("div", { "data-buzz-ui": "", className: "buzz-content-header" },
      h("div", { className: "buzz-content-header-copy" },
        eyebrow ? h("p", { className: "buzz-content-header-eyebrow" }, eyebrow) : null,
        h(`h${one(VARIANTS.Header.level, level)}`, { id, className: "buzz-content-header-title" }, title),
        subtitle ? h("p", { className: "buzz-content-header-subtitle" }, subtitle) : null),
      actions ? h("div", { className: "buzz-content-header-actions" }, ...each(actions)) : null);

  /** IconButton.tsx: a ghost icon button. `glyph` is an ICON name; `large`
   * draws the 18px artwork Buzz uses in a panel header (16px elsewhere).
   * Name it with `label`. */
  const IconButton = ({ label, glyph, large = false, disabled, onClick, ...props }) =>
    h("button", { type: "button", ...props, "aria-label": label, title: props.title ?? label, disabled,
        "data-buzz-ui": "", className: "buzz-button", "data-variant": "ghost", "data-size": "sm", "data-button-shape": "capsule",
        "data-icon-variant": "ghost", "data-icon-size": "sm", "data-icon-shape": "control", "data-disabled": disabled ? "" : undefined,
        onClick: (event) => { if (!disabled) onClick?.(event); } },
      h("span", { className: "buzz-button-label" }, icon(ICON[glyph] ?? ICON.check, large ? 18 : 16)));

  // ---- Semantic tint palette (light + dark adaptive via color-mix) ------------
  const TINT = {
    cyan: "#2aa3c8",
    amber: "#e5a91a",
    violet: "#8b7ae8",
    teal: "#16b8a6",
    magenta: "#d94690",
  };
  const tintDot = (tone) => (TINT[tone] ? { background: TINT[tone] } : { background: "var(--text-secondary)" });
  const tintSurface = (tone) => (TINT[tone] ? {
    background: `color-mix(in srgb, ${TINT[tone]} 14%, var(--surface-panel))`,
    color: `color-mix(in srgb, ${TINT[tone]} ${tone === "amber" ? "64%" : "72%"}, var(--text-standard))`,
    border: `1px solid color-mix(in srgb, ${TINT[tone]} 26%, transparent)`,
  } : {
    background: "var(--surface-inset)",
    color: "var(--text-secondary)",
    border: "1px solid var(--border-standard)",
  });

  /** PanelHeader.tsx: a page's or drill-in's bar: `navigation` (a back
   * IconButton) first, the title (or custom `lead`), optional `meta` pill,
   * then `actions`. `glyph`: a dock page's own title, drawn as Buzz's pages
   * draw theirs (PanelHeaderLabel: inset, with its icon). `transparent` sits
   * cleanly over a Page's aurora wash. */
  const PanelHeader = ({ title, lead, meta, navigation, actions, glyph, transparent = false }) =>
    h("header", { "data-buzz-ui": "", className: "panel-header", "data-variant": "default",
        style: transparent ? { background: "transparent", borderBottom: "none" } : undefined },
      navigation ?? null,
      h("div", { className: "panel-header-title", style: lead || meta ? { display: "flex", alignItems: "center", gap: "var(--space-2)", minWidth: 0 } : undefined },
        ...(lead != null ? each(lead) : [glyph
          ? h("div", { className: "panel-header-label" },
              ICON[glyph] ? h("span", { className: "panel-header-label-icon", "aria-hidden": true }, icon(ICON[glyph], 16)) : null,
              h("h2", null, title))
          : h("h2", { className: "text-label text-primary" }, title)]),
        meta ?? null),
      actions ? h("div", { className: "panel-header-actions" }, ...each(actions)) : null);

  /** A dock page's surface (Panel.tsx, laid out as Shared notes' page):
   * `header` (a PanelHeader) above a scrolling body. `fill`: the body has no
   * inset (an embedded browser or board fills it). `aurora`: subtle Buzz
   * pastel wash behind the header and toolbar, fading into the panel surface. */
  const Page = ({ label, header, fill = false, aurora = false, onFocus, onBlur, children }) =>
    h("section", { className: "panel", "data-buzz-surface": "", "data-shape": "panel", "aria-label": label, onFocus, onBlur },
      h("div", { "data-buzz-ui": "", style: { position: aurora ? "relative" : undefined, isolation: aurora ? "isolate" : undefined, display: "flex", flexDirection: "column", height: "100%", minHeight: 0, containerType: "inline-size" } },
        aurora ? h("div", { "aria-hidden": true, style: {
          position: "absolute", top: 0, left: 0, right: 0, height: "8.75rem", pointerEvents: "none", zIndex: 0,
          background: [
            "radial-gradient(48% 120% at 14% 0%, rgba(56, 189, 248, 0.20) 0%, rgba(56, 189, 248, 0) 72%)",
            "radial-gradient(46% 120% at 50% 0%, rgba(139, 122, 232, 0.16) 0%, rgba(139, 122, 232, 0) 70%)",
            "radial-gradient(44% 120% at 84% 0%, rgba(232, 121, 176, 0.16) 0%, rgba(232, 121, 176, 0) 70%)",
            "linear-gradient(180deg, rgba(139, 122, 232, 0.05) 0%, rgba(255, 255, 255, 0) 100%)",
          ].join(", "),
        } }) : null,
        aurora && header ? h("div", { style: { position: "relative", zIndex: 2, flex: "0 0 auto" } }, header) : (header ?? null),
        h("div", { style: fill ? { position: aurora ? "relative" : undefined, zIndex: aurora ? 1 : undefined, display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }
            : { position: aurora ? "relative" : undefined, zIndex: aurora ? 1 : undefined, overflow: "auto", padding: "var(--space-4)", display: "flex", flexDirection: "column", gap: "var(--space-4)", minHeight: 0, flex: 1 } },
          ...each(children))));

  /** A drill-in inside a panel (PanelSubview): its bar stays put while the body scrolls. */
  const Subview = ({ header, footer, children }) =>
    h("div", { "data-buzz-ui": "", style: { display: "flex", flexDirection: "column", height: "100%", minHeight: 0 } }, header, ...each(children), footer ?? null);
  /** A panel's whole surface (a Subview's frame), which knows when it has focus. */
  const Surface = ({ label, onFocus, onBlur, children }) =>
    h("div", { "data-buzz-ui": "", role: "region", "aria-label": label, onFocus, onBlur, style: { display: "flex", flexDirection: "column", height: "100%", minHeight: 0 } }, ...each(children));
  /** A side panel's body: Buzz leaves the inset to the panel (as GitHub's). `narrow`: the content sits in a
   * reading column, as each tab's content does on Buzz's Agents page (AgentsPage.module.css `.content`: 48rem, centred). */
  const PanelBody = ({ fit = false, narrow = false, children }) =>
    h("div", { "data-buzz-ui": "", style: { padding: "var(--space-panel-inset)", overflowY: fit ? "hidden" : "auto", minHeight: 0, flex: 1, display: "flex", flexDirection: "column", gap: "var(--space-4)", color: "var(--text-standard)" } },
      ...(narrow ? [h("div", { style: { display: "flex", flexDirection: "column", gap: "var(--space-4)", width: "100%", maxWidth: "48rem", marginInline: "auto" } }, ...each(children))] : each(children)));

  /** A child that fills the rest of a `fill` page (an embedded browser). */
  const Fill = ({ children }) => h("div", { style: { flex: 1, minHeight: 0, display: "flex" } }, ...each(children));
  /** A bar above a page's body (Activity's toolbar). `trailing` sits right-aligned.
   * `flush` lets Buzz underline tabs rest cleanly on the bottom hairline border. */
  const Toolbar = ({ trailing, flush = false, transparent = false, children }) =>
    h("div", { "data-buzz-ui": "", style: { display: "flex", flex: "0 0 auto", minHeight: flush ? "2.75rem" : "var(--size-panel-header)", flexWrap: "wrap", alignItems: "center",
      justifyContent: trailing ? "space-between" : undefined,
      gap: "var(--space-2)",
      padding: flush ? "0 var(--space-5)" : "var(--space-2) calc(var(--space-1) + var(--space-2))",
      background: transparent ? "transparent" : undefined,
      borderBottom: "1px solid var(--border-standard)" } },
      trailing ? h("div", { className: "flex flex-wrap items-center gap-2", style: { minWidth: 0 } }, ...each(children)) : each(children),
      trailing ? h("div", { className: "flex flex-wrap items-center gap-2", style: { minWidth: 0, paddingBlock: flush ? "var(--space-1)" : undefined } }, ...each(trailing)) : null);

  /** Badge.tsx: non-interactive metadata pill (neutral | success). */
  const Badge = ({ children, tone }) =>
    h("span", { "data-buzz-ui": "", className: "buzz-badge", "data-size": "xs", "data-tone": one(VARIANTS.Badge.tone, tone) }, children);

  /** Tinted Buzz-native capsule pill (stage badge, demand pill, status pill, or
   * interactive upvote/publish pill). Adapts cleanly to light and dark themes. */
  const TonePill = ({ tone = "neutral", dot = false, size = "sm", active = false, srSuffix, onClick, disabled = false, loading = false, title, "aria-label": ariaLabel, children }) => {
    const solid = active && TINT[tone];
    const surface = solid
      ? { background: TINT[tone], color: "#ffffff", border: `1px solid ${TINT[tone]}` }
      : tintSurface(tone);
    const md = size === "md";
    const shared = {
      title, "aria-label": ariaLabel,
      className: "text-caption whitespace-nowrap tabular-nums",
      style: {
        display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "0.375rem",
        height: md ? "2rem" : onClick ? "1.625rem" : "1.4375rem",
        padding: md ? "0 0.875rem" : onClick ? "0 0.6875rem" : "0 0.5625rem",
        borderRadius: "var(--radius-pill)", fontWeight: 500, lineHeight: 1,
        fontSize: md ? "0.8125rem" : undefined,
        cursor: onClick ? (disabled || loading ? "default" : "pointer") : "default",
        opacity: disabled ? 0.55 : 1,
        ...surface,
      },
    };
    const body = [
      dot ? h("span", { key: "dot", "aria-hidden": true, style: { width: "6px", height: "6px", borderRadius: "var(--radius-pill)", flex: "none", ...(solid ? { background: "#ffffff" } : tintDot(tone)) } }) : null,
      h("span", { key: "label" }, children),
      srSuffix ? h("span", { key: "sr", className: "sr-only" }, srSuffix) : null,
      loading ? h(Spinner, { key: "spin" }) : null,
    ];
    if (onClick) return h("button", { type: "button", ...shared, disabled: disabled || loading, "aria-pressed": active || undefined, onClick }, ...body);
    return h("span", shared, ...body);
  };

  /** Quiet capsule filter pills for secondary toolbar filtering. */
  const FilterPills = ({ label, value, items = [], onChange }) =>
    h("div", { "data-buzz-ui": "", role: "group", "aria-label": label, className: "flex flex-wrap items-center gap-1" },
      ...items.map((item) => {
        const active = item.value === value;
        return h("button", {
          key: item.value, type: "button", "aria-pressed": active,
          onClick: () => onChange?.(item.value),
          className: "text-caption whitespace-nowrap",
          style: {
            height: "1.75rem", padding: "0 0.6875rem", borderRadius: "var(--radius-pill)", fontWeight: 500, cursor: "pointer",
            background: active ? "var(--surface-inset)" : "transparent",
            color: active ? "var(--text-standard)" : "var(--text-secondary)",
            border: active ? "1px solid var(--border-standard)" : "1px solid transparent",
          },
        }, item.label);
      }));

  /** Quiet inset content card with an optional muted header label and trailing count. */
  const ContextBox = ({ label, trailing, inset = true, padded = true, children }) =>
    h("section", { "data-buzz-ui": "", style: { display: "flex", flexDirection: "column", gap: "var(--space-2)", minWidth: 0 } },
      label || trailing ? h("div", { className: "flex items-center justify-between gap-2" },
        label ? h("span", { className: "text-caption text-subtle", style: { fontWeight: 500 } }, label) : h("span", null),
        trailing != null ? h("span", { className: "text-caption text-subtle tabular-nums" }, String(trailing)) : null) : null,
      h("div", {
        style: {
          minWidth: 0, overflow: "hidden",
          borderRadius: "var(--radius-container)",
          border: "1px solid var(--border-standard)",
          background: inset ? "var(--surface-inset)" : "var(--surface-panel)",
          padding: padded ? "var(--space-3) var(--space-4)" : 0,
          color: "var(--text-standard)",
        },
      }, ...each(children)));

  /** SearchField.tsx (default InputGroup variant): search icon, native search
   * input, optional shortcut keycap hint when empty, and clear IconButton when non-empty. */
  const SearchField = ({ value, onChange, label = "Search", placeholder = "Search", disabled = false, width, inputRef, shortcut }) => {
    const localRef = React.useRef(null);
    const ref = inputRef ?? localRef;
    return h("div", { "data-buzz-ui": "", "data-surface": "inset", className: "buzz-input-group",
        style: { width: width ?? "15rem", maxWidth: "100%", minWidth: width ? undefined : "11rem" } },
      h("span", { className: "buzz-input-leading", "aria-hidden": true }, icon(ICON.search, 16)),
      h("input", { ref, type: "search", "data-buzz-ui": "", className: "buzz-input", "aria-label": label,
        placeholder, value, disabled, autoCorrect: "off", autoCapitalize: "none", spellCheck: false,
        onChange: (event) => onChange(event.target.value) }),
      value ? h("span", { className: "buzz-input-trailing" },
        h(IconButton, { label: `Clear ${label.toLowerCase()}`, glyph: "x", disabled, onClick: () => { onChange(""); ref.current?.focus?.(); } }))
        : shortcut ? h("span", { className: "buzz-input-trailing", "aria-hidden": true }, h(Kbd, null, shortcut)) : null);
  };

  /** EmptyState.tsx. `frame` "none" drops the card border. */
  const EmptyState = ({ glyph, title, description, action, frame }) =>
    h("div", { "data-buzz-ui": "", className: "buzz-empty-state", "data-frame": frame === "none" ? "none" : undefined },
      h("div", { className: "buzz-empty-state-content" },
        glyph ? h("span", { className: "buzz-empty-state-icon", "aria-hidden": true }, icon(ICON[glyph], 32)) : null,
        h("div", { className: "buzz-empty-state-copy" },
          h("h3", { className: "buzz-empty-state-title" }, title),
          description ? h("p", { className: "buzz-empty-state-description" }, description) : null),
        action ? h("div", { className: "buzz-empty-state-action" }, action) : null));

  /** NavigationItem.tsx (variant row): a list row that opens something.
   * `multiline` lets the label wrap. */
  const NavItem = ({ label, trailing, selected = false, multiline = false, onClick, ...props }) =>
    h("button", { type: "button", ...props, "data-buzz-ui": "", className: "navigation-item", "data-variant": "row",
        "data-selected": selected ? "" : undefined, "aria-current": selected ? "page" : undefined, "data-multiline": multiline ? "" : undefined, onClick },
      h("span", { className: "navigation-item-label" }, label),
      trailing == null ? null : h("span", { className: "navigation-item-trailing" }, trailing));

  /** Tabs.tsx, variant "panel" size "sm": pick one of a few items. The
   * indicator is measured from the selected tab, as Base UI does. */
  const Tabs = ({ label, value, items, onChange, variant = "panel" }) => {
    const list = React.useRef(null);
    const bar = React.useRef(null);
    React.useLayoutEffect(() => {
      const place = () => {
        const tab = list.current?.querySelector?.('[role="tab"][aria-selected="true"]');
        if (!tab || !bar.current) return;
        bar.current.style.setProperty("--active-tab-left", `${tab.offsetLeft}px`);
        bar.current.style.setProperty("--active-tab-width", `${tab.offsetWidth}px`);
        bar.current.hidden = false;
      };
      place();
      const watch = typeof ResizeObserver === "function" && list.current ? new ResizeObserver(place) : null;
      watch?.observe(list.current);
      return () => watch?.disconnect();
    }, [value, items.length]);
    const keys = (event) => {
      const at = items.findIndex((item) => item.value === value);
      const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      if (!step || at < 0) return;
      event.preventDefault();
      const next = items[(at + step + items.length) % items.length];
      onChange(next.value);
      requestAnimationFrame?.(() => list.current?.querySelector?.('[role="tab"][aria-selected="true"]')?.focus());
    };
    return h("div", { "data-buzz-ui": "", className: "buzz-tabs", "data-variant": one(VARIANTS.Tabs.variant, variant), "data-size": "sm", "data-orientation": "horizontal" },
      h("div", { ref: list, role: "tablist", "aria-label": label, "aria-orientation": "horizontal", className: "buzz-tabs-list", "data-orientation": "horizontal", onKeyDown: keys },
        h("span", { ref: bar, className: "buzz-tabs-indicator", hidden: true }),
        ...items.map((item) => {
          const selected = item.value === value;
          return h("span", { key: item.value, className: "buzz-tabs-item" },
            h("button", { type: "button", role: "tab", className: "buzz-tabs-tab", title: item.label, "aria-selected": selected, tabIndex: selected ? 0 : -1,
                "data-selected": selected ? "" : undefined, "data-orientation": "horizontal", "data-tab-value": item.value, onClick: () => onChange(item.value) },
              item.tone ? h("span", { "aria-hidden": true, style: { width: "7px", height: "7px", borderRadius: "var(--radius-pill)", flex: "none", ...tintDot(item.tone) } }) : null,
              h("span", null, item.label),
              item.count > 0 ? h(CountBadge, { count: item.count, label: `${item.count} ${item.label}` }) : null,
              !item.count && item.dot ? h(Dot, { label: `${item.label} updated` }) : null));
        })));
  };

  /** Accordion.tsx, variant "form", one item: a section that opens. */
  const Disclosure = ({ title, glyph, children, defaultOpen = false }) => {
    const id = React.useId();
    const [open, setOpen] = React.useState(defaultOpen);
    return h("div", { "data-buzz-ui": "", className: "buzz-accordion", "data-variant": "form" },
      h("div", { className: "buzz-accordion-item" },
        h("h3", { className: "buzz-accordion-heading" },
          h("button", { type: "button", id: `${id}-trigger`, className: "buzz-accordion-trigger text-body", "aria-expanded": open, "aria-controls": `${id}-panel`,
              onClick: () => setOpen(!open) },
            // `glyph`: an ICON name drawn before the title (a gear before Technical details).
            h("span", { className: "flex items-center gap-2", style: { minWidth: 0 } }, glyph && ICON[glyph] ? h("span", { "aria-hidden": true, style: { display: "grid", color: "var(--text-secondary)" } }, icon(ICON[glyph], 16)) : null, h("span", null, title)),
            icon(ICON.chevron, 14))),
        h("div", { id: `${id}-panel`, role: "region", "aria-labelledby": `${id}-trigger`, className: "buzz-accordion-panel", hidden: !open },
          open ? children : null)));
  };

  /** CountBadge.tsx: a count (99+ above 99); nothing at 0. `label` says it in words. */
  const CountBadge = ({ count, label }) => count > 0
    ? h("span", { "data-buzz-ui": "", className: "buzz-count-badge", role: "img", "aria-label": label }, count > 99 ? "99+" : String(count))
    : null;
  /** The unread dot Buzz's rows use: something waits on you, without a count. */
  const Dot = ({ label }) =>
    h("span", { role: "img", "aria-label": label, title: label, style: { display: "grid", placeItems: "center", width: "var(--space-2)", height: "var(--space-2)" } },
      h("span", { style: { width: "var(--space-2)", height: "var(--space-2)", borderRadius: "var(--radius-pill)", background: "var(--text-navigation-unread)" } }));

  /** InlineChip.tsx, an inert link chip (what a link renderer shows in a message). */
  const LinkChip = ({ label }) =>
    h("span", { "data-buzz-ui": "", className: "inline-chip", "data-kind": "link", "data-state": "resolved", role: "img", "aria-label": `Link ${label}` },
      icon(ICON.link, 16, { className: "inline-chip-icon" }),
      h("span", { className: "inline-chip-label" }, label));

  /** A one-time code to confirm elsewhere, as Pairing shows its code. */
  const OneTimeCode = ({ code, label = "Code" }) =>
    h("fieldset", { className: "m-0 w-full whitespace-nowrap rounded-xl border border-shell-edge bg-surface px-4 py-4" },
      h("legend", { className: "sr-only" }, label),
      h("span", { className: "sr-only" }, String(code).split("").join(" ")),
      h("span", { "aria-hidden": true, className: "font-mono text-title font-semibold tracking-widest" }, code));
  /** Pairing's code column: the code above its buttons. */
  const CodeColumn = ({ children }) => h("div", { className: "flex w-64 max-w-full shrink-0 flex-col gap-3" }, ...each(children));

  /** A failure with its retry (relay-staff's Failure). */
  const Failure = ({ message, retry, retryLabel = "Retry" }) =>
    h("div", { className: "flex flex-wrap items-center gap-2" },
      h("p", { role: "alert", className: "text-body-sm text-danger" }, message),
      retry ? h(Button, { size: "sm", onClick: retry }, retryLabel) : null);
  /** `.notice`: something that needs a person, not broken (a warning). */
  const Notice = ({ title, children }) =>
    h("div", { role: "status", className: "notice" }, title ? h("h3", null, title) : null, ...each(children));

  // ---- Reviews: the work, the decision and the list ------------------------------

  /** ValueChip.tsx: a short read-only value (a stake, a fact). `glyph`: an
   * ICON name for its 12px mark; `emphasis`: the label in the standard weight
   * (the stake), else the chip's own. */
  /** Buzz's categorical tints (tokens.css: a step-3 surface under step-12
   * text, with a step-11 mark), the tones a chip, a glyph tile or a flow's
   * dot takes. Anything else draws the default. */
  const CATEGORICAL = {
    blue: { background: "var(--surface-categorical-blue)", color: "var(--text-categorical-blue)", mark: "var(--icon-categorical-blue)" },
    green: { background: "var(--surface-categorical-green)", color: "var(--text-categorical-green)", mark: "var(--icon-categorical-green)" },
    amber: { background: "var(--surface-categorical-amber)", color: "var(--text-categorical-amber)", mark: "var(--icon-categorical-amber)" },
    purple: { background: "var(--surface-categorical-purple)", color: "var(--text-categorical-purple)", mark: "var(--icon-categorical-purple)" },
  };
  const tinted = (tone) => (CATEGORICAL[tone] ? { background: CATEGORICAL[tone].background, color: CATEGORICAL[tone].color } : undefined);
  const Chip = ({ label, glyph, picture, title, tone }) =>
    h("span", { "data-buzz-ui": "", className: "buzz-value-chip", style: tinted(tone) },
      // `picture`: a product's own mark (a data URL) in place of a glyph.
      picture ? h("span", { className: "buzz-value-chip-icon", "aria-hidden": true },
        h("img", { src: picture, alt: "", width: 14, height: 14, style: { display: "block", width: "14px", height: "14px", objectFit: "contain" } }))
        : glyph && ICON[glyph] ? h("span", { className: "buzz-value-chip-icon", "aria-hidden": true }, icon(ICON[glyph], 12)) : null,
      h("span", { className: "buzz-value-chip-text", title: title ?? (typeof label === "string" ? label : undefined) }, label));
  /** An explainer card in Diffs' card frame: a glyph on the inset tile, an
   * eyebrow, a title and its body (a step in a flow, a question's answer). */
  const InfoCard = ({ glyph, eyebrow, title, lead, number, tone, accent, badge, children }) => {
    // `number` ("01") sits top right, across from the glyph's tile; `tone`
    // tints the tile with one of Buzz's categorical pairs; `accent` adds a
    // left highlight rule; `badge` sits beside `title`; `lead` is the
    // emphasised line under the title.
    const tile = glyph && ICON[glyph] ? h("span", { "aria-hidden": true, style: { display: "grid", placeItems: "center", width: "var(--size-control)", height: "var(--size-control)",
      borderRadius: "var(--radius-control)", background: CATEGORICAL[tone]?.background ?? "var(--surface-inset)", color: CATEGORICAL[tone]?.mark ?? "var(--text-standard)" } }, icon(ICON[glyph], 18)) : null;
    const accentBorder = accent && CATEGORICAL[accent] ? { borderInlineStart: `3px solid ${CATEGORICAL[accent].mark}` } : undefined;
    return h("article", { "data-buzz-ui": "", style: { ...card, ...accentBorder, display: "flex", flexDirection: "column", gap: "var(--space-2)", padding: "var(--space-4)" } },
      number ? h("span", { className: "flex items-start justify-between gap-2" }, tile ?? h("span"), h("span", { className: "text-caption text-subtle tabular-nums" }, number)) : tile,
      eyebrow ? h("span", { className: "text-caption text-subtle" }, eyebrow) : null,
      title ? (badge
        ? h("div", { className: "flex flex-wrap items-center gap-2" }, h("h3", { className: "m-0 text-label text-standard" }, title), badge)
        : h("h3", { className: "m-0 text-label text-standard" }, title)) : null,
      lead ? h("p", { className: "m-0 text-label-sm text-standard" }, lead) : null,
      ...each(children));
  };
  /** Chips in a row that wraps. */
  const ChipRow = ({ children }) => h("div", { className: "flex flex-wrap items-center gap-2", style: { minWidth: 0 } }, ...each(children));

  // ---- How Agents Work: a page's opening, drawn as Buzz opens a profile ----
  /** ProfileHero's hero (`.hero`, copied) with one of Buzz's backdrop
   * treatments washed in behind it (`--gradient-4`: orchid field by day,
   * ultraviolet by night), the way an agent's picture washes in behind its
   * profile and fades out below. A centred title and lede, then `children`
   * (a FlowStrip). */
  const Hero = ({ label, title, lede, children }) =>
    h("section", { "aria-label": label, className: copied("hero", "hero"), style: { gap: "var(--space-6)", padding: "calc(var(--space-8) + var(--space-4)) var(--space-4) var(--space-6)", textAlign: "center", overflow: "hidden" } },
      h(CopiedStyles),
      h("div", { className: copied("hero", "avatarBackdrop"), "aria-hidden": true },
        h("div", { className: copied("hero", "avatarBackdropImage"), style: { backgroundImage: "var(--gradient-4)", "--profile-backdrop-filter": "none", "--profile-backdrop-scale": "1", "--profile-backdrop-opacity": "0.85" } })),
      h("div", { style: { display: "grid", gap: "var(--space-3)", justifyItems: "center", maxWidth: "40rem" } },
        h("h2", { className: "m-0 text-title text-standard", style: { textWrap: "balance" } }, title),
        lede ? h("p", { className: "m-0 text-body-lg text-secondary", style: { textWrap: "pretty" } }, lede) : null),
      // What follows (a FlowStrip) keeps its width and scrolls sideways when the panel is narrow.
      children ? h("div", { style: { width: "100%", overflowX: "auto", paddingBlock: "var(--space-2)" } }, ...each(children)) : null);

  /** How a request becomes work, as a strip across a hero: agents on a dashed
   * path, each named by a floating callout, Attention's sonar rings (copied)
   * behind the first, and a Human gate (a Switch, set, that no one can flip
   * here) before the last. `stages`: { title, detail, name, picture, glyph,
   * tone, below }; `gate`: { label }. */
  const FlowStrip = ({ label, stages = [], gate }) => {
    const callout = (stage) => h("span", { style: { display: "inline-flex", alignItems: "center", gap: "var(--space-2)", padding: "var(--space-1h) var(--space-3)", borderRadius: "var(--radius-control)",
        border: "1px solid var(--border-standard)", background: "var(--surface-panel)", boxShadow: "var(--shadow-xs)", whiteSpace: "nowrap" } },
      h("span", { "aria-hidden": true, style: { flex: "none", width: "var(--space-2)", height: "var(--space-2)", borderRadius: "var(--radius-pill)", background: CATEGORICAL[stage.tone]?.mark ?? "var(--text-subtle)" } }),
      h("span", { style: { display: "grid", textAlign: "start" } },
        h("span", { className: "text-label-sm text-standard" }, stage.title),
        stage.detail ? h("span", { className: "text-caption text-subtle" }, stage.detail) : null));
    const node = (stage, index) => h("span", { style: { position: "relative", display: "grid", placeItems: "center", width: "3.75rem", height: "3.75rem" } },
      index === 0 ? h("span", { "aria-hidden": true, style: { position: "absolute", inset: "-2rem", color: "var(--text-subtle)", "--sonar-ring-opacity": 0.2 } },
        ...[0, 1, 2].map((ring) => h("span", { key: ring, className: copied("sonar", "attention-sonar-ring"), style: { inset: `${ring * 15}%` } }))) : null,
      h("span", { style: { position: "relative", display: "grid", placeItems: "center", width: "100%", height: "100%", borderRadius: "50%", background: "var(--surface-panel)",
          border: `1px solid ${index === 0 ? CATEGORICAL[stage.tone]?.mark ?? "var(--border-prominent)" : "var(--border-standard)"}`, boxShadow: "var(--shadow-xs)" } },
        h("span", { "aria-hidden": true, style: { display: "grid", width: "2.5rem", height: "2.5rem" } }, h(AgentPortrait, { name: stage.name, picture: stage.picture })),
        stage.glyph && ICON[stage.glyph] ? h("span", { "aria-hidden": true, style: { position: "absolute", right: "-0.25rem", bottom: "-0.25rem", display: "grid", placeItems: "center", width: "1.375rem", height: "1.375rem",
          borderRadius: "var(--radius-pill)", background: "var(--surface-panel)", border: "1px solid var(--border-standard)", boxShadow: "var(--shadow-xs)", color: "var(--text-secondary)" } }, icon(ICON[stage.glyph], 12)) : null));
    const rows = { display: "grid", gridTemplateRows: "3.25rem 3.75rem 3.25rem", rowGap: "var(--space-2)", justifyItems: "center", minWidth: 0 };
    const gateMark = gate ? h("span", { style: rows },
      h("span"),
      h("span", { role: "img", "aria-label": gate.label, style: { alignSelf: "center", display: "inline-flex", alignItems: "center", gap: "var(--space-2)", padding: "var(--space-1) var(--space-3) var(--space-1) var(--space-1h)",
          borderRadius: "var(--radius-pill)", border: "1px solid var(--border-standard)", background: "var(--surface-panel)", boxShadow: "var(--shadow-xs)", whiteSpace: "nowrap" } },
        h("span", { "aria-hidden": true, style: { display: "grid", pointerEvents: "none" } }, h(Switch, { checked: true, onCheckedChange: () => {}, tabIndex: -1, "aria-hidden": true })),
        h("span", { className: "text-label-sm text-standard" }, gate.label)),
      h("span")) : null;
    const columns = stages.map((stage, index) => (gate && index === stages.length - 1 ? "auto minmax(0, 1fr)" : "minmax(0, 1fr)")).join(" ");
    return h("div", { role: "group", "aria-label": label, style: { position: "relative", width: "100%", minWidth: "38rem" } },
      h("svg", { "aria-hidden": true, xmlns: "http://www.w3.org/2000/svg", style: { position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" } },
        h("line", { x1: "4%", x2: "96%", y1: "50%", y2: "50%", stroke: "var(--border-prominent)", strokeWidth: 2, strokeDasharray: "4 6", strokeLinecap: "round" })),
      h("div", { role: "list", style: { position: "relative", display: "grid", gridTemplateColumns: columns, columnGap: "var(--space-2)", alignItems: "center" } },
        ...stages.flatMap((stage, index) => [
          h("span", { key: stage.title, role: "listitem", "aria-label": stage.detail ? `${stage.title}: ${stage.detail}` : stage.title, style: rows },
            h("span", { style: { alignSelf: "end" } }, stage.below ? null : callout(stage)),
            node(stage, index),
            h("span", { style: { alignSelf: "start" } }, stage.below ? callout(stage) : null)),
          gate && index === stages.length - 2 ? h(Fragment, { key: "gate" }, gateMark) : null,
        ])));
  };

  /** Accordion.tsx, several items (variant "form") in one SettingsGroup card,
   * so they read as Buzz's rows: `items` { id, title, content }; `open`: the
   * ids open at first. */
  const Accordion = ({ label, items = [], open = [] }) =>
    h("div", { "data-buzz-ui": "", className: "buzz-settings-group", "data-layout": "rows", role: "list", "aria-label": label },
      ...items.map((item) => h("div", { key: item.id, role: "listitem", style: { paddingBlock: "var(--space-1)" } },
        h(Disclosure, { title: item.title, defaultOpen: open.includes(item.id) }, item.content))));

  /** A table in Diffs' card frame (as ChangeTable draws its rows): column
   * heads in the caption role, a row per entry, each cell a kit part.
   * `columns`: { key, label, align, width }; `rows`: { id, cells: { [key] } }. */
  const RosterTable = ({ label, columns = [], rows = [] }) =>
    h("div", { "data-buzz-ui": "", role: "region", "aria-label": label, style: { ...card, overflowX: "auto" } },
      h("table", { style: { width: "100%", borderCollapse: "collapse" } },
        h("thead", null, h("tr", null, ...columns.map((col) => h("th", { key: col.key, scope: "col", className: "text-caption text-subtle whitespace-nowrap",
          style: { textAlign: col.align ?? "start", fontWeight: "var(--type-weight-medium)", padding: "var(--space-3) var(--space-4)", borderBottom: "1px solid var(--border-standard)", width: col.width } }, col.label)))),
        h("tbody", null, ...rows.map((row, index) => h("tr", { key: row.id }, ...columns.map((col) => h("td", { key: col.key,
          style: { padding: "var(--space-3) var(--space-4)", verticalAlign: "middle", textAlign: col.align ?? "start", borderTop: index ? "1px solid var(--border-standard)" : undefined, whiteSpace: col.wrap ? "normal" : "nowrap" } },
          row.cells?.[col.key] ?? null)))))));

  /** Diffs' card (bundled/diffs, Diffs.module.css `.card`/`.fileHeader`):
   * the frame around a change. */
  const card = { minWidth: 0, overflow: "hidden", border: "1px solid var(--border-standard)", borderRadius: "var(--radius-control)", background: "var(--surface-panel)", color: "var(--text-standard)" };
  const cardHeader = { display: "flex", alignItems: "center", gap: "var(--space-2)", padding: "var(--space-2) var(--space-3)", background: "var(--surface-inset)" };
  /** Diffs' insert and delete fills (`--diff-code-insert/delete-background-color`):
   * a tint on the words, never red text (red means broken). */
  const RUN = { added: { background: "var(--affordance-success)", borderRadius: "var(--space-half)", textDecoration: "none" },
    removed: { background: "var(--affordance-danger)", borderRadius: "var(--space-half)", textDecoration: "line-through" } };
  /** A word diff as Diffs draws inserted and deleted code: `runs` of
   * { kind: same | added | removed, text }, under its `label`. */
  const DiffText = ({ label, runs }) =>
    h("figure", { style: { ...card, margin: 0 } },
      label ? h("figcaption", { className: "text-caption text-subtle", style: cardHeader }, label) : null,
      h("p", { className: "m-0 text-body", style: { padding: "var(--space-3)", whiteSpace: "pre-wrap", overflowWrap: "anywhere" } },
        ...runs.map((run, index) => run.kind === "same" ? h(Fragment, { key: index }, run.text)
          : h(Fragment, { key: index },
              h(run.kind === "added" ? "ins" : "del", { style: { ...RUN[run.kind], color: "inherit" } },
                h("span", { className: "sr-only" }, run.kind === "added" ? "Added: " : "Removed: "), run.text),
              // A removed word and its replacement read as two words.
              run.kind === "removed" && runs[index + 1]?.kind === "added" ? " " : null))));

  /** Settings before and after, in Diffs' card: each row its label, Now and
   * After; a changed row's new value carries the insert tint, an unchanged
   * row reads once, quietly. */
  const ChangeTable = ({ rows, now = "Now", after = "After" }) =>
    h("div", { "data-buzz-ui": "", role: "table", "aria-label": "Changes", style: card },
      ...rows.map((row, index) => h("div", { key: index, role: "row", style: { display: "grid", gap: "var(--space-1)", padding: "var(--space-3)", borderTop: index ? "1px solid var(--border-standard)" : undefined } },
        row.label ? h("span", { role: "rowheader", className: "text-caption text-subtle" }, row.label) : null,
        row.changed
          ? h(Fragment, null,
              h("span", { role: "cell", className: "text-body-sm text-subtle", style: { display: "grid", gridTemplateColumns: "3.5rem minmax(0, 1fr)", gap: "var(--space-2)" } },
                h("span", { className: "text-caption" }, now), h("span", { style: { overflowWrap: "anywhere" } }, row.before || "None")),
              h("span", { role: "cell", className: "text-body text-standard", style: { display: "grid", gridTemplateColumns: "3.5rem minmax(0, 1fr)", gap: "var(--space-2)" } },
                h("span", { className: "text-caption text-subtle" }, after), h("span", { style: { overflowWrap: "anywhere" } }, h("mark", { style: { ...RUN.added, color: "inherit" } }, row.after || "None"))))
          : h("span", { role: "cell", className: "text-body-sm text-subtle", style: { overflowWrap: "anywhere" } }, `Unchanged: ${row.after || row.before || "None"}`))));

  /** Before and after images, side by side in Diffs' card. `before`/`after`:
   * data URLs; `loading`: the image is still coming. */
  const MediaPair = ({ before, after, loading = false, label = "The work" }) => {
    const figure = (src, caption) => h("figure", { key: caption, style: { margin: 0, display: "grid", gap: "var(--space-1)", minWidth: 0 } },
      src ? h("img", { src, alt: `${label}: ${caption}`, style: { display: "block", width: "100%", height: "auto", borderRadius: "var(--radius-control)", background: "var(--surface-inset)" } })
        : h("div", { role: "img", "aria-label": `${caption} loading`, style: { aspectRatio: "4 / 3", borderRadius: "var(--radius-control)", background: "var(--surface-inset)" } }),
      h("figcaption", { className: "text-caption text-subtle" }, caption));
    return h("div", { "data-buzz-ui": "", "aria-busy": loading || undefined, style: { ...card, display: "grid", gridTemplateColumns: before ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr)", gap: "var(--space-3)", padding: "var(--space-3)" } },
      before ? figure(before, "Now") : null, figure(loading ? null : after, before ? "After" : "The new version"));
  };

  /** The bar fixed under a panel's body (Activity's toolbar border, at the
   * bottom): a `status` line, then the actions. `stacked`: a field above.
   * A long status wraps in full and scrolls past a third of the window, so
   * the actions stay on screen. */
  const DecisionBar = ({ status, stacked = false, children }) =>
    h("div", { "data-buzz-ui": "", role: "group", "aria-label": "Decision", style: { flex: "0 0 auto", display: "flex", flexDirection: stacked ? "column" : "row", flexWrap: "wrap",
        alignItems: stacked ? "stretch" : "center", justifyContent: "space-between", gap: "var(--space-2) var(--space-3)",
        padding: "var(--space-3) var(--space-panel-inset)", borderTop: "1px solid var(--border-standard)", background: "var(--surface-panel)", boxShadow: "var(--shadow-xs)" } },
      status ? h("div", { "aria-live": "polite", style: { minWidth: 0, flex: stacked ? undefined : "1 1 8rem", maxBlockSize: "min(16rem, 34vh)", overflowY: "auto" } }, status) : null,
      ...(children == null ? [] : [stacked ? h("div", { key: "actions", className: "grid gap-2" }, ...each(children))
        : h("div", { key: "actions", className: "flex flex-wrap items-center gap-2" }, ...each(children))]));

  /** A placeholder in the real layout while it loads (Buzz has no skeleton:
   * inset bars in the place of the lines). `layout`: item | list | board. */
  const Skeleton = ({ layout = "item" }) => {
    const bar = (width, height = "var(--space-3)", key) => h("span", { key, style: { display: "block", width, height, borderRadius: "var(--space-1)", background: "var(--surface-inset)" } });
    if (layout === "board") {
      return h("div", { "data-buzz-ui": "", "aria-busy": true, style: { display: "grid", gridTemplateColumns: "repeat(4, minmax(14rem, 1fr))", gap: "var(--space-3)", padding: "var(--space-4)", overflow: "auto" } },
        h("span", { className: "sr-only", role: "status" }, "Loading"),
        ...[0, 1, 2, 3].map((col) => h("div", { key: col, style: { display: "grid", gap: "var(--space-2)", alignContent: "start", padding: "var(--space-3)", borderRadius: "var(--radius-container)", border: "1px solid var(--border-standard)", background: "var(--surface-inset)" } },
          bar("45%", "var(--space-4)", "h"),
          ...[0, 1, 2].map((row) => h("span", { key: row, style: { display: "grid", gap: "var(--space-2)", padding: "var(--space-3)", borderRadius: "var(--radius-control)", border: "1px solid var(--border-standard)", background: "var(--surface-panel)" } },
            bar(row % 2 ? "75%" : "90%", "var(--space-3)", "t"),
            bar("60%", "var(--space-3)", "s"))))));
    }
    const rows = layout === "list"
      ? [0, 1, 2, 3].map((n) => h("span", { key: n, style: { display: "grid", gap: "var(--space-2)", padding: "var(--space-2) var(--space-control-inset)" } }, bar("40%", "var(--space-3)", "a"), bar(n % 2 ? "70%" : "85%", "var(--space-4)", "b")))
      : [bar("30%", "var(--space-3)", "a"), bar("80%", "var(--space-6)", "b"), h("span", { key: "c", className: "flex flex-wrap items-center gap-2" }, bar("6rem", "var(--space-5)", "c1"), bar("4rem", "var(--space-5)", "c2"), bar("5rem", "var(--space-5)", "c3")), bar("100%", "8rem", "d")];
    return h("div", { "data-buzz-ui": "", "aria-busy": true, style: { display: "grid", gap: "var(--space-4)" } }, h("span", { className: "sr-only", role: "status" }, "Loading"), ...rows);
  };

  /** RadioGroup.tsx and Radio (variant "card" or "default"): one choice among
   * a few. Each option is a card (`title`, one-line `description`); the
   * chosen one takes Buzz's selected tint. The label activates the radio, as
   * Buzz's does, so the whole card is the hit target. */
  const ChoiceCards = ({ label, value, onChange, options = [], disabled = false, variant = "card", size = "md" }) => {
    const base = React.useId();
    const kind = variant === "default" ? "default" : "card";
    const dim = size === "sm" ? "sm" : "md";
    return h("div", { "data-buzz-ui": "", role: "radiogroup", "aria-label": label, className: "buzz-radio-group", "data-size": dim },
      ...options.map((option, index) => {
        const checked = option.id === value;
        const off = disabled || !!option.disabled;
        const controlId = `${base}-${index}`;
        return h("label", { key: option.id, className: "buzz-choice", "data-variant": kind, "data-size": dim, htmlFor: controlId },
          h("button", { type: "button", id: controlId, role: "radio", "aria-checked": checked, "aria-labelledby": `${controlId}-label`,
              "aria-describedby": option.description ? `${controlId}-description` : undefined, disabled: off,
              "data-buzz-ui": "", className: "buzz-radio", "data-variant": kind, "data-size": dim,
              "data-checked": checked ? "" : undefined, "data-disabled": off ? "" : undefined,
              onClick: () => { if (!off && !checked) onChange?.(option.id); } },
            checked ? h("span", { className: "buzz-radio-indicator" }) : null),
          h("span", null,
            h("span", { id: `${controlId}-label`, className: "buzz-choice-label" }, option.title),
            option.description ? h("span", { id: `${controlId}-description`, className: "buzz-choice-description" }, option.description) : null));
      }));
  };

  /** Checkbox.tsx (Base UI Checkbox.Root) without its label: the row names it. */
  const Checkbox = ({ checked, onCheckedChange, label, disabled, size = "md" }) =>
    h("button", { type: "button", role: "checkbox", "aria-checked": !!checked, "aria-label": label, disabled,
        "data-buzz-ui": "", className: "buzz-checkbox", "data-size": size === "sm" ? "sm" : "md",
        "data-checked": checked ? "" : undefined, "data-disabled": disabled ? "" : undefined,
        onClick: (event) => { event.stopPropagation(); if (!disabled) onCheckedChange(!checked); } },
      checked ? h("span", { "aria-hidden": true, style: { display: "flex" } }, icon(ICON.check, size === "sm" ? 12 : 14)) : null);

  /** Activity's row (MessageListRow, NavigationItem multiline) in a
   * NavigationCard, so a Checkbox can sit beside it without nesting controls:
   * `title` (the sender's place), `subtitle` (the preview's), `meta` (the
   * date's). `picked`/`onPick`: an explicit selection; `quiet`: muted;
   * `chips`: optional quiet metadata chips rendered beneath the subtitle. */
  const SelectRow = ({ title, subtitle, meta, avatar, thumbnail, chips, selected = false, picked, onPick, pickLabel, onOpen, quiet = false }) =>
    h("li", { style: { minWidth: 0, listStyle: "none" } },
      h("div", { "data-buzz-ui": "", "data-navigation-card": "", "data-tone": "default", className: "navigation-card",
          style: { borderRadius: "var(--radius-control)", border: selected ? "1px solid var(--border-prominent)" : "1px solid transparent",
            background: selected ? "var(--surface-panel)" : undefined, boxShadow: selected ? "var(--shadow-xs)" : undefined } },
        h("div", { className: "navigation-card-row" },
          h("button", { type: "button", "data-variant": "row", "data-multiline": "", "data-buzz-ui": "", className: "navigation-item",
              "data-selected": selected ? "" : undefined, "aria-current": selected ? "true" : undefined, onClick: onOpen },
            // MessageListRow's avatar slot (`.rowAvatar`): who made it.
            avatar ? h("span", { style: { display: "grid", flex: "none", width: "var(--space-8)", height: "var(--space-8)", placeItems: "center", alignSelf: "flex-start", marginBlockStart: "var(--space-row-gap)" } }, avatar) : null,
            h("span", { className: "navigation-item-label" },
              h("span", { style: { display: "flex", flexDirection: "column", gap: "var(--space-1)", minWidth: 0, whiteSpace: "normal", paddingBlock: "var(--space-row-gap)" } },
                h("span", { style: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "var(--space-1) var(--space-control-inset)" } },
                  h("strong", { className: `text-label-sm ${quiet ? "text-subtle" : "text-standard"}`, style: { minWidth: 0, overflowWrap: "anywhere" } }, title),
                  meta ? h("span", { className: "text-caption text-subtle tabular-nums", style: { flex: "0 0 auto" } }, meta) : null),
                subtitle ? h("span", { className: "text-body-sm text-subtle", style: { maxInlineSize: "64ch", overflow: "hidden", overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" } }, subtitle) : null,
                chips?.length ? h("span", { className: "flex flex-wrap items-center gap-1", style: { marginBlockStart: "var(--space-half)" } },
                  ...chips.map((chip, index) => h(Chip, { key: chip.label ?? index, label: chip.label, glyph: chip.glyph, tone: chip.tone }))) : null,
                thumbnail ? h("img", { src: thumbnail, alt: "", style: { display: "block", width: "100%", maxHeight: "5rem", objectFit: "cover", objectPosition: "top", borderRadius: "var(--radius-control)", border: "1px solid var(--border-standard)", marginBlockStart: "var(--space-1)" } }) : null))),
          onPick ? h("span", { style: { order: -1, flex: "none", display: "grid", placeItems: "center", paddingBlock: "calc(var(--space-row-gap) + var(--space-half))", paddingInlineStart: "var(--space-control-inset)" } },
            h(Checkbox, { checked: !!picked, onCheckedChange: onPick, label: pickLabel ?? (typeof title === "string" ? `Select ${title}` : "Select") })) : null)));

  /** A titled list of rows (Activity's list): `label`, a quiet `count` pill,
   * optional `spaced`, and optional `tone` ("attention" tints the dot and count softly amber). */
  const ListGroup = ({ label, count, spaced = false, tone, children }) =>
    h("section", { "data-buzz-ui": "", style: { display: "grid", gap: spaced ? "var(--space-2)" : "var(--space-1h)", minWidth: 0 } },
      label ? h("h3", { className: "text-caption text-subtle", style: { margin: 0, padding: "0 var(--space-control-inset)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "var(--space-2)", fontWeight: "var(--type-weight-medium)" } },
        h("span", { style: { display: "inline-flex", alignItems: "center", gap: "var(--space-1h)", minWidth: 0 } },
          tone === "attention" ? h("span", { "aria-hidden": true, style: { flex: "none", width: "var(--space-2)", height: "var(--space-2)", borderRadius: "var(--radius-pill)", background: "var(--icon-categorical-amber)" } }) : null,
          h("span", null, label)),
        count ? h("span", { className: "text-caption tabular-nums", style: { padding: "0 var(--space-1h)", borderRadius: "var(--radius-pill)",
          background: tone === "attention" ? "var(--surface-categorical-amber)" : "var(--surface-panel)",
          color: tone === "attention" ? "var(--text-categorical-amber)" : "var(--text-subtle)",
          border: tone === "attention" ? undefined : "1px solid var(--border-standard)" } }, String(count)) : null) : null,
      h("ul", { role: "list", style: { margin: 0, padding: 0, display: "grid", gap: spaced ? "0.625rem" : "var(--space-1)" } }, ...each(children)));

  /** Activity's workspace: the list pane beside the preview (Inbox.module.css
   * `.workspace`, `.listPane`, `.scroll`). Too narrow for both, the preview
   * takes the space while it shows something. `listFooter` sits pinned at the
   * bottom of the queue rail (e.g. keyboard shortcuts). */
  const Split = ({ label, list, listHeader, listFooter, detail, showing = false }) => {
    const box = React.useRef(null);
    const [narrow, setNarrow] = React.useState(false);
    React.useLayoutEffect(() => {
      const node = box.current;
      if (!node || typeof ResizeObserver !== "function") return undefined;
      const watch = new ResizeObserver(() => setNarrow(node.clientWidth < 720));
      watch.observe(node);
      return () => watch.disconnect();
    }, []);
    const pane = { display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0 };
    return h("div", { ref: box, "data-buzz-ui": "", style: { display: "flex", flex: 1, minWidth: 0, minHeight: 0 } },
      narrow && showing ? null : h("div", { role: "region", "aria-label": label, style: { ...pane, flex: narrow ? 1 : "0 0 min(26rem, 40%)", background: "var(--surface-inset)", borderRight: narrow ? undefined : "1px solid var(--border-standard)" } },
        // `listHeader` (the list's filters) stays put while the list scrolls under it.
        listHeader ? h("div", { style: { flex: "0 0 auto", padding: "var(--space-3) var(--space-3) var(--space-2)", borderBottom: "1px solid var(--border-standard)", background: "var(--surface-panel)" } }, listHeader) : null,
        h("div", { style: { flex: 1, minHeight: 0, overflow: "auto", padding: "var(--space-3) var(--space-2) var(--space-panel-inset)" } }, list),
        listFooter ? h("div", { style: { flex: "0 0 auto", padding: "var(--space-2) var(--space-3)", borderTop: "1px solid var(--border-standard)", background: "var(--surface-panel)" } }, listFooter) : null),
      narrow && !showing ? null : h("div", { style: { ...pane, flex: 1, background: "var(--surface-panel)" } }, typeof detail === "function" ? detail(narrow) : detail));
  };

  /** Avatar.tsx at a row's size: a picture, or its name's first letter.
   * `shape` squircle for an agent, circle for a person. */
  const Avatar = ({ name, picture, size = "small", shape = "circle", label }) => {
    const [failed, setFailed] = React.useState(false);
    const letter = (Array.from(String(name ?? "").trim())[0] ?? "?").toUpperCase();
    const dim = one(VARIANTS.Avatar.size, size);
    return h("span", { className: "buzz-avatar-status", "data-size": dim, "data-shape": shape === "squircle" ? "squircle" : "circle" },
      h("span", { "data-buzz-ui": "", className: "buzz-avatar", "data-size": dim, "data-avatar-shape": shape === "squircle" ? "squircle" : "circle", "data-fallback-surface": "subtle",
          role: label ? "img" : undefined, "aria-label": label, "aria-hidden": label ? undefined : true },
        picture && !failed
          ? h("img", { src: picture, alt: "", loading: "lazy", decoding: "async", referrerPolicy: "no-referrer", "data-loaded": "true", onError: () => setFailed(true) })
          : h("span", { "data-avatar-fallback": "", "aria-hidden": true }, letter)));
  };
  /** Who made something and what set it off, as Buzz writes a message's
   * author line: the maker's Avatar and name (and the app they used), then
   * the origin with its mark. `onOrigin` makes the origin open its thread. */
  const Byline = ({ avatar, name, badge, detail, origin, originGlyph, onOrigin }) =>
    h("div", { "data-buzz-ui": "", style: { display: "grid", gap: "var(--space-1)", minWidth: 0 } },
      h("div", { className: "flex flex-wrap items-center gap-2", style: { minWidth: 0 } },
        avatar ?? null,
        h("span", { className: "text-label-sm text-standard", style: { minWidth: 0, overflowWrap: "anywhere" } }, name),
        // Badge.tsx (tone success): a fact Black 4 checked, not one the agent reported.
        badge ? h("span", { "data-buzz-ui": "", className: "buzz-badge", "data-size": "xs", "data-tone": "success" }, badge) : null,
        detail ? h("span", { className: "text-caption text-subtle", style: { minWidth: 0, overflowWrap: "anywhere" } }, detail) : null),
      origin ? (onOrigin
        ? h("span", null, h(Button, { variant: "link", size: "text", onClick: onOrigin }, h(Fragment, null, originGlyph && ICON[originGlyph] ? icon(ICON[originGlyph], 12, { style: { marginInlineEnd: "var(--space-1)", verticalAlign: "-1px" } }) : null, origin)))
        : h("span", { className: "flex items-center gap-1 text-caption text-subtle" }, originGlyph && ICON[originGlyph] ? icon(ICON[originGlyph], 12) : null, origin)) : null);
  /** The work, big: a frame that takes the panel's height (Diffs' card,
   * `.preview`), with its Now / After toggle at the top. The live work area is
   * sized by the article's grid. Buzz places the native browser using its
   * measured bounds, regardless of any DOM overflow clipping. */
  const Canvas = ({ label, toolbar, fit = false, compact = false, children }) =>
    h("figure", { "aria-label": label, style: { ...card, borderRadius: "var(--radius-container)", boxShadow: "var(--shadow-xs)", margin: 0, position: "relative", display: "flex", flexDirection: "column", flex: compact ? "0 0 auto" : "1 1 auto", minHeight: fit ? 0 : compact ? "14rem" : "min(34rem, 64vh)", maxHeight: compact ? "26rem" : undefined } },
      toolbar ? h("div", { style: { ...cardHeader, justifyContent: "space-between", borderBottom: "1px solid var(--border-standard)" } }, ...each(toolbar)) : null,
      h("div", { style: { flex: 1, minHeight: 0, display: "flex", alignItems: "stretch", justifyContent: "center", overflow: "auto", background: "var(--surface-inset)" } }, ...each(children)));
  /** Layers in the canvas, each filling it, the last on top (a live page over its capture). */
  const Layers = ({ children }) =>
    h("div", { style: { position: "relative", flex: 1, display: "grid", minHeight: 0 } },
      ...each(children).filter(Boolean).map((child, index) => h("div", { key: index, style: { gridArea: "1 / 1", display: "flex", minHeight: 0, overflow: "hidden" } }, child)));
  /** A picture of the work filling the canvas (an image, or the platform's capture of a page). */
  const CanvasImage = ({ src, alt }) => src
    ? h("img", { src, alt, style: { display: "block", maxWidth: "100%", maxHeight: "100%", objectFit: "contain", margin: "auto" } })
    : h("div", { role: "img", "aria-label": `${alt} loading`, "aria-busy": true, style: { flex: 1, background: "var(--surface-inset)" } });
  /** A quiet line of short values (the stake, the facts), wrapped in full:
   * the mark stays beside its first line. */
  const QuietLine = ({ glyph, children }) =>
    h("p", { className: "m-0 text-caption text-subtle", style: { display: "flex", gap: "var(--space-1)", alignItems: "baseline", minWidth: 0 } },
      glyph && ICON[glyph] ? icon(ICON[glyph], 12, { style: { flex: "none", alignSelf: "flex-start", marginBlockStart: "0.125rem" } }) : null,
      h("span", { style: { minWidth: 0, overflowWrap: "anywhere" } }, children));
  /** What approving permits, in full. */
  const Permits = (text) => h("p", { className: "m-0 text-body-sm text-standard", style: { overflowWrap: "anywhere" } }, text);
  /** The heading and details scroll within their rows when live work fills
   * the panel. The browser itself scrolls within the space between them. */
  const Article = ({ label, heading, details, fit = false, children }) =>
    h("article", { "aria-label": label, style: fit
        ? { display: "grid", gridTemplateRows: "fit-content(25%) minmax(0, 1fr) fit-content(25%)", gap: "var(--space-3)", flex: 1, minHeight: 0 }
        : { display: "flex", flexDirection: "column", gap: "var(--space-3)", flex: "1 0 auto", minHeight: "100%" } },
      fit ? h("div", { style: { overflow: "auto" } }, heading) : heading, ...each(children),
      fit ? h("div", { style: { overflow: "auto" } }, details) : details);
  /** The question, in full, the heading of the item. */
  const Question = (text) => h("h2", { className: "m-0 text-heading text-standard", style: { overflowWrap: "anywhere", textWrap: "balance" } }, text);

  /** The finished work as a page, in Diffs' card (`.preview`: a bounded,
   * scrolling frame) with an embedded view inside. */
  const Frame = ({ label, children }) =>
    h("div", { "data-buzz-ui": "", role: "group", "aria-label": label, style: { ...card, display: "flex", height: "min(28rem, 60vh)", minHeight: "16rem" } }, ...each(children));
  /** A full-sized, Buzz-native decision card inside a conversation message:
   * header strip on inset surface, bold work body, and an inline DecisionBar. */
  const DecisionCard = ({ label, header, footer, children }) =>
    h("article", { "data-buzz-ui": "", "aria-label": label, style: { minWidth: 0, width: "100%", overflow: "hidden", border: "1px solid var(--border-standard)",
        borderRadius: "var(--radius-container)", background: "var(--surface-panel)", color: "var(--text-standard)", boxShadow: "var(--shadow-sm)", display: "flex", flexDirection: "column" } },
      header ? h("div", { style: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "var(--space-2) var(--space-3)",
        padding: "var(--space-3) var(--space-panel-inset)", background: "var(--surface-inset)", borderBottom: "1px solid var(--border-standard)" } }, ...each(header)) : null,
      h("div", { style: { display: "flex", flexDirection: "column", gap: "var(--space-3)", padding: "var(--space-4) var(--space-panel-inset)", minWidth: 0 } }, ...each(children)),
      footer ?? null);
  /** A message's card (Diffs' DiffMessage card): a quiet frame around rows. */
  const MessageCard = ({ label, children }) =>
    h("div", { "data-buzz-ui": "", role: "group", "aria-label": label, style: { ...card, width: "100%", display: "grid" } }, ...each(children));
  /** One row in a message's card: the question, its live state, Open or custom actions. */
  /** A table cell's identity: the avatar held beside its lines (as MessageRow lays out its avatar), never wrapped above them. */
  const AvatarCell = ({ avatar, children }) =>
    h("div", { style: { display: "flex", alignItems: "flex-start", gap: "var(--space-2)", minWidth: 0 } },
      avatar ? h("span", { style: { flex: "none", display: "grid" } }, avatar) : null,
      h("span", { style: { display: "grid", gap: "var(--space-1)", minWidth: 0, flex: 1 } }, ...each(children)));
  const MessageRow = ({ title, subtitle, avatar, thumbnail, loading = false, onOpen, openLabel = "Open", onActivate, activateLabel, actions }) => {
    const media = thumbnail ? h("img", { src: thumbnail, alt: "", style: { width: "4.5rem", height: "3.25rem", objectFit: "cover", objectPosition: "top", flex: "none", borderRadius: "var(--radius-control)", border: "1px solid var(--border-standard)" } })
      : avatar ? h("span", { style: { flex: "none", display: "grid" } }, avatar) : null;
    const copy = h("span", { style: { display: "grid", gap: "var(--space-1)", minWidth: 0, flex: 1 } },
      h("span", { className: "text-label-sm text-standard", style: { overflowWrap: "anywhere" } }, title),
      loading ? h("span", { style: { display: "block", width: "40%", height: "var(--space-3)", borderRadius: "var(--space-1)", background: "var(--surface-inset)" } })
        : subtitle ? h("span", { className: "text-caption text-subtle" }, subtitle) : null);
    const body = onActivate
      ? h("button", { type: "button", "aria-expanded": false, "aria-label": activateLabel, onClick: onActivate,
          style: { display: "flex", alignItems: "center", gap: "var(--space-3)", minWidth: 0, flex: "1 1 12rem", padding: 0, border: 0, background: "transparent", color: "inherit", textAlign: "left", cursor: "pointer" } },
          media, copy)
      : h("span", { style: { display: "flex", alignItems: "center", gap: "var(--space-3)", minWidth: 0, flex: "1 1 12rem" } }, media, copy);
    return h("div", { style: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "var(--space-2) var(--space-3)", padding: "var(--space-2) var(--space-3)", minWidth: 0 } },
      body,
      actions ? h("span", { className: "flex flex-wrap items-center gap-2", style: { flex: "none" } }, ...each(actions))
        : onOpen ? h(Button, { size: "sm", variant: "outline", onClick: onOpen }, openLabel) : null);
  };

  // Text, in the roles Buzz's pages write.
  const Title = (text, props = {}) => h("h2", { ...props, className: "text-heading" }, text);
  const Heading = (text) => h("h3", { className: "text-label" }, text);
  const Paragraph = (text) => h("p", { className: "m-0 text-body" }, text);
  const Caption = (text) => h("span", { className: "text-caption text-subtle" }, text);
  /** A row's emphasised line (Activity's sender). */
  const Strong = (text) => h("span", { className: "text-label-sm text-standard" }, text);
  /** Lines stacked inside a row's label. */
  const Lines = (...lines) => h("span", { className: "grid gap-1" }, ...lines);
  /** A status or alert line, as Builderlab's sign-in writes it. */
  const Line = (text, { role, id, danger = false } = {}) => h("p", { role, id, className: danger ? "m-0 text-body-sm text-danger" : "m-0 text-body-sm text-secondary" }, text);
  /** Pre-formatted text (the file viewer's). */
  const Pre = (text) => h("pre", { style: { margin: 0, fontFamily: "var(--font-mono)", fontSize: "var(--text-mono)", lineHeight: "var(--text-mono--line-height)",
    whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: "18rem", overflow: "auto" } }, text);

  // ---- Agents: Buzz's Agents page (src/bundled/agents), drawn with Buzz's own
  // rules copied under the kit's names (see kit/copy.mjs) ----
  // ---- copied from Buzz by kit/copy.mjs; the canary checks it; never edit it here ----
  const COPIED_FROM = "v1.0.12-preview.5-98-g8be3bc7c5";
  const COPIED = [
   {
    "file": "src/bundled/agents/AgentCard.module.css",
    "prefix": "card",
    "rules": [
     ".grid {\n  display: grid;\n  grid-template-columns: repeat(auto-fill, minmax(min(100%, 12rem), 1fr));\n  gap: var(--space-2);\n  outline: none;\n  position: relative;\n}",
     ".slot {\n  display: grid;\n  min-width: 0;\n}",
     ".card {\n  position: relative;\n  isolation: isolate;\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  justify-content: center;\n  gap: var(--space-3);\n  min-width: 0;\n  min-height: 15.25rem;\n  padding: var(--space-8) var(--space-3) var(--space-4);\n  border: 1px solid transparent;\n  border-radius: var(--radius-container);\n  \n  background: var(--interaction-fill);\n  text-align: center;\n  user-select: none;\n}",
     ".agentCard {\n  --profile-backdrop-mask: linear-gradient(to bottom, black, 25%, transparent);\n  --profile-backdrop-filter: blur(40px) saturate(4);\n  --profile-backdrop-scale: 2;\n  --profile-backdrop-opacity: 0.64;\n  \n  --profile-backdrop-duration: 0s;\n  gap: var(--space-6);\n  border: 0;\n  justify-content: flex-end;\n  padding: calc(var(--space-8) * 2 + var(--space-2)) var(--space-6)\n    var(--space-6);\n}",
     ".identity {\n  position: relative;\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  gap: var(--space-2);\n  min-width: 0;\n  max-width: 100%;\n}",
     ".card:is([role=\"option\"], [role=\"gridcell\"]) {\n  cursor: pointer;\n}",
     ".card:is([aria-selected=\"true\"], [data-selected=\"true\"]) {\n  border-color: var(--border-prominent);\n  box-shadow: var(--shadow-sm);\n}",
     ".agentCard:is([aria-selected=\"true\"], [data-selected=\"true\"]) {\n  --profile-backdrop-opacity: 0.76;\n  box-shadow:\n    inset 0 0 0 1px var(--border-prominent),\n    var(--shadow-sm);\n}",
     "@media (forced-colors: active) {\n.agentCard:is([aria-selected=\"true\"], [data-selected=\"true\"]) {\n    outline: 2px solid Highlight;\n    outline-offset: -2px;\n  }\n}",
     "html[data-keyboard-navigation] .card:focus-visible {\n  outline: 2px solid var(--border-focus);\n  outline-offset: 2px;\n}",
     ".portrait {\n  display: grid;\n  place-items: center;\n  flex-shrink: 0;\n  width: clamp(4rem, 16cqw, 8rem);\n  height: clamp(4rem, 16cqw, 8rem);\n}",
     ".portrait > [class~=\"buzz-avatar-status\"] {\n  width: 75%;\n  height: 75%;\n}",
     ".card[data-unavailable] .portrait {\n  opacity: 0.5;\n}",
     ".portrait > :is(img, video) {\n  width: 100%;\n  height: 100%;\n  object-fit: contain;\n}",
     ".name {\n  \n  margin-block: calc(-1 * var(--space-2)) var(--space-2);\n  max-width: 100%;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}",
     ".identity .name {\n  margin-block: 0;\n}",
     ".agentCard\n.portrait:has(\n  >  [class~=\"buzz-avatar-status\"]\n) {\n  width: clamp(3rem, 12cqw, 6rem);\n  height: clamp(3rem, 12cqw, 6rem);\n}",
     ".agentCard .portrait > [class~=\"buzz-avatar-status\"] {\n  width: 100%;\n  height: 100%;\n}",
     ".detail {\n  display: flex;\n  align-items: center;\n  gap: var(--space-1);\n  max-width: 100%;\n  color: var(--text-secondary);\n  font-size: var(--text-body-sm-size, 0.8125rem);\n}",
     ".agentCard .detail {\n  min-height: var(--space-6);\n}",
     ".detailText {\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}",
     ".actions {\n  --interaction-fill: var(--interaction-selected);\n  --interaction-hover: var(--interaction-pressed);\n  max-width: 100%;\n  display: flex;\n  flex-wrap: wrap;\n  justify-content: center;\n  gap: var(--space-2);\n}",
     "@media (max-width: 560px) {\n.grid {\n    grid-template-columns: repeat(2, minmax(0, 1fr));\n  }\n}",
     "@media (max-width: 360px) {\n.grid {\n    grid-template-columns: minmax(0, 1fr);\n  }\n}",
     ".menu {\n  position: absolute;\n  top: var(--space-2);\n  right: var(--space-2);\n}",
     ".bestie {\n  position: absolute;\n  top: var(--space-2);\n  left: var(--space-2);\n  pointer-events: none;\n}"
    ]
   },
   {
    "file": "src/bundled/agents/AgentsPage.module.css",
    "prefix": "page",
    "rules": [
     ".browse {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr);\n  height: 100%;\n  min-height: 0;\n}",
     ".browse[data-side] {\n  grid-template-columns: minmax(0, 1fr) minmax(\n      20rem,\n      var(--secondary-panel-width, 28rem)\n    );\n}",
     ".main {\n  container-type: inline-size;\n  min-width: 0;\n  min-height: 0;\n}",
     ".inventory {\n  height: 100%;\n  min-height: 0;\n  overflow: auto;\n}",
     ".build {\n  position: relative;\n  display: flex;\n  flex-direction: column;\n  height: 100%;\n  min-height: 0;\n  min-width: 0;\n}",
     ".detailsScroll {\n  --profile-content-inset: var(--space-5);\n  --agent-footer-height: 0px;\n  flex: 1;\n  min-height: 0;\n  overflow: auto;\n  display: flex;\n  flex-direction: column;\n  gap: var(--space-4);\n  padding: var(--space-5) var(--profile-content-inset);\n  padding-block-end: calc(var(--space-5) + var(--agent-footer-height));\n  scroll-padding-block-end: calc(var(--space-5) + var(--agent-footer-height));\n}",
     "@media (max-width: 30rem) {\n.detailsScroll {\n    --profile-content-inset: var(--space-2);\n  }\n}",
     ".identityPortrait {\n  position: relative;\n  width: min(8rem, 100%);\n  aspect-ratio: 1;\n}",
     ".identityCard > :is([aria-hidden=\"true\"], .identityPortrait) {\n  filter: grayscale(var(--agent-artwork-grayscale, 0));\n}",
     ".identityCard > .identityPortrait {\n  filter: grayscale(var(--agent-artwork-grayscale, 0))\n    blur(var(--agent-artwork-blur, 0px));\n  \n  scale: var(--agent-artwork-scale, 1);\n  opacity: var(--agent-artwork-opacity, 1);\n}",
     ".work {\n  min-width: 0;\n}",
     "@media (max-width: 52rem) {\n.browse[data-side] {\n    grid-template-columns: minmax(0, 1fr);\n  }\n}",
     ".content {\n  display: flex;\n  flex-direction: column;\n  gap: var(--space-6);\n  width: 100%;\n  max-width: 48rem;\n  margin-inline: auto;\n  padding: clamp(var(--space-4), 6vh, calc(var(--space-16) + var(--space-4)))\n    var(--space-6) var(--space-8);\n}",
     ".nameActions {\n  display: grid;\n  grid-template-columns: repeat(2, minmax(0, 1fr));\n  gap: var(--space-2);\n  width: 12rem;\n  max-width: 100%;\n}",
     ".identityName {\n  position: relative;\n  width: 100%;\n}",
     ".nameEditor {\n  position: absolute;\n  inset: 0;\n  display: flex;\n  align-items: center;\n  text-align: center;\n}"
    ]
   },
   {
    "file": "src/features/profiles/ProfileHero.module.css",
    "prefix": "hero",
    "rules": [
     ".hero {\n  --profile-backdrop-mask: linear-gradient(to bottom, black, 25%, transparent);\n  position: relative;\n  isolation: isolate;\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  gap: var(--space-4);\n  min-width: 0;\n  padding: calc(var(--space-8) + var(--space-4)) var(--space-4);\n  border-radius: var(--radius-container);\n  background: var(--surface-panel);\n}",
     ".actions {\n  --interaction-fill: var(--interaction-selected);\n  --interaction-hover: var(--interaction-pressed);\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  flex-wrap: wrap;\n  gap: var(--space-2);\n}",
     ".avatarBackdrop {\n  position: absolute;\n  inset: 0;\n  z-index: -1;\n  overflow: hidden;\n  border-radius: inherit;\n  pointer-events: none;\n  mask-image: var(--profile-backdrop-mask, none);\n}",
     ".avatarBackdropImage {\n  width: 100%;\n  height: 100%;\n  background-size: cover;\n  background-position: center;\n  filter: var(\n    --profile-backdrop-filter,\n    blur(var(--profile-backdrop-blur, 40px))\n      saturate(var(--profile-backdrop-saturation, 4))\n  );\n  transform: scale(var(--profile-backdrop-scale, 2));\n  opacity: var(--profile-backdrop-opacity, 0.64);\n  transition:\n    opacity var(--profile-backdrop-duration, 0s) var(--easing-state),\n    transform var(--profile-backdrop-duration, 0s) var(--easing-enter);\n}",
     "@media (prefers-reduced-transparency: reduce), (forced-colors: active) {\n.avatarBackdrop {\n    display: none;\n  }\n}",
     ".panelHero {\n  margin-inline: calc(\n    var(--space-1) -\n    var(--profile-content-inset, var(--space-5))\n  );\n}",
     ".panelHero:first-child {\n  margin-top: calc(var(--space-1) - var(--space-5));\n}",
     ".hero :is(h2, h3) {\n  text-wrap: balance;\n}"
    ]
   },
   {
    "file": "src/features/panels/Panels.module.css",
    "prefix": "panels",
    "rules": [
     ".workspace {\n  background: var(--surface-panel);\n  display: flex;\n  flex-direction: column;\n  min-width: 0;\n  min-height: 0;\n  height: 100%;\n}",
     ".workspace > header {\n  flex-wrap: nowrap;\n  flex-shrink: 0;\n}",
     ".workspaceBody {\n  display: grid;\n  flex: 1;\n  min-height: 0;\n  min-width: 0;\n}",
     ".workspacePane {\n  display: grid;\n  grid-area: 1 / 1;\n  min-height: 0;\n  min-width: 0;\n}",
     ".workspaceBody {\n  --workspace-push-duration: 300ms;\n  --workspace-push-easing: cubic-bezier(0.2, 0, 0, 1);\n}"
    ]
   },
   {
    "file": "src/bundled/watching/sonar.css",
    "prefix": "sonar",
    "rules": [
     ".attention-sonar-ring {\n  position: absolute;\n  border: 1px solid currentColor;\n  border-radius: 50%;\n  opacity: var(--sonar-ring-opacity);\n}"
    ]
   }
  ];
  const AVATARS = [{"id":"buzzies-1","label":"Buzzies 1","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-1.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-1.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-1.mp4"},
    {"id":"buzzies-2","label":"Buzzies 2","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-2.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-2.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-2.mp4"},
    {"id":"buzzies-3","label":"Buzzies 3","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-3.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-3.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-3.mp4"},
    {"id":"buzzies-4","label":"Buzzies 4","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-4.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-4.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-4.mp4"},
    {"id":"buzzies-5","label":"Buzzies 5","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-5.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-5.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-5.mp4"},
    {"id":"buzzies-6","label":"Buzzies 6","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-6.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-6.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-6.mp4"},
    {"id":"buzzies-7","label":"Buzzies 7","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-7.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-7.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-7.mp4"},
    {"id":"buzzies-8","label":"Buzzies 8","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-8.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-8.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-8.mp4"},
    {"id":"buzzies-9","label":"Buzzies 9","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-9.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-9.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-9.mp4"},
    {"id":"buzzies-10","label":"Buzzies 10","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-10.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-10.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-10.mp4"},
    {"id":"buzzies-11","label":"Buzzies 11","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-11.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-11.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-11.mp4"},
    {"id":"buzzies-12","label":"Buzzies 12","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-12.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-12.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-12.mp4"},
    {"id":"buzzies-13","label":"Buzzies 13","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-13.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-13.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-13.mp4"},
    {"id":"buzzies-14","label":"Buzzies 14","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-14.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-14.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-14.mp4"},
    {"id":"buzzies-15","label":"Buzzies 15","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-15.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-15.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-15.mp4"},
    {"id":"buzzies-16","label":"Buzzies 16","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-16.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-16.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-16.mp4"},
    {"id":"buzzies-17","label":"Buzzies 17","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-17.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-17.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-17.mp4"},
    {"id":"buzzies-18","label":"Buzzies 18","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-18.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-18.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-18.mp4"},
    {"id":"buzzies-19","label":"Buzzies 19","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-19.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-19.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-19.mp4"},
    {"id":"buzzies-20","label":"Buzzies 20","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-20.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-20.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-20.mp4"},
    {"id":"buzzies-21","label":"Buzzies 21","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-21.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-21.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-21.mp4"},
    {"id":"buzzies-22","label":"Buzzies 22","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-22.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-22.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-22.mp4"},
    {"id":"buzzies-23","label":"Buzzies 23","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-23.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-23.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-23.mp4"},
    {"id":"buzzies-24","label":"Buzzies 24","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-24.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-24.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-24.mp4"},
    {"id":"buzzies-25","label":"Buzzies 25","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-25.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-25.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-25.mp4"},
    {"id":"buzzies-26","label":"Buzzies 26","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-26.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-26.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-26.mp4"},
    {"id":"buzzies-27","label":"Buzzies 27","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-27.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-27.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-27.mp4"},
    {"id":"buzzies-28","label":"Buzzies 28","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-28.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-28.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-28.mp4"},
    {"id":"buzzies-32","label":"Buzzies 32","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-32.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-32.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-32.mp4"},
    {"id":"buzzies-33","label":"Buzzies 33","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/poster/buzzies/buzzies-33.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/webm/buzzies/buzzies-33.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20261030T174937230Z/hevc/buzzies/buzzies-33.mp4"},
    {"id":"fuzzies-1","label":"Fuzzies 1","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-1.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-1.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-1.mp4"},
    {"id":"fuzzies-2","label":"Fuzzies 2","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-2.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-2.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-2.mp4"},
    {"id":"fuzzies-3","label":"Fuzzies 3","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-3.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-3.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-3.mp4"},
    {"id":"fuzzies-4","label":"Fuzzies 4","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-4.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-4.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-4.mp4"},
    {"id":"fuzzies-5","label":"Fuzzies 5","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-5.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-5.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-5.mp4"},
    {"id":"fuzzies-6","label":"Fuzzies 6","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-6.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-6.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-6.mp4"},
    {"id":"fuzzies-7","label":"Fuzzies 7","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-7.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-7.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-7.mp4"},
    {"id":"fuzzies-8","label":"Fuzzies 8","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-8.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-8.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-8.mp4"},
    {"id":"fuzzies-9","label":"Fuzzies 9","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-9.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-9.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-9.mp4"},
    {"id":"fuzzies-10","label":"Fuzzies 10","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-10.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-10.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-10.mp4"},
    {"id":"fuzzies-11","label":"Fuzzies 11","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-11.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-11.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-11.mp4"},
    {"id":"fuzzies-12","label":"Fuzzies 12","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-12.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-12.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-12.mp4"},
    {"id":"fuzzies-13","label":"Fuzzies 13","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-13.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-13.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-13.mp4"},
    {"id":"fuzzies-14","label":"Fuzzies 14","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-14.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-14.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-14.mp4"},
    {"id":"fuzzies-15","label":"Fuzzies 15","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-15.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-15.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-15.mp4"},
    {"id":"fuzzies-16","label":"Fuzzies 16","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-16.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-16.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-16.mp4"},
    {"id":"fuzzies-17","label":"Fuzzies 17","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-17.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-17.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-17.mp4"},
    {"id":"fuzzies-18","label":"Fuzzies 18","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-18.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-18.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-18.mp4"},
    {"id":"fuzzies-19","label":"Fuzzies 19","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/fuzzies/fuzzies-19.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/fuzzies/fuzzies-19.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/fuzzies/fuzzies-19.mp4"},
    {"id":"gloopies-1","label":"Gloopies 1","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-1.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-1.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-1.mp4"},
    {"id":"gloopies-2","label":"Gloopies 2","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-2.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-2.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-2.mp4"},
    {"id":"gloopies-3","label":"Gloopies 3","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-3.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-3.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-3.mp4"},
    {"id":"gloopies-4","label":"Gloopies 4","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-4.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-4.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-4.mp4"},
    {"id":"gloopies-5","label":"Gloopies 5","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-5.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-5.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-5.mp4"},
    {"id":"gloopies-6","label":"Gloopies 6","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-6.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-6.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-6.mp4"},
    {"id":"gloopies-7","label":"Gloopies 7","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-7.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-7.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-7.mp4"},
    {"id":"gloopies-8","label":"Gloopies 8","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-8.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-8.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-8.mp4"},
    {"id":"gloopies-9","label":"Gloopies 9","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-9.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-9.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-9.mp4"},
    {"id":"gloopies-10","label":"Gloopies 10","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-10.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-10.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-10.mp4"},
    {"id":"gloopies-11","label":"Gloopies 11","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-11.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-11.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-11.mp4"},
    {"id":"gloopies-12","label":"Gloopies 12","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-12.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-12.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-12.mp4"},
    {"id":"gloopies-13","label":"Gloopies 13","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-13.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-13.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-13.mp4"},
    {"id":"gloopies-14","label":"Gloopies 14","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-14.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-14.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-14.mp4"},
    {"id":"gloopies-15","label":"Gloopies 15","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-15.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-15.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-15.mp4"},
    {"id":"gloopies-16","label":"Gloopies 16","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-16.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-16.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-16.mp4"},
    {"id":"gloopies-17","label":"Gloopies 17","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-17.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-17.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-17.mp4"},
    {"id":"gloopies-18","label":"Gloopies 18","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-18.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-18.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-18.mp4"},
    {"id":"gloopies-19","label":"Gloopies 19","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-19.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-19.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-19.mp4"},
    {"id":"gloopies-20","label":"Gloopies 20","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-20.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-20.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-20.mp4"},
    {"id":"gloopies-21","label":"Gloopies 21","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-21.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-21.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-21.mp4"},
    {"id":"gloopies-22","label":"Gloopies 22","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-22.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-22.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-22.mp4"},
    {"id":"gloopies-23","label":"Gloopies 23","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/gloopies/gloopies-23.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/gloopies/gloopies-23.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/gloopies/gloopies-23.mp4"},
    {"id":"pollies-2","label":"Figgies 2","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/pollies/pollies-2.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/pollies/pollies-2.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/pollies/pollies-2.mp4"},
    {"id":"pollies-9","label":"Figgies 9","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/pollies/pollies-9.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/pollies/pollies-9.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/pollies/pollies-9.mp4"},
    {"id":"pollies-10","label":"Figgies 10","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/pollies/pollies-10.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/pollies/pollies-10.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/pollies/pollies-10.mp4"},
    {"id":"pollies-21","label":"Figgies 21","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/pollies/pollies-21.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/pollies/pollies-21.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/pollies/pollies-21.mp4"},
    {"id":"pollies-23","label":"Figgies 23","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/pollies/pollies-23.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/pollies/pollies-23.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/pollies/pollies-23.mp4"},
    {"id":"pollies-24","label":"Figgies 24","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/pollies/pollies-24.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/pollies/pollies-24.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/pollies/pollies-24.mp4"},
    {"id":"pollies-25","label":"Figgies 25","url":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/poster/pollies/pollies-25.png","webm":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/webm/pollies/pollies-25.webm","hevc":"https://dwwgwmfqqjotj.cloudfront.net/avatars/20260925T154625166Z/hevc/pollies/pollies-25.mp4"}];
  // ---- end copied from Buzz ----
  /** The kit's name for a copied Buzz class: `copied("card", "agentCard")`. */
  const copied = (prefix, ...names) => names.map((name) => `b4copy-${prefix}-${name}`).join(" ");
  const renameSelectors = (prefix, selectors) => selectors.replace(/\.([a-zA-Z][\w-]*)/g, (match, name) => (name.startsWith("buzz") ? match : `.${copied(prefix, name)}`));
  const renameRule = (prefix, rule) => (rule.startsWith("@")
    ? rule.replace(/^([^{]*\{)([\s\S]*)\}$/, (match, head, body) => head + body.replace(/(^|\})([^{}]+)\{/g, (inner, end, selectors) => end + renameSelectors(prefix, selectors) + "{") + "}")
    : rule.replace(/^[^{]+/, (selectors) => renameSelectors(prefix, selectors)));
  const COPIED_CSS = COPIED.map((file) => file.rules.map((rule) => renameRule(file.prefix, rule)).join("\n")).join("\n");
  /** The copied rules, once per page that draws agent parts. */
  // AgentBrowse owns its split pane. Preserve the divider on Buzz releases
  // whose native profile panel now draws the border in a different component.
  const agentPaneCss = `
.b4copy-page-side { position: relative; min-height: 0; min-width: 0; border-inline-start: 1px solid var(--border-standard); }
@media (max-width: 52rem) { .b4copy-page-side { border-inline-start: 0; } }
`;
  const CopiedStyles = () => h("style", null, COPIED_CSS + agentPaneCss);

  const appleWebKit = () => typeof navigator !== "undefined" && /^(Mac|iPhone|iPad|iPod)/.test(navigator.platform ?? "")
    && /AppleWebKit/.test(navigator.userAgent ?? "") && !/Chrome|Chromium|Edg/.test(navigator.userAgent ?? "");
  const stillMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  /** Buzz's avatar pack for a picture (its poster URL), if it is one. */
  const packOf = (picture) => AVATARS.find((avatar) => avatar.url === String(picture ?? "").split("#", 1)[0]);

  /** Avatar.tsx, size "fill", squircle: a picture, or its name's first letter. */
  const AvatarImage = ({ name, picture }) => {
    const [failed, setFailed] = React.useState(false);
    const letter = (Array.from(String(name ?? "").trim())[0] ?? "?").toUpperCase();
    return h("span", { className: "buzz-avatar-status", "data-size": "fill", "data-shape": "squircle" },
      h("span", { "data-buzz-ui": "", className: "buzz-avatar", "data-size": "fill", "data-avatar-shape": "squircle", "data-fallback-surface": "subtle", "aria-hidden": true },
        picture && !failed
          ? h("img", { src: picture, alt: "", loading: "lazy", decoding: "async", referrerPolicy: "no-referrer", "data-loaded": "true", onError: () => setFailed(true) })
          : h("span", { "data-avatar-fallback": "", "aria-hidden": true }, letter)));
  };
  /** AgentPortrait: a pack avatar plays its animation (PackedAgentAvatar),
   * any other picture shows still. `cover` fills a backdrop. */
  const AgentPortrait = ({ name, picture, cover = false }) => {
    const pack = packOf(picture);
    if (!pack) return h(AvatarImage, { name, picture });
    const fit = { width: "100%", height: "100%", objectFit: cover ? "cover" : "contain" };
    if (!pack.webm || stillMotion()) return h("img", { src: pack.url, alt: cover ? "" : pack.label, style: fit });
    const sources = [h("source", { key: "webm", type: "video/webm", src: pack.webm })];
    if (pack.hevc) sources[appleWebKit() ? "unshift" : "push"](h("source", { key: "hevc", type: 'video/mp4; codecs="hvc1"', src: pack.hevc }));
    return h("video", { className: "agent-packed-video", loop: true, playsInline: true, autoPlay: true, preload: "auto", poster: pack.url,
      "aria-label": cover ? undefined : pack.label, style: fit,
      ref: (video) => { if (video) { video.muted = true; video.play?.()?.catch?.(() => {}); } } }, ...sources);
  };
  /** ProfileBackdrop: the picture, blurred, behind a card or the profile. */
  const Backdrop = ({ name, picture }) => {
    if (!picture) return null;
    const pack = packOf(picture);
    return h("div", { className: copied("hero", "avatarBackdrop"), "aria-hidden": true },
      pack && pack.webm && !stillMotion()
        ? h("div", { className: copied("hero", "avatarBackdropImage") }, h(AgentPortrait, { name, picture, cover: true }))
        : h("div", { className: copied("hero", "avatarBackdropImage"), style: { backgroundImage: `url("${pack ? pack.url : picture}")` } }));
  };

  /** A navigation tab in a panel header (Tabs variant "navigation"): the
   * page's own title (`main`), or a closable tab for what is open beside it. */
  const HeaderTab = ({ label, art, main = false, onClose }) =>
    h("div", { "data-buzz-ui": "", className: "buzz-tabs", "data-variant": "navigation", "data-size": "md", "data-orientation": "horizontal" },
      h("div", { role: "tablist", "aria-label": main ? `${label} header` : "Panel tabs", className: "buzz-tabs-list", "data-orientation": "horizontal" },
        h("span", { className: "buzz-tabs-item", "data-closable": onClose ? "" : undefined },
          h("button", { type: "button", role: "tab", "aria-selected": true, "data-selected": main ? undefined : "", title: label,
              "data-buzz-ui": "", className: "navigation-item", "data-variant": "row" },
            art ? h("span", { className: "buzz-tabs-icon", "aria-hidden": true }, art) : null,
            h("span", { className: "navigation-item-label" }, label)),
          onClose ? h("button", { type: "button", "aria-label": `Close ${label} tab`, title: `Close ${label} tab`, onClick: onClose,
              "data-buzz-ui": "", className: "buzz-button", "data-variant": "ghost", "data-size": "sm", "data-button-shape": "capsule",
              "data-icon-variant": "ghost", "data-icon-size": "xs", "data-icon-shape": "control" },
            h("span", { className: "buzz-button-label" }, icon(ICON.x, 16))) : null)));

  /** The Agents page (AgentsPage.tsx): the page's header tab, a centred
   * column with `tabs` (and `action` beside them) over the content, and
   * `side` (an AgentPanel) beside it when something is open. */
  const AgentBrowse = ({ label, art, tabs, action, side, children }) =>
    h("div", { className: "h-full min-h-0" },
      h(CopiedStyles),
      h("div", { className: copied("page", "browse"), "data-side": side ? "" : undefined },
        h("div", { className: copied("page", "main") },
          h("section", { className: "panel", "data-buzz-surface": "", "data-shape": "panel", "aria-label": label },
            h("div", { className: "flex h-full min-h-0 flex-col" },
              h("header", { "data-buzz-ui": "", className: "panel-header", "data-variant": "default" },
                h("div", { className: "panel-header-title" }, h(HeaderTab, { label, art, main: true }))),
              h("div", { className: "min-h-0 flex-1" },
                h("div", { className: copied("page", "inventory") },
                  h("div", { className: copied("page", "content") },
                    tabs || action ? h("div", { className: "flex flex-wrap items-center justify-between gap-3" }, tabs ?? null, action ?? null) : null,
                    ...each(children))))))),
        side ?? null));

  /** Agents grid gap and the design system's auto-fit component tracks. */
  const Columns = ({ label, min = "14rem", children }) =>
    h("div", { className: copied("card", "grid"), role: "region", "aria-label": label,
      style: { gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${min}), 1fr))` } },
      h(CopiedStyles), ...each(children));

  /** Board workspace: airy Kanban board or list table on the left with an optional
   * right-hand Buzz card inspector (collapsing cleanly on narrow windows). */
  const BoardWorkspace = ({ label, board, detail, showing = false }) => {
    const box = React.useRef(null);
    const [narrow, setNarrow] = React.useState(false);
    React.useLayoutEffect(() => {
      const node = box.current;
      if (!node || typeof ResizeObserver !== "function") return undefined;
      const watch = new ResizeObserver(() => setNarrow(node.clientWidth < 840));
      watch.observe(node);
      return () => watch.disconnect();
    }, []);
    const pane = { display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0 };
    const renderedDetail = typeof detail === "function" ? detail(narrow) : detail;
    return h("div", { ref: box, "data-buzz-ui": "", style: { display: "flex", flex: 1, minWidth: 0, minHeight: 0 } },
      narrow && showing ? null : h("div", { role: "region", "aria-label": label,
          style: { ...pane, flex: 1, overflow: "auto", padding: "var(--space-5) var(--space-6)" } }, board),
      renderedDetail ? h("div", { style: { ...pane, flex: narrow ? 1 : "0 0 min(25rem, 38%)",
          borderLeft: narrow ? undefined : "1px solid var(--border-standard)", background: "var(--surface-panel)" } }, renderedDetail) : null);
  };

  /** Multi-column Kanban track: 4 columns by default (or 3 for customer active stages),
   * keeping readable card width without crowding beside the card inspector. */
  const BoardColumns = ({ label, columns = 4, children }) =>
    h("div", { "data-buzz-ui": "", role: "region", "aria-label": label,
        style: { display: "grid", gridTemplateColumns: columns === 3 ? "repeat(3, minmax(15rem, 1fr))" : "repeat(4, minmax(14.25rem, 1fr))", gap: "var(--space-4)",
          alignItems: "start", minHeight: "100%", width: "100%" } },
      ...each(children));

  /** One open-ground Kanban column: color-coded stage dot, title, quiet tabular count,
   * optional quick-add button, and clean drop highlight when dragging. */
  const BoardColumn = ({ label, tone, glyph, count = 0, action, empty = "No cards", dropActive = false, onDragOver, onDragLeave, onDrop, children }) => {
    const items = each(children).filter(Boolean);
    return h("section", { "data-buzz-ui": "", "aria-label": `${label} (${count})`,
        onDragOver, onDragLeave, onDrop,
        style: { display: "flex", flexDirection: "column", gap: "0.625rem", minWidth: 0,
          padding: dropActive ? "var(--space-2)" : 0,
          margin: dropActive ? "calc(-1 * var(--space-2))" : 0,
          borderRadius: "var(--radius-container)",
          border: dropActive ? "1px dashed var(--border-prominent)" : "1px solid transparent",
          background: dropActive ? "color-mix(in srgb, var(--border-prominent) 6%, var(--surface-panel))" : "transparent" } },
      h("header", { style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "var(--space-2)",
          padding: "2px var(--space-1) var(--space-1)" } },
        h("div", { className: "flex items-center gap-2", style: { minWidth: 0 } },
          tone
            ? h("span", { "aria-hidden": true, style: { width: "8px", height: "8px", borderRadius: "var(--radius-pill)", flex: "none", ...tintDot(tone) } })
            : glyph && ICON[glyph] ? h("span", { className: "text-subtle", style: { display: "flex", flex: "none" }, "aria-hidden": true }, icon(ICON[glyph], 14)) : null,
          h("h3", { className: "m-0 text-label-sm text-standard", style: { fontWeight: 600 } }, label),
          h("span", { className: "text-caption text-subtle tabular-nums", "aria-label": `${count} cards` }, String(count))),
        action ?? null),
      items.length
        ? h("ul", { role: "list", style: { margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: "0.625rem" } }, ...items)
        : h("p", { className: "m-0 text-caption text-subtle", style: { padding: "var(--space-5) var(--space-3)", textAlign: "center",
            border: "1px dashed var(--border-standard)", borderRadius: "var(--radius-container)" } }, empty));
  };

  /** One Buzz-native Kanban or triage card: crisp hairline border, bold ink border when
   * selected, dashed violet treatment for `variant="private"`, optional `eyebrow`,
   * 3-line summary, pill `meta`, and non-nested `trailing` action. */
  const BoardCard = ({ title, eyebrow, summary, meta, trailing, selected = false, variant = "default", onOpen, draggable = false, dropBefore = false, onDragStart, onDragEnd, onDragOver, onDragLeave, onDrop }) => {
    const isPrivate = variant === "private";
    const cardBorder = selected
      ? "1.5px solid var(--text-standard)"
      : isPrivate
        ? `1px dashed color-mix(in srgb, ${TINT.violet} 48%, var(--border-standard))`
        : "1px solid var(--border-standard)";
    const cardBg = isPrivate
      ? `color-mix(in srgb, ${TINT.violet} 4%, var(--surface-panel))`
      : "var(--surface-panel)";
    const titleColor = isPrivate ? `color-mix(in srgb, ${TINT.violet} 74%, var(--text-standard))` : undefined;
    return h("li", { style: { minWidth: 0, listStyle: "none", borderTop: dropBefore ? "2px solid var(--border-prominent)" : undefined, paddingTop: dropBefore ? "var(--space-1)" : undefined },
        draggable: draggable || undefined, onDragStart, onDragEnd, onDragOver, onDragLeave, onDrop },
      h("div", { "data-buzz-ui": "", "data-navigation-card": "", "data-tone": "default", className: "navigation-card",
          style: { background: cardBg, borderRadius: "var(--radius-container)", border: cardBorder,
            boxShadow: selected ? "var(--shadow-sm)" : undefined, overflow: "hidden" } },
        h("div", { className: "navigation-card-row" },
          h("button", { type: "button", "data-variant": "row", "data-multiline": "", "data-buzz-ui": "", className: "navigation-item",
              "data-selected": selected ? "" : undefined, "aria-current": selected ? "true" : undefined, onClick: onOpen,
              style: { padding: "0.875rem 0.9375rem" } },
            h("span", { className: "navigation-item-label" },
              h("span", { style: { display: "flex", flexDirection: "column", gap: "0.4375rem", minWidth: 0, whiteSpace: "normal" } },
                eyebrow ? h("span", { className: "flex items-center justify-between gap-2", style: { minWidth: 0 } }, ...each(eyebrow)) : null,
                h("strong", { className: "text-label-sm text-standard", style: { minWidth: 0, overflowWrap: "anywhere", fontWeight: 500, lineHeight: 1.38, color: titleColor, display: isPrivate ? "inline-flex" : undefined, alignItems: isPrivate ? "center" : undefined, gap: isPrivate ? "0.375rem" : undefined } },
                  isPrivate ? icon(ICON.alert, 13, { style: { flex: "none" } }) : null,
                  title),
                summary ? h("span", { className: "text-body-sm text-subtle",
                  style: { overflow: "hidden", overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", lineHeight: 1.42 } }, summary) : null,
                meta ? h("span", { className: "flex flex-wrap items-center gap-1", style: { marginBlockStart: "0.1875rem", gap: "0.375rem" } }, ...each(meta)) : null))),
          trailing ? h("span", { style: { flex: "none", display: "flex", alignItems: "flex-start", gap: "var(--space-1)", paddingBlockStart: "0.625rem", paddingInlineEnd: "0.625rem" } }, ...each(trailing)) : null)));
  };

  /** The card grid (role grid). */
  const AgentGrid = ({ label, busy = false, rows = false, children }) =>
    h("div", { className: copied("card", "grid"), style: rows ? { gridTemplateColumns: "minmax(0, 1fr)" } : undefined },
      h("div", { role: "grid", "aria-label": label, "aria-busy": busy || undefined, className: "contents" }, ...each(children)));

  /** AgentCard.tsx: the portrait large, the name, one line about it
   * (`detail`, after `art`); `badge` top left (where Buzz marks a Bestie),
   * `menu` top right. */
  const AgentCard = ({ name, picture, detail, summary, action, art, badge, menu, compact = false, selected = false, unavailable = false, onSelect, onOpen }) =>
    h("div", { role: "row", className: copied("card", "slot") },
      h("div", { role: "gridcell", "aria-label": name, "aria-selected": selected, "data-selected": String(selected), tabIndex: 0,
          "data-unavailable": unavailable ? "" : undefined, className: copied("card", "card", "agentCard"),
          style: compact ? { minHeight: 0, flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-start",
            gap: "var(--space-3)", padding: "var(--space-3) var(--space-4)", textAlign: "start" } : undefined,
          onClick: (event) => { if (!event.target.closest?.("[data-card-control], button, input")) onSelect?.(); },
          onDoubleClick: (event) => { if (!event.target.closest?.("[data-card-control], button, input")) onOpen?.(); },
          onKeyDown: (event) => { if (event.target !== event.currentTarget) return;
            if (event.key === "Enter" || event.key === " ") { event.preventDefault(); (onOpen ?? onSelect)?.(); } } },
        compact ? [
          h(Avatar, { key: "avatar", name, picture, size: "small", shape: "squircle" }),
          h("div", { key: "identity", className: "flex min-w-0 flex-col gap-1", style: { flex: "1 1 12rem", overflowWrap: "anywhere" } },
            h("div", { className: "flex flex-wrap items-center gap-2" }, h("strong", { className: "text-label" }, name), badge),
            summary ? h("span", { className: "text-body-sm text-standard" }, summary) : null,
            detail ? h("span", { className: "text-caption text-secondary" }, detail) : null),
          h("div", { key: "actions", className: "flex items-center gap-1", style: { marginInlineStart: "auto" } }, action, menu),
        ] : [
          h(Backdrop, { key: "backdrop", name, picture }),
          badge ? h("span", { key: "badge", className: copied("card", "bestie") }, badge) : null,
          menu ? h("div", { key: "menu", className: copied("card", "menu") }, menu) : null,
          h("span", { key: "portrait", className: copied("card", "portrait"), "aria-hidden": true }, h(AgentPortrait, { name, picture })),
          h("span", { key: "identity", className: copied("card", "identity") },
            h("span", { className: `${copied("card", "name")} text-label` }, name),
            detail ? h("span", { className: copied("card", "detail") }, art ?? null, h("span", { className: copied("card", "detailText") }, detail)) : null),
        ]));

  /** A picture (a logo) at a glyph's size, for a tab icon or a card's mark. */
  const Picture = ({ src, size = 16 }) => h("img", { src, alt: "", width: size, height: size, style: { display: "block" } });
  /** One of the kit's ICONs at Buzz's glyph size. */
  const Glyph = ({ name, size = 16 }) => icon(ICON[name] ?? ICON.check, size);
  /** The same glyph as a data URL for Buzz's dock and page search. */
  const glyphImage = (name) => {
    const paths = [].concat(ICON[name] ?? ICON.check).map((d) => `<path d="${d}"/>`).join("");
    return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`)}`;
  };

  /** A mark on a card, drawn as Buzz draws its Bestie mark (a glass-clear
   * button shape): `art` (16px) and a word, in `color`. */
  const CardMark = ({ art, label, color }) =>
    h("span", { "data-buzz-ui": "", className: "buzz-button", "data-variant": "glass-clear", "data-size": "sm", "data-button-shape": "capsule", "aria-hidden": true },
      h("span", { className: "buzz-button-label", style: color ? { color } : undefined }, art ?? null, label));

  /** The open agent beside the grid: a Panel whose header is one closable
   * tab with the agent's portrait (PanelWorkspace). */
  const AgentPanel = ({ name, picture, onClose, children }) =>
    h("aside", { className: copied("page", "side"), onKeyDown: (event) => { if (event.key === "Escape" && !event.defaultPrevented) onClose?.(); } },
      h("section", { className: "panel", "data-buzz-surface": "", "data-shape": "panel", "aria-label": "Agent profile" },
        h("div", { className: copied("panels", "workspace") },
          h("header", { "data-buzz-ui": "", className: "panel-header", "data-variant": "default" },
            h("div", { className: "panel-header-title" },
              h(HeaderTab, { label: name, onClose, art: h("span", { className: "block h-full w-full" }, h(AgentPortrait, { name, picture })) }))),
          h("div", { className: copied("panels", "workspaceBody") },
            h("div", { role: "tabpanel", className: copied("panels", "workspacePane") }, ...each(children))))));

  /** AgentDetails.tsx: the hero (backdrop, portrait, name, `under` it,
   * `actions`), then the agent's sections. `editing` replaces the name with
   * its editor. */
  const AgentProfile = ({ name, picture, under, actions, editing, children }) =>
    h("div", { className: copied("page", "build") },
      h("div", { className: copied("page", "detailsScroll") },
        h("aside", { "aria-label": `${name} identity`, className: `${copied("hero", "hero", "panelHero")} ${copied("page", "identityCard")}` },
          h(Backdrop, { name, picture }),
          h("div", { className: copied("page", "identityPortrait") }, h(AgentPortrait, { name, picture })),
          h("div", { className: copied("page", "identityName") },
            h("h2", { className: "m-0 text-body-lg text-center break-words", style: editing ? { visibility: "hidden" } : undefined }, name),
            editing ? h("div", { className: copied("page", "nameEditor") }, editing) : null),
          under ?? null,
          actions ? h("div", { className: copied("hero", "actions") }, ...each(actions)) : null),
        h("section", { "aria-label": `${name} settings`, className: copied("page", "work") }, ...each(children))));
  /** The name's editor in the hero (Input appearance "heading"). */
  const NameInput = ({ value, onChange, onSubmit, onCancel, label = "Agent name", placeholder = "Name your agent", invalid }) =>
    h("input", { "data-buzz-ui": "", className: "buzz-input", "data-appearance": "heading", "aria-label": label, placeholder, value, autoFocus: true,
      "aria-invalid": invalid || undefined, onChange: (event) => onChange(event.target.value),
      onKeyDown: (event) => { if (event.key === "Enter") { event.preventDefault(); onSubmit?.(); } else if (event.key === "Escape") { event.preventDefault(); onCancel?.(); } } });
  /** Cancel and Save under the name while it is edited. */
  const NameActions = ({ children }) => h("div", { className: copied("page", "nameActions") }, ...each(children));

  /** Menu.tsx: a "…" button (IconButton, `variant` glass-ghost on a card,
   * glass or subtle in a hero) that opens Buzz's menu of `items`
   * ({ label, onSelect, tone: "danger" }). */
  const Menu = ({ label, items, variant = "glass-ghost" }) => {
    const [open, setOpen] = React.useState(false);
    const trigger = React.useRef(null);
    const popup = React.useRef(null);
    const kind = one(["glass-ghost", "glass", "subtle", "ghost"], variant);
    React.useLayoutEffect(() => {
      const list = popup.current, at = trigger.current;
      if (!list || !at || typeof document === "undefined") return undefined;
      if (!open) { try { list.hidePopover?.(); } catch {} return undefined; }
      Object.assign(list.style, { position: "fixed", margin: "0", inset: "auto", top: "0px", left: "0px" });
      try { list.showPopover?.(); } catch {}
      const box = at.getBoundingClientRect();
      list.style.setProperty("--available-width", `${window.innerWidth - 16}px`);
      list.style.setProperty("--available-height", `${Math.max(120, window.innerHeight - box.bottom - 12)}px`);
      Object.assign(list.style, { top: `${box.bottom + 4}px`, left: `${Math.max(8, box.right - list.offsetWidth)}px` });
      list.querySelector('[role="menuitem"]')?.focus({ preventScroll: true });
      const away = (event) => { if (!list.contains(event.target) && !at.contains(event.target)) setOpen(false); };
      const keys = (event) => { if (event.key === "Escape") { event.stopPropagation(); event.preventDefault(); setOpen(false); at.focus(); } };
      document.addEventListener("pointerdown", away, true);
      document.addEventListener("keydown", keys, true);
      return () => { document.removeEventListener("pointerdown", away, true); document.removeEventListener("keydown", keys, true); };
    }, [open]);
    return h(Fragment, null,
      h("button", { ref: trigger, type: "button", "aria-label": label, title: label, "aria-haspopup": "menu", "aria-expanded": open,
          "data-buzz-ui": "", className: "buzz-button", "data-variant": kind, "data-size": "sm", "data-button-shape": "capsule",
          "data-icon-variant": kind, "data-icon-size": "sm", "data-icon-shape": "control", "data-popup-open": open ? "" : undefined,
          onClick: () => setOpen((value) => !value) },
        h("span", { className: "buzz-button-label" }, icon(ICON.dots, 16))),
      h("div", { ref: popup, popover: "manual", role: "menu", "aria-label": label, "data-buzz-ui": "", className: "buzz-menu-popup text-body-sm",
          onKeyDown: (event) => {
            const rows = [...event.currentTarget.querySelectorAll('[role="menuitem"]')];
            const at = rows.indexOf(document.activeElement);
            if (event.key === "ArrowDown") { event.preventDefault(); rows[Math.min(at + 1, rows.length - 1)]?.focus(); }
            else if (event.key === "ArrowUp") { event.preventDefault(); rows[Math.max(at - 1, 0)]?.focus(); }
            else if (event.key === "Tab") setOpen(false);
          } },
        ...items.map((item) => h("div", { key: item.label, role: "menuitem", tabIndex: -1, className: "buzz-menu-item", "data-tone": item.tone === "danger" ? "danger" : "default",
          onPointerMove: (event) => { if (document.activeElement !== event.currentTarget) event.currentTarget.focus({ preventScroll: true }); },
          onFocus: (event) => event.currentTarget.setAttribute("data-highlighted", ""),
          onBlur: (event) => event.currentTarget.removeAttribute("data-highlighted"),
          onClick: () => { setOpen(false); trigger.current?.focus?.(); item.onSelect?.(); },
          onKeyDown: (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setOpen(false); trigger.current?.focus?.(); item.onSelect?.(); } } },
          item.label))));
  };

  /** Buzz's avatar packs to pick from (the Change avatar dock's posters): `value` is the picture. */
  const AvatarChoices = ({ value, onChange, disabled }) =>
    h("fieldset", { "aria-label": "Agent avatars", disabled, className: "flex flex-wrap gap-2 p-0 m-0", style: { border: 0 } },
      ...AVATARS.map((avatar) => h("button", { key: avatar.id, type: "button", "aria-label": avatar.label, "aria-pressed": avatar.url === value,
          "data-buzz-ui": "", className: "buzz-surface-button", onClick: () => onChange(avatar.url),
          style: { width: "var(--size-control)", height: "var(--size-control)", padding: 0, border: 0, background: "transparent", cursor: "pointer",
            borderRadius: "var(--radius-control)", boxShadow: avatar.url === value ? "inset 0 0 0 2px var(--border-prominent)" : undefined } },
        h("img", { src: avatar.url, alt: "", loading: "lazy", draggable: false, style: { width: "100%", height: "100%", objectFit: "contain" } }))));

  // Lines Buzz writes around its cards.
  const Note = (text) => h("p", { className: "m-0 text-body-sm text-secondary" }, text);
  const ErrorLine = (text) => h("p", { role: "alert", className: "buzz-field-error" }, text);
  const Spinner = () => icon(ICON.loader, 16, { className: "motion-safe:animate-spin" });
  /** A line of progress: Buzz's spinner beside a few words. */
  const Status = (text) => h("span", { role: "status", className: "flex items-center gap-2 text-body-sm text-secondary" }, h(Spinner), text);
  /** A value a row shows but does not change. */
  const Value = (text) => h("span", { className: "text-body-sm" }, text);
  /** A line a row shows as broken (red only for broken). */
  const Alert = (text) => h("span", { role: "alert", className: "text-danger" }, text);
  const Code = (text) => h("code", { className: "text-body tabular-nums", style: { letterSpacing: "0.08em" } }, text);

  // ---- Fleet / Command Center primitives (status matrix, activity strip, data table, command palette, 3-pane workspace) ----
  const TONE_DOT = {
    ok: { background: "color-mix(in srgb, var(--affordance-success) 82%, var(--text-standard) 18%)" },
    working: { background: "var(--text-navigation-unread)" },
    // Dots and rings use the strong danger text colour: the danger affordance is a soft fill that vanishes on dark surfaces.
    warning: { background: "color-mix(in srgb, var(--text-danger) 55%, var(--affordance-success) 45%)" },
    down: { background: "var(--text-danger)" },
    stopped: { background: "var(--text-secondary)", opacity: 0.45 },
    unknown: { background: "transparent", border: "1.5px solid var(--text-secondary)", boxSizing: "border-box" },
  };
  const TONE_BADGE = {
    ok: { background: "var(--affordance-success)", color: "var(--text-standard)", border: "1px solid transparent" },
    working: { background: "color-mix(in srgb, var(--text-navigation-unread) 16%, transparent)", color: "var(--text-standard)", border: "1px solid color-mix(in srgb, var(--text-navigation-unread) 32%, transparent)" },
    warning: { background: "color-mix(in srgb, var(--affordance-danger) 14%, var(--affordance-success) 10%)", color: "var(--text-standard)", border: "1px solid color-mix(in srgb, var(--affordance-danger) 30%, var(--border-standard))" },
    down: { background: "var(--affordance-danger)", color: "var(--text-standard)", border: "1px solid transparent" },
    stopped: { background: "var(--surface-inset)", color: "var(--text-secondary)", border: "1px solid var(--border-standard)" },
    // Drawn as the strip's "Unknown" pill is: the inset surface and a solid border; the hollow dot says "no reading", not a dashed edge.
    unknown: { background: "var(--surface-inset)", color: "var(--text-standard)", border: "1px solid var(--border-standard)" },
  };

  /** Compact semantic status indicator. `unknown` renders as a hollow ring so it is never confused with ok. */
  const StatusDot = ({ tone = "unknown", label, size = 8 }) => {
    const style = TONE_DOT[tone] ?? TONE_DOT.unknown;
    return h("span", {
      role: label ? "img" : undefined, "aria-label": label, "aria-hidden": label ? undefined : true, title: label,
      style: { display: "inline-block", flex: "none", width: `${size}px`, height: `${size}px`, borderRadius: "var(--radius-pill)", ...style },
    });
  };

  /** Semantic status pill (`ok | working | warning | down | stopped | unknown`). */
  const StatusBadge = ({ tone = "unknown", children, title }) => {
    const style = TONE_BADGE[tone] ?? TONE_BADGE.unknown;
    return h("span", {
      title, className: "text-caption whitespace-nowrap",
      style: { display: "inline-flex", alignItems: "center", justifySelf: "start", width: "fit-content", gap: "var(--space-1)", padding: "1px var(--space-2)",
        borderRadius: "var(--radius-pill)", fontWeight: 500, lineHeight: 1.5, ...style },
    }, h(StatusDot, { tone, size: 7 }), children);
  };

  /** A meter of what is left (`label · N% left`), or of a share when `text` names it (`muted` draws it neutral). */
  const QuotaMeter = ({ label, percent, detail, muted = false, text = null }) => h("div", {
    style: { display: "flex", flexDirection: "column", gap: "var(--space-1)", minWidth: 0 },
  }, Strong(text ?? `${label} · ${Number(percent.toFixed(1))}% left`),
  h("div", {
    role: "meter", "aria-label": label, "aria-valuenow": percent, "aria-valuemin": 0, "aria-valuemax": 100,
    style: { height: 4, overflow: "hidden", borderRadius: "var(--radius-pill)", background: "var(--border-standard)" },
  }, h("div", { style: { width: `${percent}%`, height: "100%", background: muted ? "var(--text-secondary)"
    : percent <= 10 ? "var(--text-danger)" : percent <= 30 ? "var(--text-categorical-amber)" : "var(--text-navigation-unread)" } })),
  Caption(detail));

  /** One subscription's meter on one line: a bar, then what is left (`text`); `detail` underneath. `color` is the bar's
   * color (a provider's brand); it turns red at 15% or less unless `muted`. */
  const LeftMeter = ({ percent, text, detail, muted = false, label, color = null, width = null }) => {
    const tone = muted ? "var(--text-secondary)" : percent <= 15 ? "var(--text-danger)" : color ?? "var(--text-navigation-unread)";
    return h("div", { style: { display: "flex", flexDirection: "column", gap: "var(--space-1)", maxWidth: "24rem", minWidth: 0, width: width ?? undefined } },
      h("div", { style: { display: "flex", alignItems: "center", gap: "var(--space-3)" } },
        h("div", { role: "meter", "aria-label": label, "aria-valuenow": percent, "aria-valuemin": 0, "aria-valuemax": 100,
          style: { flex: 1, height: 6, overflow: "hidden", borderRadius: "var(--radius-pill)", background: "var(--border-standard)" } },
        h("div", { style: { width: `${Math.max(0, Math.min(100, percent))}%`, height: "100%", borderRadius: "var(--radius-pill)", background: tone } })),
        h("span", { className: "text-label-sm tabular-nums", style: { flex: "none", minWidth: "4.5rem", textAlign: "right",
          color: percent <= 15 && !muted ? "var(--text-danger)" : undefined } }, text)),
      detail ? Caption(detail) : null);
  };

  /** A brand mark (an image URL) on a small white tile, so dark marks read in dark mode too. */
  const LogoTile = ({ src, size = 20 }) => h("span", { "aria-hidden": true, style: { display: "inline-flex", alignItems: "center",
    justifyContent: "center", flex: "none", width: size, height: size, borderRadius: Math.round(size * 0.3), background: "#fff",
    boxShadow: "inset 0 0 0 1px var(--border-standard)" } },
  h("img", { src, alt: "", width: Math.round(size * 0.7), height: Math.round(size * 0.7), style: { display: "block" } }));

  /** A small square for a place without its own icon: its first letter in a categorical color (blue, green, purple, amber),
   * or its image when `src` is given. */
  const TILE_TEXT = { blue: "var(--text-categorical-blue)", green: "var(--text-categorical-green)", purple: "var(--text-categorical-purple)", amber: "var(--text-categorical-amber)" };
  const TILE_SURFACE = { blue: "var(--surface-categorical-blue)", green: "var(--surface-categorical-green)", purple: "var(--surface-categorical-purple)", amber: "var(--surface-categorical-amber)" };
  const InitialTile = ({ label = "", color = "blue", src = null, size = 16 }) => src
    ? h("img", { src, alt: "", width: size, height: size, style: { borderRadius: 4, objectFit: "cover", flex: "none" } })
    : h("span", { "aria-hidden": true, style: { display: "inline-flex", alignItems: "center", justifyContent: "center", width: size, height: size,
      flex: "none", borderRadius: 4, fontSize: Math.round(size * 0.56), fontWeight: 600,
      color: TILE_TEXT[color] ?? TILE_TEXT.blue, background: TILE_SURFACE[color] ?? TILE_SURFACE.blue } },
    ((String(label).match(/[A-Za-z0-9]/g) ?? ["?"])[0]).toUpperCase());

  /** A mark beside a label, as a section heading shows a provider: [logo] Claude. */
  const IconLabel = ({ icon: mark, children }) => h("span", { style: { display: "inline-flex", alignItems: "center", gap: "var(--space-2)" } }, mark, children);

  /** A titled list on an overview page: a small heading with a count or note at its end, then hairline-separated rows. */
  const ListSection = ({ title, meta = null, action = null, children }) => h("section", { "aria-label": title,
    style: { display: "flex", flexDirection: "column", gap: "var(--space-2)" } },
    h("div", { className: "flex items-center justify-between gap-2", style: { paddingInline: "var(--space-1)" } },
      h("h3", { className: "text-label-sm text-subtle", style: { margin: 0 } }, title),
      h("span", { className: "flex items-center gap-2" }, meta != null ? h("span", { className: "text-caption text-subtle tabular-nums" }, meta) : null, action)),
    h("div", { role: "list", style: { display: "flex", flexDirection: "column", border: "1px solid var(--border-standard)",
      borderRadius: "var(--radius-card)", overflow: "hidden", background: "var(--surface-panel)" } }, children));

  /** One row of a ListSection: [leading] title, a muted subtitle beside it, figures at the end, then actions. The whole row
   * is the button when `onClick` is given; actions stay their own buttons. */
  const ListRow = ({ leading = null, title, subtitle = null, figures = [], trailing = null, onClick, tone = null }) => h("div", {
    role: "listitem", "data-buzz-ui": "",
    style: { display: "flex", alignItems: "center", gap: "var(--space-3)", minHeight: "2.75rem", padding: "var(--space-1) var(--space-3)",
      borderTop: "1px solid var(--border-standard)", marginTop: -1 },
  },
    h("button", { type: "button", onClick, disabled: !onClick,
      style: { flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: "var(--space-3)", background: "transparent", border: 0,
        padding: "var(--space-1) 0", textAlign: "left", cursor: onClick ? "pointer" : "default", color: "inherit" } },
      tone ? h(StatusDot, { tone, size: 7 }) : null,
      leading,
      h("span", { style: { display: "flex", alignItems: "baseline", gap: "var(--space-2)", minWidth: 0, flex: "1 1 auto" } },
        h("span", { className: "text-label-sm text-standard", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: "none", maxWidth: "60%" } }, title),
        subtitle ? h("span", { className: "text-caption text-subtle", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 } }, subtitle) : null),
      ...figures.filter((f) => f != null && f !== false).map((figure, index) => typeof figure === "string" || typeof figure === "number"
        ? h("span", { key: index, className: "text-caption text-subtle tabular-nums whitespace-nowrap", style: { flex: "none" } }, figure)
        : h("span", { key: index, style: { flex: "none", display: "inline-flex", alignItems: "center" } }, figure))),
    trailing ? h("span", { className: "flex items-center gap-1 shrink-0" }, ...each(trailing)) : null);

  /** Short text in a tone: "1 down" in red, "3 working" beside a working dot. */
  const ToneText = ({ tone = "unknown", dot = false, children }) => h("span", { className: "text-caption tabular-nums whitespace-nowrap",
    style: { display: "inline-flex", alignItems: "center", gap: "var(--space-1)", color: tone === "down" ? "var(--text-danger)" : "var(--text-secondary)" } },
  dot ? h(StatusDot, { tone, size: 6 }) : null, children);

  /** A status as Buzz lists draw it: a dot and plain words, no pill. `title` explains it on hover. */
  const DotLabel = ({ tone = "unknown", title, children }) => h("span", { title, className: "text-label-sm text-standard",
    style: { display: "inline-flex", alignItems: "center", gap: "var(--space-1)", minWidth: 0, color: tone === "down" ? "var(--text-danger)" : undefined } },
  h(StatusDot, { tone, size: 7 }), h("span", { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, children));

  /** A scrolling page body whose content sits in a centered column (`maxWidth`), as Buzz's settings and notes pages read. */
  const CenteredScroll = ({ maxWidth = "64rem", gap = 6, children }) => h("div", { style: { flex: 1, minHeight: 0, overflow: "auto" } },
    h("div", { style: { maxWidth, margin: "0 auto", padding: "var(--space-5) var(--space-5) var(--space-8)", display: "flex", flexDirection: "column",
      gap: `var(--space-${gap})` } }, children));

  /** A line of small print where a host card has no row: "Loading…". */
  const CardNote = ({ children }) => h("div", { className: "text-caption text-subtle", style: { padding: "var(--space-1) var(--space-2)" } }, children);

  const QuotaMeters = ({ children }) => h("div", {
    style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 9rem), 1fr))", gap: "var(--space-3)" },
  }, children);

  /** Keycap hint (⌘K, /, ↵). */
  const Kbd = ({ children }) =>
    h("kbd", {
      className: "font-mono text-caption text-subtle whitespace-nowrap",
      style: { display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "0 var(--space-1)",
        minWidth: "1.25rem", height: "1.25rem", borderRadius: "var(--radius-control)",
        background: "var(--surface-inset)", border: "1px solid var(--border-standard)" },
    }, children);

  /** Fleet top strip: clickable KPI status matrix + proportional distribution bar + optional sparkline. */
  const ActivityStrip = ({ label = "Fleet summary", lead = null, segments = [], activeId = null, onSelect, sparkline = null, trailing = null }) => {
    const total = segments.reduce((sum, seg) => sum + (Number(seg.count) || 0), 0);
    const maxSpark = sparkline?.length ? Math.max(1, ...sparkline.map((b) => Number(b.value) || 0)) : 1;
    return h("div", {
      role: "region", "aria-label": label,
      style: { display: "flex", flexDirection: "column", gap: "var(--space-2)", padding: "var(--space-2) var(--space-3)",
        borderBottom: "1px solid var(--border-standard)", background: "var(--surface-panel)" },
    },
      h("div", { className: "flex flex-wrap items-center justify-between gap-2" },
        h("div", { className: "flex flex-wrap items-center gap-2", style: { minWidth: 0 } },
          lead ? h("span", { className: "text-label-sm text-standard whitespace-nowrap", style: { marginRight: "var(--space-1)" } }, lead) : null,
          ...segments.map((seg) => {
            const active = activeId === seg.id;
            return h("button", {
              key: seg.id, type: "button", title: seg.hint, "aria-pressed": active,
              onClick: () => onSelect?.(active ? null : seg.id),
              className: "text-caption whitespace-nowrap tabular-nums",
              style: { display: "inline-flex", alignItems: "center", gap: "var(--space-1)", padding: "var(--space-1) var(--space-2)",
                borderRadius: "var(--radius-pill)", cursor: onSelect ? "pointer" : "default",
                background: active ? "var(--interaction-selected)" : "var(--surface-inset)",
                color: "var(--text-standard)",
                border: active ? "1px solid var(--border-prominent)" : "1px solid var(--border-standard)" },
            },
              h(StatusDot, { tone: seg.tone, size: 7 }),
              h("strong", { className: "tabular-nums", style: { fontWeight: 600 } }, String(seg.count ?? 0)),
              h("span", { className: "text-subtle" }, seg.label));
          })),
        h("div", { className: "flex flex-wrap items-center gap-2", style: { minWidth: 0 } },
          sparkline?.length ? h("div", {
            "aria-label": "Activity distribution", title: "Active agents across top communities",
            style: { display: "inline-flex", alignItems: "flex-end", gap: "2px", height: "1.25rem", padding: "0 var(--space-1)" },
          }, ...sparkline.map((bucket, idx) => {
            const pct = Math.max(14, Math.round(((Number(bucket.value) || 0) / maxSpark) * 100));
            const barStyle = TONE_DOT[bucket.tone ?? "working"] ?? TONE_DOT.working;
            return h("span", {
              key: bucket.id ?? idx, title: `${bucket.label}: ${bucket.value}`,
              style: { width: "4px", height: `${pct}%`, borderRadius: "2px", ...barStyle },
            });
          })) : null,
          trailing ?? null)),
      total > 0 ? h("div", {
        "aria-hidden": true,
        style: { display: "flex", height: "4px", width: "100%", borderRadius: "var(--radius-pill)", overflow: "hidden",
          background: "var(--surface-inset)", gap: "1px" },
      }, ...segments.filter((s) => (Number(s.count) || 0) > 0).map((seg) => {
        const fill = seg.tone === "unknown"
          ? { background: "var(--border-prominent)" }
          : (TONE_DOT[seg.tone] ?? TONE_DOT.stopped);
        return h("span", {
          key: seg.id, title: `${seg.label}: ${seg.count}`,
          style: { flex: `${seg.count} 0 0`, minWidth: "3px", ...fill },
        });
      })) : null);
  };

  /** Compact "Needs you" attention lane above the fleet table. */
  const AttentionLane = ({ title = "Needs you", countLabel = null, items = [], onSelect, onAction, onJump, collapsed = false, onToggle, limit = 6 }) => {
    const [all, setAll] = React.useState(false);
    if (!items.length) return null;
    const shown = collapsed ? [] : all ? items : items.slice(0, limit);
    const overflow = items.length - shown.length;
    // One quiet line per alert, as Buzz lists read: what happened, what to do, then its action. No cards on a tinted band.
    return h("section", {
      "aria-label": title,
      style: { display: "flex", flexDirection: "column", gap: "var(--space-1)", padding: "var(--space-2) var(--space-3)", borderBottom: "1px solid var(--border-standard)" },
    },
      h("div", { className: "flex items-center justify-between gap-2" },
        h("div", { className: "flex items-center gap-2" },
          h(StatusDot, { tone: items.some((i) => i.severity === "down") ? "down" : "warning", size: 8 }),
          h("span", { className: "text-label-sm text-standard" }, title),
          h("span", { className: "text-caption text-subtle tabular-nums" }, countLabel ? countLabel(items.length) : String(items.length))),
        h("span", { className: "flex items-center gap-1" },
          !collapsed && (overflow > 0 || all) && items.length > limit
            ? h(Button, { variant: "ghost", size: "sm", onClick: () => setAll((v) => !v) }, all ? "Show fewer" : `Show ${overflow} more`) : null,
          onToggle ? h(Button, { variant: "ghost", size: "sm", onClick: onToggle }, collapsed ? `Show (${items.length})` : "Hide") : null)),
      ...shown.map((item, idx) => h("div", {
        key: item.id ?? `${item.title}-${idx}`,
        style: { display: "flex", alignItems: "center", gap: "var(--space-2)", minWidth: 0, minHeight: "2.25rem",
          borderTop: idx ? "1px solid var(--border-standard)" : undefined },
      },
        h("button", {
          type: "button", onClick: () => onSelect?.(item),
          style: { display: "flex", alignItems: "baseline", gap: "var(--space-2)", minWidth: 0, flex: 1, textAlign: "left",
            background: "transparent", border: 0, padding: "var(--space-1) 0", cursor: "pointer", color: "inherit" },
        },
          h("span", { style: { alignSelf: "center", display: "inline-flex" } }, h(StatusDot, { tone: item.severity === "down" ? "down" : "warning", size: 7 })),
          h("span", { className: "text-label-sm text-standard", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: "none", maxWidth: "45%" } }, item.title),
          item.detail ? h("span", { className: "text-caption text-subtle", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 } }, item.detail) : null),
        item.action && onAction ? h(Button, { size: "sm", variant: "outline", onClick: () => onAction(item) }, item.action) : null,
        item.jump && onJump ? h(IconButton, { label: `Open ${item.title}`, glyph: "external", onClick: () => onJump(item) }) : null)));
  };

  /** Dense sticky-header sortable & groupable DataTable for 100-500+ rows. */
  const DataTable = ({ label = "Data table", columns = [], rows = [], groups = null, sort = null, onSort, selectedId = null, onSelect, onActivate, empty = null }) => {
    const flatRows = groups ? groups.flatMap((g) => g.rows) : rows;
    const onKeyDown = (event) => {
      if (!flatRows.length) return;
      const idx = flatRows.findIndex((r) => r.id === selectedId);
      if (event.key === "ArrowDown") {
        event.preventDefault();
        const next = flatRows[Math.min(idx + 1, flatRows.length - 1)] ?? flatRows[0];
        if (next) onSelect?.(next);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        const prev = flatRows[Math.max(idx - 1, 0)] ?? flatRows[0];
        if (prev) onSelect?.(prev);
      } else if (event.key === "Enter" && idx >= 0) {
        event.preventDefault();
        onActivate?.(flatRows[idx]);
      }
    };
    if (!flatRows.length) return empty ?? h(EmptyState, { glyph: "inbox", title: "Nothing matches", frame: "none" });
    const renderRow = (row) => {
      const selected = row.id === selectedId;
      return h("tr", {
        key: row.key ?? row.id, "aria-selected": selected, tabIndex: selected ? 0 : -1,
        onClick: () => onSelect?.(row), onDoubleClick: () => onActivate?.(row),
        style: { height: "2.75rem", cursor: "pointer",
          background: selected ? "var(--interaction-selected)" : "transparent",
          borderBottom: "1px solid var(--border-standard)" },
      }, ...columns.map((col) => h("td", {
        key: col.key,
        className: col.numeric ? "tabular-nums" : undefined,
        style: { padding: "var(--space-1) var(--space-2)", verticalAlign: "middle",
          textAlign: col.align ?? "left", width: col.width, maxWidth: col.maxWidth, minWidth: col.minWidth,
          overflow: "hidden", textOverflow: "ellipsis", whiteSpace: col.wrap ? "normal" : "nowrap" },
      }, col.render ? col.render(row) : (row[col.key] ?? ""))));
    };
    return h("div", {
      role: "region", "aria-label": label, tabIndex: 0, onKeyDown,
      style: { flex: 1, minHeight: 0, overflow: "auto", outline: "none" },
    },
      h("table", { style: { width: "100%", borderCollapse: "collapse", tableLayout: "fixed" } },
        h("thead", null,
          h("tr", { style: { borderBottom: "1px solid var(--border-standard)" } },
            ...columns.map((col) => {
              const sorted = sort?.key === col.key;
              return h("th", {
                key: col.key, scope: "col",
                "aria-sort": sorted ? (sort.dir === "asc" ? "ascending" : "descending") : "none",
                style: { position: "sticky", top: 0, zIndex: 1, background: "var(--surface-panel)",
                  padding: "var(--space-2)", textAlign: col.align ?? "left", width: col.width,
                  borderBottom: "1px solid var(--border-standard)", fontWeight: 500 },
              }, col.sortable && onSort
                ? h("button", {
                  type: "button", onClick: () => onSort(col.key),
                  className: "text-caption text-subtle whitespace-nowrap",
                  style: { display: "inline-flex", alignItems: "center", gap: "var(--space-1)", background: "transparent",
                    border: 0, padding: 0, cursor: "pointer", color: sorted ? "var(--text-standard)" : undefined, fontWeight: sorted ? 600 : 500 },
                }, col.label, sorted ? icon(sort.dir === "asc" ? ICON.up : ICON.down, 12) : null)
                : h("span", { className: "text-caption text-subtle whitespace-nowrap" }, col.label));
            }))),
        h("tbody", null,
          ...(groups
            ? groups.flatMap((group) => [
              h("tr", { key: `group-${group.id}`, style: { background: "var(--surface-inset)", borderBottom: "1px solid var(--border-standard)" } },
                h("td", { colSpan: columns.length, style: { padding: "var(--space-1) var(--space-2)" } },
                  h("div", { className: "flex items-center justify-between gap-2" },
                    h("span", { className: "flex items-center gap-2 text-label-sm text-standard" },
                      group.tone ? h(StatusDot, { tone: group.tone, size: 7 }) : null,
                      group.label,
                      h("span", { className: "text-caption text-subtle tabular-nums" }, String(group.count ?? group.rows.length))),
                    group.meta ? h("span", { className: "text-caption text-subtle" }, group.meta) : null))),
              ...group.rows.map(renderRow),
            ])
            : rows.map(renderRow)))));
  };

  /** ⌘K Quick Jump Command Palette using native popover="manual". */
  const CommandPalette = ({ open = false, onClose, query = "", onQueryChange, placeholder = "Jump to agent, community, or host…", groups = [], empty = "No matches", onSelect, onJump }) => {
    const popup = React.useRef(null);
    const input = React.useRef(null);
    const flat = groups.flatMap((g) => g.items.map((item) => ({ ...item, _group: g.label })));
    const [activeIdx, setActiveIdx] = React.useState(0);
    React.useEffect(() => { setActiveIdx(0); }, [query, open]);
    React.useLayoutEffect(() => {
      const node = popup.current;
      if (!node || typeof document === "undefined") return undefined;
      if (!open) { try { node.hidePopover?.(); } catch {} return undefined; }
      Object.assign(node.style, {
        position: "fixed", margin: "0", inset: "auto",
        top: "min(14vh, 6.5rem)", left: "50%", transform: "translateX(-50%)",
        width: "min(36rem, calc(100vw - 2rem))", maxHeight: "min(70vh, 32rem)",
      });
      try { node.showPopover?.(); } catch {}
      input.current?.focus?.({ preventScroll: true });
      const away = (event) => { if (!node.contains(event.target)) onClose?.(); };
      const keys = (event) => { if (event.key === "Escape") { event.stopPropagation(); event.preventDefault(); onClose?.(); } };
      document.addEventListener("pointerdown", away, true);
      document.addEventListener("keydown", keys, true);
      return () => { document.removeEventListener("pointerdown", away, true); document.removeEventListener("keydown", keys, true); };
    }, [open]);
    const handleKeyDown = (event) => {
      if (event.key === "ArrowDown") { event.preventDefault(); setActiveIdx((i) => Math.min(i + 1, Math.max(0, flat.length - 1))); }
      else if (event.key === "ArrowUp") { event.preventDefault(); setActiveIdx((i) => Math.max(i - 1, 0)); }
      else if (event.key === "Enter" && flat[activeIdx]) {
        event.preventDefault();
        if (event.metaKey || event.ctrlKey) onJump?.(flat[activeIdx]);
        else onSelect?.(flat[activeIdx]);
        onClose?.();
      }
    };
    let cursor = -1;
    return h("div", {
      ref: popup, popover: "manual", role: "dialog", "aria-label": "Command palette",
      "data-buzz-ui": "",
      style: { display: open ? "flex" : "none", flexDirection: "column", overflow: "hidden",
        background: "var(--surface-panel)", color: "var(--text-standard)",
        border: "1px solid var(--border-prominent)", borderRadius: "var(--radius-container)",
        boxShadow: "var(--shadow-sm)" },
      onKeyDown: handleKeyDown,
    },
      h("div", { style: { display: "flex", alignItems: "center", gap: "var(--space-2)", padding: "var(--space-2) var(--space-3)",
        borderBottom: "1px solid var(--border-standard)" } },
        icon(ICON.search, 16, { className: "text-subtle shrink-0" }),
        h("input", {
          ref: input, type: "search", value: query, placeholder, "aria-label": placeholder,
          onChange: (event) => onQueryChange?.(event.target.value),
          className: "text-body-sm text-standard",
          style: { flex: 1, minWidth: 0, border: 0, outline: "none", background: "transparent", color: "var(--text-standard)" },
        }),
        h(Kbd, null, "Esc")),
      h("div", { role: "listbox", style: { flex: 1, minHeight: 0, overflow: "auto", padding: "var(--space-2)" } },
        !flat.length
          ? h("div", { className: "text-body-sm text-subtle text-center", style: { padding: "var(--space-6)" } }, empty)
          : groups.filter((g) => g.items.length).map((group) => h("div", { key: group.label, style: { marginBlockEnd: "var(--space-2)" } },
            h("div", { className: "text-caption text-subtle", style: { padding: "var(--space-1) var(--space-2)", fontWeight: 600 } }, group.label),
            ...group.items.map((item) => {
              cursor += 1;
              const myIdx = cursor;
              const active = myIdx === activeIdx;
              return h("button", {
                key: item.id, type: "button", role: "option", "aria-selected": active,
                onMouseEnter: () => setActiveIdx(myIdx),
                onClick: (event) => { if (event.metaKey || event.ctrlKey) onJump?.(item); else onSelect?.(item); onClose?.(); },
                style: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "var(--space-2)",
                  width: "100%", textAlign: "left", padding: "var(--space-2)", border: 0,
                  borderRadius: "var(--radius-control)", cursor: "pointer",
                  background: active ? "var(--interaction-selected)" : "transparent", color: "var(--text-standard)" },
              },
                h("span", { className: "flex items-center gap-2", style: { minWidth: 0, flex: 1 } },
                  item.tone ? h(StatusDot, { tone: item.tone, size: 7 }) : null,
                  h("span", { style: { display: "flex", flexDirection: "column", minWidth: 0 } },
                    h("span", { className: "text-label-sm text-standard", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, item.title),
                    item.subtitle ? h("span", { className: "text-caption text-subtle", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, item.subtitle) : null)),
                item.meta ? h("span", { className: "text-caption text-subtle whitespace-nowrap" }, item.meta) : null);
            })))),
      h("div", { className: "flex flex-wrap items-center justify-between gap-2 text-caption text-subtle",
        style: { padding: "var(--space-2) var(--space-3)", borderTop: "1px solid var(--border-standard)", background: "var(--surface-inset)" } },
        h("span", { className: "flex items-center gap-2" }, h(Kbd, null, "↑↓"), "Navigate", h(Kbd, null, "↵"), "Focus", h(Kbd, null, "⌘↵"), "Open in Buzz"),
        h("span", { className: "tabular-nums" }, `${flat.length} results`)));
  };

  /** Responsive 3-pane Command Center workspace (top strip, attention lane, left community rail, center main, right agent drawer). */
  const CommandWorkspace = ({ label = "Command Center", strip = null, lane = null, rail = null, railHeader = null, railLabel = "Communities", main = null, mainHeader = null, drawer = null, drawerLabel = "Agent details", mainMaxWidth = null }) => {
    const box = React.useRef(null);
    const [width, setWidth] = React.useState(1280);
    React.useLayoutEffect(() => {
      const node = box.current;
      if (!node || typeof ResizeObserver !== "function") return undefined;
      const update = () => setWidth(node.clientWidth || 1280);
      update();
      const watch = new ResizeObserver(update);
      watch.observe(node);
      return () => watch.disconnect();
    }, []);
    const narrow = width < 760;
    const compactRail = width < 1040;
    const pane = { display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0 };
    return h("div", { ref: box, "data-buzz-ui": "", role: "region", "aria-label": label, style: { display: "flex", flexDirection: "column", flex: 1, minWidth: 0, minHeight: 0 } },
      strip,
      lane,
      h("div", { style: { display: "flex", flex: 1, minWidth: 0, minHeight: 0 } },
        rail && !compactRail && !(narrow && drawer) ? h("aside", {
          "aria-label": railLabel,
          style: { ...pane, flex: "0 0 17.5rem", borderRight: "1px solid var(--border-standard)", background: "var(--surface-panel)" },
        },
          railHeader ? h("div", { style: { flex: "0 0 auto", padding: "var(--space-2)", borderBottom: "1px solid var(--border-standard)" } }, railHeader) : null,
          h("div", { style: { flex: 1, minHeight: 0, overflow: "auto", padding: "var(--space-2)" } }, rail)) : null,
        !(narrow && drawer) ? h("div", { style: { ...pane, flex: 1 } },
          mainHeader ? h("div", { style: { flex: "0 0 auto" } }, mainHeader) : null,
          h("div", { style: { ...pane, flex: 1, ...(mainMaxWidth ? { width: "100%", maxWidth: mainMaxWidth, margin: "0 auto" } : {}) } }, main)) : null,
        drawer ? h("aside", {
          "aria-label": drawerLabel,
          style: { ...pane, flex: narrow ? 1 : "0 0 min(25rem, 38%)", borderLeft: narrow ? undefined : "1px solid var(--border-standard)", background: "var(--surface-panel)" },
        }, drawer) : null));
  };

  /** A compact rail row with a clickable main button and sibling trailing actions (never nests buttons). */
  const RailRow = ({ label, subtitle, leading, meta, trailing, selected = false, onClick }) =>
    h("div", {
      "data-buzz-ui": "", "data-navigation-card": "", "data-tone": "default", className: "navigation-card",
      style: { display: "flex", alignItems: "center", gap: "var(--space-1)", paddingInlineEnd: "var(--space-1)",
        borderRadius: "var(--radius-control)", background: selected ? "var(--interaction-selected)" : "transparent" },
    },
      h("button", {
        type: "button", "data-variant": "row", "data-multiline": subtitle ? "" : undefined, "data-buzz-ui": "",
        className: "navigation-item", "data-selected": selected ? "" : undefined, "aria-current": selected ? "true" : undefined,
        onClick,
        style: { flex: 1, minWidth: 0, display: "flex", alignItems: "center", justifyContent: "space-between", gap: "var(--space-2)",
          padding: "var(--space-1) var(--space-2)", background: "transparent", border: 0, textAlign: "left", cursor: "pointer" },
      },
        h("span", { className: "flex items-center gap-2", style: { minWidth: 0, flex: 1 } },
          leading ?? null,
          h("span", { style: { display: "flex", flexDirection: "column", minWidth: 0 } },
            h("span", { className: "text-label-sm text-standard", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, label),
            subtitle ? h("span", { className: "text-caption text-subtle", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, subtitle) : null)),
        meta ? h("span", { className: "text-caption text-subtle tabular-nums whitespace-nowrap shrink-0" }, meta) : null),
      trailing ? h("span", { className: "flex items-center gap-1 shrink-0" }, ...each(trailing)) : null);

  /** A tone's ring color around an avatar: who is working, stuck or down, read at a glance. */
  const TONE_RING = {
    ok: "color-mix(in srgb, var(--affordance-success) 70%, var(--text-standard) 30%)",
    working: "var(--text-navigation-unread)",
    warning: "color-mix(in srgb, var(--text-danger) 60%, var(--text-standard) 25%)",
    down: "var(--text-danger)",
    stopped: "var(--border-prominent)",
    unknown: "var(--border-standard)",
  };
  /** Agent avatars in a row, each ringed in its status tone (Buzz's squircle agent avatars), then "+N". They sit
   * apart rather than overlapping so every ring and initial stays readable. */
  const AvatarStack = ({ items = [], max = 10, label }) => {
    const shown = items.slice(0, max);
    const more = items.length - shown.length;
    return h("span", { "data-buzz-ui": "", role: "img", "aria-label": label ?? items.map((i) => i.label ?? i.name).join(", "),
      style: { display: "inline-flex", alignItems: "center", paddingInlineStart: "4px", minHeight: "28px" } },
      ...shown.map((item, i) => h("span", {
        key: item.key ?? `${item.name}-${i}`, title: item.label ?? item.name,
        style: { display: "inline-flex", marginInlineStart: i ? "8px" : 0, borderRadius: "30%",
          boxShadow: `0 0 0 2px var(--surface-panel), 0 0 0 4px ${TONE_RING[item.tone] ?? TONE_RING.unknown}`,
          opacity: item.tone === "stopped" || item.tone === "unknown" ? 0.6 : 1 },
      }, h(Avatar, { name: item.name, picture: item.picture, size: "tiny", shape: "squircle" }))),
      more > 0 ? h("span", { className: "text-caption text-subtle tabular-nums", style: { marginInlineStart: "var(--space-2)" } }, `+${more}`) : null);
  };
  /** A community at a glance: its name, one status line, its agents as rings, a stats line, and a way in. Every tile has the
   * same four rows, so a grid of them lines up: the name's row holds nothing else (a status chip beside it would eat its width),
   * and the status line carries the chip and, on the same line, who needs a look or who is working. The whole card selects;
   * `actions` sit beside it, never inside the button. */
  const CommunityTile = ({ title, subtitle, status = null, headline = null, avatars = null, stats = null, actions = null, selected = false, onSelect, tone = "unknown" }) =>
    h("div", {
      "data-buzz-ui": "",
      style: { display: "flex", alignItems: "stretch", minWidth: 0, borderRadius: "var(--radius-panel, 12px)",
        border: `1px solid ${tone === "down" ? "color-mix(in srgb, var(--affordance-danger) 55%, var(--border-standard))" : "var(--border-standard)"}`,
        background: selected ? "var(--interaction-selected)" : "var(--surface-panel)" },
    },
      h("button", {
        type: "button", onClick: onSelect, "aria-pressed": selected ? "true" : undefined,
        style: { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "var(--space-2)", padding: "var(--space-3)",
          background: "transparent", border: 0, textAlign: "left", cursor: "pointer", color: "inherit" },
      },
        h("span", { style: { display: "flex", flexDirection: "column", minWidth: 0 } },
          h("span", { className: "text-body-lg text-standard", style: { fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, title),
          subtitle ? h("span", { className: "text-caption text-subtle", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, subtitle) : null),
        h("span", { className: "flex items-center gap-2", style: { minWidth: 0, minHeight: "1.5rem" } },
          status,
          headline ? h("span", { className: "text-body-sm text-standard", style: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }, title: headline }, headline) : null),
        avatars ?? h("span", { className: "text-caption text-subtle", style: { minHeight: "28px", display: "flex", alignItems: "center" } }, "No agents seen"),
        h("span", { className: "text-caption text-secondary", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, stats ?? " ")),
      actions ? h("span", { className: "flex flex-col items-center gap-1", style: { padding: "var(--space-2) var(--space-1)" } }, ...each(actions)) : null);
  /** Tiles that fill the width and scale to dozens of communities. */
  const TileGrid = ({ label, children }) =>
    h("div", { role: "list", "aria-label": label, "data-buzz-ui": "",
      style: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(17.5rem, 1fr))", gap: "var(--space-3)", padding: "var(--space-3)", alignContent: "start" } },
      ...each(children).map((child, i) => h("div", { role: "listitem", key: child?.key ?? i, style: { minWidth: 0 } }, child)));

  return { LeftMeter, LogoTile, InitialTile, CardNote, IconLabel, ListSection, ListRow, ToneText, CenteredScroll, DotLabel, VARIANTS, SectionTitle, Group, Row, Button, Input, Switch, SwitchRow, Pill, Popup, Native, TextField, Stack, Column, Actions, Note, ErrorLine, Spinner, Status, Value, Alert, Code,
    Header, IconButton, PanelHeader, Page, Subview, Surface, PanelBody, Fill, Toolbar, Badge, SearchField, EmptyState, NavItem, Tabs, Disclosure, CountBadge, Dot, LinkChip, OneTimeCode, CodeColumn, Failure, Notice,
    Frame, Avatar, Byline, Canvas, Layers, CanvasImage, QuietLine, Question, Permits, Article, InfoCard, Chip, ChipRow, AvatarCell, Hero, FlowStrip, Accordion, RosterTable, DiffText, ChangeTable, MediaPair, DecisionBar, DecisionCard, Skeleton, Checkbox, ChoiceCards, SelectRow, ListGroup, Split, MessageCard, MessageRow,
    BoardWorkspace, BoardColumns, BoardColumn, BoardCard, TonePill, FilterPills, ContextBox,
    StatusDot, StatusBadge, QuotaMeter, QuotaMeters, Kbd, ActivityStrip, AttentionLane, DataTable, CommandPalette, CommandWorkspace, RailRow, AvatarStack, CommunityTile, TileGrid,
    Title, Heading, Paragraph, Caption, Strong, Lines, Line, Pre, ICON,
    AgentBrowse, AgentGrid, AgentCard, Columns, CardMark, AgentPortrait, AgentPanel, AgentProfile, NameInput, NameActions, Menu, AvatarChoices, HeaderTab, Picture, Glyph, glyphImage, COPIED, COPIED_FROM, AVATARS };
}
// ---- end buzz-ui kit ----
const {SectionTitle,Group,Row,Button,Input,Pill,TextField,Stack,Actions,Note,ErrorLine,Status,Value}=buzzUi(R);
const setupGuide={claude:'https://code.claude.com/docs/en/setup',grok:'https://docs.x.ai/build/overview',gemini:'https://antigravity.google/docs/install?tab=cli',codex:'https://github.com/openai/codex'}[spec.provider];
const signInLabel=spec.provider==='gemini'?'Sign in with Google':spec.provider==='codex'?'Sign in with ChatGPT':'Sign in with '+providerName;
const cliName=spec.provider==='gemini'?'Antigravity CLI':providerName+' CLI';
const installNeeds=spec.provider==='gemini'?'Installs Google\u2019s official Antigravity CLI (agy).':spec.provider==='claude'?'Installs Anthropic\u2019s official Claude Code. No Node.js needed.':spec.provider==='codex'?'Installs OpenAI\u2019s official Codex CLI. No Node.js needed.':'Installing needs Node.js and npm on this computer.';
function useAccount(){
 const [state,setState]=R.useState(account);
 R.useEffect(()=>{listeners.add(setState);setState(account);if(account.state==='unchecked')void checkAccount();return()=>listeners.delete(setState);},[]);
 return state;
}
const modelOf=config=>config?.model||accountModel||choices[0]?.id||spec.defaultModel;
const readyFor=(state,config)=>state.state==='ready'&&choices.some(m=>m.id===modelOf(config)&&(!config?.effort||m.efforts.includes(config.effort)));
/** Sign-in, as a row: who is signed in (or why not) and the one next step. */
function SignInRow({disabled}){
 const state=useAccount();
 const busy=['checking','signing-in','installing'].includes(state.state);
 const ready=state.state==='ready';
 const actions=state.state==='signing-in'
  ? [h(Button,{key:'cancel',size:'sm',onClick:()=>void loginProcess?.kill()},'Cancel')]
  : [h(Button,{key:'check',size:'sm',disabled:disabled||busy,onClick:()=>void checkAccount()},'Check'),
     h(Button,{key:'sign',size:'sm',variant:ready?'subtle':'prominent',disabled:disabled||busy,onClick:()=>void login()},ready?'Switch account':signInLabel)];
 return h(R.Fragment,null,
  h(Row,{title:'Sign-in',description:busy&&!state.url?Status(state.message):state.state==='required'?h('span',{role:'alert'},state.message):state.message,trailing:h(Actions,null,...actions)}),
  state.state==='signing-in'&&state.url&&h(CodeRows,{url:state.url,submitted:state.submitted,disabled}),
  state.state==='required'&&h(Row,{title:cliName,description:installNeeds,
   trailing:h(Actions,null,h(Button,{size:'sm',href:setupGuide},'Setup guide'),h(Button,{size:'sm',variant:'prominent',disabled:disabled||busy,onClick:()=>void install()},'Install'))}));
}
/** Antigravity's sign-in link, and the field its code is pasted into. */
function CodeRows({url,submitted,disabled}){
 const [code,setCode]=R.useState('');
 const submit=()=>{const c=code;setCode('');void submitCode(c);};
 return h(R.Fragment,null,
  h(Row,{title:'Google sign-in',trailing:h(Button,{size:'sm',href:url},'Open')}),
  h(Row,{title:'Paste the code',trailing:h(Actions,null,
   h(Input,{type:'password',autoComplete:'off',spellCheck:false,controlSize:'sm',width:'11rem',placeholder:'Code',value:code,disabled:disabled||submitted,
    onChange:event=>setCode(event.target.value),onKeyDown:event=>{if(event.key==='Enter'){event.preventDefault();event.stopPropagation();if(code.trim())submit();}}}),
   h(Button,{size:'sm',variant:'prominent',disabled:disabled||submitted||!code.trim(),loading:submitted,onClick:submit},'Finish'))}));
}
/** The Model control (Buzz puts it in its own Model row). Reports readiness. */
function Model({config,onChange,disabled,onReadyChange}){
 const state=useAccount();
 R.useEffect(()=>{onReadyChange?.(readyFor(state,config));},[state,onReadyChange,config?.model,config?.effort]);
 R.useEffect(()=>()=>onReadyChange?.(false),[onReadyChange]);
 return h(Pill,{label:'Model',value:modelOf(config),disabled:disabled||!choices.length,placeholder:'Sign in first',
  options:choices.map(m=>({id:m.id,label:m.label})),onChange:model=>onChange({...config,model,effort:''})});
}
/** The Thinking control (Buzz puts it in its own Thinking row). */
function Thinking({config,onChange,disabled}){
 useAccount();
 const m=choices.find(m=>m.id===modelOf(config))||choices[0];
 return h(Pill,{label:'Thinking',value:config?.effort||'',disabled:disabled||!m,
  options:[{id:'',label:'Default'},...(m?.efforts||[]).map(e=>({id:e,label:e}))],onChange:effort=>onChange({...config,effort})});
}
/** Create: the card the dialog shows under the name, the host's Harness row first. */
function Configuration(props){
 const {harnessControl,showEffort,rowsOnly}=props;
 const rows = [
  h(Row,{key:'model',title:'Model',trailing:h(Model,props)}),
  showEffort!==false&&h(Row,{key:'thinking',title:'Thinking',trailing:h(Thinking,props)}),
 ];
 if (rowsOnly) return h(R.Fragment,null,h(SignInRow,props),...rows);
 return h(Group,null,harnessControl,h(MachineRows,{disabled:props.disabled}),...rows);
}
function MachineRows({agent,disabled}){
 const [didReset,setDidReset]=R.useState(false);
 return h(R.Fragment,null,
  h(Row,{title:'Runs on',trailing:Value('This computer')}),
  h(Row,{title:'Runs',trailing:Value(cliName)}),
  h(Row,{title:'Pays with',trailing:Value('Your subscription')}),
  h(SignInRow,{disabled}),
  agent&&h(Row,{title:'Sessions',description:didReset?'Sessions reset.':'Start fresh on the next turn and keep the chat history.',
   trailing:h(Button,{size:'sm',disabled,onClick:()=>{resetSessions(runtimes.get(agent.key));setDidReset(true);}},'Reset sessions')}));
}
function Machine(props){
 return h('div',null,h(SectionTitle,{title:'Machine'}),h(Group,null,h(MachineRows,props)));
}
function Conversations({config,onChange,disabled}){
 const settings = conversationSettings(config);
 const wait = h(Row,{key:'wait',title:'New message while working',description:'Buzz queues mentions in order.',trailing:Value('Wait')});
 const rows = CONVERSATION_SETTINGS.map(row => h(Row,{key:row.id,title:row.title,description:row.description,
  trailing:h(Pill,{label:row.title,value:String(settings[row.id]),disabled,
   options:row.values.map(value=>({id:String(value),label:row.label(value)})),
   onChange:id=>onChange({...config,[row.id]:row.values.find(value=>String(value)===id)})})}));
 rows.splice(2,0,wait);
 return h('div',null,
  h(SectionTitle,{title:'Conversations'}),
  h(Group,null,...rows));
}
function Create(props){
 const {config,onChange,disabled}=props;
 return h(Stack,null,
  h(Conversations,props),
  h(TextField,{label:'Instructions',optional:true,rows:4,maxLength:20000,value:config?.instructions||'',disabled,onChange:instructions=>onChange({...config,instructions})}));
}
function Settings({agent,save,settingsContent,settingsHost,settingsSection}){
 const [draft,setDraft]=R.useState({}),[busy,setBusy]=R.useState(false),[error,setError]=R.useState('');
 const saved = agent.config || {};
 const config = {...saved,...draft};
 const update = next => setDraft(Object.fromEntries(Object.entries(next).filter(([key,value])=>value!==saved[key])));
 const props={config,onChange:update,disabled:busy};
 const dirty=Object.keys(draft).length>0;
 const identity=settingsSection!=='runtime',runtime=settingsSection!=='identity';
 const submit=async event=>{
  event.preventDefault();
  setBusy(true);
  try {
   await save(config);
   if (Object.hasOwn(draft,'scope')) resetSessions(runtimes.get(agent.key));
   setDraft({});
   setError('');
  } catch(e) { setError(String(e?.message||e)); }
  finally { setBusy(false); }
 };
 return h(Stack,{as:'form',onSubmit:submit},
  error&&ErrorLine(error),
  identity&&h(Group,null,settingsHost?.typeControl?.(dirty),
   h(Row,{title:'Model',trailing:h(Model,props)}),
   h(Row,{title:'Thinking',trailing:h(Thinking,props)})),
  identity&&h(TextField,{label:'Instructions',rows:8,maxLength:20000,value:config.instructions||'',disabled:busy,onChange:instructions=>update({...config,instructions})}),
  runtime&&h(Machine,{agent,disabled:busy}),
  runtime&&h(Conversations,props),
  dirty&&h(Actions,null,
   h(Button,{disabled:busy,onClick:()=>{setDraft({});setError('');}},'Discard'),
   h(Button,{type:'submit',variant:'prominent',loading:busy},busy?'Saving…':'Save')),
  runtime&&settingsContent);
}
function register(run){agents.register({id:spec.provider,title:spec.title,description:'Personal subscription agent on this computer.',Create,CreateConfiguration:Configuration,CreateModel:Model,createModelReportsReadiness:true,CreateThinking:Thinking,
 tabs:[{id:'settings',title:'Settings',role:'settings',splitSettings:true,component:Settings}],
 defaults:()=>({config:{instructions:'',model:unnamedModel(),effort:''}}),
 models:agent=>({current:modelOf(agent.config),models:choices.map(m=>({id:m.id,label:m.label,efforts:m.efforts.map(id=>({id,label:id}))}))}),
 summary:agent=>[agent.config?.model||accountModel||choices[0]?.id||unnamedModel()||'Default model',agent.config?.effort].filter(Boolean).join(' · '),timeoutMs:TURN_TIMEOUT_MS,
 protectionUnavailable:'This plugin does not implement protected execution.',
 run: delivery => schedule(delivery, run)
});}
async function context(delivery,conversation,runtime,settings){
 const key=conversation.key,generation=runtime.generation;
 const saved=runtime.sessions.get(key);
 const previous=settings.freshSessionAfter&&saved?.turns>=settings.freshSessionAfter?undefined:saved;
 const cwd=await host.resolveDirectory('~/.buzz/SUB_AGENTS/'+spec.provider+'/'+delivery.agent.key);
 const prompt=await kit.turnPrompt(delivery,conversation,{cursor:previous?.cursor});
 try {
 const text=limitReplyContext(prompt.text,settings.contextMessageLimit);
 const system=await kit.systemPrompt(delivery,{scope:settings.scope,cwd,tools:true,instructions:delivery.config?.instructions||''});
 let finalSent=false,onActivity;const handler=kit.tools(delivery.agent,conversation,{read:path=>host.readFile(path,{cwd})});
 const server=await host.serveMcp(async message=>{delivery.signal.throwIfAborted();onActivity?.();try{const response=await handler(message);if(message?.method==='tools/call'&&['send','reply_in_subthread'].includes(message.params?.name)&&message.params?.arguments?.final===true&&response?.result&&!response.result.isError&&!response.error)finalSent=true;return response;}finally{onActivity?.();}});
 const remember = id => {
  if (disposed || generation !== runtime.generation) return;
  runtime.sessions.set(key,{id,cursor:prompt.cursor,turns:(previous?.turns??0)+1});
 };
 return {previous,cwd,prompt:{...prompt,text},system,server,remember,finalSent:()=>finalSent,onActivity:fn=>{onActivity=fn;}};
 } catch(error) {prompt.restore();throw error;}
}
