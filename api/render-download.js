const crypto=require("node:crypto");
const {Readable}=require("node:stream");
const REPO="shivsandy/video-worker";
function valid(runId,raw){
  const secret=process.env.MCP_DOWNLOAD_SECRET||process.env.MCP_SECRET||"";
  const p=String(raw||"").split(".");
  if(!secret||p.length!==3||p[0]!==String(runId))return false;
  const exp=Number(p[1]);if(!Number.isInteger(exp)||exp<=Math.floor(Date.now()/1000))return false;
  const expected=crypto.createHmac("sha256",secret).update(p[0]+"."+p[1]).digest("base64url");
  const a=Buffer.from(p[2]),b=Buffer.from(expected);return a.length===b.length&&crypto.timingSafeEqual(a,b);
}
module.exports=async function(req,res){
  res.setHeader("Cache-Control","private,no-store");
  if(req.method!=="GET")return res.status(405).json({error:"Use GET."});
  const runId=Number(req.query?.run_id),tok=String(req.query?.token||"");
  if(!Number.isSafeInteger(runId)||!valid(runId,tok))return res.status(401).json({error:"Invalid or expired download token."});
  const token=process.env.GITHUB_ACTIONS_TOKEN||"";if(!token)return res.status(503).json({error:"GITHUB_ACTIONS_TOKEN is not configured."});
  const h={Accept:"application/vnd.github+json",Authorization:"Bearer "+token,"X-GitHub-Api-Version":"2022-11-28"};
  const lookup=await fetch("https://api.github.com/repos/"+REPO+"/actions/runs/"+runId+"/artifacts?per_page=100",{headers:h});
  if(!lookup.ok)return res.status(502).json({error:"Artifact lookup failed: "+lookup.status});
  const data=await lookup.json();const art=(data.artifacts||[]).find(x=>!x.expired&&x.name.startsWith("mpt-"));
  if(!art)return res.status(404).json({error:"Render artifact is missing or expired."});
  const dl=await fetch(art.archive_download_url,{headers:h});
  if(!dl.ok||!dl.body)return res.status(502).json({error:"Artifact download failed: "+dl.status});
  res.statusCode=200;res.setHeader("Content-Type","application/zip");res.setHeader("Content-Disposition","attachment; filename=mpt-render-"+runId+".zip");
  if(dl.headers.get("content-length"))res.setHeader("Content-Length",dl.headers.get("content-length"));
  Readable.fromWeb(dl.body).pipe(res);
};