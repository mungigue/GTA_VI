import * as THREE from 'three';
import * as THREE_WEBGPU from 'three/webgpu';
import { WebGPUPathTracer } from 'three-gpu-pathtracer/webgpu/WebGPUPathTracer.js';
import { GenerateMeshBVHWorker } from 'three-mesh-bvh/worker';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createCitySystems } from './city-systems.js';

const $ = (id) => document.getElementById(id);
let canvas = $('world');
const boot = $('boot');
const loading = $('loading');
const hud = $('hud');
const pauseScreen = $('pause-screen');
const errorScreen = $('error-screen');
const keys = Object.create(null);

let scene, camera, renderer, clock;
let rayTracer, rayTracingActive = false, rayTracingBuilding = false, rayTracingAvailable = false;
let skyDome, qualityAssetsReady = Promise.resolve();
let adaptivePixelRatio = 1, perfElapsed = 0, perfFrames = 0;
let car, player, beacon, beaconRing, oceanWaves = [];
let citySystems = null;
let traffic = [];
let windowsMesh;
let roadMaterial, roadVerticalMaterial, environmentTarget, sunLight, oceanSurface;
const obstacles = [];
const wheelRefs = [];
const palmGroups = [];
let inCar = true, paused = true, started = false;
let velocity = 0, yaw = 0, nitro = 100, missionIndex = 0;
let toastTimer = 0, frameCount = 0;
const worldSize = 460;
const missions = [
  {title:'Un giro sul lungomare', copy:'Raggiungi il punto panoramico sulla costa.', pos:new THREE.Vector3(400,0,-200)},
  {title:'Le luci del centro', copy:'Attraversa il cuore di Vice Coast.', pos:new THREE.Vector3(-100,0,-100)},
  {title:'La strada per il porto', copy:'Scopri il lato industriale della città.', pos:new THREE.Vector3(400,0,200)},
  {title:'La città è tua', copy:'Torna sul boulevard per concludere il giro.', pos:new THREE.Vector3(0,0,100)}
];

function showError(message){
  $('error-message').textContent = message;
  errorScreen.classList.remove('hidden');
}
function makeMat(color, roughness=0.8, metalness=0){
  return new THREE.MeshStandardMaterial({color, roughness, metalness});
}
function addMesh(geometry, material, parent=scene, x=0,y=0,z=0){
  const mesh = new THREE.Mesh(geometry,material);
  mesh.position.set(x,y,z);
  parent.add(mesh);
  return mesh;
}
function addBox(parent, x,y,z, sx,sy,sz, material, cast=false, receive=true){
  const m=addMesh(new THREE.BoxGeometry(sx,sy,sz),material,parent,x,y,z);
  m.castShadow=cast;
  m.receiveShadow=receive;
  return m;
}
function seeded(n){const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x);}
// Alias used by the procedural-world generation in the standalone build.
const rand = seeded;



function configureRenderer(){
  adaptivePixelRatio = Math.min(window.devicePixelRatio || 1, 1.25);
  renderer.setPixelRatio(adaptivePixelRatio);
  renderer.setSize(window.innerWidth,window.innerHeight,false);
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=0.96;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x91a4a8);
}

async function initRenderer(){
  const options={
    canvas,
    antialias:true,
    alpha:false,
    powerPreference:'high-performance',
    outputBufferType:THREE.HalfFloatType
  };

  // Prefer WebGPU, but do not leave the player at the title screen on
  // browsers or GPUs that do not expose a working WebGPU adapter.
  if(navigator.gpu){
    try{
      renderer=new THREE_WEBGPU.WebGPURenderer(options);
      configureRenderer();
      let timeoutId;
      try{
        await Promise.race([
          renderer.init(),
          new Promise((_,reject)=>{
            timeoutId=window.setTimeout(
              ()=>reject(new Error('WebGPU initialization timeout')),
              12000
            );
          })
        ]);
      }finally{
        if(timeoutId)window.clearTimeout(timeoutId);
      }
      rayTracingAvailable=Boolean(renderer.backend&&renderer.backend.isWebGPUBackend);
    }catch(err){
      console.warn('WebGPU non disponibile, passo a WebGL 2:',err);
      try{renderer?.dispose();}catch(_){}
      renderer=null;
      // A canvas cannot switch graphics context types once a backend has
      // requested one. Replace it before creating the WebGL renderer.
      const fallbackCanvas=document.createElement('canvas');
      fallbackCanvas.id='world';
      fallbackCanvas.setAttribute('aria-label','Mondo 3D del gioco');
      canvas.replaceWith(fallbackCanvas);
      canvas=fallbackCanvas;
    }
  }

  if(!renderer){
    renderer=new THREE.WebGLRenderer(options);
    configureRenderer();
    rayTracingAvailable=false;
  }

  renderer.info.autoReset=true;
}
function initScene(){
  scene=new THREE.Scene();
  scene.background=new THREE.Color(0x91a4a8);
  scene.fog=new THREE.FogExp2(0xa9b9b6,0.00115);
  camera=new THREE.PerspectiveCamera(68,window.innerWidth/window.innerHeight,0.1,1000000);
  camera.position.set(0,9,26);
  clock=new THREE.Clock();

  const hemi=new THREE.HemisphereLight(0xcce8f0,0x3a4544,0.82);
  scene.add(hemi);
  sunLight=new THREE.DirectionalLight(0xffd0a4,2.25);
  sunLight.position.set(-190,220,-150);
  sunLight.castShadow=true;
  sunLight.shadow.mapSize.set(3072,3072);
  sunLight.shadow.camera.left=-520;sunLight.shadow.camera.right=520;
  sunLight.shadow.camera.top=520;sunLight.shadow.camera.bottom=-520;
  sunLight.shadow.camera.near=1;sunLight.shadow.camera.far=900;
  sunLight.shadow.bias=-0.00018;
  sunLight.shadow.normalBias=0.025;
  scene.add(sunLight);
  const fill=new THREE.DirectionalLight(0x91d4df,0.34);
  fill.position.set(180,70,190);scene.add(fill);
  const bounce=new THREE.HemisphereLight(0xf4d8bf,0x47535a,0.2);
  scene.add(bounce);
}


function createSkyline(){
  // A lightweight gradient sky dome is compatible with both WebGPU and WebGL.
  const skyCanvas=document.createElement('canvas');
  skyCanvas.width=2048;skyCanvas.height=1024;
  const ctx=skyCanvas.getContext('2d');
  const gradient=ctx.createLinearGradient(0,0,0,1024);
  gradient.addColorStop(0,'#35566d');
  gradient.addColorStop(0.42,'#78939a');
  gradient.addColorStop(0.72,'#e9ac93');
  gradient.addColorStop(1,'#c87f78');
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,2048,1024);
  for(let i=0;i<46;i++){
    const x=seeded(i+401)*2048;
    const y=170+seeded(i+501)*430;
    const rx=35+seeded(i+601)*125;
    const ry=7+seeded(i+701)*20;
    const glow=ctx.createRadialGradient(x,y,2,x,y,rx);
    glow.addColorStop(0,'rgba(255,225,205,0.22)');
    glow.addColorStop(1,'rgba(255,225,205,0)');
    ctx.fillStyle=glow;
    ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fill();
  }
  const skyTexture=new THREE.CanvasTexture(skyCanvas);
  skyTexture.colorSpace=THREE.SRGBColorSpace;
  skyTexture.anisotropy=4;
  skyDome=addMesh(
    new THREE.SphereGeometry(850,48,32),
    new THREE.MeshBasicMaterial({map:skyTexture,side:THREE.BackSide,depthWrite:false}),
    scene
  );
  skyDome.renderOrder=-1000;
  skyDome.userData.skipPathTracing=true;

  const sunDisc=addMesh(
    new THREE.CircleGeometry(15,48),
    new THREE.MeshBasicMaterial({color:0xffd2ad,transparent:true,opacity:0.9,side:THREE.DoubleSide}),
    scene,-190,95,-360
  );
  sunDisc.lookAt(camera.position);

  const distantMat=makeMat(0x667a7d,0.95);
  for(let i=0;i<90;i++){
    const x=-520+i*12;
    const h=22+seeded(i+601)*90;
    const w=7+seeded(i+711)*13;
    addBox(scene,x,h/2,-500-seeded(i+811)*65,w,h,12,distantMat,false,false);
  }
}
function createOceanAndBeach(){
  const sandMap=makeProceduralSurface(0xd6c2a4,31,'sand');
  const sand= new THREE.MeshStandardMaterial({map:sandMap,roughness:0.98,color:0xe5d2b7});
  addBox(scene,520,-0.48,0,180,0.82,1050,sand,false,true);

  const waterMat=new THREE.MeshPhysicalMaterial({
    color:0x348f99,roughness:0.16,metalness:0.14,clearcoat:1,clearcoatRoughness:0.08,
    envMapIntensity:1.25
  });
  const waterGeo=new THREE.PlaneGeometry(1000,1200,100,120);
  const water=addMesh(waterGeo,waterMat,scene,690,-0.42,0);
  oceanSurface=water;
  water.rotation.x=-Math.PI/2;
  water.userData.basePositions=waterGeo.attributes.position.array.slice();

  const foamMat=new THREE.MeshBasicMaterial({color:0xd4e8df,transparent:true,opacity:0.25,side:THREE.DoubleSide});
  for(let i=0;i<24;i++){
    const wave=addMesh(new THREE.PlaneGeometry(90+(i%4)*25,0.48),foamMat,scene,
      424+(i%4)*18,-0.31,-480+i*42);
    wave.rotation.x=-Math.PI/2;
    wave.rotation.z=(i%2?0.012:-0.012);
    oceanWaves.push(wave);
  }
  const promenadeMat=makeProceduralMaterial(0xc3b7a5,'concrete',17);
  addBox(scene,410,0.015,0,13,0.18,1020,promenadeMat,false,true);
  const curbMat=makeMat(0xd9d0c1,0.78);
  addBox(scene,403,0.12,0,0.42,0.28,1020,curbMat,false,true);
  addBox(scene,417,0.12,0,0.42,0.28,1020,curbMat,false,true);

  const railMat=makeMat(0x4b5656,0.36,0.72);
  for(let z=-490;z<=490;z+=12){
    addBox(scene,401,0.85,z,0.14,1.7,0.14,railMat,false,false);
  }
  addBox(scene,401,1.62,0,0.14,0.14,1020,railMat,false,false);

  const beachGrass=makeProceduralMaterial(0x7b8b68,'grass',23);
  for(let i=0;i<34;i++){
    const x=435+(i%5)*17;
    const z=-470+Math.floor(i/5)*70;
    addBox(scene,x,-0.04,z,8,0.08,36,beachGrass,false,true);
  }

  const beachProps=makeMat(0x367e83,0.55,0.05);
  for(let i=0;i<22;i++){
    const x=455+(i%4)*10;
    const z=-440+i*41;
    const umbrella=addMesh(new THREE.ConeGeometry(2.8,1.2,24),beachProps,scene,x,2.05,z);
    umbrella.rotation.x=Math.PI;
    addMesh(new THREE.CylinderGeometry(0.06,0.06,2.2,10),makeMat(0xe5d8c2),scene,x,0.95,z);
    addBox(scene,x,0.38,z+3,3.2,0.32,1.2,makeMat(0xe4dfd1,0.8),false,true);
  }
}



