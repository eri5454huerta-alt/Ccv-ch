const menu=document.getElementById('menu');
const arsenal=document.getElementById('arsenal');
const game=document.getElementById('game');
const renderHost=document.getElementById('renderHost');

const botCount=document.getElementById('botCount');
const mapSelect=document.getElementById('mapSelect');
const quality=document.getElementById('quality');
const blueScoreEl=document.getElementById('blueScore');
const redScoreEl=document.getElementById('redScore');
const statusEl=document.getElementById('status');

let scene,camera,renderer,clock,raycaster;
let currentMap='forest';
let currentWeapon='ak';
let rockets=[];
let vehicles=[];
let activeVehicle=null;
let launcher=null;
let launcherFlash=null;
let botRaycaster=null;
let running=false,animId=0;
let bots=[],obstacles=[],trees=[],casings=[];
let bulletBlockers=[];
let reloadTilt=0;
let blueScore=0,redScore=0;
let weapon=null,muzzleFlash=null,recoil=0;
let isAiming=false;
let aimBlend=0;
let reloadAnim=0;
let reloadPhase=0;
let magMesh=null;
let leftHand=null,rightHand=null;
let leftForearm=null,rightForearm=null;
let reloadMagGhost=null;
let weaponBobTime=0;

const keys={};
const joystickMove={x:0,y:0};
let yaw=0,pitch=0;
let touchingLook=false,lastTouchX=0,lastTouchY=0;

const player={
  hp:100,
  ammo:30,
  reload:0,
  shootCd:0,
  team:'blue',
  speed:7.8,
  vy:0,
  onGround:true,
  crouched:false,
  standingHeight:1.7,
  crouchHeight:1.08
};

document.getElementById('arsenalBtn').onclick=()=>{
  menu.classList.add('hidden');
  arsenal.classList.remove('hidden');
};

document.getElementById('backBtn').onclick=()=>{
  arsenal.classList.add('hidden');
  menu.classList.remove('hidden');
};

document.getElementById('playBtn').onclick=()=>{
  currentMap=mapSelect ? mapSelect.value : 'forest';
  startGame(parseInt(botCount.value,10));
};

const weaponBtn=document.getElementById('weaponBtn');
if(weaponBtn){
  weaponBtn.onclick=()=>{
    currentWeapon=currentWeapon==='ak'?'rocket':'ak';
    weaponBtn.textContent=currentWeapon==='ak'?'Cambiar a lanzacohetes':'Cambiar a AK-47';
  };
}

function startGame(n){
  if(typeof THREE==='undefined'){
    alert('No se pudo cargar el motor 3D. Revisa la conexión a internet.');
    return;
  }

  menu.classList.add('hidden');
  arsenal.classList.add('hidden');
  game.classList.remove('hidden');

  stopRendererOnly();

  running=true;
  blueScore=0;
  redScore=0;
  bots=[];
  obstacles=[];
  trees=[];
  casings=[];
  rockets=[];
  bulletBlockers=[];
  yaw=0;
  pitch=0;
  recoil=0;
  Object.assign(player,{hp:100,ammo:30,reload:0,shootCd:0,vy:0,onGround:true,crouched:false});

  initThree();
  if(currentMap==='mountain'){
    buildMountainMap();
  }else{
    buildMap();
  }
  buildWeapon();
  buildLauncher();
  spawnBots(n);

  clock=new THREE.Clock();
  animate();
}

function initThree(){
  scene=new THREE.Scene();
  scene.background=new THREE.Color(0xa7cde1);
  scene.fog=new THREE.Fog(0xa7cde1,60,135);

  camera=new THREE.PerspectiveCamera(72,innerWidth/innerHeight,0.08,170);
  camera.position.set(currentMap==='mountain'?-48:-28,(currentMap==='mountain'?mountainHeight(-48,0):terrainHeight(-28,0))+1.7,0);
  scene.add(camera);

  const q=quality.value;
  renderer=new THREE.WebGLRenderer({
    antialias:q!=='low',
    powerPreference:'high-performance'
  });

  renderer.setSize(innerWidth,innerHeight,false);

  const pxRatio=
    q==='low' ? 1 :
    q==='medium' ? Math.min(devicePixelRatio,1.25) :
    Math.min(devicePixelRatio,1.5);

  renderer.setPixelRatio(pxRatio);
  renderer.outputEncoding=THREE.sRGBEncoding;
  renderer.shadowMap.enabled=quality.value!=='low';
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.05;

  renderHost.innerHTML='';
  renderHost.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xeaf6ff,0x3d5139,1.95));

  const sun=new THREE.DirectionalLight(0xfff0d6,1.6);
  sun.position.set(24,38,18);
  sun.castShadow=quality.value!=='low';
  const shadowRes=quality.value==='high'?1536:1024;
  sun.shadow.mapSize.set(shadowRes,shadowRes);
  sun.shadow.camera.left=-45;
  sun.shadow.camera.right=45;
  sun.shadow.camera.top=35;
  sun.shadow.camera.bottom=-35;
  scene.add(sun);

  raycaster=new THREE.Raycaster();
  botRaycaster=new THREE.Raycaster();

  const sunDisc=new THREE.Mesh(
    new THREE.SphereGeometry(2.2,16,10),
    new THREE.MeshBasicMaterial({color:0xffe8a8})
  );
  sunDisc.position.set(42,30,-70);
  scene.add(sunDisc);

}

function stopRendererOnly(){
  cancelAnimationFrame(animId);
  if(renderer){
    renderer.dispose();
    renderer.domElement.remove();
    renderer=null;
  }
}

function terrainHeight(x,z){
  // Multiple layers of gentle hills for a more natural battlefield.
  const broad=Math.sin(x*0.055)*1.8 + Math.cos(z*0.060)*1.5;
  const medium=Math.sin((x+z)*0.095)*0.85 + Math.cos((x-z)*0.075)*0.65;
  const detail=Math.sin(x*0.18)*0.22 + Math.cos(z*0.16)*0.20;

  // Flatter spawn zones.
  const leftSpawn=Math.exp(-((x+30)*(x+30)+z*z)/100);
  const rightSpawn=Math.exp(-((x-30)*(x-30)+z*z)/100);
  const flatten=Math.max(leftSpawn,rightSpawn);

  // Slightly flatter central lane.
  const centerLane=Math.exp(-(x*x)/140)*0.35;

  return (broad+medium+detail)*(1-flatten*0.80)*(1-centerLane*0.45);
}

function buildMap(){
  // Higher subdivision terrain for smoother hills.
  const geo=new THREE.PlaneGeometry(96,64,64,44);
  const pos=geo.attributes.position;

  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i);
    const localY=pos.getY(i);
    const worldZ=-localY;
    pos.setZ(i,terrainHeight(x,worldZ));
  }

  pos.needsUpdate=true;
  geo.computeVertexNormals();

  const grassMat=new THREE.MeshLambertMaterial({
    color:0x557a3d,
    side:THREE.DoubleSide
  });

  const ground=new THREE.Mesh(geo,grassMat);
  ground.rotation.x=-Math.PI/2;
  ground.receiveShadow=quality.value!=='low';
  scene.add(ground);
  bulletBlockers.push(ground);

  // Dirt roads
  const pathMat=new THREE.MeshLambertMaterial({color:0x957b55});
  addPath(0,0,5.5,60,pathMat);
  addPath(-18,-10,28,4.5,pathMat);
  addPath(18,11,28,4.5,pathMat);
  addPath(-2,-20,32,3.5,pathMat);

  // Concrete cover
  const wallMat=new THREE.MeshLambertMaterial({color:0x646b70});
  [
    [0,-10,4,3,11],
    [1,11,4,3,10],
    [-11,1,5,3,4],
    [11,-1,5,3,4],
    [-22,-13,7,3,3],
    [22,13,7,3,3],
    [-25,8,5,3,3],
    [25,-8,5,3,3]
  ].forEach(s=>addBoxObstacle(s[0],s[1],s[2],s[3],s[4],wallMat));

  // Wooden crates and low cover
  const crateMat=new THREE.MeshLambertMaterial({color:0x765a38});
  [
    [-7,-17,2.4,2.3,2.4],
    [8,16,2.4,2.3,2.4],
    [-17,9,2.8,2.0,2.5],
    [18,-9,2.8,2.0,2.5],
    [-5,18,2.5,1.7,2.5],
    [6,-19,2.5,1.7,2.5]
  ].forEach(s=>addBoxObstacle(s[0],s[1],s[2],s[3],s[4],crateMat));

  // Sandbag-style low barricades
  const sandMat=new THREE.MeshLambertMaterial({color:0x8b8064});
  [
    [-14,-5,5,1.0,1.4],
    [14,5,5,1.0,1.4],
    [-27,-3,4,1.0,1.4],
    [27,3,4,1.0,1.4]
  ].forEach(s=>addBoxObstacle(s[0],s[1],s[2],s[3],s[4],sandMat));

  addTrees();
  addRocks();
  addTinyRocks();
  addGrassPatches();
  addExtraShrubs();
}
function addExtraShrubs(){
  const extra=[
    [-35,-15],[-33,18],[-24,5],[-20,-20],[-12,21],[-8,-18],
    [8,19],[12,-21],[20,20],[24,-5],[33,-18],[35,15],
    [-3,14],[4,-14],[16,4],[-16,-4]
  ];
  extra.forEach((p,i)=>addShrub(p[0],p[1],0.70+(i%4)*0.10));
}


