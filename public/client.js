import * as THREE from "three";import {PointerLockControls} from "three/addons/controls/PointerLockControls.js";
const socket=io(),$=id=>document.getElementById(id);let myId="",code="",team="red",players=new Map(),playing=false,host=false,phase="waiting",ammo=30,lastMove=0,lastShot=0,money=800,currentWeapon="AK-47";
let verticalVelocity=0,grounded=true;const scene=new THREE.Scene();scene.background=new THREE.Color(0xc1c5c2);scene.fog=new THREE.Fog(0xc1c5c2,75,175);const camera=new THREE.PerspectiveCamera(75,innerWidth/innerHeight,.1,300),renderer=new THREE.WebGLRenderer({antialias:true});renderer.setSize(innerWidth,innerHeight);renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;document.body.appendChild(renderer.domElement);const controls=new PointerLockControls(camera,renderer.domElement);
renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
scene.add(new THREE.HemisphereLight(0xe6efff,0x78634a,1.35));const sun=new THREE.DirectionalLight(0xffe2b8,3.0);sun.position.set(-32,48,22);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-65;sun.shadow.camera.right=65;sun.shadow.camera.top=65;sun.shadow.camera.bottom=-65;sun.shadow.bias=-0.00025;scene.add(sun);
// Procedural sand-stone surface: subtle grain, worn masonry joints and bump detail.
function makeStoneTexture(){const cv=document.createElement("canvas");cv.width=cv.height=256;const cx=cv.getContext("2d"),im=cx.createImageData(256,256);for(let i=0;i<im.data.length;i+=4){const n=224+Math.random()*31;im.data[i]=n;im.data[i+1]=n;im.data[i+2]=n;im.data[i+3]=255}cx.putImageData(im,0,0);cx.strokeStyle="rgba(75,61,43,.16)";cx.lineWidth=2;for(let y=0;y<=256;y+=64){cx.beginPath();cx.moveTo(0,y);cx.lineTo(256,y);cx.stroke()}for(let row=0;row<4;row++){const offset=row%2?32:0;for(let x=offset;x<=256;x+=64){cx.beginPath();cx.moveTo(x,row*64);cx.lineTo(x,(row+1)*64);cx.stroke()}}cx.globalAlpha=.18;for(let i=0;i<650;i++){cx.fillStyle=Math.random()>.5?"#fff":"#6d604e";cx.fillRect(Math.random()*256,Math.random()*256,1+Math.random()*2,1+Math.random()*2)}const tex=new THREE.CanvasTexture(cv);tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.repeat.set(2,2);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return tex}
const stoneTexture=makeStoneTexture();const material=c=>new THREE.MeshStandardMaterial({color:c,map:stoneTexture,bumpMap:stoneTexture,bumpScale:.055,roughness:.98,metalness:0});function box(x,y,z,w,h,d,c){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material(c));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;scene.add(m);return m}
box(0,-.5,0,110,1,80,0xb6a98c);for(const [x,z,w,d] of [[0,-40,110,1],[0,40,110,1],[-55,0,1,80],[55,0,1,80]])box(x,5,z,w,10,d,0x9c927b);
// Dust2-inspired layout: T spawn, Long A, A site, Mid, B tunnels, B site and short route.
for(let x=-45;x<=45;x+=18)box(x,5,-18,2,10,2,0x887c65);
box(-36,1.5,-7,15,3,3,0xc5b58f);box(-20,1.5,-7,12,3,3,0xc5b58f);box(0,1.5,-7,16,3,3,0xc5b58f);box(22,1.5,-7,13,3,3,0xc5b58f);
box(35,1.5,-23,13,3,3,0xc5b58f);box(35,1.5,-34,13,3,3,0xc5b58f);
box(-30,1.5,18,18,3,3,0xc5b58f);box(-10,1.5,18,14,3,3,0xc5b58f);box(12,1.5,18,15,3,3,0xc5b58f);box(34,1.5,18,14,3,3,0xc5b58f);
for(const [x,z] of [[-42,-27],[-28,-28],[-15,-25],[0,-25],[18,-26],[40,-25],[-42,27],[-24,29],[-5,29],[15,29],[38,28],[0,4],[12,4],[-13,3]])box(x,1,z,4,2,4,0x8a6948);
for(const [x,z,c] of [[-39,-26,0xd85c4c],[40,27,0x4d8dcc]]){const site=new THREE.Mesh(new THREE.CylinderGeometry(6,6,.15,32),material(c));site.position.set(x,.08,z);scene.add(site)}

