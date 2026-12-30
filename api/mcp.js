const crypto = require("node:crypto");
const REPO = "shivsandy/video-worker";
const WORKFLOW = "mpt-render.yml";
const BRANCH = "main";
const MCP_VERSION = "2025-11-25";

function authorized(req) {
  const expected = process.env.MCP_SECRET || "";
  const actual = String(req.headers?.authorization || "").replace(/^Bearer\s+/i, "");
  if (!expected || !actual) return false;
  const a = Buffer.from(actual), b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function ghHeaders() {
  const token = process.env.GITHUB_ACTIONS_TOKEN || "";
  if (!token) throw new Error("GITHUB_ACTIONS_TOKEN is not configured.");
  return {Accept:"application/vnd.github+json",Authorization:"Bearer "+token,"X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json"};
}
async function github(path, options={}) {
  const r=await fetch("https://api.github.com/repos/"+REPO+path,{...options,headers:{...ghHeaders(),...(options.headers||{})}});
  if(!r.ok){const t=await r.text(); throw new Error("GitHub API "+r.status+": "+t.slice(0,500));}
  return r.status===204?null:r.json();
}
function cleanId(v){if(typeof v!=="string"||!/^[A-Za-z0-9_-]{1,96}$/.test(v))throw new Error("Invalid request_id.");return v}
function tokenForRun(runId,ttl=900){
  const secret=process.env.MCP_DOWNLOAD_SECRET||process.env.MCP_SECRET||"";
  if(!secret)throw new Error("MCP_DOWNLOAD_SECRET or MCP_SECRET is not configured.");
  const exp=Math.floor(Date.now()/1000)+ttl, payload=String(runId)+"."+exp;
  return payload+"."+crypto.createHmac("sha256",secret).update(payload).digest("base64url");
}
const tools=[
 {name:"render_video",description:"Render a video with the upstream MoneyPrinterTurbo CLI inside GitHub Actions and store the result as a private artifact.",inputSchema:{type:"object",additionalProperties:false,properties:{request_id:{type:"string"},video_subject:{type:"string"},video_script:{type:"string"}},anyOf:[{required:["video_subject"]},{required:["video_script"]}]}},
 {name:"render_status",description:"Get GitHub Actions render status and a short-lived artifact download URL when complete.",inputSchema:{type:"object",additionalProperties:false,required:["request_id"],properties:{request_id:{type:"string"}}}}
];
const text=v=>({content:[{type:"text",text:JSON.stringify(v,null,2)}]});
async function renderVideo(a={}){
  if(a.video_subject!=null&&a.video_script!=null)throw new Error("Provide video_subject or video_script, not both.");
  const subject=typeof a.video_subject==="string"?a.video_subject.trim():"";
  const script=typeof a.video_script==="string"?a.video_script.trim():"";
  if(!subject&&!script)throw new Error("Provide video_subject or video_script.");
  const id=a.request_id?cleanId(a.request_id):crypto.randomUUID().replaceAll("-","");
  await github("/actions/workflows/"+WORKFLOW+"/dispatches",{method:"POST",body:JSON.stringify({ref:BRANCH,inputs:{request_id:id,video_subject:subject,video_script:script}})});
  return text({request_id:id,status:"queued",repository:REPO,workflow:WORKFLOW,message:"Render accepted by GitHub Actions. Poll render_status with the same request_id."});
}
async function renderStatus(a={}){
  const id=cleanId(a.request_id);
  const data=await github("/actions/workflows/"+WORKFLOW+"/runs?event=workflow_dispatch&per_page=100");
  const run=(data.workflow_runs||[]).find(x=>x.run_name==="MPT Render "+id);
  if(!run)return text({request_id:id,status:"queued",message:"Workflow run has not appeared yet."});
  const out={request_id:id,run_id:run.id,status:run.status,conclusion:run.conclusion,html_url:run.html_url,created_at:run.created_at,updated_at:run.updated_at};
  if(run.status==="completed"&&run.conclusion==="success"){
    const arts=await github("/actions/runs/"+run.id+"/artifacts?per_page=100");
    const art=(arts.artifacts||[]).find(x=>x.name==="mpt-"+id);
    if(art&&!art.expired){
      out.artifact_id=art.id;
      out.artifact_size_bytes=art.size_in_bytes;
      out.download_url="/api/render-download?run_id="+encodeURIComponent(run.id)+"&token="+encodeURIComponent(tokenForRun(run.id));
    }
  }
  return text(out);
}
async function callTool(name,args){if(name==="render_video")return renderVideo(args);if(name==="render_status")return renderStatus(args);throw new Error("Unknown tool: "+name)}
const rpc=(id,result)=>({jsonrpc:"2.0",id,result});
const rpcErr=(id,code,message)=>({jsonrpc:"2.0",id,error:{code,message}});
module.exports=async function(req,res){
  res.setHeader("Cache-Control","no-store");res.setHeader("MCP-Protocol-Version",MCP_VERSION);res.setHeader("Access-Control-Allow-Origin","*");res.setHeader("Access-Control-Allow-Headers","authorization,content-type,mcp-protocol-version");res.setHeader("Access-Control-Allow-Methods","POST,OPTIONS");
  if(req.method==="OPTIONS")return res.status(204).end();
  if(req.method!=="POST")return res.status(405).json({error:"Use POST."});
  if(!authorized(req))return res.status(401).json({error:"Unauthorized."});
  const m=req.body||{}; const id=m.id??null;
  if(typeof m.method!=="string")return res.status(400).json(rpcErr(id,-32600,"Invalid Request."));
  if(m.method.startsWith("notifications/"))return res.status(202).end();
  try{
    if(m.method==="initialize")return res.status(200).json(rpc(id,{protocolVersion:MCP_VERSION,capabilities:{tools:{}},serverInfo:{name:"moneyprinterturbo-github-actions",version:"1.0.0"}}));
    if(m.method==="tools/list")return res.status(200).json(rpc(id,{tools}));
    if(m.method==="tools/call"){const r=await callTool(m.params?.name,m.params?.arguments||{});return res.status(200).json(rpc(id,r));}
    return res.status(200).json(rpcErr(id,-32601,"Method not found: "+m.method));
  }catch(e){return res.status(200).json(rpc(id,{content:[{type:"text",text:e instanceof Error?e.message:String(e)}],isError:true}));}
};