function addShrub(x,z,scale=1){
  const mat=new THREE.MeshLambertMaterial({color:0x3d6d35});
  const bush=new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.55*scale,0),
    mat
  );
  bush.scale.set(1.2,0.75,1.0);
  bush.position.set(x,terrainHeight(x,z)+0.35*scale,z);
  bush.castShadow=quality.value!=='low';
  scene.add(bush);
}

function addGrassPatches(){
  const positions=[
    [-33,-6],[-28,14],[-20,20],[-14,-13],[-9,9],
    [8,-10],[15,16],[21,-15],[29,7],[34,-11],
    [-4,22],[4,-22],[18,5],[-18,-4],[26,20]
  ];

  positions.forEach((p,i)=>addShrub(p[0],p[1],0.8+(i%4)*0.12));
}


function mountainHeight(x,z){
  const ridge1=Math.exp(-((x+38)*(x+38))/500)*14;
  const ridge2=Math.exp(-((x-38)*(x-38))/500)*15;
  const far=Math.exp(-((z+48)*(z+48))/700)*11;
  const rolling=Math.sin(x*0.045)*2.1+Math.cos(z*0.052)*1.7;
  const valley=Math.exp(-(x*x)/260)*0.55;
  return Math.max(0,(ridge1+ridge2+far)*0.55 + rolling*(1-valley));
}


function makeTankVehicle(x,z,team='neutral'){
  const group=new THREE.Group();
  const bodyMat=new THREE.MeshLambertMaterial({color:team==='blue'?0x3f5f52:team==='red'?0x68413b:0x4c5d43});
  const darkMat=new THREE.MeshLambertMaterial({color:0x242823});

  const base=new THREE.Mesh(new THREE.BoxGeometry(5.8,1.3,3.4),bodyMat);
  base.position.y=1.0;
  group.add(base);

  const turretPivot=new THREE.Group();
  turretPivot.position.y=2.0;
  group.add(turretPivot);

  const turret=new THREE.Mesh(new THREE.CylinderGeometry(1.4,1.6,0.9,10),bodyMat);
  turretPivot.add(turret);

  const cannon=new THREE.Mesh(new THREE.CylinderGeometry(0.16,0.16,4.8,8),darkMat);
  cannon.rotation.x=Math.PI/2;
  cannon.position.z=-3.0;
  turretPivot.add(cannon);

  const trackL=new THREE.Mesh(new THREE.BoxGeometry(1.0,1.0,4.1),darkMat);
  trackL.position.set(-2.1,0.65,0);
  group.add(trackL);
  const trackR=trackL.clone();
  trackR.position.x=2.1;
  group.add(trackR);

  group.position.set(x,mountainHeight(x,z),z);
  scene.add(group);
  setShadowsRecursiveSafe(group);

  const v={
    type:'tank',
    mesh:group,
    turret:turretPivot,
    team,
    hp:500,
    speed:8.5,
    turnSpeed:1.35,
    occupiedBy:null,
    aiCooldown:1+Math.random()*2
  };
  vehicles.push(v);
  return v;
}

function makeHeliVehicle(x,z,y,team='neutral'){
  const group=new THREE.Group();
  const bodyMat=new THREE.MeshLambertMaterial({color:team==='blue'?0x3e5a51:team==='red'?0x674039:0x3d4c42});
  const darkMat=new THREE.MeshLambertMaterial({color:0x1f2421});

  const body=new THREE.Mesh(new THREE.BoxGeometry(4.8,1.7,2.2),bodyMat);
  group.add(body);

  const nose=new THREE.Mesh(new THREE.SphereGeometry(1.1,10,7),bodyMat);
  nose.scale.z=1.3;
  nose.position.z=-2.1;
  group.add(nose);

  const tail=new THREE.Mesh(new THREE.BoxGeometry(0.7,0.7,5.0),bodyMat);
  tail.position.z=3.5;
  group.add(tail);

  const rotor=new THREE.Group();
  rotor.position.y=1.5;
  group.add(rotor);

  const blade1=new THREE.Mesh(new THREE.BoxGeometry(12,0.08,0.22),darkMat);
  rotor.add(blade1);
  const blade2=blade1.clone();
  blade2.rotation.y=Math.PI/2;
  rotor.add(blade2);

  group.position.set(x,mountainHeight(x,z)+y,z);
  scene.add(group);

  const v={
    type:'heli',
    mesh:group,
    rotor,
    team,
    hp:350,
    speed:14,
    turnSpeed:1.6,
    occupiedBy:null,
    altitude:y,
    aiCooldown:1+Math.random()*2
  };
  vehicles.push(v);
  return v;
}

function nearestVehicle(maxDist=6){
  let best=null,bd=maxDist;
  for(const v of vehicles){
    if(v.occupiedBy)continue;
    const d=v.mesh.position.distanceTo(camera.position);
    if(d<bd){bd=d;best=v;}
  }
  return best;
}

function toggleVehicle(){
  if(!running)return;

  if(activeVehicle){
    activeVehicle.occupiedBy=null;
    const p=activeVehicle.mesh.position.clone();
    camera.position.set(p.x+3,p.y+1.7,p.z+3);
    activeVehicle=null;
    return;
  }

  const v=nearestVehicle();
  if(v){
    activeVehicle=v;
    v.occupiedBy='player';
  }
}

function updatePlayerVehicle(dt){
  if(!activeVehicle)return false;

  const v=activeVehicle;
  let throttle=0,turn=0;

  if(keys['w']||keys['arrowup']||joystickMove.y<-0.15)throttle+=1;
  if(keys['s']||keys['arrowdown']||joystickMove.y>0.15)throttle-=1;
  if(keys['a']||keys['arrowleft']||joystickMove.x<-0.15)turn+=1;
  if(keys['d']||keys['arrowright']||joystickMove.x>0.15)turn-=1;

  v.mesh.rotation.y += turn*v.turnSpeed*dt;

  const forward=new THREE.Vector3(
    -Math.sin(v.mesh.rotation.y),0,-Math.cos(v.mesh.rotation.y)
  );

  if(v.type==='tank'){
    const next=v.mesh.position.clone().addScaledVector(forward,throttle*v.speed*dt);
    if(!pointBlocked(next.x,next.z)){
      v.mesh.position.x=next.x;
      v.mesh.position.z=next.z;
      v.mesh.position.y=mountainHeight(next.x,next.z);
    }

    camera.position.lerp(
      new THREE.Vector3(
        v.mesh.position.x+Math.sin(v.mesh.rotation.y)*7,
        v.mesh.position.y+4.2,
        v.mesh.position.z+Math.cos(v.mesh.rotation.y)*7
      ), Math.min(1,dt*6)
    );
    camera.lookAt(v.mesh.position.x,v.mesh.position.y+1.7,v.mesh.position.z);
  }else{
    const climb=(keys[' ']?1:0)-(keys['c']?1:0);
    v.altitude=Math.max(5,Math.min(30,v.altitude+climb*10*dt));

    v.mesh.position.addScaledVector(forward,throttle*v.speed*dt);
    v.mesh.position.y=mountainHeight(v.mesh.position.x,v.mesh.position.z)+v.altitude;

    camera.position.lerp(
      new THREE.Vector3(
        v.mesh.position.x+Math.sin(v.mesh.rotation.y)*10,
        v.mesh.position.y+4,
        v.mesh.position.z+Math.cos(v.mesh.rotation.y)*10
      ), Math.min(1,dt*5)
    );
    camera.lookAt(v.mesh.position);
    v.rotor.rotation.y+=dt*18;
  }

  return true;
}

function botFindVehicle(bot){
  let best=null,bd=10;
  for(const v of vehicles){
    if(v.occupiedBy)continue;
    if(v.team!=='neutral' && v.team!==bot.team)continue;
    const d=v.mesh.position.distanceTo(bot.mesh.position);
    if(d<bd){bd=d;best=v;}
  }
  return best;
}

function updateVehicleAI(dt){
  for(const v of vehicles){
    if(v.occupiedBy==='player')continue;

    v.aiCooldown-=dt;

    if(v.occupiedBy && v.occupiedBy.team){
      const bot=v.occupiedBy;
      const target=bot.team==='red'
        ? camera.position
        : (findNearestEnemyBot(bot)?.mesh.position || camera.position);

      const dx=target.x-v.mesh.position.x;
      const dz=target.z-v.mesh.position.z;
      const desired=Math.atan2(dx,dz);
      let diff=desired-v.mesh.rotation.y;
      diff=Math.atan2(Math.sin(diff),Math.cos(diff));
      v.mesh.rotation.y+=Math.sign(diff)*Math.min(Math.abs(diff),v.turnSpeed*dt);

      const dist=Math.hypot(dx,dz);
      const forward=new THREE.Vector3(
        -Math.sin(v.mesh.rotation.y),0,-Math.cos(v.mesh.rotation.y)
      );

      if(v.type==='tank'){
        if(dist>10){
          const next=v.mesh.position.clone().addScaledVector(forward,v.speed*0.7*dt);
          if(!pointBlocked(next.x,next.z)){
            v.mesh.position.x=next.x;
            v.mesh.position.z=next.z;
            v.mesh.position.y=mountainHeight(next.x,next.z);
          }
        }

        if(v.aiCooldown<=0 && dist<35){
          if(bot.team==='red' && hasClearShotToPlayer(bot)){
            player.hp-=20+Math.random()*12;
          }
          v.aiCooldown=1.2+Math.random()*0.8;
        }
      }else{
        v.rotor.rotation.y+=dt*18;
        if(dist>14)v.mesh.position.addScaledVector(forward,v.speed*0.55*dt);
        v.mesh.position.y=mountainHeight(v.mesh.position.x,v.mesh.position.z)+v.altitude;

        if(v.aiCooldown<=0 && dist<42){
          if(bot.team==='red'){
            player.hp-=12+Math.random()*8;
          }
          v.aiCooldown=0.9+Math.random()*0.8;
        }
      }

      bot.mesh.visible=false;
    }else{
      // Nearby bots can claim vehicles.
      for(const bot of bots){
        if(bot.hp<=0)continue;
        if(bot.mesh.position.distanceTo(v.mesh.position)<4.5 && !bot.vehicle){
          v.occupiedBy=bot;
          v.team=bot.team;
          bot.vehicle=v;
          bot.mesh.visible=false;
          break;
        }
      }
    }
  }
}