function createRoads(){
  roadMaterial=new THREE.MeshStandardMaterial({color:0x343b3c,roughness:0.88,metalness:0.04});
  roadVerticalMaterial=roadMaterial.clone();
  const sidewalkMat=makeProceduralMaterial(0x85847d,'concrete',43);
  const curbMat=makeMat(0xb7b4aa,0.82);
  const paint=new THREE.MeshStandardMaterial({color:0xe8e5d7,roughness:0.82});
  const yellow=new THREE.MeshStandardMaterial({color:0xe2c46e,roughness:0.78});
  addBox(scene,0,-0.44,0,1020,0.28,1020,makeProceduralMaterial(0x827d70,'ground',51),false,true);

  const roads=[];
  const streetHalfWidth=(index)=>Math.abs(index)%2===0?9:6.75;
  const streetCenter=(index)=>index*100;
  const sidewalkOffset=(index)=>streetHalfWidth(index)+5.2;
  const addSegmentedRun=(axis,line,offset,material,kind)=>{
    let cursor=-510;
    for(let cross=-4;cross<=4;cross++){
      const center=streetCenter(cross);
      const half=streetHalfWidth(cross)+(kind==='walk'?1.25:1.05);
      const start=center-half,end=center+half;
      if(start-cursor>2){
        const length=start-cursor,mid=(cursor+start)*0.5;
        if(axis==='x'){
          if(kind==='walk')addBox(scene,mid,-0.075,line+offset,length,0.15,9.5,material,false,true);
          else addBox(scene,mid,0.045,line+offset,length,0.09,0.3,material,false,true);
        }else{
          if(kind==='walk')addBox(scene,line+offset,-0.075,mid,9.5,0.15,length,material,false,true);
          else addBox(scene,line+offset,0.045,mid,0.3,0.09,length,material,false,true);
        }
      }
      cursor=Math.max(cursor,end);
    }
    if(510-cursor>2){
      const length=510-cursor,mid=(cursor+510)*0.5;
      if(axis==='x'){
        if(kind==='walk')addBox(scene,mid,-0.075,line+offset,length,0.15,9.5,material,false,true);
        else addBox(scene,mid,0.045,line+offset,length,0.09,0.3,material,false,true);
      }else{
        if(kind==='walk')addBox(scene,line+offset,-0.075,mid,9.5,0.15,length,material,false,true);
        else addBox(scene,line+offset,0.045,mid,0.3,0.09,length,material,false,true);
      }
    }
  };

  for(let k=-4;k<=4;k++){
    const p=k*100;
    const major=(Math.abs(k)%2===0);
    const width=major?18:13.5;
    const half=width*0.5;
    const offset=half+5.2;
    roads.push({p,width,major,index:k});

    // All driving surfaces, pavements, tyres and pedestrians now share y=0.
    const h=addMesh(new THREE.PlaneGeometry(1020,width),roadMaterial,scene,0,-0.005,p);
    h.rotation.x=-Math.PI/2;
    const v=addMesh(new THREE.PlaneGeometry(width,1020),roadVerticalMaterial,scene,p,-0.004,0);
    v.rotation.x=-Math.PI/2;

    for(const side of [-1,1]){
      addSegmentedRun('x',p,side*offset,sidewalkMat,'walk');
      addSegmentedRun('z',p,side*offset,sidewalkMat,'walk');
      addSegmentedRun('x',p,side*(half+0.45),curbMat,'curb');
      addSegmentedRun('z',p,side*(half+0.45),curbMat,'curb');
    }

    // Double yellow centre lines, raised only a few millimetres above asphalt.
    for(const lane of [-0.42,0.42]){
      const lineH=addMesh(new THREE.PlaneGeometry(1020,0.12),yellow,scene,0,0.006,p+lane);
      lineH.rotation.x=-Math.PI/2;
      const lineV=addMesh(new THREE.PlaneGeometry(0.12,1020),yellow,scene,p+lane,0.007,0);
      lineV.rotation.x=-Math.PI/2;
    }
  }

  const dashGeo=new THREE.BoxGeometry(4.1,0.025,0.15);
  const dashCount=roads.length*49*4;
  const dashes=new THREE.InstancedMesh(dashGeo,paint,dashCount);
  const dummy=new THREE.Object3D();
  let dashIndex=0;
  for(const road of roads){
    const laneOffset=road.width*0.255;
    for(let t=-480;t<=480;t+=20){
      for(const offset of [-laneOffset,laneOffset]){
        dummy.position.set(t,0.012,road.p+offset);
        dummy.rotation.set(0,0,0);dummy.updateMatrix();dashes.setMatrixAt(dashIndex++,dummy.matrix);
        dummy.position.set(road.p+offset,0.012,t);
        dummy.rotation.set(0,Math.PI/2,0);dummy.updateMatrix();dashes.setMatrixAt(dashIndex++,dummy.matrix);
      }
    }
  }
  dashes.instanceMatrix.needsUpdate=true;dashes.castShadow=false;dashes.receiveShadow=false;scene.add(dashes);

  // Zebra crossings belong to the road surface, not on top of the pavement.
  const stripeGeo=new THREE.BoxGeometry(0.72,0.035,3.4);
  const stripeCount=roads.length*32;
  const stripes=new THREE.InstancedMesh(stripeGeo,paint,stripeCount);
  let stripeIndex=0;
  for(const road of roads){
    const p=road.p,half=road.width*0.5;
    for(const side of [-1,1]){
      const cross=half+2.0;
      for(let j=0;j<8;j++){
        const offset=-half+1.0+j*((road.width-2.0)/7);
        dummy.position.set(p+offset,0.014,p+side*cross);
        dummy.rotation.set(0,0,0);dummy.scale.set(1,1,1);dummy.updateMatrix();stripes.setMatrixAt(stripeIndex++,dummy.matrix);
        dummy.position.set(p+side*cross,0.014,p+offset);
        dummy.rotation.set(0,Math.PI/2,0);dummy.updateMatrix();stripes.setMatrixAt(stripeIndex++,dummy.matrix);
      }
    }
  }
  stripes.instanceMatrix.needsUpdate=true;stripes.castShadow=false;scene.add(stripes);
}