// Əlavə Dust2 detalları: binalar, damlar, girişlər, qum rəngli divarlar və örtüklər.
function building(x,z,w,d,h,c){box(x,h/2,z,w,h,d,c);box(x,h+0.12,z,w+0.35,.24,d+0.35,0x8e8068);box(x,h*.62,z,w*.55,.12,d+.04,0x6f6250)}
building(-46,-31,14,15,12,0xb6a27e);building(46,31,14,15,12,0xb6a27e);
building(45,-32,13,14,10,0xa99570);building(-45,31,13,14,11,0xa99570);
building(-4,-34,18,7,7,0xc0ad89);building(8,34,17,7,7,0xb8a47e);
for(const [x,z,w,d] of [[-22,-25,8,5],[-7,-25,7,5],[15,-24,8,5],[28,25,8,5],[10,25,7,5],[-12,25,8,5]]){box(x,1.5,z,w,3,d,0xa68d68);box(x,3.1,z,w+.2,.2,d+.2,0x79684f)}
// Pillar and arch-like passage markers
for(const [x,z] of [[-31,-5],[-25,-5],[27,5],[33,5]]){box(x,3,z,1.1,6,1.1,0xd0b991);box(x,6.15,z,2.1,.35,1.8,0x8b795d)}
// Site rings and floor route markings
for(const [x,z,c] of [[-39,-26,0xe1b15f],[40,27,0x78b6e2]]){const ring=new THREE.Mesh(new THREE.TorusGeometry(6.8,.13,8,48),new THREE.MeshStandardMaterial({color:c,emissive:c,emissiveIntensity:.12}));ring.rotation.x=Math.PI/2;ring.position.set(x,.18,z);scene.add(ring)}
for(let i=-4;i<=4;i++){box(i*3,-.01,-2,.12,.025,5,0xd7c7a5);box(i*3,-.01,11,.12,.025,5,0xd7c7a5)}
// Scattered barrels and crates for cover
for(const [x,z] of [[-35,4],[-28,7],[-8,-13],[8,-13],[28,-4],[34,10],[18,21],[-18,22]]){const barrel=new THREE.Mesh(new THREE.CylinderGeometry(.7,.7,1.8,16),new THREE.MeshStandardMaterial({color:0x78634c,roughness:.82,metalness:.12}));barrel.position.set(x,.9,z);barrel.castShadow=true;barrel.receiveShadow=true;scene.add(barrel);for(let y=.35;y<1.6;y+=.42){const band=new THREE.Mesh(new THREE.TorusGeometry(.705,.045,6,20),new THREE.MeshStandardMaterial({color:0x4c4b45,metalness:.55,roughness:.55}));band.rotation.x=Math.PI/2;band.position.set(x,y,z);scene.add(band)}box(x,.25,z,1.8,.18,1.8,0x5c4a38)}
// Architectural trim, worn wall bands and small dark window recesses add depth.
for(const [x,z,w,d] of [[-46,-22,13,.22],[46,22,13,.22],[45,-22,12,.22],[-45,22,12,.22]]){box(x,2.9,z,w,.22,d,0x766a57);box(x,5.8,z,w,.16,d,0x8d795d)}
for(const [x,z] of [[-46,-31],[46,31],[45,-32],[-45,31]]){for(const y of [4.1,7.4]){const win=box(x,y,z,2.2,1.25,.18,0x343a3a);win.material=new THREE.MeshStandardMaterial({color:0x343a3a,roughness:.55,metalness:.12})}}