function buildMountainMap(){
  const geo=new THREE.PlaneGeometry(150,110,78,58);
  const pos=geo.attributes.position;

  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i);
    const localY=pos.getY(i);
    const z=-localY;
    pos.setZ(i,mountainHeight(x,z));
  }

  pos.needsUpdate=true;
  geo.computeVertexNormals();

  const ground=new THREE.Mesh(
    geo,
    new THREE.MeshLambertMaterial({color:0x587345})
  );
  ground.rotation.x=-Math.PI/2;
  ground.receiveShadow=quality.value!=='low';
  scene.add(ground);
  bulletBlockers.push(ground);

  // Large mountains around the playable valley.
  const mountainMat=new THREE.MeshLambertMaterial({color:0x5f655d});
  const mountainPositions=[
    [-58,0,18,34], [58,4,20,36], [-35,-50,17,29],
    [35,-51,18,31], [-65,-35,15,27], [64,-32,16,29]
  ];

  for(const [x,z,r,h] of mountainPositions){
    const m=new THREE.Mesh(
      new THREE.ConeGeometry(r,h,12),
      mountainMat
    );
    m.position.set(x,mountainHeight(x,z)+h/2-1,z);
    m.castShadow=quality.value!=='low';
    m.receiveShadow=quality.value!=='low';
    scene.add(m);
    bulletBlockers.push(m);
    obstacles.push({type:'circle',x,z,r:r*0.72});
  }

  // Main village road.
  const roadMat=new THREE.MeshLambertMaterial({color:0x88775c});
  addPathMountain(0,0,8,92,roadMat);
  addPathMountain(-22,4,42,5,roadMat);
  addPathMountain(25,-15,48,5,roadMat);

  addVillage();
  addTanks();
  addHelicopters();
  addMountainTrees();
}

function addPathMountain(x,z,w,d,mat){
  const g=new THREE.PlaneGeometry(w,d);
  const m=new THREE.Mesh(g,mat);
  m.rotation.x=-Math.PI/2;
  m.position.set(x,mountainHeight(x,z)+0.055,z);
  scene.add(m);
}

function addVillage(){
  const wallMat=new THREE.MeshLambertMaterial({color:0xb2a58e});
  const roofMat=new THREE.MeshLambertMaterial({color:0x6f4739});
  const doorMat=new THREE.MeshLambertMaterial({color:0x4b3425});

  const houses=[
    [-24,-12,8,6,8],[-10,-20,7,5,7],[15,-18,9,6,8],
    [28,-6,8,5,7],[-28,14,8,6,8],[-8,18,9,5,7],[19,17,8,6,8]
  ];

  houses.forEach(([x,z,w,h,d])=>{
    const body=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),wallMat);
    body.position.set(x,mountainHeight(x,z)+h/2,z);
    body.castShadow=quality.value!=='low';
    body.receiveShadow=quality.value!=='low';
    scene.add(body);
    bulletBlockers.push(body);
    obstacles.push({type:'box',mesh:body,x,z,w,d});

    const roof=new THREE.Mesh(new THREE.ConeGeometry(Math.max(w,d)*0.72,2.5,4),roofMat);
    roof.rotation.y=Math.PI/4;
    roof.position.set(x,mountainHeight(x,z)+h+1.1,z);
    roof.castShadow=quality.value!=='low';
    scene.add(roof);
    bulletBlockers.push(roof);

    const door=new THREE.Mesh(new THREE.BoxGeometry(1.3,2.2,0.14),doorMat);
    door.position.set(x,mountainHeight(x,z)+1.1,z-d/2-0.08);
    scene.add(door);
  });
}

function addTanks(){
  makeTankVehicle(-36,-2,'neutral');
  makeTankVehicle(36,7,'neutral');
  makeTankVehicle(-2,-31,'neutral');
  makeTankVehicle(7,31,'neutral');
}

function addHelicopters(){
  makeHeliVehicle(-40,24,12,'neutral');
  makeHeliVehicle(42,-22,15,'neutral');
}

function addMountainTrees(){
  const trunkMat=new THREE.MeshLambertMaterial({color:0x5e412b});
  const leafMat=new THREE.MeshLambertMaterial({color:0x315f35});

  for(let i=0;i<55;i++){
    const x=-63+Math.random()*126;
    const z=-45+Math.random()*90;
    if(Math.abs(x)<33 && Math.abs(z)<29 && Math.random()<0.55)continue;

    const s=0.9+Math.random()*0.7;
    const group=new THREE.Group();

    const trunk=new THREE.Mesh(
      new THREE.CylinderGeometry(0.22*s,0.30*s,2.7*s,7),
      trunkMat
    );
    trunk.position.y=1.35*s;
    group.add(trunk);

    const crown=new THREE.Mesh(
      new THREE.ConeGeometry(1.4*s,3.2*s,8),
      leafMat
    );
    crown.position.y=3.4*s;
    group.add(crown);

    group.position.set(x,mountainHeight(x,z),z);
    scene.add(group);
    bulletBlockers.push(trunk);
    obstacles.push({type:'circle',x,z,r:0.55*s});
  }
}

function setShadowsRecursiveSafe(obj){
  obj.traverse(o=>{
    if(o.isMesh){
      o.castShadow=quality.value!=='low';
      o.receiveShadow=quality.value!=='low';
    }
  });
}


function addPath(x,z,w,d,mat){
  const g=new THREE.PlaneGeometry(w,d);
  const m=new THREE.Mesh(g,mat);
  m.rotation.x=-Math.PI/2;
  m.position.set(x,terrainHeight(x,z)+0.035,z);
  scene.add(m);
}

function addBoxObstacle(x,z,w,h,d,mat){
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);
  mesh.position.set(x,terrainHeight(x,z)+h/2,z);
  mesh.castShadow=quality.value!=='low';
  mesh.receiveShadow=quality.value!=='low';
  scene.add(mesh);
  obstacles.push({type:'box',mesh,x,z,w,d});
  bulletBlockers.push(mesh);
}

function addTrees(){
  const trunkMat=new THREE.MeshLambertMaterial({color:0x62452d});
  const leafMat=new THREE.MeshLambertMaterial({color:0x2f6332});
  const darkLeafMat=new THREE.MeshLambertMaterial({color:0x28552c});

  const positions=[
    [-40,-24],[-38,-12],[-39,3],[-36,17],[-31,26],
    [40,-24],[38,-13],[39,2],[36,17],[31,26],
    [-27,-27],[-15,-28],[-2,-27],[13,-28],[26,-26],
    [-26,27],[-14,29],[0,28],[14,29],[27,26],
    [-24,-17],[-19,-12],[-16,16],[-23,20],
    [24,17],[19,12],[16,-16],[23,-20],
    [-12,-18],[-8,15],[9,-15],[12,18],
    [-30,10],[30,-10],[-7,-7],[7,8]
  ];

  positions.forEach((p,i)=>{
    const scale=0.82+(i%6)*0.07;
    addTree(p[0],p[1],scale,trunkMat,i%3?leafMat:darkLeafMat);
  });
}
function addTree(x,z,scale,trunkMat,leafMat){
  const group=new THREE.Group();

  const trunk=new THREE.Mesh(
    new THREE.CylinderGeometry(0.22*scale,0.30*scale,2.5*scale,7),
    trunkMat
  );
  trunk.position.y=1.25*scale;
  trunk.castShadow=quality.value!=='low';
  group.add(trunk);

  const crown1=new THREE.Mesh(
    new THREE.ConeGeometry(1.35*scale,2.7*scale,8),
    leafMat
  );
  crown1.position.y=3.0*scale;
  crown1.castShadow=quality.value!=='low';
  group.add(crown1);

  const crown2=new THREE.Mesh(
    new THREE.ConeGeometry(1.05*scale,2.1*scale,8),
    leafMat
  );
  crown2.position.y=4.1*scale;
  crown2.castShadow=quality.value!=='low';
  group.add(crown2);

  group.position.set(x,(currentMap==='mountain'?mountainHeight(x,z):terrainHeight(x,z)),z);
  group.traverse(o=>{
    if(o.isMesh){
      o.castShadow=quality.value!=='low';
      o.receiveShadow=quality.value!=='low';
    }
  });
  scene.add(group);

  // Tronco bloquea disparos.
  bulletBlockers.push(trunk);

  trees.push(group);
  obstacles.push({type:'circle',x,z,r:0.58*scale});
}

function addTinyRocks(){
  if(quality.value==='low')return;
  const mat=new THREE.MeshLambertMaterial({color:0x74756e});
  for(let i=0;i<28;i++){
    const x=-39+Math.random()*78;
    const z=-24+Math.random()*48;
    const s=0.12+Math.random()*0.20;
    const r=new THREE.Mesh(new THREE.DodecahedronGeometry(s,0),mat);
    r.scale.set(1.2,0.6,1);
    r.position.set(x,terrainHeight(x,z)+s*0.3,z);
    r.rotation.set(Math.random(),Math.random(),Math.random());
    r.castShadow=quality.value!=='low';
    scene.add(r);
  }
}


