const express=require("express"),http=require("http"),{Server}=require("socket.io"),crypto=require("crypto");
const app=express(),server=http.createServer(app),io=new Server(server);
app.use(express.static("public"));const rooms=new Map(),PORT=process.env.PORT||3000;
const id=()=>crypto.randomBytes(2).toString("hex").toUpperCase();
const spawn=t=>({x:t==="red"?-32+Math.random()*3:32-Math.random()*3,y:1.7,z:-2+Math.random()*4});
const clean=p=>({id:p.id,name:p.name,team:p.team,x:p.x,y:p.y,z:p.z,yaw:p.yaw,pitch:p.pitch,health:p.health,kills:p.kills,deaths:p.deaths,alive:p.alive});
function pub(r){return {code:r.code,name:r.name,count:r.players.size,max:r.max,status:r.phase,locked:!!r.password,map:"Dust2"}}
function state(r){io.to(r.code).emit("state",{players:[...r.players.values()].map(clean),phase:r.phase,round:r.round,score:r.score,roundsToWin:r.toWin,host:r.host})}
function listing(){io.emit("serverList",[...rooms.values()].filter(r=>!r.password&&r.phase!=="finished").map(pub))}
function announce(r,msg){io.to(r.code).emit("notice",msg)}
function resetRound(r){r.round++;r.phase="live";for(const p of r.players.values()){Object.assign(p,spawn(p.team),{health:100,alive:true});p.ammo=30;}io.to(r.code).emit("roundStart",{round:r.round,score:r.score});state(r)}
function endRound(r,winner){if(r.phase!=="live")return;r.phase="intermission";r.score[winner]++;io.to(r.code).emit("roundEnd",{winner,score:r.score,round:r.round});state(r);
if(r.score[winner]>=r.toWin){r.phase="finished";io.to(r.code).emit("matchEnd",{winner,score:r.score});state(r);return}
clearTimeout(r.timer);r.timer=setTimeout(()=>{if(rooms.has(r.code)&&r.players.size)resetRound(r)},5000)}
function checkRound(r){if(r.phase!=="live")return;const alive={red:0,blue:0};for(const p of r.players.values())if(p.alive)alive[p.team]++;if(!alive.red)endRound(r,"blue");else if(!alive.blue)endRound(r,"red")}
function enter(s,r,name,cb){if(r.phase==="live"||r.phase==="intermission"||r.players.size>=r.max)return cb({ok:false,error:"Server doludur və ya oyun artıq başlayıb."});
const red=[...r.players.values()].filter(p=>p.team==="red").length,blue=[...r.players.values()].filter(p=>p.team==="blue").length,t=red<=blue?"red":"blue";
const p={id:s.id,name:String(name||"Player").trim().slice(0,16)||"Player",team:t,...spawn(t),yaw:0,pitch:0,health:100,kills:0,deaths:0,alive:true,ammo:30};
r.players.set(s.id,p);s.join(r.code);s.data.room=r.code;s.data.host=r.host===s.id;cb({ok:true,player:clean(p),server:pub(r),host:r.host===s.id});state(r);listing()}
io.on("connection",s=>{
s.emit("serverList",[...rooms.values()].filter(r=>!r.password&&r.phase!=="finished").map(pub));
s.on("listServers",()=>s.emit("serverList",[...rooms.values()].filter(r=>!r.password&&r.phase!=="finished").map(pub)));
s.on("createServer",(d,cb)=>{let code;do{code=id()}while(rooms.has(code));const r={code,name:String(d.name||"Dust2 Match").trim().slice(0,28),max:Math.max(2,Math.min(10,Number(d.max)||8)),password:d.password?String(d.password).slice(0,32):"",toWin:Math.max(1,Math.min(13,Number(d.toWin)||13)),players:new Map(),host:s.id,phase:"waiting",round:0,score:{red:0,blue:0},timer:null};rooms.set(code,r);enter(s,r,d.playerName,cb)});
s.on("joinServer",(d,cb)=>{const r=rooms.get(String(d.code||"").toUpperCase());if(!r)return cb({ok:false,error:"Server tapılmadı."});if(r.password!==String(d.password||""))return cb({ok:false,error:"Şifrə yanlışdır."});enter(s,r,d.playerName,cb)});
s.on("quickJoin",(d,cb)=>{const r=[...rooms.values()].find(x=>!x.password&&x.phase==="waiting"&&x.players.size<x.max);if(!r)return cb({ok:false,error:"Açıq server yoxdur. Öz serverini yarat."});enter(s,r,d.playerName,cb)});
s.on("chooseTeam",team=>{const r=rooms.get(s.data.room),p=r?.players.get(s.id);if(!r||!p||r.phase!=="waiting"||!["red","blue"].includes(team))return;const n=[...r.players.values()].filter(x=>x.team===team).length,other=[...r.players.values()].filter(x=>x.team!==team).length;if(team!==p.team&&n>=other)return;s.emit("notice","Komanda dəyişdirildi: "+(team==="red"?"QIRMIZI":"MAVİ"));p.team=team;Object.assign(p,spawn(team));state(r)});
s.on("startMatch",()=>{const r=rooms.get(s.data.room);if(!r||r.host!==s.id||r.phase!=="waiting")return;const teams={red:0,blue:0};for(const p of r.players.values())teams[p.team]++;if(!teams.red||!teams.blue)return s.emit("notice","Hər iki komandada ən azı bir oyunçu olmalıdır.");resetRound(r)});
s.on("move",d=>{const r=rooms.get(s.data.room),p=r?.players.get(s.id);if(!p||!p.alive||r.phase!=="live")return;p.x=Math.max(-48,Math.min(48,+d.x||0));p.y=1.7;p.z=Math.max(-34,Math.min(34,+d.z||0));p.yaw=+d.yaw||0;p.pitch=+d.pitch||0;s.to(r.code).emit("playerMoved",clean(p))});
s.on("shoot",d=>{const r=rooms.get(s.data.room),p=r?.players.get(s.id);if(!p||!p.alive||r.phase!=="live"||p.ammo<=0)return;p.ammo--;const yaw=+d.yaw||p.yaw,pitch=+d.pitch||p.pitch,dir={x:-Math.sin(yaw)*Math.cos(pitch),y:Math.sin(pitch),z:-Math.cos(yaw)*Math.cos(pitch)};let hit=null,best=80;for(const q of r.players.values()){if(q.team===p.team||q.id===p.id||!q.alive)continue;const dx=q.x-p.x,dy=q.y-p.y,dz=q.z-p.z,a=dx*dir.x+dy*dir.y+dz*dir.z,side=Math.hypot(dx-a*dir.x,dy-a*dir.y,dz-a*dir.z);if(a>0&&a<best&&side<1.05){best=a;hit=q}}
io.to(r.code).emit("shot",{id:p.id,from:{x:p.x,y:p.y-.2,z:p.z},to:{x:p.x+dir.x*best,y:p.y-.2+dir.y*best,z:p.z+dir.z*best}});
if(hit){hit.health-=34;if(hit.health<=0){hit.health=0;hit.alive=false;hit.deaths++;p.kills++;io.to(r.code).emit("feed",p.name+" rəqib oyunçunu oyundan çıxardı: "+hit.name);io.to(r.code).emit("playerDied",{id:hit.id})}io.to(r.code).emit("health",{id:hit.id,health:hit.health});checkRound(r)}s.emit("ammo",p.ammo);state(r)});
s.on("disconnect",()=>{const code=s.data.room,r=rooms.get(code);if(!r)return;r.players.delete(s.id);if(r.host===s.id){clearTimeout(r.timer);io.to(code).emit("serverClosed");rooms.delete(code)}else{state(r);checkRound(r)}listing()});
});
server.listen(PORT,()=>console.log("CSLite running on "+PORT));