\nconst remotes=new Map();
function avatar(p){
 const g=new THREE.Group();
 const isT=p.team==="red";
 const uniform=new THREE.MeshStandardMaterial({color:isT?0x8a795d:0x263b50,roughness:.88});
 const dark=new THREE.MeshStandardMaterial({color:isT?0x4b4438:0x17232e,roughness:.82});
 const vest=new THREE.MeshStandardMaterial({color:isT?0x5b5141:0x354653,roughness:.95});
 const skin=new THREE.MeshStandardMaterial({color:0xb98d70,roughness:.9});
 const helmet=new THREE.MeshStandardMaterial({color:isT?0x76694f:0x344653,roughness:.8});
 const metal=new THREE.MeshStandardMaterial({color:0x252a2b,metalness:.58,roughness:.48});
 const make=(geo,mat,x,y,z,rx=0,ry=0,rz=0)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.rotation.set(rx,ry,rz);m.castShadow=true;m.receiveShadow=true;g.add(m);return m};
 const limb=(x1,y1,z1,x2,y2,z2,r,mat)=>{const a=new THREE.Vector3(x1,y1,z1),b=new THREE.Vector3(x2,y2,z2),v=b.clone().sub(a);const m=make(new THREE.CapsuleGeometry(r,Math.max(.01,v.length()-2*r),4,8),mat,(a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2);m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize());return m};
 // boots and articulated legs
 make(new THREE.BoxGeometry(.34,.2,.52),dark,-.22,.13,-.06);
 make(new THREE.BoxGeometry(.34,.2,.52),dark,.22,.13,-.06);
 limb(-.22,.22,0,-.22,.88,0,.16,uniform);limb(.22,.22,0,.22,.88,0,.16,uniform);
 make(new THREE.BoxGeometry(.72,.42,.38),uniform,0,.91,0);
 // torso, tactical vest and shoulder panels
 make(new THREE.CapsuleGeometry(.34,.48,5,10),uniform,0,1.31,0);
 make(new THREE.BoxGeometry(.58,.65,.34),vest,0,1.32,-.045);
 make(new THREE.BoxGeometry(.19,.32,.12),dark,-.19,1.28,-.23);
 make(new THREE.BoxGeometry(.19,.32,.12),dark,.19,1.28,-.23);
 for(let x of [-.23,0,.23])make(new THREE.BoxGeometry(.13,.17,.1),helmet,x,1.12,-.25);
 // arms held forward in a ready stance
 limb(-.34,1.53,0,-.48,1.12,-.28,.13,uniform);
 limb(.34,1.53,0,.24,1.2,-.48,.13,uniform);
 make(new THREE.SphereGeometry(.13,10,8),skin,-.48,1.1,-.29);
 make(new THREE.SphereGeometry(.13,10,8),skin,.24,1.18,-.49);
 // neck, face, helmet and simple visor
 make(new THREE.CylinderGeometry(.105,.12,.17,10),skin,0,1.7,0);
 make(new THREE.SphereGeometry(.22,14,12),skin,0,1.91,-.015);
 make(new THREE.SphereGeometry(.235,14,10,0,Math.PI*2,0,Math.PI*.62),helmet,0,2.0,.015);
 make(new THREE.BoxGeometry(.34,.075,.12),dark,0,1.91,-.205);
 make(new THREE.BoxGeometry(.39,.055,.08),helmet,0,1.77,.01);
 // backpack, radio and side pouches
 make(new THREE.BoxGeometry(.43,.58,.19),dark,0,1.31,.24);
 make(new THREE.BoxGeometry(.17,.23,.12),vest,-.4,1.13,.02);
 make(new THREE.BoxGeometry(.17,.23,.12),vest,.4,1.13,.02);
 // visible compact rifle held across the chest
 make(new THREE.BoxGeometry(.12,.13,.72),metal,.03,1.29,-.57,.12,0,-.18);
 make(new THREE.CylinderGeometry(.025,.025,.48,8),metal,.03,1.31,-1.12,Math.PI/2,0,0);
 make(new THREE.BoxGeometry(.15,.22,.18),dark,.04,1.13,-.62);
 make(new THREE.BoxGeometry(.1,.25,.12),dark,.04,1.11,-.39);
 scene.add(g);remotes.set(p.id,g);sync(p);
}
function sync(p){let g=remotes.get(p.id);if(!g)avatar(p);g=remotes.get(p.id);g.position.set(p.x,p.y-1.7,p.z);g.rotation.y=p.yaw;g.visible=p.alive}
function notice(t){$("notice").textContent=t;setTimeout(()=>{$("notice").textContent=""},2500)}
function playerName(){return $("playerName").value.trim()||"Oyunçu"}
function enter(res){if(!res.ok){$("error").textContent=({ "Server is full":"Server doludur","Wrong password":"Şifrə yanlışdır","Server not found":"Server tapılmadı","Name required":"Oyunçu adını daxil et" }[res.error]||res.error);return}myId=res.player.id;team=res.player.team;players.set(myId,res.player);money=res.player.money??800;currentWeapon=res.player.weapon|| (team==="red"?"AK-47":"M4A1");code=res.server.code;host=res.host;$("menu").classList.add("hidden");$("lobby").classList.remove("hidden");$("serverInfo").textContent=res.server.name+" · CODE "+code;$("start").style.display=host?"block":"none"}
$("new").onclick=()=>{$("createBox").classList.toggle("hidden");$("joinBox").classList.add("hidden")};$("make").onclick=()=>socket.emit("createServer",{name:$("serverName").value,playerName:playerName(),password:$("serverPass").value,max:$("maxPlayers").value},enter);
$("quick").onclick=()=>socket.emit("quickJoin",{playerName:playerName()},enter);$("join").onclick=()=>socket.emit("joinServer",{code:$("joinCode").value,password:$("joinPass").value,playerName:playerName()},enter);
$("joinBox").classList.add("hidden");$("refresh").onclick=()=>socket.emit("listServers");$("joinCode").addEventListener("focus",()=>$("joinBox").classList.remove("hidden"));
socket.on("serverList",list=>{$("servers").innerHTML=list.map(s=>'<div class="server"><span>'+esc(s.name)+' · '+s.count+'/'+s.max+' · '+s.status+'</span><button data-code="'+s.code+'">QOŞUL</button></div>').join("")||"<div class=\"empty-state\">Hələ açıq server yoxdur. İlk serveri sən yarat!</div>";$("servers").querySelectorAll("button").forEach(b=>b.onclick=()=>{$("joinCode").value=b.dataset.code;$("joinBox").classList.remove("hidden");$("joinPass").focus()})});
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
document.querySelectorAll("[data-team]").forEach(b=>b.onclick=()=>{team=b.dataset.team;socket.emit("chooseTeam",team)});
$("start").onclick=()=>socket.emit("startMatch");
socket.on("state",d=>{players=new Map(d.players.map(p=>[p.id,p]));const mine=players.get(myId);if(mine)team=mine.team;phase=d.phase;const own=players.get(myId);if(own){money=own.money??money;currentWeapon=own.weapon||currentWeapon;ammo=own.ammo??ammo;$("money").textContent="$"+money.toLocaleString("en-US");$("weapon").textContent=currentWeapon;$("ammo").textContent=ammo} $("redCount").textContent=d.players.filter(p=>p.team==="red").length;$("blueCount").textContent=d.players.filter(p=>p.team==="blue").length;$("score").textContent="QIRMIZI "+d.score.red+" — "+d.score.blue+" MAVİ";$("round").textContent="RAUND "+d.round;if(d.phase==="live"&&!playing){playing=true;$("lobby").classList.add("hidden");$("hud").classList.remove("hidden");camera.position.set(team==="red"?-34:34,1.7,team==="red"?0:30);verticalVelocity=0;grounded=true}for(const p of d.players)if(p.id!==myId){if(!remotes.has(p.id))avatar(p);sync(p)}});
socket.on("roundStart",d=>{$("dead").classList.add("hidden");notice("RAUND "+d.round+" — DÖYÜŞ BAŞLADI!");if(playing)camera.position.set(team==="red"?-34:34,1.7,team==="red"?0:30)});
socket.on("roundEnd",d=>notice((d.winner==="red"?"QIRMIZI":"MAVİ")+" KOMANDA RAUNDU QAZANDI"));socket.on("matchEnd",d=>notice((d.winner==="red"?"QIRMIZI":"MAVİ")+" KOMANDA MATÇI QAZANDI"));
socket.on("playerMoved",p=>{players.set(p.id,p);if(!remotes.has(p.id))avatar(p);sync(p)});socket.on("health",d=>{if(d.id===myId)$("hp").textContent=d.health});
socket.on("playerDied",d=>{if(d.id===myId){$("dead").classList.remove("hidden");controls.unlock()}const g=remotes.get(d.id);if(g)g.visible=false});
socket.on("ammo",d=>{ammo=typeof d==="number"?d:d.ammo;$("ammo").textContent=ammo;if(d&&typeof d==="object"){money=d.money??money;currentWeapon=d.weapon||currentWeapon;$("money").textContent="$"+money.toLocaleString("en-US");$("weapon").textContent=currentWeapon}});socket.on("feed",m=>{$("feed").textContent=m;setTimeout(()=>$("feed").textContent="",3500)});socket.on("notice",notice);socket.on("serverClosed",()=>location.reload());
socket.on("shot",d=>{const geo=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(d.from.x,d.from.y,d.from.z),new THREE.Vector3(d.to.x,d.to.y,d.to.z)]),line=new THREE.Line(geo,new THREE.LineBasicMaterial({color:0xffd18a}));scene.add(line);setTimeout(()=>{scene.remove(line);geo.dispose()},100)});
const map=$("map"),ctx=map.getContext("2d");function drawMap(){ctx.clearRect(0,0,180,180);ctx.fillStyle="#b5a98e";ctx.fillRect(8,8,164,164);ctx.fillStyle="#776c5b";for(const [x,y,w,h] of [[8,78,164,9],[8,35,75,7],[98,35,74,7],[8,132,164,7],[78,8,8,164],[124,8,7,164]])ctx.fillRect(x,y,w,h);ctx.fillStyle="#d75b4d";ctx.fillRect(14,14,18,18);ctx.fillStyle="#4c9bd6";ctx.fillRect(148,148,18,18);for(const p of players.values()){if(p.team!==team)continue;const x=90+(p.x/110)*160,y=90+(p.z/80)*160;ctx.fillStyle=p.id===myId?"#ffffff":team==="red"?"#f15e56":"#62b9ff";ctx.beginPath();ctx.arc(x,y,p.id===myId?5:4,0,Math.PI*2);ctx.fill()}ctx.fillStyle="#fff";ctx.font="bold 9px Arial";ctx.fillText("TEAM RADAR",12,174)}
function fire(){if(Date.now()-lastShot<(currentWeapon==="AWP"?950:currentWeapon==="Glock-18"||currentWeapon==="USP-S"?260:110)||phase!=="live"||!$("buyMenu").classList.contains("hidden"))return;lastShot=Date.now();const d=new THREE.Vector3();camera.getWorldDirection(d);socket.emit("shoot",{yaw:Math.atan2(-d.x,-d.z),pitch:Math.asin(d.y)})}
window.addEventListener("mousedown",e=>{if(e.button===0&&controls.isLocked)fire()});
function refreshBuyMenu(){const rifle=team==="red"?"AK-47":"M4A1";$("teamRifle").textContent=rifle+" — "+(team==="red"?"$2700":"$2900");$("teamPistol").textContent=(team==="red"?"Glock-18":"USP-S")+" — $200";$("buyTeamTitle").textContent=team==="red"?"T KOMANDASI":"CT KOMANDASI"}
$("buy").onclick=()=>{if(phase!=="live")return;refreshBuyMenu();$("buyMenu").classList.remove("hidden");controls.unlock()};$("closeBuy").onclick=()=>{$("buyMenu").classList.add("hidden")};document.querySelectorAll("[data-buy]").forEach(b=>b.onclick=()=>socket.emit("buy",b.dataset.buy));window.addEventListener("keydown",e=>{if(e.code==="KeyB"&&playing&&phase==="live"&&!e.repeat){refreshBuyMenu();$("buyMenu").classList.toggle("hidden");if(!$("buyMenu").classList.contains("hidden"))controls.unlock()}});renderer.domElement.addEventListener("click",()=>{if(playing&&phase==="live"&&!$("dead").classList.contains("hidden"))return;if(playing&&phase==="live"&&!controls.isLocked)controls.lock()});controls.addEventListener("lock",()=>{$("buyMenu").classList.add("hidden");$("hint").textContent="WASD HƏRƏKƏT · SPACE TULLAN · SHIFT QAÇIŞ · MAUSLA NİŞAN AL · SOL DÜYMƏ ATƏŞ"});controls.addEventListener("unlock",()=>{$("hint").textContent="DAVAM ETMƏK ÜÇÜN OYUNA BAS · WASD HƏRƏKƏT · MAUSLA NİŞAN AL"});
const keys={};window.addEventListener("keydown",e=>{keys[e.code]=true;if(e.code==="Space"&&controls.isLocked&&phase==="live"&&grounded){verticalVelocity=7.2;grounded=false}if(["Space","ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(e.code))e.preventDefault()});window.addEventListener("keyup",e=>keys[e.code]=false);
function animate(t){requestAnimationFrame(animate);if(controls.isLocked&&phase==="live"){const dt=Math.min(.04,(t-(animate.last||t))/1000);animate.last=t;const f=new THREE.Vector3();camera.getWorldDirection(f);f.y=0;f.normalize();const r=new THREE.Vector3().crossVectors(f,new THREE.Vector3(0,1,0)).negate();const speed=(keys.ShiftLeft||keys.ShiftRight)?3:6;if(!grounded){verticalVelocity-=18*dt;camera.position.y+=verticalVelocity*dt;if(camera.position.y<=1.7){camera.position.y=1.7;verticalVelocity=0;grounded=true}}if(keys.KeyW)camera.position.addScaledVector(f,speed*dt);if(keys.KeyS)camera.position.addScaledVector(f,-speed*dt);if(keys.KeyA)camera.position.addScaledVector(r,speed*dt);if(keys.KeyD)camera.position.addScaledVector(r,-speed*dt);camera.position.x=THREE.MathUtils.clamp(camera.position.x,-50,50);camera.position.z=THREE.MathUtils.clamp(camera.position.z,-36,36);if(t-lastMove>60){lastMove=t;const d=new THREE.Vector3();camera.getWorldDirection(d);const moveData={x:camera.position.x,y:camera.position.y,z:camera.position.z,yaw:Math.atan2(-d.x,-d.z),pitch:Math.asin(d.y)};const mine=players.get(myId)||{};players.set(myId,{...mine,...moveData,id:myId,team,alive:true});socket.emit("move",moveData)}}drawMap();renderer.render(scene,camera)}requestAnimationFrame(animate);
window.addEventListener("resize",()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)});