function addRocks(){
  const rockMat=new THREE.MeshLambertMaterial({color:0x6a6a62});
  const rockPositions=[
    [-20,-2,1.5],[-13,20,1.1],[13,-20,1.2],[20,3,1.6],
    [-30,-18,1.0],[30,18,1.0],[-6,22,0.9],[7,-23,0.9]
  ];

  for(const [x,z,s] of rockPositions){
    const rock=new THREE.Mesh(
      new THREE.DodecahedronGeometry(s,0),
      rockMat
    );
    rock.scale.set(1.25,0.75,1.0);
    rock.position.set(x,terrainHeight(x,z)+s*0.45,z);
    rock.rotation.set(Math.random(),Math.random(),Math.random());
    scene.add(rock);
    bulletBlockers.push(rock);
    obstacles.push({type:'circle',x,z,r:s*0.8});
  }
}


function buildWeapon(){
  weapon=new THREE.Group();

  const steel=new THREE.MeshLambertMaterial({color:0x24282b});
  const steelDark=new THREE.MeshLambertMaterial({color:0x151719});
  const steelEdge=new THREE.MeshLambertMaterial({color:0x474d52});
  const wood=new THREE.MeshLambertMaterial({color:0x7a4a2a});
  const woodDark=new THREE.MeshLambertMaterial({color:0x4b2d1b});
  const skin=new THREE.MeshLambertMaterial({color:0xc8956c});
  const sleeve=new THREE.MeshLambertMaterial({color:0x2e4439});
  const brass=new THREE.MeshLambertMaterial({color:0xb28b34});

  // AK receiver
  const receiver=new THREE.Mesh(new THREE.BoxGeometry(0.22,0.19,0.60),steel);
  receiver.position.set(0,0,0.02); weapon.add(receiver);

  const lower=new THREE.Mesh(new THREE.BoxGeometry(0.20,0.07,0.43),steelDark);
  lower.position.set(0,-0.12,0.06); weapon.add(lower);

  const dust=new THREE.Mesh(new THREE.BoxGeometry(0.205,0.075,0.50),steelDark);
  dust.position.set(0,0.13,0.03); weapon.add(dust);

  for(const z of [0.20,0.05,-0.14]){
    for(const x of [-0.116,0.116]){
      const r=new THREE.Mesh(new THREE.SphereGeometry(0.017,8,5),steelEdge);
      r.position.set(x,0.015,z);
      weapon.add(r);
    }
  }

  const grip=new THREE.Mesh(new THREE.BoxGeometry(0.115,0.34,0.17),woodDark);
  grip.position.set(0,-0.25,0.18); grip.rotation.x=-0.20; weapon.add(grip);

  const stock1=new THREE.Mesh(new THREE.BoxGeometry(0.20,0.22,0.36),wood);
  stock1.position.set(0,-0.015,0.49); weapon.add(stock1);

  const stock2=new THREE.Mesh(new THREE.BoxGeometry(0.22,0.25,0.30),wood);
  stock2.position.set(0,-0.02,0.78); weapon.add(stock2);

  const buttPlate=new THREE.Mesh(new THREE.BoxGeometry(0.225,0.27,0.055),steelDark);
  buttPlate.position.set(0,-0.02,0.96); weapon.add(buttPlate);

  const lowerHandguard=new THREE.Mesh(new THREE.BoxGeometry(0.21,0.19,0.46),wood);
  lowerHandguard.position.set(0,-0.015,-0.47); weapon.add(lowerHandguard);

  const upperHandguard=new THREE.Mesh(new THREE.BoxGeometry(0.18,0.10,0.41),woodDark);
  upperHandguard.position.set(0,0.12,-0.47); weapon.add(upperHandguard);

  const gasTube=new THREE.Mesh(new THREE.CylinderGeometry(0.029,0.029,0.48,10),steelDark);
  gasTube.rotation.x=Math.PI/2; gasTube.position.set(0,0.165,-0.50); weapon.add(gasTube);

  const barrel=new THREE.Mesh(new THREE.CylinderGeometry(0.021,0.024,0.82,12),steelDark);
  barrel.rotation.x=Math.PI/2; barrel.position.set(0,0,-1.04); weapon.add(barrel);

  const gasBlock=new THREE.Mesh(new THREE.BoxGeometry(0.095,0.13,0.10),steel);
  gasBlock.position.set(0,0.11,-0.80); weapon.add(gasBlock);

  const sightBase=new THREE.Mesh(new THREE.BoxGeometry(0.10,0.10,0.09),steelDark);
  sightBase.position.set(0,0.11,-0.98); weapon.add(sightBase);

  const sightLeft=new THREE.Mesh(new THREE.BoxGeometry(0.018,0.16,0.025),steelDark);
  sightLeft.position.set(-0.038,0.21,-0.98); weapon.add(sightLeft);
  const sightRight=sightLeft.clone(); sightRight.position.x=0.038; weapon.add(sightRight);

  const frontPost=new THREE.Mesh(new THREE.BoxGeometry(0.014,0.13,0.022),steelEdge);
  frontPost.position.set(0,0.21,-0.98); weapon.add(frontPost);

  const muzzle=new THREE.Mesh(new THREE.CylinderGeometry(0.039,0.039,0.15,12),steelEdge);
  muzzle.rotation.x=Math.PI/2; muzzle.position.set(0,0,-1.50); weapon.add(muzzle);

  const rearSightBase=new THREE.Mesh(new THREE.BoxGeometry(0.10,0.045,0.16),steelDark);
  rearSightBase.position.set(0,0.18,-0.14); weapon.add(rearSightBase);

  const rearSightLeaf=new THREE.Mesh(new THREE.BoxGeometry(0.07,0.025,0.19),steelEdge);
  rearSightLeaf.position.set(0,0.215,-0.18); weapon.add(rearSightLeaf);

  magMesh=new THREE.Group();
  const m1=new THREE.Mesh(new THREE.BoxGeometry(0.14,0.21,0.20),steelDark);
  const m2=new THREE.Mesh(new THREE.BoxGeometry(0.14,0.20,0.19),steelDark);
  const m3=new THREE.Mesh(new THREE.BoxGeometry(0.135,0.18,0.18),steelDark);
  m1.position.set(0,0,0);
  m2.position.set(0,-0.17,0.04); m2.rotation.x=0.18;
  m3.position.set(0,-0.33,0.10); m3.rotation.x=0.34;
  magMesh.add(m1,m2,m3);

  magMesh.position.set(0,-0.23,-0.045);
  magMesh.rotation.x=0.18;
  weapon.add(magMesh);

  const chargingHandle=new THREE.Mesh(new THREE.BoxGeometry(0.105,0.035,0.08),steelDark);
  chargingHandle.position.set(0.145,0.06,0.02); weapon.add(chargingHandle);
  weapon.userData.chargingHandle=chargingHandle;

  const safety=new THREE.Mesh(new THREE.BoxGeometry(0.012,0.035,0.30),steelEdge);
  safety.position.set(0.116,0.04,0.06); weapon.add(safety);

  const port=new THREE.Mesh(new THREE.BoxGeometry(0.014,0.075,0.15),brass);
  port.position.set(0.116,0.02,-0.02); weapon.add(port);

  muzzleFlash=new THREE.Mesh(
    new THREE.SphereGeometry(0.066,7,5),
    new THREE.MeshBasicMaterial({color:0xffd75f})
  );
  muzzleFlash.position.set(0,0,-1.60);
  muzzleFlash.visible=false;
  weapon.add(muzzleFlash);

  // Hands and sleeves
  rightForearm=new THREE.Mesh(new THREE.CylinderGeometry(0.085,0.11,0.58,10),sleeve);
  rightForearm.rotation.z=Math.PI/2.55;
  rightForearm.rotation.x=-0.15;
  rightForearm.position.set(0.29,-0.40,0.37);
  weapon.add(rightForearm);

  rightHand=new THREE.Mesh(new THREE.BoxGeometry(0.16,0.17,0.22),skin);
  rightHand.position.set(0.07,-0.29,0.16);
  rightHand.rotation.set(-0.18,0.08,-0.05);
  weapon.add(rightHand);

  leftForearm=new THREE.Mesh(new THREE.CylinderGeometry(0.085,0.11,0.60,10),sleeve);
  leftForearm.rotation.z=-Math.PI/2.5;
  leftForearm.rotation.x=0.10;
  leftForearm.position.set(-0.26,-0.31,-0.33);
  weapon.add(leftForearm);

  leftHand=new THREE.Mesh(new THREE.BoxGeometry(0.17,0.15,0.22),skin);
  leftHand.position.set(-0.06,-0.20,-0.48);
  leftHand.rotation.set(0.02,-0.05,0.06);
  weapon.add(leftHand);

  weapon.userData.hipPos=new THREE.Vector3(0.39,-0.30,-0.80);
  weapon.userData.aimPos=new THREE.Vector3(0,-0.235,-0.58);
  weapon.userData.hipRot=new THREE.Euler(-0.055,-0.05,0);
  weapon.userData.aimRot=new THREE.Euler(-0.010,0,0);

  weapon.position.copy(weapon.userData.hipPos);
  weapon.rotation.copy(weapon.userData.hipRot);

  camera.add(weapon);
}
function buildLauncher(){
  launcher=new THREE.Group();

  const tubeMat=new THREE.MeshLambertMaterial({color:0x485443});
  const darkMat=new THREE.MeshLambertMaterial({color:0x202521});

  const tube=new THREE.Mesh(
    new THREE.CylinderGeometry(0.10,0.12,1.45,12),
    tubeMat
  );
  tube.rotation.x=Math.PI/2;
  launcher.add(tube);

  const rear=new THREE.Mesh(
    new THREE.CylinderGeometry(0.17,0.13,0.25,12),
    darkMat
  );
  rear.rotation.x=Math.PI/2;
  rear.position.z=0.82;
  launcher.add(rear);

  const front=new THREE.Mesh(
    new THREE.CylinderGeometry(0.15,0.11,0.20,12),
    darkMat
  );
  front.rotation.x=Math.PI/2;
  front.position.z=-0.82;
  launcher.add(front);

  const grip=new THREE.Mesh(
    new THREE.BoxGeometry(0.12,0.30,0.16),
    darkMat
  );
  grip.position.set(0,-0.22,0.08);
  grip.rotation.x=-0.16;
  launcher.add(grip);

  launcherFlash=new THREE.Mesh(
    new THREE.ConeGeometry(0.12,0.28,8),
    new THREE.MeshBasicMaterial({color:0xffb84d})
  );
  launcherFlash.rotation.x=-Math.PI/2;
  launcherFlash.position.z=0.98;
  launcherFlash.visible=false;
  launcher.add(launcherFlash);

  launcher.position.set(0.34,-0.25,-0.70);
  launcher.rotation.set(-0.04,-0.03,0);
  launcher.visible=false;
  camera.add(launcher);
}


