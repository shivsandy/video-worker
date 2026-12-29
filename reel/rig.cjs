// Interpolated joint angles in radians; cycles are deterministic.
const tracks={
 standoff:[[0,-.8,-1.1,.35,-.35],[.5,-1,-.9,.3,-.3],[1,-.8,-1.1,.35,-.35]],
 finisher:[[0,-.8,-.9,.4,-.4],[.3,-1.4,-.5,.6,-.5],[.48,-.4,1.65,-.4,.7],[.7,-.6,1.2,-.2,.4],[1,-.8,-.9,.4,-.4]],
 transform:[[0,.2,-.2,.2,-.2],[.5,1.8,-1.8,.35,-.35],[1,.2,-.2,.2,-.2]],
 idle:[[0,.05,-.05,.1,-.1],[1,-.05,.05,-.1,.1]],
 walk:[[0,.5,-.5,-.5,.5],[.5,-.5,.5,.5,-.5],[1,.5,-.5,-.5,.5]],
 run:[[0,.9,-.9,-.9,.9],[.5,-.9,.9,.9,-.9],[1,.9,-.9,-.9,.9]],
 clash:[[0,.4,-.5,.2,-.2],[.25,-.6,1.5,.4,-.5],[.5,.4,-.5,.2,-.2],[.75,-1.5,.6,-.5,.4],[1,.4,-.5,.2,-.2]],
 talk:[[0,.3,-.3,0,0],[.5,.8,-.5,0,0],[1,.3,-.3,0,0]]
}
function pose(action,t){
 const name=action==='dash'?'run':action
 const track=tracks[name]||tracks.idle
 const p=((t*({run:2.4,walk:1.5,clash:1.2,finisher:.65,transform:.4,standoff:.5}[name]||.7))%1+1)%1
 const i=track.findIndex(k=>k[0]>=p),a=track[Math.max(0,i-1)],b=track[i]
 const u=a===b?0:(p-a[0])/(b[0]-a[0]),e=u*u*(3-2*u)
 return a.slice(1).map((v,j)=>v+(b[j+1]-v)*e)
}
function joint(x,y,len,angle){return [x+Math.sin(angle)*len,y+Math.cos(angle)*len]}
module.exports={pose,joint}