function createPalm(x,z,scale=1){
  const group=new THREE.Group();group.position.set(x,0,z);group.scale.setScalar(scale);scene.add(group);palmGroups.push(group);
  const bark=makeMat(0x76604c,0.98);
  const trunkCurve=new THREE.CatmullRomCurve3([
    new THREE.Vector3(0,0,0),new THREE.Vector3(0.12,2.5,0),
    new THREE.Vector3(0.34,5.5,0.04),new THREE.Vector3(0.48,8.2,0.08)
  ]);
  const trunk=addMesh(new THREE.TubeGeometry(trunkCurve,24,0.34,12,false),bark,group);
  trunk.castShadow=true;

  const leafVerts=[],leafIndices=[],branchVerts=[],branchIndices=[];
  const leafMaterial=new THREE.MeshStandardMaterial({color:0x2f7655,roughness:0.91,side:THREE.DoubleSide});
  const branchMaterial=makeMat(0x476c44,0.9);
  function appendTube(targetVerts,targetIndices,geometry){
    const pos=geometry.attributes.position.array,idx=geometry.index.array,offset=targetVerts.length/3;
    for(let j=0;j<pos.length;j++)targetVerts.push(pos[j]);
    for(let j=0;j<idx.length;j++)targetIndices.push(idx[j]+offset);
    geometry.dispose();
  }

  for(let i=0;i<9;i++){
    const angle=(i/9)*Math.PI*2,length=7.4+(i%3)*0.8;
    const start=new THREE.Vector3(0.48,8.15,0.08);
    const end=new THREE.Vector3(Math.cos(angle)*length,5.8+Math.sin(i*2)*0.45,Math.sin(angle)*length);
    const mid=start.clone().lerp(end,0.52);mid.y+=1.1;
    const curve=new THREE.CatmullRomCurve3([start,mid,end]);
    appendTube(branchVerts,branchIndices,new THREE.TubeGeometry(curve,16,0.065,5,false));

    for(let t=0.18;t<0.9;t+=0.07){
      const center=curve.getPoint(t),tangent=curve.getTangent(t).normalize();
      const side=new THREE.Vector3(-tangent.z,0,tangent.x).normalize();
      const droop=t*t*1.75;
      for(const sign of [-1,1]){
        const bladeLen=(1.35+Math.sin(t*Math.PI)*0.8)*(0.9+(i%3)*0.12);
        const base=center.clone().addScaledVector(side,sign*0.04);
        const tip=base.clone().addScaledVector(side,sign*bladeLen).add(new THREE.Vector3(0,-droop,0));
        const shoulder=base.clone().lerp(tip,0.48).addScaledVector(tangent,0.23);
        const n=leafVerts.length/3;
        leafVerts.push(base.x,base.y,base.z,shoulder.x,shoulder.y,shoulder.z,tip.x,tip.y,tip.z);
        leafIndices.push(n,n+1,n+2);
      }
    }
  }
  const branchGeo=new THREE.BufferGeometry();
  branchGeo.setAttribute('position',new THREE.Float32BufferAttribute(branchVerts,3));
  branchGeo.setIndex(branchIndices);branchGeo.computeVertexNormals();
  addMesh(branchGeo,branchMaterial,group).castShadow=true;
  const leafGeo=new THREE.BufferGeometry();
  leafGeo.setAttribute('position',new THREE.Float32BufferAttribute(leafVerts,3));
  leafGeo.setIndex(leafIndices);leafGeo.computeVertexNormals();
  addMesh(leafGeo,leafMaterial,group).castShadow=true;
  addMesh(new THREE.SphereGeometry(0.58,14,10),makeMat(0x3e6645,0.92),group,0.46,8.05,0.08);
  return group;
}
function createBillboard(parent,text,color){
  const c=document.createElement('canvas');c.width=512;c.height=128;
  const ctx=c.getContext('2d');
  ctx.fillStyle='rgba(12,29,36,.94)';ctx.fillRect(0,0,512,128);
  ctx.strokeStyle='rgba(130,245,226,.9)';ctx.lineWidth=5;ctx.strokeRect(5,5,502,118);
  ctx.fillStyle=color;ctx.font='900 54px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,256,65);
  const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
  const mat=new THREE.MeshBasicMaterial({map:tex,transparent:true,side:THREE.DoubleSide});
  const sign=addMesh(new THREE.PlaneGeometry(10,2.5),mat,parent,0,0,0);
  return sign;
}


function makeProceduralSurface(baseColor,seed,type){
  const size=512;
  const c=document.createElement('canvas');c.width=size;c.height=size;
  const ctx=c.getContext('2d');
  const rgb=new THREE.Color(baseColor);
  const color='#'+rgb.getHexString();
  ctx.fillStyle=color;ctx.fillRect(0,0,size,size);
  const image=ctx.getImageData(0,0,size,size);
  for(let i=0;i<image.data.length;i+=4){
    const n=(seeded(seed+i*0.00013)-0.5)*(type==='sand'?30:20);
    image.data[i]=THREE.MathUtils.clamp(image.data[i]+n,0,255);
    image.data[i+1]=THREE.MathUtils.clamp(image.data[i+1]+n,0,255);
    image.data[i+2]=THREE.MathUtils.clamp(image.data[i+2]+n,0,255);
  }
  ctx.putImageData(image,0,0);
  for(let i=0;i<2600;i++){
    const x=seeded(seed+i*2.11)*size,y=seeded(seed+i*3.73)*size;
    const r=0.3+seeded(seed+i*5.31)*1.8;
    ctx.fillStyle=type==='sand'?'rgba(93,76,52,0.12)':'rgba(31,42,43,0.09)';
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
  }
  const tex=new THREE.CanvasTexture(c);
  tex.colorSpace=THREE.SRGBColorSpace;
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.repeat.set(type==='ground'?28:(type==='sand'?24:12),type==='ground'?28:(type==='sand'?24:12));
  tex.anisotropy=8;
  return tex;
}
function makeProceduralMaterial(color,type,seed){
  const tex=makeProceduralSurface(color,seed,type);
  return new THREE.MeshStandardMaterial({map:tex,color:0xffffff,roughness:0.94});
}
const facadeTextureCache=new Map();
function createFacadeTexture(seed,baseColor){
  const facadeStyle=Math.floor(seed)%3;
  const cacheKey=String(baseColor)+'-'+facadeStyle;
  if(facadeTextureCache.has(cacheKey))return facadeTextureCache.get(cacheKey);
  const c=document.createElement('canvas');c.width=512;c.height=1024;
  const ctx=c.getContext('2d');
  const col=new THREE.Color(baseColor);
  const g=ctx.createLinearGradient(0,0,512,1024);
  g.addColorStop(0,'#'+col.clone().multiplyScalar(1.10).getHexString());
  g.addColorStop(0.52,'#'+col.getHexString());
  g.addColorStop(1,'#'+col.clone().multiplyScalar(0.72).getHexString());
  ctx.fillStyle=g;ctx.fillRect(0,0,512,1024);
  for(let i=0;i<32;i++){
    const x=seeded(seed+i*3.1)*512;
    ctx.fillStyle='rgba(35,43,44,'+(0.025+seeded(seed+i*7.1)*0.045)+')';
    ctx.fillRect(x,0,2+seeded(seed+i)*9,1024);
  }
  const cols=facadeStyle===0?8:facadeStyle===1?5:6,rows=facadeStyle===0?16:facadeStyle===1?10:12,marginX=facadeStyle===1?34:24,marginY=24,gapX=facadeStyle===0?8:16,gapY=facadeStyle===1?19:12;
  const ww=(512-marginX*2-gapX*(cols-1))/cols;
  const wh=(1024-marginY*2-gapY*(rows-1))/rows;
  for(let row=0;row<rows;row++){
    for(let column=0;column<cols;column++){
      const x=marginX+column*(ww+gapX),y=marginY+row*(wh+gapY);
      const lit=seeded(seed+row*31+column*17)>0.77;
      ctx.fillStyle='rgba(25,35,40,0.65)';ctx.fillRect(x-4,y-4,ww+8,wh+8);
      const glass=ctx.createLinearGradient(x,y,x+ww,y+wh);
      glass.addColorStop(0,lit?'#bd9870':'#263d4c');
      glass.addColorStop(0.24,lit?'#edd0a2':'#506a77');
      glass.addColorStop(0.52,lit?'#8b8574':'#172d3b');
      glass.addColorStop(1,lit?'#d7b98b':'#253d49');
      ctx.fillStyle=glass;ctx.fillRect(x,y,ww,wh);
      ctx.fillStyle='rgba(235,245,236,0.30)';ctx.fillRect(x+4,y+4,ww*0.13,wh-8);
      ctx.fillStyle='rgba(5,14,20,0.55)';ctx.fillRect(x,y+wh-5,ww,5);
      ctx.fillStyle='rgba(180,203,204,0.62)';ctx.fillRect(x-3,y+wh+1,ww+6,3);
      if(row%(facadeStyle===1?3:4)===(facadeStyle===1?1:2)){
        ctx.fillStyle='rgba(18,29,34,.65)';ctx.fillRect(x-7,y+wh+2,ww+14,7);
        ctx.strokeStyle='rgba(180,194,188,.85)';ctx.lineWidth=2;
        ctx.beginPath();ctx.moveTo(x-5,y+wh+11);ctx.lineTo(x+ww+5,y+wh+11);ctx.stroke();
      }
    }
  }
  // Architectural floor bands and slight weathering at the lower floors.
  for(let y=0;y<1024;y+=79){
    ctx.fillStyle='rgba(239,229,208,0.13)';ctx.fillRect(0,y,512,4);
    ctx.fillStyle='rgba(15,25,30,0.11)';ctx.fillRect(0,y+4,512,2);
  }
  for(let i=0;i<6000;i++){
    const x=seeded(seed+i*1.7)*512,y=seeded(seed+i*5.9)*1024;
    ctx.fillStyle=seeded(seed+i*7.4)>0.5?'rgba(255,255,255,.035)':'rgba(0,0,0,.035)';
    ctx.fillRect(x,y,1+seeded(seed+i)*2,1);
  }
  const tex=new THREE.CanvasTexture(c);
  tex.colorSpace=THREE.SRGBColorSpace;
  tex.anisotropy=8;
  tex.minFilter=THREE.LinearMipmapLinearFilter;
  tex.magFilter=THREE.LinearFilter;
  facadeTextureCache.set(cacheKey,tex);
  return tex;
}