function makeBot(team,x,z){
  const group=new THREE.Group();

  const uniformMat=new THREE.MeshLambertMaterial({
    color:team==='blue'?0x355f84:0x7b3d36
  });
  const vestMat=new THREE.MeshLambertMaterial({color:0x303733});
  const skinMat=new THREE.MeshLambertMaterial({color:0xc7936c});
  const darkMat=new THREE.MeshLambertMaterial({color:0x202426});
  const bootMat=new THREE.MeshLambertMaterial({color:0x151719});

  const torso=new THREE.Mesh(new THREE.BoxGeometry(0.70,1.00,0.42),uniformMat);
  torso.position.y=1.16; group.add(torso);

  const vest=new THREE.Mesh(new THREE.BoxGeometry(0.77,0.62,0.50),vestMat);
  vest.position.y=1.20; group.add(vest);

  const head=new THREE.Mesh(new THREE.BoxGeometry(0.48,0.50,0.46),skinMat);
  head.position.y=1.94; group.add(head);

  const helmet=new THREE.Mesh(
    new THREE.SphereGeometry(0.30,10,6,0,Math.PI*2,0,Math.PI/2),
    darkMat
  );
  helmet.position.y=2.18; group.add(helmet);

  const legL=new THREE.Mesh(new THREE.BoxGeometry(0.24,0.76,0.25),uniformMat);
  legL.position.set(-0.18,0.43,0); group.add(legL);

  const legR=legL.clone(); legR.position.x=0.18; group.add(legR);

  const bootL=new THREE.Mesh(new THREE.BoxGeometry(0.27,0.20,0.38),bootMat);
  bootL.position.set(-0.18,0.08,-0.06); group.add(bootL);

  const bootR=bootL.clone(); bootR.position.x=0.18; group.add(bootR);

  const armL=new THREE.Mesh(new THREE.BoxGeometry(0.20,0.72,0.20),uniformMat);
  armL.position.set(-0.47,1.22,-0.03);
  armL.rotation.z=-0.20; group.add(armL);

  const armR=armL.clone();
  armR.position.x=0.47;
  armR.rotation.z=0.20;
  group.add(armR);

  const gun=new THREE.Group();
  const gunBody=new THREE.Mesh(new THREE.BoxGeometry(0.12,0.12,0.76),darkMat);
  gun.add(gunBody);

  const gunStock=new THREE.Mesh(new THREE.BoxGeometry(0.13,0.14,0.25),darkMat);
  gunStock.position.z=0.48; gun.add(gunStock);

  const gunBarrel=new THREE.Mesh(new THREE.CylinderGeometry(0.018,0.018,0.30,8),darkMat);
  gunBarrel.rotation.x=Math.PI/2;
  gunBarrel.position.z=-0.50;
  gun.add(gunBarrel);

  gun.position.set(0.28,1.34,-0.45);
  group.add(gun);

  group.position.set(x,(currentMap==='mountain'?mountainHeight(x,z):terrainHeight(x,z)),z);
  scene.add(group);

  return {
    mesh:group,
    body:vest,
    legL,legR,armL,armR,
    team,
    hp:100,
    speed:3.6+Math.random()*1.25,
    cd:Math.random()*0.6,
    strafe:Math.random()<0.5?-1:1,
    dodgeTimer:0.55+Math.random()*1.0,
    preferredRange:7+Math.random()*5,
    anim:Math.random()*Math.PI*2
  };
}
function spawnBots(n){
  for(let i=0;i<n;i++){
    if(currentMap==='mountain'){
      bots.push(makeBot('blue',-52+Math.random()*12,-32+Math.random()*64));
      bots.push(makeBot('red',40+Math.random()*12,-32+Math.random()*64));
    }else{
      bots.push(makeBot('blue',-29+Math.random()*8,-17+Math.random()*34));
      bots.push(makeBot('red',21+Math.random()*8,-17+Math.random()*34));
    }
  }
}

function animate(){
  if(!running)return;
  animId=requestAnimationFrame(animate);

  const dt=Math.min(clock.getDelta(),0.033);

  updatePlayer(dt);
  updateBots(dt);
  updateVehicleAI(dt);
  updateCasings(dt);
  updateRockets(dt);
  updateWeapon(dt);

  blueScoreEl.textContent=blueScore;
  redScoreEl.textContent=redScore;
  statusEl.textContent=
    currentWeapon==='rocket'
      ? `Vida ${Math.max(0,Math.round(player.hp))} · LANZACOHETES · ∞`
      : (player.reload>0
          ? `Vida ${Math.max(0,Math.round(player.hp))} · AK-47 · RECARGANDO...`
          : `Vida ${Math.max(0,Math.round(player.hp))} · AK-47 · Munición ${player.ammo}`);

  renderer.render(scene,camera);
}

function startReload(){
  if(!running)return;
  if(player.reload>0)return;
  if(player.ammo>=30)return;

  player.reload=2.25;
  reloadAnim=0;
  reloadPhase=1;
  isAiming=false;
  const ab=document.getElementById('aimBtn');
  if(ab)ab.textContent='APUNTAR';
}

function jumpPlayer(){
  if(!running)return;
  if(player.onGround && !player.crouched && player.reload<=0){
    player.vy=6.4;
    player.onGround=false;
  }
}

function toggleCrouch(){
  if(!running)return;
  player.crouched=!player.crouched;
  const btn=document.getElementById('crouchBtn');
  if(btn)btn.textContent=player.crouched?'LEVANTAR':'AGACHAR';
}

function updatePlayer(dt){
  player.shootCd-=dt;

  if(updatePlayerVehicle(dt))return;

  if(player.reload>0){
    player.reload-=dt;
    reloadAnim+=dt;

    if(player.reload<=0){
      player.reload=0;
      player.ammo=30;
      reloadAnim=0;
      reloadPhase=0;
    }
  }

  camera.rotation.order='YXZ';
  camera.rotation.y=yaw;
  camera.rotation.x=pitch;

  const forward=new THREE.Vector3(-Math.sin(yaw),0,-Math.cos(yaw));
  const right=new THREE.Vector3(Math.cos(yaw),0,-Math.sin(yaw));
  const move=new THREE.Vector3();

  if(keys['w']||keys['arrowup'])move.add(forward);
  if(keys['s']||keys['arrowdown'])move.sub(forward);
  if(keys['d']||keys['arrowright'])move.add(right);
  if(keys['a']||keys['arrowleft'])move.sub(right);

  if(Math.abs(joystickMove.y)>0.03){
    move.addScaledVector(forward,-joystickMove.y);
  }
  if(Math.abs(joystickMove.x)>0.03){
    move.addScaledVector(right,joystickMove.x);
  }

  const moveSpeed=player.speed*(player.crouched?0.55:1);

  if(move.lengthSq()>0){
    move.normalize().multiplyScalar(moveSpeed*dt);
    const next=camera.position.clone().add(move);

    if(!pointBlocked(next.x,next.z)){
      camera.position.x=next.x;
      camera.position.z=next.z;
    }
  }

  const maxX=currentMap==='mountain'?70:42;
  const maxZ=currentMap==='mountain'?50:27;
  camera.position.x=Math.max(-maxX,Math.min(maxX,camera.position.x));
  camera.position.z=Math.max(-maxZ,Math.min(maxZ,camera.position.z));

  const groundY=currentMap==='mountain' ? mountainHeight(camera.position.x,camera.position.z) : terrainHeight(camera.position.x,camera.position.z);
  const targetHeight=player.crouched?player.crouchHeight:player.standingHeight;

  // Gravity and jumping.
  if(!player.onGround){
    player.vy-=15.5*dt;
    camera.position.y+=player.vy*dt;

    if(camera.position.y<=groundY+targetHeight){
      camera.position.y=groundY+targetHeight;
      player.vy=0;
      player.onGround=true;
    }
  }else{
    // Smoothly transition standing/crouching height.
    const wanted=groundY+targetHeight;
    camera.position.y += (wanted-camera.position.y)*Math.min(1,dt*13);
  }

  if(player.hp<=0){
    redScore++;
    player.hp=100;
    player.ammo=30;
    player.vy=0;
    player.onGround=true;
    player.crouched=false;
    camera.position.set(currentMap==='mountain'?-48:-28,(currentMap==='mountain'?mountainHeight(-48,0):terrainHeight(-28,0))+player.standingHeight,0);
  }
}