function createBuildings(){
  const palettes=[0x9caaa8,0xc0ad98,0x778b91,0xb7b2a7,0x9a8274,0x62777c,0xc5c0b5,0x7f9692];
  const buckets=Array.from({length:palettes.length*3},()=>[]);
  const podiums=[],setbacks=[],shopWindows=[],roofUnits=[],balconyDecks=[],balconyRails=[],facadeFins=[];
  let buildingNo=0;
  const unitBuilding=new THREE.BoxGeometry(1,1,1);
  const unitBox=new THREE.BoxGeometry(1,1,1);
  const dummy=new THREE.Object3D();
  const grid=[-350,-250,-150,-50,50,150,250,350];

  function addBuilding(x,z,w,d,h,seed,isCenter=false){
    const style=Math.floor(seeded(seed+31)*3);
    const paletteIndex=Math.floor(seeded(seed+18)*palettes.length);
    const rotation=0;
    buckets[paletteIndex*3+style].push({x,z,w,d,h,rotation});
    obstacles.push({x,z,hw:w/2+0.7,hd:d/2+0.7});

    // A broad two-storey podium gives towers a believable street-level scale.
    if(h>25){
      podiums.push({x,y:1.05,z,sx:w*1.055,sy:2.1,sz:d*1.055});
      if(style!==2){
        const topH=Math.min(8,Math.max(3.2,h*0.105));
        setbacks.push({x,y:h-topH*0.5,z,sx:w*(style===1?0.68:0.76),sy:topH,sz:d*(style===1?0.72:0.76)});
      }
    }
    if(h>16&&seeded(seed+42)>.2){
      roofUnits.push({x:x-w*.18,y:h+0.85,z:z-d*.14,sx:w*.23,sy:1.55,sz:d*.2});
      roofUnits.push({x:x+w*.19,y:h+0.55,z:z+d*.12,sx:w*.14,sy:1.0,sz:d*.16});
    }
    if(style===2||seeded(seed+51)>.72){
      const floors=Math.max(2,Math.floor(h/5.5));
      for(let floor=1;floor<Math.min(floors,7);floor++){
        const y=floor*5.2;
        balconyDecks.push({x,y,z:z-d/2-.72,sx:w*.7,sy:.12,sz:1.05});
        balconyRails.push({x,y:y+.42,z:z-d/2-1.19,sx:w*.7,sy:.56,sz:.055});
      }
    }
    if(style===0&&h>28){
      for(const side of [-1,1]){
        facadeFins.push({x:x+side*w*.43,y:h*.51,z:z-d/2-.13,sx:.16,sy:h*.78,sz:.18});
      }
    }
    if(!isCenter&&h<37&&seeded(seed+62)>.25){
      shopWindows.push({x,y:2.0,z:z-d/2-.105,sx:w*.82,sy:2.75,sz:.10});
    }
    if(buildingNo%18===4&&h>24){
      const sign=createBillboard(scene,buildingNo%2?'OCEAN HOTEL':'VICE RESIDENCES',buildingNo%2?'#b9fff0':'#ffc3a6');
      sign.position.set(x,Math.min(h-4,9),z-d/2-.72);
      sign.scale.set(.64,.64,1);
    }
    buildingNo++;
  }

  for(let ix=0;ix<grid.length;ix++){
    for(let iz=0;iz<grid.length;iz++){
      const bx=grid[ix],bz=grid[iz];
      const urban=THREE.MathUtils.clamp(1-Math.hypot(bx,bz)/560,0,1);
      const corners=[[-32,-32],[32,-32],[-32,32],[32,32]];
      corners.forEach((offset,n)=>{
        const seed=(ix*71+iz*113+n*29+23);
        const x=bx+offset[0]+(seeded(seed+4)-.5)*3.2;
        const z=bz+offset[1]+(seeded(seed+8)-.5)*3.2;
        const w=20+seeded(seed+11)*5.5;
        const d=19.5+seeded(seed+13)*5.5;
        const style=Math.floor(seeded(seed+31)*3);
        let h;
        if(style===0)h=34+seeded(seed+15)*48+urban*25;
        else if(style===1)h=25+seeded(seed+16)*36+urban*15;
        else h=15+seeded(seed+17)*28+urban*7;
        if(urban<.18)h*=.78;
        addBuilding(x,z,w,d,h,seed,false);
      });

      // Infill buildings stop the city blocks from reading as empty parking lots.
      if(seeded(ix*137+iz*97+801)>.18){
        const seed=ix*193+iz*277+907;
        const w=22+seeded(seed+2)*10,d=22+seeded(seed+3)*10;
        const h=urban>0.42?28+seeded(seed+5)*52:14+seeded(seed+6)*28;
        addBuilding(bx+(seeded(seed+9)-.5)*5,bz+(seeded(seed+10)-.5)*5,w,d,h,seed,true);
      }
    }
  }

  for(let bucketIndex=0;bucketIndex<buckets.length;bucketIndex++){
    const items=buckets[bucketIndex];
    if(!items.length)continue;
    const paletteIndex=Math.floor(bucketIndex/3),styleIndex=bucketIndex%3;
    const color=palettes[paletteIndex];
    const texture=createFacadeTexture(120+paletteIndex*3+styleIndex,color);
    const wall=new THREE.MeshStandardMaterial({map:texture,roughness:styleIndex===0 ? .68 : .82,metalness:styleIndex===0?.16:.035});
    const side=new THREE.MeshStandardMaterial({map:texture,roughness:.84,metalness:.035,color:0xe2e1d9});
    const roof=makeMat(0x535e5d,.88,.12);
    const foundation=makeMat(0x555d5b,.91);
    const batch=new THREE.InstancedMesh(unitBuilding,[side,side,roof,foundation,wall,wall],items.length);
    for(let i=0;i<items.length;i++){
      const b=items[i];
      dummy.position.set(b.x,b.h/2,b.z);dummy.rotation.set(0,b.rotation,0);dummy.scale.set(b.w,b.h,b.d);
      dummy.updateMatrix();batch.setMatrixAt(i,dummy.matrix);
    }
    batch.instanceMatrix.setUsage(THREE.StaticDrawUsage);batch.instanceMatrix.needsUpdate=true;
    batch.castShadow=true;batch.receiveShadow=true;scene.add(batch);
  }

  function addBoxBatch(items,material){
    if(!items.length)return;
    const batch=new THREE.InstancedMesh(unitBox,material,items.length);
    items.forEach((b,i)=>{
      dummy.position.set(b.x,b.y,b.z);dummy.rotation.set(0,0,0);dummy.scale.set(b.sx,b.sy,b.sz);
      dummy.updateMatrix();batch.setMatrixAt(i,dummy.matrix);
    });
    batch.instanceMatrix.setUsage(THREE.StaticDrawUsage);batch.instanceMatrix.needsUpdate=true;
    batch.castShadow=false;batch.receiveShadow=true;scene.add(batch);
  }
  addBoxBatch(podiums,makeMat(0x666d69,.84,.12));
  addBoxBatch(setbacks,makeMat(0x687775,.78,.15));
  addBoxBatch(roofUnits,makeMat(0x77817d,.76,.14));
  addBoxBatch(balconyDecks,makeMat(0xb8b4a8,.76,.05));
  addBoxBatch(balconyRails,new THREE.MeshPhysicalMaterial({color:0x9eb7b5,transparent:true,opacity:.48,roughness:.22,metalness:.32}));
  addBoxBatch(facadeFins,makeMat(0x586b6e,.64,.28));

  if(shopWindows.length){
    const shopMat=new THREE.MeshPhysicalMaterial({color:0x183541,roughness:.12,metalness:.3,clearcoat:1,clearcoatRoughness:.06});
    addBoxBatch(shopWindows,shopMat);
  }
}

function createStreetFurniture(){
  const poleMat=makeMat(0x3c4849,0.38,0.72);
  const lampMat=new THREE.MeshStandardMaterial({color:0xffe2b9,emissive:0xffc98b,emissiveIntensity:2.2,roughness:0.22});
  const positions=[];
  for(let x=-400;x<=400;x+=100)for(let z=-400;z<=400;z+=100)positions.push([x+17,3.7,z-17]);

  const dummy=new THREE.Object3D(),count=positions.length;
  const poles=new THREE.InstancedMesh(new THREE.CylinderGeometry(0.085,0.13,7.4,12),poleMat,count);
  const arms=new THREE.InstancedMesh(new THREE.BoxGeometry(2.8,0.12,0.16),poleMat,count);
  const bulbs=new THREE.InstancedMesh(new THREE.SphereGeometry(0.25,12,10),lampMat,count);
  for(let i=0;i<count;i++){
    const [x,y,z]=positions[i];
    dummy.position.set(x,y,z);dummy.rotation.set(0,0,0);dummy.scale.set(1,1,1);dummy.updateMatrix();poles.setMatrixAt(i,dummy.matrix);
    dummy.position.set(x+1.35,7.15,z);dummy.updateMatrix();arms.setMatrixAt(i,dummy.matrix);
    dummy.position.set(x+2.6,6.85,z);dummy.updateMatrix();bulbs.setMatrixAt(i,dummy.matrix);
  }
  poles.instanceMatrix.needsUpdate=true;arms.instanceMatrix.needsUpdate=true;bulbs.instanceMatrix.needsUpdate=true;
  poles.castShadow=true;scene.add(poles,arms,bulbs);

  for(let x=-400;x<=400;x+=200){
    for(let z=-400;z<=400;z+=200){
      addBox(scene,x+25,0.52,z+20,3.1,0.16,0.72,makeMat(0x806d58,0.86),false,false);
      addBox(scene,x+25,0.25,z+20,2.4,0.55,0.12,makeMat(0x404f50,0.42,0.55),false,false);
      addBox(scene,x+30,0.62,z+20,0.72,1.1,0.72,makeMat(0x53615d,0.55,0.32),false,true);
    }
  }

  for(let z=-455;z<=455;z+=95){
    createPalm(390,z,0.83+(seeded(z+800)*0.18));
  }
  for(let z=-360;z<=360;z+=120){
    createPalm(-390,z,0.74);
  }
}