function updateWeapon(dt){
  if(weapon)weapon.visible=currentWeapon==='ak';
  if(launcher)launcher.visible=currentWeapon==='rocket';
  // Spring-like recoil recovery.
  recoil=Math.max(0,recoil-dt*(isAiming?7.2:6.0));

  const targetAim=(isAiming && player.reload<=0)?1:0;
  const aimSpeed=10;
  aimBlend += (targetAim-aimBlend)*Math.min(1,dt*aimSpeed);

  if(weapon){
    const hip=weapon.userData.hipPos;
    const aim=weapon.userData.aimPos;

    weapon.position.set(
      THREE.MathUtils.lerp(hip.x,aim.x,aimBlend),
      THREE.MathUtils.lerp(hip.y,aim.y,aimBlend),
      THREE.MathUtils.lerp(hip.z,aim.z,aimBlend)
    );

    const hr=weapon.userData.hipRot;
    const ar=weapon.userData.aimRot;

    weapon.rotation.set(
      THREE.MathUtils.lerp(hr.x,ar.x,aimBlend),
      THREE.MathUtils.lerp(hr.y,ar.y,aimBlend),
      THREE.MathUtils.lerp(hr.z,ar.z,aimBlend)
    );

    // More physical-looking kick: rearward + upward + tiny sideways kick.
    weapon.position.z += recoil*0.10;
    weapon.position.y += recoil*0.018;
    weapon.rotation.x += recoil*0.075;
    weapon.rotation.y += Math.sin(performance.now()*0.035)*recoil*0.007;
    weapon.rotation.z += Math.sin(performance.now()*0.021)*recoil*0.004;

    if(isAiming && player.reload<=0){
      const breathe=Math.sin(performance.now()*0.0024)*0.0016;
      weapon.position.y+=breathe;
    }else if(player.reload<=0){
      const moving=keys['w']||keys['a']||keys['s']||keys['d']||
                   keys['arrowup']||keys['arrowdown']||keys['arrowleft']||keys['arrowright']||
                   Math.abs(joystickMove.x)>0.05||Math.abs(joystickMove.y)>0.05;

      if(moving){
        weaponBobTime+=dt*8.0;
        weapon.position.x+=Math.sin(weaponBobTime)*0.008;
        weapon.position.y+=Math.abs(Math.cos(weaponBobTime))*0.007;
      }
    }

    // Default hand positions.
    if(leftHand){
      leftHand.position.set(-0.06,-0.20,-0.48);
      leftHand.rotation.set(0.02,-0.05,0.06);
    }
    if(leftForearm){
      leftForearm.position.set(-0.25,-0.31,-0.32);
      leftForearm.rotation.z=-Math.PI/2.5;
      leftForearm.rotation.x=0.10;
    }

    const ch=weapon.userData.chargingHandle;
    if(ch)ch.position.z=0.02;

    if(player.reload>0){
      const t=reloadAnim;

      // Smooth rifle tilt during reload.
      reloadTilt += (1-reloadTilt)*Math.min(1,dt*12);
      weapon.rotation.z += 0.52*reloadTilt;
      weapon.rotation.x += 0.18*reloadTilt;
      weapon.position.x += 0.11*reloadTilt;
      weapon.position.y -= 0.065*reloadTilt;

      // Hand reaches magazine.
      if(leftHand && leftForearm && t<0.55){
        const p=Math.min(1,t/0.55);
        const smooth=p*p*(3-2*p);

        leftHand.position.x=THREE.MathUtils.lerp(-0.06,0.00,smooth);
        leftHand.position.y=THREE.MathUtils.lerp(-0.20,-0.43,smooth);
        leftHand.position.z=THREE.MathUtils.lerp(-0.48,-0.04,smooth);

        leftForearm.position.x=THREE.MathUtils.lerp(-0.25,-0.10,smooth);
        leftForearm.position.y=THREE.MathUtils.lerp(-0.31,-0.36,smooth);
        leftForearm.position.z=THREE.MathUtils.lerp(-0.32,-0.10,smooth);
      }

      // Magazine out / in with eased timing.
      if(magMesh){
        if(t>=0.42 && t<0.88){
          let p=(t-0.42)/0.46;
          p=p*p*(3-2*p);

          magMesh.position.y=-0.24-0.38*p;
          magMesh.position.x=0.05*p;
          magMesh.rotation.x=0.18+0.45*p;

          if(leftHand){
            leftHand.position.set(
              0.02+0.05*p,
              -0.40-0.30*p,
              -0.02+0.08*p
            );
          }
        }else if(t>=0.88 && t<1.12){
          magMesh.position.set(0.05,-0.62,0.03);
          magMesh.rotation.x=0.63;
          if(leftHand)leftHand.position.set(0.07,-0.70,0.08);
        }else if(t>=1.12 && t<1.62){
          let p=(t-1.12)/0.50;
          p=p*p*(3-2*p);

          magMesh.position.x=0.05-0.05*p;
          magMesh.position.y=-0.62+0.38*p;
          magMesh.position.z=0.03-0.08*p;
          magMesh.rotation.x=0.63-0.45*p;

          if(leftHand){
            leftHand.position.set(
              0.07-0.08*p,
              -0.70+0.45*p,
              0.08-0.10*p
            );
          }
        }else if(t>=1.62){
          magMesh.position.set(0,-0.24,-0.05);
          magMesh.rotation.x=0.18;
        }
      }

      // Hand reaches charging handle.
      if(leftHand && leftForearm && t>=1.62 && t<2.10){
        let p=(t-1.62)/0.48;
        p=p*p*(3-2*p);

        leftHand.position.x=THREE.MathUtils.lerp(-0.01,0.16,p);
        leftHand.position.y=THREE.MathUtils.lerp(-0.25,0.06,p);
        leftHand.position.z=THREE.MathUtils.lerp(-0.02,0.02,p);

        leftForearm.position.x=THREE.MathUtils.lerp(-0.18,0.02,p);
        leftForearm.position.y=THREE.MathUtils.lerp(-0.31,-0.10,p);
        leftForearm.position.z=THREE.MathUtils.lerp(-0.20,0.03,p);
      }

      // Charging handle pull and snap forward.
      if(ch){
        if(t>=1.78 && t<1.95){
          let p=(t-1.78)/0.17;
          p=p*p*(3-2*p);
          ch.position.z=0.02+0.22*p;
        }else if(t>=1.95 && t<2.08){
          let p=(t-1.95)/0.13;
          ch.position.z=0.24-0.22*p;
        }
      }
    }else{
      reloadTilt+=(0-reloadTilt)*Math.min(1,dt*14);

      if(magMesh){
        magMesh.position.set(0,-0.24,-0.05);
        magMesh.rotation.x=0.18;
      }
    }
  }

  if(launcher && currentWeapon==='rocket'){
    const targetPos=isAiming ? new THREE.Vector3(0,-0.20,-0.56) : new THREE.Vector3(0.34,-0.25,-0.70);
    launcher.position.lerp(targetPos,Math.min(1,dt*10));
    launcher.rotation.x=-0.04+recoil*0.045;
    launcher.position.z+=recoil*0.07;
    if(launcherFlash)launcherFlash.visible=recoil>0.75;
  }

  if(camera){
    const desiredFov=(isAiming && player.reload<=0)?58:72;
    camera.fov += (desiredFov-camera.fov)*Math.min(1,dt*10);
    camera.updateProjectionMatrix();
  }

  if(muzzleFlash){
    muzzleFlash.visible=recoil>0.80 && player.reload<=0;
  }
}
function updateBots(dt){
  if(owner==='bot'){
    const pd=camera.position.distanceTo(pos);
    if(pd<radius){
      player.hp-=Math.max(20,90*(1-pd/radius));
    }
  }

  for(const b of bots){
    if(b.vehicle){
      continue;
    }

    const nearbyVehicle=botFindVehicle(b);
    if(nearbyVehicle && Math.random()<0.006){
      const dxv=nearbyVehicle.mesh.position.x-b.mesh.position.x;
      const dzv=nearbyVehicle.mesh.position.z-b.mesh.position.z;
      const dv=Math.hypot(dxv,dzv)||1;
      const nxv=b.mesh.position.x+(dxv/dv)*b.speed*dt;
      const nzv=b.mesh.position.z+(dzv/dv)*b.speed*dt;
      if(!pointBlocked(nxv,nzv)){
        b.mesh.position.x=nxv;
        b.mesh.position.z=nzv;
        b.mesh.position.y=currentMap==='mountain'?mountainHeight(nxv,nzv):terrainHeight(nxv,nzv);
      }
      if(dv<4.5){
        nearbyVehicle.occupiedBy=b;
        nearbyVehicle.team=b.team;
        b.vehicle=nearbyVehicle;
        b.mesh.visible=false;
      }
      continue;
    }

    b.cd-=dt;
    b.dodgeTimer-=dt;
    b.anim+=dt*b.speed*3.0;

    let tx,tz,targetBot=null;

    if(b.team==='red'){
      tx=camera.position.x;
      tz=camera.position.z;
    }else{
      targetBot=findNearestEnemyBot(b);
      if(!targetBot)continue;
      tx=targetBot.mesh.position.x;
      tz=targetBot.mesh.position.z;
    }

    const dx=tx-b.mesh.position.x;
    const dz=tz-b.mesh.position.z;
    const dist=Math.hypot(dx,dz)||1;

    b.mesh.rotation.y=Math.atan2(dx,dz);

    let moveX=0,moveZ=0;

    if(dist>b.preferredRange){
      moveX=dx/dist;
      moveZ=dz/dist;
    }else{
      moveX=(-dz/dist)*b.strafe*0.90;
      moveZ=(dx/dist)*b.strafe*0.90;
    }

    if(b.dodgeTimer<=0){
      b.strafe*=-1;
      b.dodgeTimer=0.45+Math.random()*0.95;
    }

    const nx=b.mesh.position.x+moveX*b.speed*dt;
    const nz=b.mesh.position.z+moveZ*b.speed*dt;

    const moving=Math.hypot(moveX,moveZ)>0.05;

    if(!pointBlocked(nx,nz)){
      b.mesh.position.x=nx;
      b.mesh.position.z=nz;
      b.mesh.position.y=currentMap==='mountain'?mountainHeight(nx,nz):terrainHeight(nx,nz);
    }else{
      b.strafe*=-1;
    }

    if(moving){
      const swing=Math.sin(b.anim)*0.42;
      b.legL.rotation.x=swing;
      b.legR.rotation.x=-swing;
      b.armL.rotation.x=-swing*0.40;
      b.armR.rotation.x=swing*0.40;
    }else{
      b.legL.rotation.x*=0.82;
      b.legR.rotation.x*=0.82;
      b.armL.rotation.x*=0.82;
      b.armR.rotation.x*=0.82;
    }

    const canAttack=b.cd<=0 && dist<26;

    if(canAttack){
      // RED BOTS: must have a completely clear line of sight to the player.
      if(b.team==='red'){
        if(!hasClearShotToPlayer(b)){
          // Wall/tree/rock in between: do not damage or "shoot through" cover.
          b.cd=0.12;
          continue;
        }

        const hitChance=Math.max(0.30,0.84-dist*0.018);

        if(Math.random()<0.08 && dist>8){
          botFireRocket(b);
          b.cd=1.5+Math.random()*0.8;
        }else{
          if(Math.random()<hitChance){
            const dmg=dist<9 ? 17+Math.random()*8 : 10+Math.random()*7;
            player.hp-=dmg;
          }
          b.cd=0.28+Math.random()*0.30;
        }
      }else if(targetBot){
        // BLUE BOT LOS to RED BOT
        const origin=new THREE.Vector3(
          b.mesh.position.x,
          b.mesh.position.y+1.45,
          b.mesh.position.z
        );
        const target=new THREE.Vector3(
          targetBot.mesh.position.x,
          targetBot.mesh.position.y+1.35,
          targetBot.mesh.position.z
        );
        const dir=target.clone().sub(origin);
        const targetDist=dir.length();
        dir.normalize();

        botRaycaster.set(origin,dir);
        botRaycaster.far=targetDist-0.15;

        const blockers=botRaycaster.intersectObjects(bulletBlockers,true);

        if(blockers.length===0){
          const hitChance=Math.max(0.32,0.82-dist*0.017);

          if(Math.random()<hitChance){
            const dmg=dist<9 ? 23 : 15;
            targetBot.hp-=dmg;

            if(targetBot.hp<=0){
              blueScore++;
              respawnBot(targetBot);
            }
          }
        }

        b.cd=0.28+Math.random()*0.30;
      }
    }
  }
}
function hasClearShotToPlayer(bot){
  if(!botRaycaster || !camera)return false;

  const origin=new THREE.Vector3(
    bot.mesh.position.x,
    bot.mesh.position.y+1.45,
    bot.mesh.position.z
  );

  const target=new THREE.Vector3(
    camera.position.x,
    camera.position.y-0.10,
    camera.position.z
  );

  const dir=target.clone().sub(origin);
  const dist=dir.length();

  if(dist<=0.05)return true;

  dir.normalize();
  botRaycaster.set(origin,dir);
  botRaycaster.far=dist-0.15;

  const hits=botRaycaster.intersectObjects(bulletBlockers,true);
  return hits.length===0;
}


function botFireRocket(bot){
  const origin=new THREE.Vector3(
    bot.mesh.position.x,
    bot.mesh.position.y+1.4,
    bot.mesh.position.z
  );
  const target=new THREE.Vector3(
    camera.position.x,
    camera.position.y-0.1,
    camera.position.z
  );
  const dir=target.sub(origin).normalize();

  const mesh=new THREE.Mesh(
    new THREE.CylinderGeometry(0.05,0.07,0.44,8),
    new THREE.MeshLambertMaterial({color:0x485443})
  );
  mesh.rotation.x=Math.PI/2;
  mesh.position.copy(origin);
  scene.add(mesh);

  rockets.push({
    mesh,
    velocity:dir.multiplyScalar(23),
    life:5,
    owner:'bot'
  });
}

function findNearestEnemyBot(bot){
  let best=null;
  let bestD=Infinity;

  for(const e of bots){
    if(e.team===bot.team)continue;

    const dx=e.mesh.position.x-bot.mesh.position.x;
    const dz=e.mesh.position.z-bot.mesh.position.z;
    const d=dx*dx+dz*dz;

    if(d<bestD){
      bestD=d;
      best=e;
    }
  }

  return best;
}

function shootPlayer(){
  if(activeVehicle){
    if(activeVehicle.type==='tank'){
      if(player.shootCd>0)return;
      player.shootCd=0.8;
      const dir=new THREE.Vector3(
        -Math.sin(activeVehicle.mesh.rotation.y),0,-Math.cos(activeVehicle.mesh.rotation.y)
      );
      const origin=activeVehicle.mesh.position.clone().add(new THREE.Vector3(0,2.1,0)).addScaledVector(dir,3);
      const mesh=new THREE.Mesh(
        new THREE.SphereGeometry(0.10,6,4),
        new THREE.MeshBasicMaterial({color:0xffc15a})
      );
      mesh.position.copy(origin);
      scene.add(mesh);
      rockets.push({mesh,velocity:dir.multiplyScalar(34),life:4,owner:'player'});
    }else{
      shootRocket();
    }
    return;
  }

  if(!running || player.reload>0 || player.shootCd>0)return;

  if(currentWeapon==='rocket'){
    shootRocket();
    return;
  }

  if(player.ammo<=0)return;

  player.ammo--;
  player.shootCd=0.145;
  recoil=Math.min(1.35,recoil+0.78+Math.random()*0.18);

  ejectCasing();

  const spread=isAiming?0.0025:0.016;
  raycaster.setFromCamera(
    new THREE.Vector2(
      (Math.random()-.5)*spread,
      (Math.random()-.5)*spread
    ),
    camera
  );

  const enemyBodies=bots
    .filter(b=>b.team==='red')
    .flatMap(b=>b.mesh.children.filter(o=>o.isMesh));

  const rayTargets=[...bulletBlockers,...enemyBodies];
  const hits=raycaster.intersectObjects(rayTargets,true);

  if(hits.length){
    const firstHit=hits[0];
    const obj=firstHit.object;

    let node=obj;
    let hitBot=null;

    while(node && !hitBot){
      hitBot=bots.find(b=>b.mesh===node);
      node=node.parent;
    }

    if(hitBot && hitBot.team==='red'){
      hitBot.hp-=34;
      if(hitBot.hp<=0){
        blueScore++;
        respawnBot(hitBot);
      }
    }else{
      createImpact(firstHit.point,firstHit.face?firstHit.face.normal:null);
    }
  }

  if(player.ammo<=0){
    setTimeout(()=>startReload(),120);
  }
}

function shootRocket(){
  if(player.shootCd>0)return;

  player.shootCd=0.72;
  recoil=1.15;

  const dir=new THREE.Vector3();
  camera.getWorldDirection(dir);

  const start=camera.position.clone().add(dir.clone().multiplyScalar(1.0));

  const mesh=new THREE.Mesh(
    new THREE.CylinderGeometry(0.055,0.075,0.48,8),
    new THREE.MeshLambertMaterial({color:0x46543e})
  );
  mesh.rotation.x=Math.PI/2;
  mesh.position.copy(start);
  scene.add(mesh);

  rockets.push({
    mesh,
    velocity:dir.multiplyScalar(30),
    life:5,
    owner:'player'
  });
}

function explodeRocket(pos,owner){
  const flash=new THREE.Mesh(
    new THREE.SphereGeometry(0.8,10,7),
    new THREE.MeshBasicMaterial({color:0xff8a35,transparent:true,opacity:0.85})
  );
  flash.position.copy(pos);
  scene.add(flash);

  const radius=5.5;

  for(const b of bots){
    if(owner==='player' && b.team==='blue')continue;
    const d=b.mesh.position.distanceTo(pos);
    if(d<radius){
      b.hp-=Math.max(25,120*(1-d/radius));
      if(b.hp<=0){
        if(b.team==='red')blueScore++;
        else redScore++;
        respawnBot(b);
      }
    }
  }

  setTimeout(()=>{
    scene.remove(flash);
    flash.geometry.dispose();
    flash.material.dispose();
  },150);
}

function updateRockets(dt){
  for(let i=rockets.length-1;i>=0;i--){
    const r=rockets[i];
    const prev=r.mesh.position.clone();
    const step=r.velocity.clone().multiplyScalar(dt);
    const next=prev.clone().add(step);

    const dir=step.clone();
    const dist=dir.length();
    if(dist>0){
      dir.normalize();
      botRaycaster.set(prev,dir);
      botRaycaster.far=dist+0.1;

      const enemyMeshes=bots.flatMap(b=>b.mesh.children.filter(o=>o.isMesh));
      const hits=botRaycaster.intersectObjects([...bulletBlockers,...enemyMeshes],true);

      if(hits.length){
        explodeRocket(hits[0].point,r.owner);
        scene.remove(r.mesh);
        r.mesh.geometry.dispose();
        r.mesh.material.dispose();
        rockets.splice(i,1);
        continue;
      }
    }

    r.mesh.position.copy(next);
    r.life-=dt;

    if(r.life<=0){
      explodeRocket(r.mesh.position,r.owner);
      scene.remove(r.mesh);
      r.mesh.geometry.dispose();
      r.mesh.material.dispose();
      rockets.splice(i,1);
    }
  }
}