function createCar(color=0xd34c68,scale=1,style=0){
  const group=new THREE.Group();
  group.scale.setScalar(scale);
  const paint=new THREE.MeshPhysicalMaterial({color,roughness:.28,metalness:.42,clearcoat:.92,clearcoatRoughness:.13,envMapIntensity:1.2});
  const glass=new THREE.MeshPhysicalMaterial({color:0x1b303a,roughness:.16,metalness:.18,clearcoat:1,clearcoatRoughness:.06,side:THREE.DoubleSide});
  const trim=makeMat(0x111719,.46,.22);
  const chrome=makeMat(0x9ca7a4,.28,.72);
  const tireMat=new THREE.MeshStandardMaterial({color:0x111314,roughness:.96});
  const rimMat=new THREE.MeshStandardMaterial({color:0x7d8988,roughness:.28,metalness:.84});
  const width=style===1?1.98:style===2?1.86:1.82;
  const profile=new THREE.Shape();
  if(style===1){
    profile.moveTo(-2.3,.48);profile.lineTo(-2.28,1.08);profile.lineTo(-1.35,1.18);
    profile.lineTo(-1.05,1.88);profile.lineTo(-.72,1.98);profile.lineTo(.82,1.98);
    profile.lineTo(1.36,1.24);profile.lineTo(2.22,1.16);profile.lineTo(2.3,.5);profile.closePath();
  }else if(style===2){
    profile.moveTo(-2.28,.45);profile.lineTo(-2.22,.96);profile.lineTo(-1.36,1.02);
    profile.lineTo(-.9,1.48);profile.lineTo(-.58,1.56);profile.lineTo(.58,1.56);
    profile.lineTo(1.24,1.11);profile.lineTo(2.18,.98);profile.lineTo(2.28,.47);profile.closePath();
  }else{
    profile.moveTo(-2.28,.45);profile.lineTo(-2.23,.96);profile.lineTo(-1.42,1.04);
    profile.lineTo(-.88,1.68);profile.lineTo(-.56,1.78);profile.lineTo(.66,1.78);
    profile.lineTo(1.35,1.16);profile.lineTo(2.18,1.02);profile.lineTo(2.28,.47);profile.closePath();
  }
  const bodyGeometry=new THREE.ExtrudeGeometry(profile,{depth:width,steps:1,bevelEnabled:true,bevelSegments:3,bevelSize:.065,bevelThickness:.055,curveSegments:8});
  bodyGeometry.translate(0,0,-width/2);bodyGeometry.rotateY(Math.PI/2);bodyGeometry.computeVertexNormals();
  const body=new THREE.Mesh(bodyGeometry,paint);body.castShadow=true;body.receiveShadow=true;group.add(body);

  // Separate side glazing follows the sloped roofline rather than using a cuboid cabin.
  function addSideWindow(points,side){
    const s=new THREE.Shape();s.moveTo(points[0][0],points[0][1]);
    for(let i=1;i<points.length;i++)s.lineTo(points[i][0],points[i][1]);
    s.closePath();
    const geometry=new THREE.ShapeGeometry(s,12);geometry.rotateY(Math.PI/2);
    const pane=new THREE.Mesh(geometry,glass);pane.position.x=side*(width/2+.014);pane.castShadow=false;group.add(pane);
  }
  const frontWindow=[[-.62,1.13],[-.28,1.65],[.12,1.65],[.08,1.13]];
  const rearWindow=[[.25,1.13],[.28,1.65],[.57,1.65],[.94,1.13]];
  for(const side of [-1,1]){
    addSideWindow(frontWindow,side);addSideWindow(rearWindow,side);
    addBox(group,side*(width/2+.022),1.37,.12,.035,.48,.055,trim,false,false);
    addBox(group,side*(width/2+.045),.76,0,.065,.09,2.1,trim,false,false);
    // small mirrors and door handles
    const mirror=addMesh(new THREE.SphereGeometry(.095,12,10),paint,group,side*(width/2+.13),1.22,-.92);
    mirror.scale.set(1,.62,1.35);
    addBox(group,side*(width/2+.034),1.0,.48,.035,.045,.18,chrome,false,false);
  }
  const frontBumper=addMesh(new RoundedBoxGeometry(1.78,.15,.22,4,.05),trim,group,0,.48,-2.27);
  const rearBumper=addMesh(new RoundedBoxGeometry(1.78,.15,.22,4,.05),trim,group,0,.48,2.27);
  frontBumper.castShadow=rearBumper.castShadow=true;
  const grille=addMesh(new RoundedBoxGeometry(.74,.24,.055,4,.025),makeMat(0x182226,.52,.35),group,0,.7,-2.285);
  for(let i=0;i<5;i++)addBox(group,0,.62+i*.036,-2.32,1.02,.012,.018,chrome,false,false);
  const headMat=new THREE.MeshPhysicalMaterial({color:0xfff2d5,emissive:0xffdca8,emissiveIntensity:.65,roughness:.18});
  const tailMat=new THREE.MeshStandardMaterial({color:0x8d1d2c,emissive:0x861527,emissiveIntensity:.55,roughness:.3});
  for(const side of [-1,1]){
    const head=addMesh(new RoundedBoxGeometry(.48,.13,.07,5,.035),headMat,group,side*.61,.87,-2.24);
    head.rotation.y=side*.06;
    addMesh(new RoundedBoxGeometry(.45,.12,.065,5,.03),tailMat,group,side*.62,.84,2.24);
    addBox(group,side*.72,.56,-2.29,.34,.045,.045,trim,false,false);
  }

  const wheelStart=wheelRefs.length;
  for(const side of [-1,1]){
    for(const z of [-1.43,1.43]){
      const wheelGroup=new THREE.Group();wheelGroup.position.set(side*(width*.5+.015),.36,z);group.add(wheelGroup);
      const tire=new THREE.Mesh(new THREE.CylinderGeometry(.355,.355,.265,40,1),tireMat);
      tire.rotation.z=Math.PI/2;wheelGroup.add(tire);tire.castShadow=true;
      const rim=new THREE.Mesh(new THREE.CylinderGeometry(.245,.245,.282,32,1),rimMat);
      rim.rotation.z=Math.PI/2;wheelGroup.add(rim);
      const sideRing=new THREE.Mesh(new THREE.TorusGeometry(.252,.018,8,36),makeMat(0x313a3c,.36,.78));
      sideRing.rotation.y=Math.PI/2;sideRing.position.x=side*.145;wheelGroup.add(sideRing);
      const hub=new THREE.Mesh(new THREE.CylinderGeometry(.075,.075,.29,20),chrome);
      hub.rotation.z=Math.PI/2;wheelGroup.add(hub);
      for(let spoke=0;spoke<8;spoke++){
        const a=spoke/8*Math.PI*2;
        const bar=new THREE.Mesh(new THREE.BoxGeometry(.035,.22,.045),chrome);
        bar.position.set(side*.15,Math.sin(a)*.115,Math.cos(a)*.115);
        bar.rotation.x=-a;wheelGroup.add(bar);
      }
      const brake=new THREE.Mesh(new THREE.BoxGeometry(.065,.25,.18),makeMat(0x8f3437,.56,.14));
      brake.position.set(side*.09,.03,.08);wheelGroup.add(brake);
      wheelRefs.push(wheelGroup);
    }
  }
  group.userData.wheels=wheelRefs.slice(wheelStart,wheelStart+4);
  return group;
}

function createPerson(){
  const g=new THREE.Group();
  const skin=new THREE.MeshStandardMaterial({color:0xb98267,roughness:.88});
  const clothes=new THREE.MeshStandardMaterial({color:0x334c58,roughness:.9});
  const pants=makeMat(0x252e34,.94);
  const shoes=makeMat(0x15191b,.9);
  const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.245,.62,6,12),clothes);
  torso.position.y=1.34;torso.scale.set(1.12,1.0,.88);g.add(torso);
  const pelvis=new THREE.Mesh(new THREE.SphereGeometry(.22,16,12),pants);
  pelvis.position.y=.88;pelvis.scale.set(1,.72,.86);g.add(pelvis);
  const neck=new THREE.Mesh(new THREE.CylinderGeometry(.075,.085,.16,12),skin);neck.position.y=1.82;g.add(neck);
  const head=new THREE.Mesh(new THREE.SphereGeometry(.19,20,16),skin);head.position.y=2.05;head.scale.set(.88,1.08,.9);g.add(head);
  const nose=new THREE.Mesh(new THREE.SphereGeometry(.045,10,8),skin);nose.position.set(0,2.03,-.17);nose.scale.set(.72,1,.8);g.add(nose);
  const hair=new THREE.Mesh(new THREE.SphereGeometry(.195,16,12),makeMat(0x24201e,.98));
  hair.position.set(0,2.15,.015);hair.scale.set(1,.62,1);g.add(hair);
  const legs=[],arms=[],knees=[],elbows=[];
  for(const side of [-1,1]){
    const hip=new THREE.Group();hip.position.set(side*.135,.88,0);g.add(hip);legs.push(hip);
    const thigh=new THREE.Mesh(new THREE.CapsuleGeometry(.095,.38,5,10),pants);thigh.position.y=-.23;hip.add(thigh);
    const knee=new THREE.Group();knee.position.y=-.46;hip.add(knee);knees.push(knee);
    const shin=new THREE.Mesh(new THREE.CapsuleGeometry(.072,.36,5,9),pants);shin.position.y=-.19;knee.add(shin);
    const foot=new THREE.Mesh(new RoundedBoxGeometry(.14,.11,.29,3,.035),shoes);foot.position.set(0,-.4,-.085);knee.add(foot);
    const shoulder=new THREE.Group();shoulder.position.set(side*.30,1.62,0);g.add(shoulder);arms.push(shoulder);
    const upper=new THREE.Mesh(new THREE.CapsuleGeometry(.075,.31,5,9),clothes);upper.position.y=-.19;shoulder.add(upper);
    const elbow=new THREE.Group();elbow.position.y=-.39;shoulder.add(elbow);elbows.push(elbow);
    const forearm=new THREE.Mesh(new THREE.CapsuleGeometry(.06,.29,5,9),skin);forearm.position.y=-.16;elbow.add(forearm);
    const hand=new THREE.Mesh(new THREE.SphereGeometry(.064,10,8),skin);hand.position.y=-.32;elbow.add(hand);
  }
  g.userData={legs,arms,knees,elbows,torso,head,phase:0,walking:false};
  g.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
  return g;
}