function createImpact(point,normal){
  const geom=new THREE.SphereGeometry(0.035,5,4);
  const mat=new THREE.MeshBasicMaterial({color:0xe5d7b0});
  const mark=new THREE.Mesh(geom,mat);
  mark.position.copy(point);

  if(normal){
    mark.position.addScaledVector(normal,0.015);
  }

  scene.add(mark);

  setTimeout(()=>{
    scene.remove(mark);
    geom.dispose();
    mat.dispose();
  },220);
}

function ejectCasing(){
  if(!camera)return;

  const mat=new THREE.MeshLambertMaterial({color:0xc89b3c});
  const mesh=new THREE.Mesh(
    new THREE.CylinderGeometry(0.025,0.025,0.10,7),
    mat
  );
  mesh.rotation.z=Math.PI/2;

  const p=new THREE.Vector3(0.36,-0.18,-0.55);
  camera.localToWorld(p);
  mesh.position.copy(p);
  scene.add(mesh);

  const right=new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion);
  const up=new THREE.Vector3(0,1,0);
  const forward=new THREE.Vector3(0,0,-1).applyQuaternion(camera.quaternion);

  const velocity=right.multiplyScalar(2.1+Math.random()*0.9)
    .add(up.multiplyScalar(1.4+Math.random()*0.7))
    .add(forward.multiplyScalar(-0.3+Math.random()*0.35));

  casings.push({
    mesh,
    velocity,
    spin:new THREE.Vector3(
      (Math.random()-.5)*12,
      (Math.random()-.5)*12,
      (Math.random()-.5)*12
    ),
    life:3.2
  });

  // Limita la cantidad para no bajar los FPS.
  if(casings.length>40){
    const old=casings.shift();
    scene.remove(old.mesh);
    old.mesh.geometry.dispose();
    old.mesh.material.dispose();
  }
}

function updateCasings(dt){
  for(let i=casings.length-1;i>=0;i--){
    const c=casings[i];
    c.life-=dt;

    c.velocity.y-=8.8*dt;
    c.mesh.position.addScaledVector(c.velocity,dt);
    c.mesh.rotation.x+=c.spin.x*dt;
    c.mesh.rotation.y+=c.spin.y*dt;
    c.mesh.rotation.z+=c.spin.z*dt;

    const floor=terrainHeight(c.mesh.position.x,c.mesh.position.z)+0.04;

    if(c.mesh.position.y<floor){
      c.mesh.position.y=floor;
      c.velocity.y=Math.abs(c.velocity.y)*0.24;
      c.velocity.x*=0.65;
      c.velocity.z*=0.65;
      c.spin.multiplyScalar(0.72);
    }

    if(c.life<=0){
      scene.remove(c.mesh);
      c.mesh.geometry.dispose();
      c.mesh.material.dispose();
      casings.splice(i,1);
    }
  }
}

function respawnBot(bot){
  bot.hp=100;

  bot.mesh.position.x=bot.team==='blue'
    ? -29+Math.random()*8
    : 21+Math.random()*8;

  bot.mesh.position.z=-17+Math.random()*34;
  bot.mesh.position.y=currentMap==='mountain'?mountainHeight(bot.mesh.position.x,bot.mesh.position.z):terrainHeight(bot.mesh.position.x,bot.mesh.position.z);
  bot.cd=1;
}

function pointBlocked(x,z){
  for(const o of obstacles){
    if(o.type==='box'){
      if(
        Math.abs(x-o.x)<o.w/2+0.45 &&
        Math.abs(z-o.z)<o.d/2+0.45
      ){
        return true;
      }
    }else if(o.type==='circle'){
      const dx=x-o.x;
      const dz=z-o.z;
      if(dx*dx+dz*dz<(o.r+0.42)*(o.r+0.42)){
        return true;
      }
    }
  }

  return false;
}

addEventListener('keydown',e=>{
  keys[e.key.toLowerCase()]=true;

  if(e.key.toLowerCase()==='r'){
    startReload();
  }

  if(e.key.toLowerCase()==='e'){
    toggleVehicle();
  }

  if(e.code==='Space'){
    e.preventDefault();
    jumpPlayer();
  }

  if(e.key.toLowerCase()==='c'){
    toggleCrouch();
  }

  if(e.key==='Escape' && running){
    running=false;
    isAiming=false;
    aimBlend=0;
    stopRendererOnly();
    game.classList.add('hidden');
    menu.classList.remove('hidden');
  }
});

addEventListener('keyup',e=>{
  keys[e.key.toLowerCase()]=false;
});

addEventListener('mousemove',e=>{
  if(!running)return;

  if(document.pointerLockElement===renderer?.domElement){
    yaw-=e.movementX*0.0022;
    pitch-=e.movementY*0.0022;
    pitch=Math.max(-1.35,Math.min(1.35,pitch));
  }
});


document.addEventListener('contextmenu',e=>{
  if(running)e.preventDefault();
});


document.addEventListener('mousedown',e=>{
  if(!running)return;

  if(e.button===2){
    if(player.reload<=0){
      isAiming=!isAiming;
    }
    e.preventDefault();
  }
});

document.addEventListener('mousedown',()=>{
  if(!running)return;

  if(matchMedia('(pointer:fine)').matches){
    if(document.pointerLockElement!==renderer.domElement){
      renderer.domElement.requestPointerLock?.();
    }else{
      shootPlayer();
    }
  }
});

renderHost.addEventListener('touchstart',e=>{
  if(!running)return;
  const t=e.touches[0];
  touchingLook=true;
  lastTouchX=t.clientX;
  lastTouchY=t.clientY;
},{passive:true});

renderHost.addEventListener('touchmove',e=>{
  if(!running||!touchingLook)return;
  const t=e.touches[0];
  const dx=t.clientX-lastTouchX;
  const dy=t.clientY-lastTouchY;

  yaw-=dx*0.006;
  pitch-=dy*0.006;
  pitch=Math.max(-1.25,Math.min(1.25,pitch));

  lastTouchX=t.clientX;
  lastTouchY=t.clientY;
},{passive:true});

renderHost.addEventListener('touchend',()=>{
  touchingLook=false;
},{passive:true});



const joystick=document.getElementById('joystick');
const joystickKnob=document.getElementById('joystickKnob');
let joystickPointerId=null;

function updateJoystickFromPointer(clientX,clientY){
  if(!joystick||!joystickKnob)return;

  const rect=joystick.getBoundingClientRect();
  const cx=rect.left+rect.width/2;
  const cy=rect.top+rect.height/2;

  let dx=clientX-cx;
  let dy=clientY-cy;

  const max=rect.width*0.34;
  const len=Math.hypot(dx,dy);

  if(len>max){
    dx=dx/len*max;
    dy=dy/len*max;
  }

  joystickMove.x=dx/max;
  joystickMove.y=dy/max;

  joystickKnob.style.transform=
    `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px))`;
}

function resetJoystick(){
  joystickMove.x=0;
  joystickMove.y=0;
  if(joystickKnob){
    joystickKnob.style.transform='translate(-50%,-50%)';
  }
}

if(joystick){
  joystick.addEventListener('pointerdown',e=>{
    e.preventDefault();
    joystickPointerId=e.pointerId;
    joystick.setPointerCapture?.(e.pointerId);
    updateJoystickFromPointer(e.clientX,e.clientY);
  });

  joystick.addEventListener('pointermove',e=>{
    if(e.pointerId!==joystickPointerId)return;
    e.preventDefault();
    updateJoystickFromPointer(e.clientX,e.clientY);
  });

  const endJoystick=e=>{
    if(e.pointerId!==joystickPointerId)return;
    joystickPointerId=null;
    resetJoystick();
  };

  joystick.addEventListener('pointerup',endJoystick);
  joystick.addEventListener('pointercancel',endJoystick);
  joystick.addEventListener('lostpointercapture',()=>{
    joystickPointerId=null;
    resetJoystick();
  });
}


const aimBtn=document.getElementById('aimBtn');

if(aimBtn){
  aimBtn.addEventListener('pointerdown',e=>{
    e.preventDefault();
    if(!running || player.reload>0)return;
    isAiming=!isAiming;
    aimBtn.textContent=isAiming?'SALIR MIRA':'APUNTAR';
  });
}


const vehicleBtn=document.getElementById('vehicleBtn');
const jumpBtn=document.getElementById('jumpBtn');
const crouchBtn=document.getElementById('crouchBtn');


if(vehicleBtn){
  vehicleBtn.addEventListener('pointerdown',e=>{
    e.preventDefault();
    toggleVehicle();
  });
}

if(jumpBtn){
  jumpBtn.addEventListener('pointerdown',e=>{
    e.preventDefault();
    jumpPlayer();
  });
}

if(crouchBtn){
  crouchBtn.addEventListener('pointerdown',e=>{
    e.preventDefault();
    toggleCrouch();
  });
}

document.getElementById('fireBtn').addEventListener('touchstart',e=>{
  e.preventDefault();
  shootPlayer();
},{passive:false});

document.getElementById('fireBtn').addEventListener('mousedown',shootPlayer);

addEventListener('resize',()=>{
  if(!renderer||!camera)return;

  camera.aspect=innerWidth/innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight,false);
});