function createTraffic(){
  const colors=[0xc7c9c2,0x334d62,0x8f343e,0x9e9b8b,0x283d3b,0x777b7d,0x496a76,0x9b7347,0x65727a,0xd1c4a6,0x50565a,0x8b3e31];
  const roads=[-300,-200,-100,0,100,200,300];
  for(let i=0;i<28;i++){
    const style=i%3;
    const ai=createCar(colors[(i*5)%colors.length],.9,style);
    const road=roads[i%roads.length];
    const dir=i%2===0?-1:1;
    const lane=(i%2===0?-3.2:3.2);
    const z=-440+((i*137)%880);
    ai.position.set(road+lane,0,z);
    ai.rotation.y=dir<0?0:Math.PI;
    scene.add(ai);
    traffic.push({mesh:ai,dir,speed:7.5+(i%6)*1.25,axis:'z'});
  }
}

function createBeacon(){
  beacon=new THREE.Group();
  const pos=missions[0].pos;
  beacon.position.set(pos.x,0,pos.z);
  const beamMat=new THREE.MeshBasicMaterial({color:0xff78a4,transparent:true,opacity:0.14,side:THREE.DoubleSide,depthWrite:false});
  const beam=addMesh(new THREE.CylinderGeometry(0.5,5,19,24,1,true),beamMat,beacon,0,9.5,0);
  const ringMat=new THREE.MeshBasicMaterial({color:0xffa1be,transparent:true,opacity:0.9});
  beaconRing=addMesh(new THREE.TorusGeometry(4.2,0.13,8,48),ringMat,beacon,0,0.25,0);
  beaconRing.rotation.x=Math.PI/2;
  addMesh(new THREE.TorusGeometry(2.3,0.08,8,40),ringMat,beacon,0,0.28,0).rotation.x=Math.PI/2;
  scene.add(beacon);
}


function createWorld(){
  createSkyline();
  const ground=addMesh(new THREE.PlaneGeometry(1250,1250),makeProceduralMaterial(0x9c9886,'ground',51),scene,0,-0.58,0);
  ground.rotation.x=-Math.PI/2;
  createOceanAndBeach();
  createRoads();
  createBuildings();
  createStreetFurniture();
  createTraffic();
  car=createCar(0x1f465e,1);
  car.position.set(0,0,3.2);
  scene.add(car);
  player=createPerson();
  player.position.set(3,0,4.8);
  player.visible=false;
  scene.add(player);
  createBeacon();
  qualityAssetsReady=loadRealisticAssets();
  citySystems=createCitySystems({
    THREE,scene,player,car,
    getPosition:()=>inCar?car.position:player.position,
    isInVehicle:()=>inCar,
    getSpeed:()=>inCar?velocity:0,
    showToast,
    sunLight,
    roadMaterial
  });
}

function prepareVehicleModel(source,dimensions={width:2.05,height:1.25,length:4.63}){
  const model=source.clone(true);
  model.updateMatrixWorld(true);
  let bounds=new THREE.Box3().setFromObject(model);
  let size=bounds.getSize(new THREE.Vector3());

  // Models from the library are authored with their nose on +X or +Z.
  // Our driving code uses -Z as forward, so rotate to that convention explicitly.
  model.rotation.y=size.x>size.z?-Math.PI/2:Math.PI;
  model.updateMatrixWorld(true);
  bounds.setFromObject(model);
  size=bounds.getSize(new THREE.Vector3());

  // Keep every car in real-world metres: supercar 4.63 x 2.09 x 1.19 m,
  // sedan 4.55 x 1.95 x 1.48 m. This prevents a model changing scale by import.
  model.scale.set(
    dimensions.width/Math.max(size.x,0.001),
    dimensions.height/Math.max(size.y,0.001),
    dimensions.length/Math.max(size.z,0.001)
  );
  model.updateMatrixWorld(true);
  bounds.setFromObject(model);
  model.position.x-=(bounds.min.x+bounds.max.x)*0.5;
  model.position.z-=(bounds.min.z+bounds.max.z)*0.5;
  model.position.y-=bounds.min.y;
  model.updateMatrixWorld(true);
  model.traverse((obj)=>{
    if(obj.isMesh){
      obj.castShadow=true;
      obj.receiveShadow=true;
      if(Array.isArray(obj.material))obj.material.forEach(m=>{if(m){m.envMapIntensity=1.1;}});
      else if(obj.material)obj.material.envMapIntensity=1.1;
    }
  });
  return model;
}
function preparePalmModel(source){
  const model=source.clone(true);
  model.updateMatrixWorld(true);
  let bounds=new THREE.Box3().setFromObject(model);
  let size=bounds.getSize(new THREE.Vector3());
  const factor=8.9/Math.max(size.y,0.001);
  model.scale.setScalar(factor);
  model.updateMatrixWorld(true);
  bounds.setFromObject(model);
  model.position.x-=(bounds.min.x+bounds.max.x)*0.5;
  model.position.z-=(bounds.min.z+bounds.max.z)*0.5;
  model.position.y-=bounds.min.y;
  model.updateMatrixWorld(true);
  model.traverse(obj=>{if(obj.isMesh){obj.castShadow=true;obj.receiveShadow=true;}});
  return model;
}
function replaceVisual(target,template){
  if(!target||!template)return;
  target.children.forEach(child=>{child.visible=false;});
  const visual=template.clone(true);
  const wheels=[];
  visual.traverse(obj=>{
    if(obj===visual||!/(wheel|tire|tyre|rim)/i.test(obj.name||''))return;
    let parent=obj.parent,hasWheelAncestor=false;
    while(parent&&parent!==visual){
      if(/(wheel|tire|tyre|rim)/i.test(parent.name||'')){hasWheelAncestor=true;break;}
      parent=parent.parent;
    }
    if(!hasWheelAncestor)wheels.push(obj);
  });
  target.userData.modelWheels=wheels;
  target.add(visual);
}

async function loadCommunityModels(){
  const gltfLoader=new GLTFLoader();
  const sedanUrl='https://files.innerscene.com/library/sedan-car-42109739/75c64c1b3c8b03734314/sedan-original.glb';
  const supercarUrl='https://files.innerscene.com/library/generic-mid-engine-supercar-73f252c5/b41b620d8a8890b1b70a/generic-mid-engine-supercar.glb';
  const palmUrl='https://files.innerscene.com/library/palm-detailed-a8777b8c/6c1f074e83cdb7dbaeae/palm-detailed.glb';
  const [supercar,sedan,palm]=await Promise.allSettled([
    gltfLoader.loadAsync(supercarUrl),
    gltfLoader.loadAsync(sedanUrl),
    gltfLoader.loadAsync(palmUrl)
  ]);

  if(supercar.status==='fulfilled'){
    const template=prepareVehicleModel(supercar.value.scene,{width:2.09,height:1.19,length:4.631});
    replaceVisual(car,template);
  }else console.warn('Modello supercar non disponibile: uso il veicolo di riserva.',supercar.reason);

  if(sedan.status==='fulfilled'){
    const template=prepareVehicleModel(sedan.value.scene,{width:1.95,height:1.48,length:4.55});
    traffic.forEach((item,index)=>{if(index%3===0)replaceVisual(item.mesh,template);});
  }else console.warn('Modello berlina non disponibile: uso i veicoli di riserva.',sedan.reason);

  if(palm.status==='fulfilled'){
    const template=preparePalmModel(palm.value.scene);
    palmGroups.forEach(group=>{
      group.children.forEach(child=>{child.visible=false;});
      group.add(template.clone(true));
    });
  }else console.warn('Modello palma non disponibile: uso la palma procedurale.',palm.reason);
}

function loadRealisticAssets(){
  const loader=new THREE.TextureLoader();
  const textureOptions=(tex,repeatX,repeatY)=>{
    tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
    tex.repeat.set(repeatX,repeatY);
    tex.colorSpace=THREE.SRGBColorSpace;
    tex.anisotropy=8;
    return tex;
  };

  const assetTasks=[loadCommunityModels()];
  assetTasks.push(loader.loadAsync('https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_01/asphalt_01_diff_1k.jpg').then(tex=>{
    textureOptions(tex,85,2);
    roadMaterial.map=tex;
    roadMaterial.needsUpdate=true;
    const vertical=tex.clone();vertical.repeat.set(2,85);vertical.needsUpdate=true;
    roadVerticalMaterial.map=vertical;roadVerticalMaterial.needsUpdate=true;
  }));
  assetTasks.push(loader.loadAsync('https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_01/asphalt_01_nor_gl_1k.jpg').then(tex=>{
    tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
    tex.repeat.set(85,2);
    tex.anisotropy=8;
    roadMaterial.normalMap=tex;
    roadMaterial.normalScale.set(0.65,0.65);
    roadMaterial.needsUpdate=true;
    const vertical=tex.clone();vertical.repeat.set(2,85);vertical.needsUpdate=true;
    roadVerticalMaterial.normalMap=vertical;roadVerticalMaterial.normalScale.set(0.65,0.65);roadVerticalMaterial.needsUpdate=true;
  }));
  assetTasks.push(loader.loadAsync('https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_01/asphalt_01_rough_1k.jpg').then(tex=>{
    tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
    tex.repeat.set(85,2);
    roadMaterial.roughnessMap=tex;
    roadMaterial.needsUpdate=true;
    const vertical=tex.clone();vertical.repeat.set(2,85);vertical.needsUpdate=true;
    roadVerticalMaterial.roughnessMap=vertical;roadVerticalMaterial.needsUpdate=true;
  }));
  assetTasks.push(new RGBELoader().setDataType(THREE.HalfFloatType).loadAsync(
    'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/sunset_jhbcentral_1k.hdr'
  ).then(hdr=>{
    hdr.mapping=THREE.EquirectangularReflectionMapping;
    try{
      const pmrem=new THREE.PMREMGenerator(renderer);
      if(typeof pmrem.compileEquirectangularShader==='function')pmrem.compileEquirectangularShader();
      environmentTarget=pmrem.fromEquirectangular(hdr);
      scene.environment=environmentTarget.texture;
      hdr.dispose();
      pmrem.dispose();
    }catch(err){
      console.warn('PMREM non disponibile su questo backend: uso direttamente l’HDRI.',err);
      scene.environment=hdr;
    }
    scene.environmentIntensity=0.82;
  }));
  qualityAssetsReady=Promise.allSettled(assetTasks);
  return qualityAssetsReady;
}
function updateMission(){
  const m=missions[missionIndex];
  $('mission-title').textContent=m.title;
  $('mission-copy').textContent=m.copy;
  $('mission-progress').style.width=(missionIndex/missions.length*100+8)+'%';
  beacon.position.set(m.pos.x,0,m.pos.z);
  showToast('NUOVO OBIETTIVO · '+String(missionIndex+1).padStart(2,'0'));
}

function showToast(text){
  const el=$('toast');el.textContent=text;el.classList.add('show');toastTimer=2.6;
}
function updateDistrict(x,z){
  let name='DOWNTOWN';
  if(x>50&&x<120)name='OCEAN DRIVE';
  else if(x<-50)name='PALM HEIGHTS';
  else if(z<-55)name='ARTS DISTRICT';
  else if(z>55)name='THE PORT';
  $('district').textContent=name;
  $('coords').textContent=(25.7617-z*0.00006).toFixed(4)+'° N · '+(80.1918+x*0.00008).toFixed(4)+'° W';
}


function updateMinimap(x,z){
  const c=$('minimap'),ctx=c.getContext('2d');
  const w=c.width,h=c.height,cx=w/2,cy=h/2;
  ctx.clearRect(0,0,w,h);
  ctx.save();ctx.beginPath();ctx.arc(cx,cy,108,0,Math.PI*2);ctx.clip();
  ctx.fillStyle='#102c34';ctx.fillRect(0,0,w,h);
  const scale=0.205;
  ctx.strokeStyle='rgba(202,218,205,.48)';ctx.lineWidth=5;
  for(let k=-4;k<=4;k++){
    ctx.beginPath();ctx.moveTo(cx+(k*100-x)*scale,-20);ctx.lineTo(cx+(k*100-x)*scale,240);ctx.stroke();
    ctx.beginPath();ctx.moveTo(-20,cy+(k*100-z)*scale);ctx.lineTo(240,cy+(k*100-z)*scale);ctx.stroke();
  }
  ctx.fillStyle='#2a7c7c';ctx.fillRect(cx+(410-x)*scale,0,12,220);
  ctx.fillStyle='rgba(255,209,173,.75)';
  for(let i=0;i<28;i++){
    const px=cx+((i*29)%190-95-x*scale),pz=cy+((i*47)%190-95-z*scale);
    ctx.fillRect(px,pz,2.5,2.5);
  }
  const m=missions[missionIndex].pos;
  ctx.fillStyle='#ff83a8';ctx.beginPath();ctx.arc(cx+(m.x-x)*scale,cy+(m.z-z)*scale,5,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle='rgba(255,131,168,.5)';ctx.lineWidth=1;ctx.beginPath();ctx.arc(cx+(m.x-x)*scale,cy+(m.z-z)*scale,10,0,Math.PI*2);ctx.stroke();
  ctx.translate(cx,cy);ctx.rotate(yaw);
  ctx.fillStyle='#8ffff0';ctx.beginPath();ctx.moveTo(0,-10);ctx.lineTo(6,7);ctx.lineTo(0,4);ctx.lineTo(-6,7);ctx.closePath();ctx.fill();
  ctx.restore();
}
function setCamera(dt,target,rotation){
  const offset=new THREE.Vector3(Math.sin(rotation)*16,7.4,Math.cos(rotation)*16);
  if(!inCar)offset.set(0,5.4,10.5);
  const desired=target.clone().add(offset);
  camera.position.lerp(desired,1-Math.pow(0.001,dt));
  const look=target.clone().add(new THREE.Vector3(0,inCar?1.9:1.45,0));
  camera.lookAt(look);
}
function toggleVehicle(){
  if(inCar){
    inCar=false;player.visible=true;
    player.position.set(car.position.x+2.8,0,car.position.z+1);
    velocity*=0.3;
    $('speed').textContent='000';$('gear').textContent='P';
    $('controls-hint').innerHTML='<span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> MUOVITI</span><span><kbd>SHIFT</kbd> CORRI</span><span><kbd>E</kbd> GUIDA</span>';
    showToast('SEI SCESO DAL VEICOLO');
  }else{
    if(player.position.distanceTo(car.position)<8){
      inCar=true;player.visible=false;velocity=0;
      $('gear').textContent='D';
      $('controls-hint').innerHTML='<span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> GUIDA</span><span><kbd>SHIFT</kbd> TURBO</span><span><kbd>SPACE</kbd> FRENO A MANO</span><span><kbd>E</kbd> SCENDI</span><span><kbd>ESC</kbd> PAUSA</span>';
      showToast('MOTORE ACCESO');
    }else showToast('AVVICINATI AL VEICOLO');
  }
}

function updatePlayer(dt){
  if(inCar){
    const throttle=keys.KeyW?1:0;
    const brake=keys.KeyS?1:0;
    const turbo=keys.ShiftLeft||keys.ShiftRight;
    const handbrake=keys.Space;
    const boost=turbo&&nitro>0&&throttle;
    const maxSpeed=boost?43:31;
    if(throttle)velocity+= (boost?31:19)*dt;
    if(brake)velocity-= (velocity>0?32:13)*dt;
    if(!throttle&&!brake)velocity*=Math.pow(0.982,dt*60);
    if(handbrake)velocity*=Math.pow(0.91,dt*60);
    velocity=THREE.MathUtils.clamp(velocity,-10,maxSpeed);
    const steer=(keys.KeyA?1:0)-(keys.KeyD?1:0);
    yaw+=steer*dt*(0.75+Math.min(Math.abs(velocity)/18,1.7))*(velocity<0?-1:1);
    if(boost)nitro=Math.max(0,nitro-24*dt);else nitro=Math.min(100,nitro+8*dt);
    car.rotation.y=yaw;
    const oldCarX=car.position.x, oldCarZ=car.position.z;
    car.position.x-=Math.sin(yaw)*velocity*dt;
    car.position.z-=Math.cos(yaw)*velocity*dt;
    if(car.userData.wheels)car.userData.wheels.forEach(w=>w.rotation.x-=velocity*dt/0.36);
    if(car.userData.modelWheels)car.userData.modelWheels.forEach(w=>w.rotation.x-=velocity*dt/0.36);
    car.position.x=THREE.MathUtils.clamp(car.position.x,-440,440);
    car.position.z=THREE.MathUtils.clamp(car.position.z,-440,440);
    const carHit=obstacles.some(o=>Math.abs(car.position.x-o.x)<o.hw+1.45&&Math.abs(car.position.z-o.z)<o.hd+2.35);
    if(carHit){car.position.x=oldCarX;car.position.z=oldCarZ;velocity*=-0.22;showToast('ATTENZIONE · OSTACOLO');}
    car.position.y=0;
    const target=car.position.clone();
    setCamera(dt,target,yaw);
    $('speed').textContent=String(Math.round(Math.abs(velocity)*3.6)).padStart(3,'0');
    $('gear').textContent=velocity<-.4?'R':(velocity<.4?'N':'D');
    $('nitro').style.width=nitro+'%';
    updateDistrict(car.position.x,car.position.z);
    const dist=car.position.distanceTo(missions[missionIndex].pos);
    if(dist<12){
      missionIndex=(missionIndex+1)%missions.length;
      updateMission();
    }
    if(!inCar)return;
  }else{
    const forward=(keys.KeyW?1:0)-(keys.KeyS?1:0);
    const side=(keys.KeyD?1:0)-(keys.KeyA?1:0);
    const speed=(keys.ShiftLeft||keys.ShiftRight)?12:7;
    const oldPlayerX=player.position.x, oldPlayerZ=player.position.z;
    const dir=new THREE.Vector3(side,0,-forward);
    if(dir.lengthSq()>0){dir.normalize().applyAxisAngle(new THREE.Vector3(0,1,0),yaw);player.position.addScaledVector(dir,speed*dt);}
    player.position.x=THREE.MathUtils.clamp(player.position.x,-440,440);
    player.position.z=THREE.MathUtils.clamp(player.position.z,-440,440);
    const playerHit=obstacles.some(o=>Math.abs(player.position.x-o.x)<o.hw+0.45&&Math.abs(player.position.z-o.z)<o.hd+0.45);
    if(playerHit){player.position.x=oldPlayerX;player.position.z=oldPlayerZ;}
    player.rotation.y=Math.atan2(dir.x,dir.z)+Math.PI;
    const walking=dir.lengthSq()>0;
    const gaitPhase=clock.elapsedTime*7.2;
    const rig=player.userData;
    if(rig&&rig.legs){
      rig.legs.forEach((hip,j)=>{
        const swing=Math.sin(gaitPhase+j*Math.PI);
        hip.rotation.x=walking?swing*.43:0;
        rig.knees[j].rotation.x=walking?Math.max(0,-swing)*.72:0;
      });
      rig.arms.forEach((arm,j)=>{
        arm.rotation.x=walking?-Math.sin(gaitPhase+j*Math.PI)*.34:0;
        rig.elbows[j].rotation.x=walking?.18+Math.max(0,Math.sin(gaitPhase+j*Math.PI))*.24:0;
      });
      rig.torso.position.y=1.34+(walking?Math.abs(Math.sin(gaitPhase*2))*.025:0);
    }
    setCamera(dt,player.position.clone(),0);
    updateDistrict(player.position.x,player.position.z);
    if(player.position.distanceTo(missions[missionIndex].pos)<12){
      missionIndex=(missionIndex+1)%missions.length;updateMission();
    }
    $('interaction').classList.toggle('hidden',player.position.distanceTo(car.position)>8);
    $('speed').textContent='---';$('gear').textContent='ON';
    car.position.y=0;
  }
  const pos=inCar?car.position:player.position;
  updateMinimap(pos.x,pos.z);
}

function updateWorld(dt,time){
  if(oceanSurface && frameCount%3===0){
    const position=oceanSurface.geometry.attributes.position;
    const base=oceanSurface.userData.basePositions;
    for(let i=0;i<position.count;i++){
      const x=base[i*3],y=base[i*3+1];
      position.array[i*3+2]=Math.sin(x*0.035+time*0.9)*0.18+Math.cos(y*0.028-time*0.7)*0.14;
    }
    position.needsUpdate=true;
    oceanSurface.geometry.computeVertexNormals();
  }
  if(beacon){
    beacon.children[0].material.opacity=0.1+Math.sin(time*2.3)*0.045;
    beaconRing.rotation.z+=dt*0.7;
    beaconRing.scale.setScalar(1+Math.sin(time*2.5)*0.08);
  }
  oceanWaves.forEach((w,i)=>{w.position.z+=Math.sin(time*0.7+i)*dt*0.7;if(w.position.z>170)w.position.z=-170;});
  traffic.forEach(t=>{
    t.mesh.position.z+=t.dir*t.speed*dt;
    if(t.mesh.userData.wheels)t.mesh.userData.wheels.forEach(w=>w.rotation.x-=t.dir*t.speed*dt/0.355);\n    if(t.mesh.userData.modelWheels)t.mesh.userData.modelWheels.forEach(w=>w.rotation.x-=t.dir*t.speed*dt/0.36);
    if(t.mesh.position.z>135)t.mesh.position.z=-135;
    if(t.mesh.position.z<-135)t.mesh.position.z=135;
  });
  if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)$('toast').classList.remove('show');}
}


function tuneRenderResolution(dt){
  perfElapsed+=dt;
  perfFrames++;
  if(perfFrames<90)return;
  const avg=perfElapsed/perfFrames;
  let next=adaptivePixelRatio;
  if(avg>0.022)next=Math.max(0.78,adaptivePixelRatio-0.12);
  else if(avg<0.014)next=Math.min(Math.min(window.devicePixelRatio||1,1.25),adaptivePixelRatio+0.05);
  if(Math.abs(next-adaptivePixelRatio)>0.02){
    adaptivePixelRatio=next;
    renderer.setPixelRatio(adaptivePixelRatio);
    renderer.setSize(window.innerWidth,window.innerHeight,false);
  }
  perfElapsed=0;
  perfFrames=0;
}
function animate(){
  requestAnimationFrame(animate);
  if(paused||!renderer||rayTracingActive)return;
  const dt=Math.min(clock.getDelta(),0.04);
  const time=clock.elapsedTime;
  updatePlayer(dt);
  updateWorld(dt,time);
  if(citySystems)citySystems.update(dt,time);
  renderer.render(scene,camera);
  tuneRenderResolution(dt);
  frameCount++;
}
function renderRayTracingFrame(){
  if(!rayTracingActive||!rayTracer)return;
  rayTracer.renderSample();
  requestAnimationFrame(renderRayTracingFrame);
}

function resize(){
  if(!renderer||!camera)return;
  camera.aspect=window.innerWidth/window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(adaptivePixelRatio);
  renderer.setSize(window.innerWidth,window.innerHeight,false);
  if(rayTracingActive&&rayTracer)rayTracer.updateCamera();
}

async function startGame(){
  if(started)return;
  started=true;
  boot.classList.add('hidden');
  loading.classList.remove('hidden');
  $('load-progress').style.width='12%';
  $('load-label').textContent='INIZIALIZZAZIONE GRAFICA...';
  try{
    await initRenderer();
    $('load-progress').style.width='32%';
    $('load-label').textContent=rayTracingAvailable?'PREPARAZIONE SCENA WEBGPU...':'PREPARAZIONE SCENA WEBGL 2...';
    initScene();
    $('load-progress').style.width='52%';
    $('load-label').textContent='GENERAZIONE DELLA CITTÀ...';
    createWorld();
    $('load-progress').style.width='88%';
    window.addEventListener('resize',resize);
    resize();
    updateMission();
    $('load-progress').style.width='100%';
    $('raytrace').disabled=!rayTracingAvailable;
    $('raytrace').title=rayTracingAvailable
      ? 'Ray tracing/path tracing GPU · P · ferma la simulazione e calcola riflessi e luce con raggi reali'
      : 'Ray tracing richiede WebGPU, non disponibile in questo browser o su questa GPU';
    setTimeout(()=>{
      loading.classList.add('hidden');
      hud.classList.remove('hidden');
      paused=false;
      clock.start();
      animate();
      showToast(rayTracingAvailable?'VICE COAST · WEBGPU READY':'VICE COAST · PBR MODE');
    },350);
  }catch(err){
    console.error(err);
    showError('Errore durante la creazione della scena 3D: '+(err&&err.message?err.message:'errore sconosciuto'));
  }
}
async function toggleRayTracing(){
  if(!started||rayTracingBuilding)return;
  if(rayTracingActive){
    rayTracer.pause=true;
    rayTracingActive=false;
    if(skyDome)skyDome.visible=true;
    $('raytrace').classList.remove('active');
    $('raytrace').innerHTML='<b>RT</b><small>FOTO</small>';
    paused=false;
    clock.getDelta();
    showToast('RAY TRACING OFF · GUIDA ATTIVA');
    requestAnimationFrame(animate);
    return;
  }
  if(!rayTracingAvailable){
    showToast('RAY TRACING NON DISPONIBILE · SERVE WEBGPU');
    return;
  }

  paused=true;
  rayTracingBuilding=true;
  $('raytrace').classList.add('active');
  $('raytrace').innerHTML='<b>RT</b><small>BUILD...</small>';
  showToast('RAY TRACING · PREPARAZIONE DELLA SCENA');
  try{
    await qualityAssetsReady;
    if(skyDome)skyDome.visible=false;
    if(!rayTracer){
      rayTracer=new WebGPUPathTracer(renderer);
      rayTracer.setBVHWorker(GenerateMeshBVHWorker);
      rayTracer.maxBounces=6;
      rayTracer.frameBudget=70000;
      rayTracer.renderScale=0.76;
      rayTracer.maxSamples=96;
      rayTracer.addEventListener('progress',event=>{
        if(rayTracingBuilding&&event.stage==='building'){
          showToast('RAY TRACING · BVH '+Math.round(event.progress*100)+'%');
        }
      });
    }
    await rayTracer.setScene(scene,camera);
    rayTracer.pause=false;
    rayTracingBuilding=false;
    rayTracingActive=true;
    $('raytrace').innerHTML='<b>RT</b><small>ON</small>';
    showToast('PATH TRACING GPU · 96 CAMPIONI');
    requestAnimationFrame(renderRayTracingFrame);
  }catch(err){
    console.error('Ray tracing WebGPU non avviato:',err);
    rayTracingBuilding=false;
    rayTracingActive=false;
    if(skyDome)skyDome.visible=true;
    $('raytrace').classList.remove('active');
    $('raytrace').innerHTML='<b>RT</b><small>FOTO</small>';
    paused=false;
    clock.getDelta();
    requestAnimationFrame(animate);
    showToast('RAY TRACING NON AVVIATO · CONTROLLA WEBGPU');
  }
}
function pauseGame(){
  if(!started)return;
  paused=true;pauseScreen.classList.remove('hidden');
}
function resumeGame(){
  pauseScreen.classList.add('hidden');paused=false;clock.getDelta();
}

$('play').addEventListener('click',startGame);
$('pause').addEventListener('click',pauseGame);
$('resume').addEventListener('click',resumeGame);
$('restart').addEventListener('click',()=>location.reload());
$('raytrace').addEventListener('click',toggleRayTracing);

window.addEventListener('keydown',(e)=>{
  if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();
  keys[e.code]=true;
  if(e.code==='Escape'&&started){if(paused)resumeGame();else pauseGame();}
  if(e.code==='KeyE'&&started&&!paused&&!rayTracingActive&&!e.repeat)toggleVehicle();
  if(e.code==='KeyP'&&started&&!e.repeat)toggleRayTracing();
});
window.addEventListener('keyup',(e)=>{keys[e.code]=false;});
window.addEventListener('blur',()=>{Object.keys(keys).forEach(k=>keys[k]=false);});
