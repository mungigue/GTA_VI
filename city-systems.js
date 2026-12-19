import * as THREE from 'three';

const SAVE_KEY = 'vice-coast-living-city-v1';
const PROFILES = [
  {id:'nina',name:'Nina Alvarez',age:31,job:'Paramedica',home:'Ocean Drive',shift:7,style:0,temper:0.72,memory:'nitida',marital:'Sposata',bio:'Lavora al pronto soccorso del distretto costiero. Si prende cura di tutti, ma non sopporta i prepotenti.'},
  {id:'darius',name:'Darius Cole',age:42,job:'Meccanico',home:'Little Havana',shift:9,style:1,temper:0.48,memory:'nitida',marital:'Divorziato',bio:'Gestisce una piccola officina. Ha un debito con un fornitore e sogna di riaprire il suo vecchio garage.'},
  {id:'elena',name:'Elena Moretti',age:67,job:'Barista e proprietaria',home:'Art Deco Quarter',shift:6,style:2,temper:0.63,memory:'sfumata',marital:'Vedova',bio:'Conosce quasi tutti nel quartiere. La sua memoria a volte confonde i dettagli, ma non dimentica mai come la fai sentire.'},
  {id:'marcus',name:'Marcus Reed',age:34,job:'Agente di polizia fuori servizio',home:'Downtown',shift:14,style:3,temper:0.86,memory:'nitida',marital:'Fidanzato',bio:'È fuori servizio, ma osserva sempre quello che succede. Crede nelle seconde possibilità, non nelle minacce.'},
  {id:'sofia',name:'Sofia Chen',age:27,job:'Giornalista',home:'Arts District',shift:10,style:4,temper:0.68,memory:'brillante',marital:'Single',bio:'Raccoglie storie per un giornale indipendente. Tiene un archivio di tutto quello che vede in città.'},
  {id:'leon',name:'Leon Baptiste',age:55,job:'Tassista',home:'Little Haiti',shift:5,style:5,temper:0.53,memory:'nitida',marital:'Sposato',bio:'Guida da venticinque anni e conosce ogni scorciatoia. È generoso con chi rispetta la città.'},
  {id:'isabel',name:'Isabel Torres',age:38,job:'Avvocata',home:'Financial District',shift:8,style:6,temper:0.59,memory:'brillante',marital:'Separata',bio:'Difende piccoli imprenditori e conosce le procedure legali meglio di chiunque altro.'},
  {id:'jay',name:'Jay Parker',age:24,job:'Studente e rider',home:'South Beach',shift:16,style:7,temper:0.33,memory:'discontinua',marital:'Single',bio:'Consegna cibo in bici e filma video per i social. Si lascia impressionare facilmente.'},
  {id:'rosa',name:'Rosa Bennett',age:74,job:'Pensionata',home:'Palm Heights',shift:8,style:8,temper:0.71,memory:'sfumata',marital:'Vedova',bio:'Vive qui da una vita. Alcuni ricordi recenti le sfuggono, ma ricorda con precisione la sua giovinezza.'},
  {id:'andre',name:'Andre Wallace',age:46,job:'Portuale',home:'The Port',shift:19,style:9,temper:0.44,memory:'nitida',marital:'Sposato',bio:'Lavora di notte al porto. Conosce turni, carichi e persone che preferirebbero restare anonime.'},
  {id:'maya',name:'Maya Patel',age:29,job:'Chef',home:'Ocean Drive',shift:11,style:10,temper:0.61,memory:'brillante',marital:'Relazione complicata',bio:'È la chef di un locale sul lungomare. Cerca sempre nuovi ingredienti e nuove opportunità.'},
  {id:'vic',name:'Victor Hayes',age:61,job:'Imprenditore',home:'Palm Heights',shift:9,style:11,temper:0.28,memory:'nitida',marital:'Sposato',bio:'Possiede diversi immobili. È prudente, molto attento al denaro e abituato a negoziare.'}
];

const COLORS = [0x34566a,0x76513d,0x9a6756,0x263e48,0x8c4c58,0x475f4d,0x6a587b,0x9b8056,0x59666e,0x385d67,0x7d6654,0x5a5960];
const ANCHORS = [
  [7,20],[-18,27],[14,31],[23,18],[-28,-12],[31,-24],[-35,35],[42,8],
  [-112,18],[108,-22],[205,24],[395,8]
];

function loadSave() {
  try { return JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'); }
  catch (_) { return {}; }
}
function clamp(v,min,max){return Math.max(min,Math.min(max,v));}
function money(n){return new Intl.NumberFormat('it-IT',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(n);}
function clockText(minutes){
  const m=((Math.floor(minutes)%1440)+1440)%1440;
  return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
}
function esc(s){
  return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

export function createCitySystems({THREE:Three=THREE,scene,player,car,getPosition,isInVehicle,getSpeed=()=>0,showToast=()=>{},sunLight,roadMaterial}){
  const saved=loadSave();
  let cash=Number.isFinite(saved.cash)?saved.cash:1450;
  let bank=Number.isFinite(saved.bank)?saved.bank:8200;
  let wanted=Number.isFinite(saved.wanted)?saved.wanted:0;
  let simMinutes=Number.isFinite(saved.simMinutes)?saved.simMinutes:17*60+42;
  let elapsed=0,weatherClock=0,saveClock=0,dispatchClock=-1,policeCooldown=0,heatClock=0;
  let weather=saved.weather||'Sereno';
  let activeCitizen=null,phoneOpen=false,phoneTab='home',lastNearest=null;
  let social=[...(saved.social||[])];
  let feedClock=0;
  const known=new Set(saved.known||[]);
  const records=saved.records||{};
  const memories=saved.memories||{};
  const citizens=[];
  const root=document.createElement('div');
  root.id='vc-layer';
  document.body.appendChild(root);

  const css=[
    '#vc-layer{position:absolute;inset:0;z-index:4;pointer-events:none;font-family:Manrope,Arial,sans-serif;color:#f4f7f5}',
    '#vc-topline{position:absolute;top:105px;right:32px;display:flex;align-items:center;gap:8px;pointer-events:none}',
    '.vc-pill{padding:9px 12px;background:rgba(9,20,27,.76);border:1px solid rgba(206,239,231,.16);backdrop-filter:blur(12px);font-size:8px;letter-spacing:.13em;font-weight:800;color:#d7e5df}',
    '.vc-pill b{color:#7df3df;font-size:10px;margin-right:5px}',
    '.vc-pill.danger b{color:#ff789b}',
    '#vc-phone-toggle{position:absolute;right:32px;bottom:175px;pointer-events:auto;border:1px solid rgba(120,243,228,.55);background:rgba(8,22,29,.82);color:#85f3df;padding:11px 15px;font-size:8px;font-weight:900;letter-spacing:.16em;cursor:pointer;backdrop-filter:blur(12px)}',
    '#vc-interact{position:absolute;left:50%;bottom:31%;transform:translateX(-50%);display:flex;align-items:center;gap:9px;padding:10px 14px;background:rgba(6,17,23,.84);border:1px solid rgba(120,243,228,.4);font-size:8px;letter-spacing:.15em;font-weight:900;pointer-events:auto;white-space:nowrap;cursor:pointer;box-shadow:0 12px 35px #0005}',
    '#vc-interact kbd{padding:4px 7px;border:1px solid #ffffff55;font:800 10px Manrope;color:#8fffee}',
    '.vc-hidden{display:none!important}',
    '#vc-phone{position:absolute;right:32px;bottom:45px;width:340px;max-height:min(610px,76vh);background:linear-gradient(160deg,rgba(18,34,42,.97),rgba(7,16,22,.98));border:1px solid rgba(142,239,222,.28);box-shadow:0 25px 90px #0009;backdrop-filter:blur(20px);pointer-events:auto;overflow:hidden}',
    '.vc-phone-head{display:flex;justify-content:space-between;align-items:center;padding:17px 18px;border-bottom:1px solid #ffffff17}',
    '.vc-phone-brand{font:900 23px/1 "Barlow Condensed",sans-serif;letter-spacing:-.03em}.vc-phone-brand i{font-style:normal;color:#7df3df}',
    '.vc-phone-sub{font-size:7px;letter-spacing:.2em;color:#9eb4b1;margin-top:5px}',
    '.vc-close{border:0;background:#ffffff12;color:#dce7e4;font-size:17px;width:30px;height:30px;cursor:pointer}',
    '.vc-tabs{display:grid;grid-template-columns:repeat(4,1fr);border-bottom:1px solid #ffffff17}',
    '.vc-tabs button{border:0;background:transparent;color:#9fb0ad;padding:12px 2px;font-size:8px;font-weight:900;letter-spacing:.09em;cursor:pointer}',
    '.vc-tabs button.active{color:#83f3df;box-shadow:inset 0 -2px #83f3df}',
    '.vc-phone-content{padding:16px 18px;overflow:auto;max-height:430px}',
    '.vc-overline{font-size:8px;letter-spacing:.2em;color:#86ead8;font-weight:900;margin-bottom:10px}',
    '.vc-balance{font:800 35px/1 "Barlow Condensed",sans-serif;margin:4px 0 15px}',
    '.vc-muted{font-size:10px;line-height:1.6;color:#9fb0ad}',
    '.vc-stat-row{display:flex;justify-content:space-between;padding:11px 0;border-top:1px solid #ffffff12;font-size:10px;color:#bfceca}',
    '.vc-stat-row strong{color:#f5f6f1}',
    '.vc-actions{display:flex;gap:7px;margin-top:14px}',
    '.vc-action{flex:1;padding:10px 8px;border:1px solid #7df3df4d;background:#7df3df12;color:#93f8e6;font-size:8px;font-weight:900;letter-spacing:.1em;cursor:pointer}',
    '.vc-entry{padding:12px 0;border-bottom:1px solid #ffffff12}',
    '.vc-entry strong{display:block;font-size:11px;color:#f3f6f2;margin-bottom:4px}',
    '.vc-entry small{display:block;color:#86ead8;font-size:8px;letter-spacing:.1em;margin-bottom:5px}',
    '.vc-entry p{margin:0;color:#aabbb6;font-size:9px;line-height:1.55}',
    '.vc-chip{display:inline-block;margin:4px 4px 0 0;padding:4px 7px;background:#ffffff0b;border:1px solid #ffffff14;font-size:7px;color:#b9c9c4;letter-spacing:.08em}',
    '.vc-feed{padding:12px 0;border-bottom:1px solid #ffffff12}',
    '.vc-feed strong{font-size:9px;color:#8cf3df}.vc-feed p{font-size:10px;line-height:1.55;color:#d6e0db;margin:5px 0}.vc-feed small{font-size:7px;color:#8ea29e;letter-spacing:.12em}',
    '#vc-chat{position:absolute;left:32px;bottom:32px;width:min(410px,calc(100vw - 64px));height:min(495px,72vh);display:flex;flex-direction:column;background:linear-gradient(160deg,rgba(17,34,43,.97),rgba(7,16,22,.98));border:1px solid rgba(142,239,222,.3);box-shadow:0 24px 80px #000a;backdrop-filter:blur(20px);pointer-events:auto;overflow:hidden}',
    '.vc-chat-head{padding:15px 17px;border-bottom:1px solid #ffffff17;display:flex;justify-content:space-between;align-items:center}',
    '.vc-chat-name{font:800 22px/1 "Barlow Condensed",sans-serif}.vc-chat-meta{font-size:7px;color:#91aaa4;letter-spacing:.14em;margin-top:5px}',
    '#vc-chat-log{flex:1;overflow:auto;padding:15px 14px;display:flex;flex-direction:column;gap:9px}',
    '.vc-msg{max-width:88%;padding:10px 12px;font-size:10px;line-height:1.55;border:1px solid #ffffff13;background:#ffffff0a;color:#dbe4df;white-space:pre-wrap}',
    '.vc-msg.player{align-self:flex-end;background:#77ead51c;border-color:#77ead53d;color:#dcfff7}',
    '.vc-msg.npc{align-self:flex-start;border-radius:0 10px 10px 10px}',
    '.vc-msg small{display:block;font-size:7px;letter-spacing:.1em;color:#8da39e;margin-bottom:4px}',
    '.vc-chat-form{padding:12px;border-top:1px solid #ffffff17;display:flex;gap:7px}',
    '.vc-chat-form textarea{resize:none;flex:1;min-width:0;height:48px;background:#071219;border:1px solid #ffffff20;color:#f3f7f4;padding:9px;font:10px Manrope;outline:none}',
    '.vc-chat-form textarea:focus{border-color:#7df3df88}',
    '.vc-chat-form button{width:63px;border:0;background:#7df3df;color:#10242a;font-size:8px;font-weight:900;letter-spacing:.1em;cursor:pointer}',
    '.vc-empty{padding:20px 0;text-align:center;color:#91a49f;font-size:9px;line-height:1.7}',
    '.vc-section-title{font:800 16px "Barlow Condensed",sans-serif;letter-spacing:.08em;margin:4px 0 10px}',
    '@media(max-width:700px){#vc-topline{top:67px;right:12px;gap:4px}.vc-pill{padding:7px 8px;font-size:7px}#vc-phone-toggle{right:12px;bottom:150px;padding:9px 11px}#vc-phone{right:10px;bottom:10px;width:min(340px,calc(100vw - 20px));max-height:78vh}#vc-chat{left:10px;bottom:10px;width:calc(100vw - 20px);height:min(440px,70vh)}}'
  ].join('');
  const style=document.createElement('style');style.textContent=css;document.head.appendChild(style);

  root.innerHTML=[
    '<div id="vc-topline"><div class="vc-pill"><b id="vc-time">17:42</b><span id="vc-weather">SERENO</span></div><div class="vc-pill"><b id="vc-cash">$1.450</b>CONTANTI</div><div class="vc-pill danger"><b id="vc-wanted">☆☆☆☆☆</b>RICERCATO</div></div>',
    '<button id="vc-phone-toggle" type="button">▣ SMARTPHONE · TAB</button>',
    '<button id="vc-interact" class="vc-hidden" type="button"><kbd>F</kbd><span id="vc-interact-label">PARLA CON IL CITTADINO</span></button>',
    '<section id="vc-phone" class="vc-hidden"><header class="vc-phone-head"><div><div class="vc-phone-brand">VICE<i>OS</i></div><div class="vc-phone-sub">RETE CITTADINA · 5G</div></div><button class="vc-close" data-action="phone-close">×</button></header><nav class="vc-tabs"><button data-tab="home" class="active">HOME</button><button data-tab="dossier">DOSSIER</button><button data-tab="bank">BANCA</button><button data-tab="social">SOCIAL</button></nav><div id="vc-phone-content" class="vc-phone-content"></div></section>',
    '<section id="vc-chat" class="vc-hidden"><header class="vc-chat-head"><div><div id="vc-chat-name" class="vc-chat-name">CITTADINO</div><div id="vc-chat-meta" class="vc-chat-meta">CONVERSAZIONE IN CORSO</div></div><button class="vc-close" data-action="chat-close">×</button></header><div id="vc-chat-log"></div><form id="vc-chat-form" class="vc-chat-form"><textarea id="vc-chat-input" maxlength="320" placeholder="Parla liberamente..."></textarea><button type="submit">INVIA ↗</button></form></section>'
  ].join('');

  const $=id=>document.getElementById(id);
  const position=()=>getPosition?getPosition():(isInVehicle&&isInVehicle()?car.position:player.position);
  const playerName='Tu';
  const weatherNames=['Sereno','Foschia umida','Pioggia tropicale','Nuvoloso'];
  const citizensSaved=saved.citizens||{};
  let rain=null, rainPositions=null, police=null, policeLights=[];
  let nearestDistance=Infinity;
  let weatherIndex=Math.max(0,weatherNames.indexOf(weather));
  let toastLock=0;

  function persist(){
    const citizenState={};
    citizens.forEach(c=>citizenState[c.id]={known:known.has(c.id),trust:c.trust,fear:c.fear,respect:c.respect,anger:c.anger,gratitude:c.gratitude,robbed:c.robbed,interactions:c.interactions,history:(records[c.id]||[]).slice(-40)});
    try{
      localStorage.setItem(SAVE_KEY,JSON.stringify({cash,bank,wanted,simMinutes,weather,known:[...known],records,memories,social:social.slice(-25),citizens:citizenState}));
    }catch(_){}
  }
  function post(author,message,tag='CITY FEED'){
    social.unshift({author,message,tag,time:clockText(simMinutes)});
    social=social.slice(0,25);
    if(phoneOpen&&phoneTab==='social')renderPhone();
    persist();
  }
  function addRecord(c,who,text){
    if(!records[c.id])records[c.id]=[];
    records[c.id].push({who,text,time:clockText(simMinutes)});
    records[c.id]=records[c.id].slice(-80);
  }
  function updateTop(){
    $('vc-time').textContent=clockText(simMinutes);
    $('vc-weather').textContent=weather.toUpperCase();
    $('vc-cash').textContent=money(cash);
    $('vc-wanted').textContent='★'.repeat(wanted)+'☆'.repeat(5-wanted);
    $('vc-wanted').parentElement.style.opacity=wanted?'1':'.65';
  }

  function buildPerson(c,index){
    const g=new Three.Group();
    g.name='citizen-'+c.id;
    const skinPalette=[0x8c5744,0xb9795e,0xd4a17e,0x654332,0xe0b18e,0xa96f55,0x9b694f,0x704b3a,0xc58a68,0x4f342b,0xe8c19c,0x93604c];
    const clothingPalette=[0x34566a,0x76513d,0x9a6756,0x263e48,0x8c4c58,0x475f4d,0x6a587b,0x9b8056,0x59666e,0x385d67,0x7d6654,0x5a5960,0x667b83,0x8a6e53,0x5b6b54,0x9b5550,0x405e78,0x7a7c7d];
    const pantsPalette=[0x252d35,0x39404a,0x55483d,0x1d3038,0x3f3d48,0x48483d,0x273b4a,0x615347];
    const hairPalette=[0x211c1a,0x473026,0x17191b,0x72563c,0x9b7650,0x2d2925,0x51483e,0x292d32];
    const skin=new Three.MeshStandardMaterial({color:skinPalette[index%skinPalette.length],roughness:.88});
    const clothes=new Three.MeshStandardMaterial({color:clothingPalette[(index*7)%clothingPalette.length],roughness:.9});
    const pants=new Three.MeshStandardMaterial({color:pantsPalette[(index*3)%pantsPalette.length],roughness:.94});
    const shoes=new Three.MeshStandardMaterial({color:index%5===0?0x5b5147:0x171b1d,roughness:.9});
    const hairMat=new Three.MeshStandardMaterial({color:hairPalette[(index*5)%hairPalette.length],roughness:.98});
    const bodyType=index%4;
    const torso=new Three.Mesh(new Three.CapsuleGeometry(bodyType===1?.235:.255,bodyType===2?.66:.60,7,12),clothes);
    torso.position.y=1.34;torso.scale.set(bodyType===2?1.12:.96,1,bodyType===3?1.02:.88);g.add(torso);
    const pelvis=new Three.Mesh(new Three.SphereGeometry(.22,16,12),pants);
    pelvis.position.y=.88;pelvis.scale.set(1,.72,.86);g.add(pelvis);
    const neck=new Three.Mesh(new Three.CylinderGeometry(.065,.085,.16,12),skin);neck.position.y=1.82;g.add(neck);
    const head=new Three.Mesh(new Three.SphereGeometry(.19,20,16),skin);
    head.position.y=2.045;head.scale.set(bodyType===1?.92:.86,bodyType===2?1.14:1.04,.91);g.add(head);
    const nose=new Three.Mesh(new Three.SphereGeometry(.044,10,8),skin);
    nose.position.set(0,2.035,-.171);nose.scale.set(.72,1.05,.82);g.add(nose);
    for(const side of [-1,1]){
      const ear=new Three.Mesh(new Three.SphereGeometry(.052,10,8),skin);
      ear.position.set(side*.179,2.04,-.005);ear.scale.set(.62,1,.75);g.add(ear);
    }
    const hairStyle=index%5;
    if(hairStyle===0){
      const hair=new Three.Mesh(new Three.SphereGeometry(.197,16,12),hairMat);
      hair.position.set(0,2.16,.025);hair.scale.set(1,.58,1.03);g.add(hair);
    }else if(hairStyle===1){
      const hair=new Three.Mesh(new Three.SphereGeometry(.205,14,12),hairMat);
      hair.position.set(0,2.14,.005);hair.scale.set(1,.83,1);g.add(hair);
      for(let k=0;k<5;k++){
        const curl=new Three.Mesh(new Three.SphereGeometry(.064,8,7),hairMat);
        const a=k/5*Math.PI*2;curl.position.set(Math.cos(a)*.14,2.21,.02+Math.sin(a)*.12);g.add(curl);
      }
    }else if(hairStyle===2){
      const hair=new Three.Mesh(new Three.CapsuleGeometry(.085,.24,4,8),hairMat);
      hair.position.set(0,2.18,.15);hair.scale.set(1,1,1.25);g.add(hair);
    }else if(hairStyle===3){
      const hair=new Three.Mesh(new Three.SphereGeometry(.19,14,12),hairMat);
      hair.position.set(0,2.13,.055);hair.scale.set(1,.47,1.15);g.add(hair);
      const bun=new Three.Mesh(new Three.SphereGeometry(.105,10,8),hairMat);
      bun.position.set(0,2.17,.22);g.add(bun);
    }else{
      const hair=new Three.Mesh(new Three.SphereGeometry(.185,14,10),hairMat);
      hair.position.set(0,2.16,.025);hair.scale.set(.96,.38,.98);g.add(hair);
    }
    const legs=[],arms=[],knees=[],elbows=[];
    for(const side of [-1,1]){
      const hip=new Three.Group();hip.position.set(side*.135,.88,0);g.add(hip);legs.push(hip);
      const thigh=new Three.Mesh(new Three.CapsuleGeometry(.092,.39,5,9),pants);thigh.position.y=-.23;hip.add(thigh);
      const knee=new Three.Group();knee.position.y=-.46;hip.add(knee);knees.push(knee);
      const shin=new Three.Mesh(new Three.CapsuleGeometry(.069,.36,5,9),pants);shin.position.y=-.19;knee.add(shin);
      const foot=new Three.Mesh(new Three.CapsuleGeometry(.065,.18,4,8),shoes);
      foot.rotation.x=Math.PI/2;foot.scale.set(1,.76,1.15);foot.position.set(0,-.39,-.075);knee.add(foot);
      const shoulder=new Three.Group();shoulder.position.set(side*.30,1.62,0);g.add(shoulder);arms.push(shoulder);
      const upper=new Three.Mesh(new Three.CapsuleGeometry(.075,.31,5,9),clothes);upper.position.y=-.19;shoulder.add(upper);
      const elbow=new Three.Group();elbow.position.y=-.39;shoulder.add(elbow);elbows.push(elbow);
      const forearm=new Three.Mesh(new Three.CapsuleGeometry(.06,.29,5,9),index%3===0?clothes:skin);
      forearm.position.y=-.16;elbow.add(forearm);
      const hand=new Three.Mesh(new Three.SphereGeometry(.064,10,8),skin);hand.position.y=-.32;elbow.add(hand);
    }
    if(index%4===0){
      const collar=new Three.Mesh(new Three.CylinderGeometry(.105,.12,.12,12),clothes);
      collar.position.y=1.77;g.add(collar);
    }
    if(index%6===1){
      const cap=new Three.Mesh(new Three.SphereGeometry(.205,14,8,0,Math.PI*2,0,Math.PI*.48),hairMat);
      cap.position.set(0,2.19,.01);g.add(cap);
      const brim=new Three.Mesh(new Three.CylinderGeometry(.17,.17,.025,20),hairMat);
      brim.scale.set(1,.7,1.2);brim.position.set(0,2.13,-.055);g.add(brim);
    }
    if(index%7===3){
      const bag=new Three.Mesh(new Three.BoxGeometry(.27,.42,.15),new Three.MeshStandardMaterial({color:0x303a3d,roughness:.9}));
      bag.position.set(0,1.24,.25);g.add(bag);
    }
    g.scale.setScalar(.92+(index%7)*.025);
    g.userData={legs,arms,knees,elbows,torso,head,phase:index*.93,walking:false};
    g.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
    return g;
  }

  const FIRST_NAMES=['Amara','Noah','Camila','Ethan','Zoe','Mateo','Layla','Javier','Aaliyah','Luca','Naomi','Diego','Mila','Eli','Valentina','Adrian','Imani','Theo','Sienna','Rafael','Jade','Gabriel','Maya','Owen','Kiara','Nico','Elise','Malik','Sofia','Andre'];
  const LAST_NAMES=['Brooks','Rivera','Bennett','Sullivan','Cruz','Morgan','Hayes','Patel','Foster','Reyes','Washington','Kim','Mitchell','Diaz','Cooper','Price','Campbell','Ward','Ramirez','Turner','Collins','Parker','Young','Morris','Scott','Torres','Gray','Baker','Kelly','Howard'];
  const JOBS=['Cameriera','Musicista','Architetto','Addetto alla sicurezza','Infermiera','Studente','Commessa','Corriere','Fotografa','Elettricista','Cuoco','Agente immobiliare','Pescatore','Designer','Autista'];
  const HOMES=['Downtown','Little Havana','Ocean Drive','Arts District','Palm Heights','The Port','Little Haiti','South Beach','Financial District'];
  const citizenProfiles=[...PROFILES];
  for(let n=0;n<28;n++){
    const template=PROFILES[n%PROFILES.length];
    const job=JOBS[(n*7)%JOBS.length],home=HOMES[(n*5+2)%HOMES.length];
    citizenProfiles.push({
      ...template,id:'resident-'+String(n+1).padStart(2,'0'),
      name:FIRST_NAMES[(n*7)%FIRST_NAMES.length]+' '+LAST_NAMES[(n*11)%LAST_NAMES.length],
      age:21+(n*7)%49,job,home,style:12+n,shift:(n*3)%24,
      temper:.32+((n*17)%58)/100,memory:n%3===0?'sfumata':'nitida',
      marital:['Single','Sposato','Separata','Relazione stabile','Vedovo'][n%5],
      bio:'Vive e lavora a '+home+'. '+job+' di professione, conosce bene le abitudini del quartiere e ha una propria routine quotidiana.'
    });
  }
  function sidewalkRoute(index){
    const horizontal=index%2===0;
    const lineIndex=((index*5+Math.floor(index/3))%9)-4;
    const line=lineIndex*100;
    const lineHalf=Math.abs(lineIndex)%2===0?9:6.75;
    const side=Math.floor(index/2)%2===0?-1:1;
    const lane=line+side*(lineHalf+5.2);
    const blockIndex=((index*7+Math.floor(index/9))%8)-4;
    const nextIndex=blockIndex+1;
    const start=blockIndex*100+(Math.abs(blockIndex)%2===0?9:6.75)+2.5;
    const end=nextIndex*100+(Math.abs(nextIndex)%2===0?9:6.75)-2.5;
    const t=((index*37)%101)/100;
    const along=start+t*(end-start);
    return horizontal
      ?{x:along,z:lane,axis:'x',lane,routeMin:start,routeMax:end}
      :{x:lane,z:along,axis:'z',lane,routeMin:start,routeMax:end};
  }
  citizenProfiles.forEach((base,i)=>{
    const memory=citizensSaved[base.id]||{};
    const route=sidewalkRoute(i);
    const c={
      ...base,
      x:route.x,z:route.z,targetX:route.x,targetZ:route.z,
      routeAxis:route.axis,lane:route.lane,routeMin:route.routeMin,routeMax:route.routeMax,
      trust:Number.isFinite(memory.trust)?memory.trust:26,
      fear:Number.isFinite(memory.fear)?memory.fear:0,
      respect:Number.isFinite(memory.respect)?memory.respect:10,
      anger:Number.isFinite(memory.anger)?memory.anger:0,
      gratitude:Number.isFinite(memory.gratitude)?memory.gratitude:0,
      robbed:!!memory.robbed,interactions:Number.isFinite(memory.interactions)?memory.interactions:0,
      known:known.has(base.id)||!!memory.known,
      speed:.72+(i%6)*.12,phase:i*1.77,wait:1+(i%5)*.8,action:'routine',model:null,
      voiceIndex:(i*5+(base.style||0))%6,dialogueCount:0,relationship:'Sconosciuto'
    };
    if(c.known)known.add(c.id);
    c.model=buildPerson(c,i);c.model.position.set(c.x,0,c.z);scene.add(c.model);citizens.push(c);
  });

  function createPolice(){
    const group=new Three.Group();
    const bodyMat=new Three.MeshStandardMaterial({color:0xe8e8e2,roughness:.65});
    const blueMat=new Three.MeshStandardMaterial({color:0x172b42,roughness:.55});
    const blackMat=new Three.MeshStandardMaterial({color:0x151a1e,roughness:.75});
    const body=new Three.Mesh(new Three.BoxGeometry(2.05,.68,4.5),bodyMat);body.position.y=.72;group.add(body);
    const hood=new Three.Mesh(new Three.BoxGeometry(1.95,.32,1.35),blueMat);hood.position.set(0,1.02,-1.35);group.add(hood);
    const cabin=new Three.Mesh(new Three.BoxGeometry(1.62,.75,2.05),blueMat);cabin.position.set(0,1.35,.15);group.add(cabin);
    const roof=new Three.Mesh(new Three.BoxGeometry(1.1,.08,.28),blackMat);roof.position.set(0,1.76,.08);group.add(roof);
    for(const x of [-.42,.42]){
      const red=new Three.Mesh(new Three.BoxGeometry(.28,.11,.18),new Three.MeshBasicMaterial({color:0xff273f}));red.position.set(x,1.83,.08);group.add(red);policeLights.push(red);
      const blue=new Three.Mesh(new Three.BoxGeometry(.28,.11,.18),new Three.MeshBasicMaterial({color:0x2d80ff}));blue.position.set(-x,1.83,.08);group.add(blue);policeLights.push(blue);
    }
    for(const x of [-.85,.85])for(const z of [-1.48,1.48]){
      const wheel=new Three.Mesh(new Three.CylinderGeometry(.34,.34,.22,16),blackMat);wheel.rotation.z=Math.PI/2;wheel.position.set(x,.36,z);group.add(wheel);
    }
    group.visible=false;group.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});scene.add(group);return group;
  }
  police=createPolice();

  function createRain(){
    const count=440;
    rainPositions=new Float32Array(count*3);
    for(let i=0;i<count;i++){
      rainPositions[i*3]=(Math.random()-.5)*95;
      rainPositions[i*3+1]=Math.random()*38+2;
      rainPositions[i*3+2]=(Math.random()-.5)*95;
    }
    const geo=new Three.BufferGeometry();geo.setAttribute('position',new Three.BufferAttribute(rainPositions,3));
    const mat=new Three.PointsMaterial({color:0xb8e6ed,size:.075,transparent:true,opacity:.48,depthWrite:false});
    rain=new Three.Points(geo,mat);rain.visible=false;scene.add(rain);
  }
  createRain();

  function relationship(c){
    if(c.fear>72)return 'Terrificato';
    if(c.anger>68)return 'Rivale';
    if(c.trust>82&&c.gratitude>50)return 'Alleato';
    if(c.trust>72)return 'Amico';
    if(c.respect>72)return 'Alleato';
    if(c.trust>48)return 'Conoscente';
    if(c.fear>30)return 'Diffidente';
    return 'Conoscente';
  }
  function mood(c){
    if(c.fear>70)return 'PAURA';
    if(c.anger>58)return 'RABBIA';
    if(c.gratitude>55)return 'GRATITUDINE';
    if(c.trust>70)return 'FIDUCIA';
    if(c.temper<.3)return 'PRUDENZA';
    return 'NEUTRALE';
  }
  function reveal(c){
    if(!known.has(c.id)){
      known.add(c.id);c.known=true;
      memories[c.id]={profile:c.memory,firstMeeting:clockText(simMinutes),age:c.age};
      post(c.name,'Ho incontrato qualcuno di nuovo in città.','NUOVO CONTATTO');
      showToast('NUOVO CONTATTO · '+c.name.toUpperCase());
    }
    c.interactions++;
    c.relationship=relationship(c);
    persist();
  }
  function recordConversation(c,who,text){
    addRecord(c,who,text);
    if(who==='player')c.interactions++;
    if(phoneOpen&&phoneTab==='dossier')renderPhone();
    persist();
  }
  function appendBubble(who,text,meta){
    const log=$('vc-chat-log');
    const div=document.createElement('div');
    div.className='vc-msg '+(who==='player'?'player':'npc');
    div.innerHTML='<small>'+esc(meta|| (who==='player'?playerName:activeCitizen.name))+'</small>'+esc(text);
    log.appendChild(div);log.scrollTop=log.scrollHeight;
  }
  function openChat(c){
    if(!c)return;
    activeCitizen=c;reveal(c);
    $('vc-chat-name').textContent=c.name;
    $('vc-chat-meta').textContent=c.job.toUpperCase()+' · '+c.home.toUpperCase()+' · '+mood(c);
    $('vc-chat').classList.remove('vc-hidden');
    $('vc-interact').classList.add('vc-hidden');
    $('vc-chat-log').innerHTML='';
    const history=records[c.id]||[];
    if(history.length){
      history.slice(-14).forEach(m=>appendBubble(m.who,m.text,m.who==='player'?'TU':c.name.toUpperCase()));
    }else{
      const greet=c.fear>55?'Ehi, resta a distanza. Non cerco problemi.':c.temper>.75?'Ciao. Tutto bene?':c.job==='Tassista'?'Salve, ti serve un passaggio?':'Ciao, non credo di averti già visto da queste parti.';
      appendBubble('npc',greet,c.name.toUpperCase());
      recordConversation(c,'npc',greet);
    }
    $('vc-chat-input').value='';
    setTimeout(()=>$('vc-chat-input').focus(),60);
  }
  function say(c,text){
    appendBubble('player',text,'TU');
    recordConversation(c,'player',text);
    const answer=respond(c,text);
    window.setTimeout(()=>{
      if(activeCitizen!==c)return;
      appendBubble('npc',answer,c.name.toUpperCase());
      recordConversation(c,'npc',answer);
      $('vc-chat-meta').textContent=c.job.toUpperCase()+' · '+relationship(c).toUpperCase()+' · '+mood(c);
    },180+Math.random()*300);
    persist();
  }
  function changeWanted(level,reason){
    wanted=clamp(Math.max(wanted,level),0,5);
    heatClock=0;dispatchClock=wanted?Math.max(dispatchClock,14+Math.random()*8):-1;
    updateTop();
    if(wanted)post('VICE COAST POLICE',reason+' · livello di attenzione '+wanted+'/5','POLICE SCANNER');
    showToast('RICERCATO · '+wanted+' STELLE');
    persist();
  }
  function callPolice(witness,reason){
    if(wanted===0)changeWanted(1,reason);
    post(witness.name,'Ho avvisato la polizia. Non era una situazione normale.','TESTIMONE');
    dispatchClock=18+Math.random()*9;
    witness.action='calling';witness.wait=5;
    showToast(witness.name.toUpperCase()+' STA CHIAMANDO LA POLIZIA');
  }
  function nearbyWitnesses(except){
    const p=position();
    return citizens.filter(c=>c!==except&&Math.hypot(c.x-p.x,c.z-p.z)<54);
  }
  function robbery(c){
    if(c.robbed){c.fear=clamp(c.fear+8,0,100);return c.name+' ti riconosce e indietreggia. Non ha altro da darti.';}
    const amount=Math.round(65+Math.random()*180);
    const take=Math.min(amount,Math.max(0,Math.round(150+Math.random()*100)));
    cash+=take;c.robbed=true;c.fear=clamp(c.fear+58,0,100);c.trust=clamp(c.trust-55,0,100);c.anger=clamp(c.anger+35,0,100);
    updateTop();changeWanted(2,'Rapina segnalata da un testimone');
    const witnesses=nearbyWitnesses(c);
    const caller=witnesses.find(w=>w.temper>.43)||witnesses[0];
    if(caller)callPolice(caller,'Richiesta di intervento');
    c.action='flee';c.wait=1;
    post(c.name,'Qualcuno ha appena rapinato una persona vicino a me!','SEGNALAZIONE');
    return 'Va bene, prendi i contanti. Sono '+money(take)+'. Ti prego, non farmi del male.';
  }
  const VOICES=[
    {prefix:['Senti, ','Te la metto così: ','Guarda, '],suffix:['',' Non complicarla.',' Questo è quanto.']},
    {prefix:['Oh, ','Sai una cosa? ','A dire il vero, '],suffix:['',' Mi fa piacere parlarne.',' Comunque, buona giornata.']},
    {prefix:['Per essere precisi, ','Direi che ','A mio avviso, '],suffix:['',' È una questione di prospettiva.',' Spero chiarisca le cose.']},
    {prefix:['Non so se dovrei dirtelo, ma ','Tra noi, ','Te lo dico sottovoce: '],suffix:['',' Non ripeterlo in giro.',' Meglio non attirare attenzioni.']},
    {prefix:['Allora, ','Mi è capitato proprio ieri: ','Da queste parti, '],suffix:['',' Potrei andare avanti per ore.',' La città è piena di storie.']},
    {prefix:['Ah, bella domanda. ','Se devo essere sincero, ','Beh, '],suffix:['',' Non prendermi troppo sul serio.',' Ci siamo capiti.']}
  ];
  const INTERESTS=['la musica dal vivo','le auto d’epoca','il basket','la cucina di strada','la fotografia notturna','la pesca all’alba','i vecchi film','il design','il ballo','le passeggiate sul lungomare'];
  const HOBBIES=['colleziono vinili','mi alleno quando stacco','fotografo i palazzi storici','cucino per gli amici','riparo oggetti che gli altri buttano','seguo il campionato locale','vado a pescare nel weekend','suono in un piccolo gruppo','studio architettura e urbanistica','faccio volontariato'];
  function choose(c,items,salt=0){
    if(!items.length)return '';
    const hash=String(c.id).split('').reduce((sum,ch)=>sum+ch.charCodeAt(0),0);
    const index=(hash+(c.dialogueCount||0)*7+salt*13+c.interactions*3)%items.length;
    return items[index];
  }
  function voice(c,lines,salt=0,withCadence=true){
    const line=choose(c,lines,salt);
    if(!withCadence)return line;
    const style=VOICES[c.voiceIndex%VOICES.length];
    return choose(c,style.prefix,salt+2)+line+choose(c,style.suffix,salt+5);
  }
  function neighborhoodNote(c){
    const notes={
      'Downtown':'Qui cambiano gli affitti ogni sei mesi e i cantieri spuntano da un giorno all’altro.',
      'Little Havana':'La sera si sente musica dalle finestre e i bar restano pieni fino a tardi.',
      'Ocean Drive':'Il lungomare è bellissimo, ma trovare parcheggio nel fine settimana è un’impresa.',
      'Arts District':'Tra gallerie, murales e locali nuovi, ogni isolato sembra avere una storia diversa.',
      'Palm Heights':'È più tranquillo, ma tutti sanno sempre cosa succede nella strada accanto.',
      'The Port':'Al porto i turni notturni cambiano il ritmo di tutto il quartiere.',
      'Little Haiti':'I negozi di famiglia tengono vivo il quartiere, anche quando le strade sono vuote.',
      'South Beach':'La gente viene per divertirsi e poi si dimentica che qui qualcuno ci vive davvero.',
      'Financial District':'Di giorno tutti corrono; dopo le sei sembra quasi una città diversa.'
    };
    return notes[c.home]||'Questo quartiere ha un carattere tutto suo, basta fermarsi ad ascoltare.';
  }
  function workDetail(c){
    const job=String(c.job||'').toLowerCase();
    if(/paramedic|infermier|medic/.test(job))return 'I turni al pronto soccorso sono imprevedibili: non sai mai quando arriverà la prossima chiamata.';
    if(/meccanic|elettric/.test(job))return 'Il mio lavoro è capire cosa non funziona prima che qualcuno si faccia male o resti a piedi.';
    if(/giornal|fotograf/.test(job))return 'Mi interessa quello che succede quando nessuno pensa di essere osservato.';
    if(/tass|autista|corrier|rider/.test(job))return 'Passo la giornata in strada. Impari a riconoscere il traffico dal rumore, prima ancora di vederlo.';
    if(/avvocat/.test(job))return 'Le persone arrivano da me quando le cose sono già diventate complicate. Cerco di rimettere ordine.';
    if(/agente|sicurezza/.test(job))return 'Non è tutto come sembra da fuori. La parte difficile è capire quando intervenire e quando ascoltare.';
    if(/chef|cuoc|camerier|barista/.test(job))return 'La cucina non perdona la distrazione. Nei momenti di punta capisci chi sa lavorare in squadra.';
    if(/musicist|designer|architett/.test(job))return 'Cerco di lasciare un segno mio, anche se in questa città tutto cambia velocemente.';
    if(/portual|pescator/.test(job))return 'Il mare decide gli orari più di qualsiasi capo. Qui si lavora con il tempo e con la pazienza.';
    if(/student/.test(job))return 'Studio quando riesco e lavoro per pagarmi le spese. Non è semplice tenere insieme tutto.';
    if(/imprend|immobiliar/.test(job))return 'Ogni decisione è un rischio. Se non conosci le persone con cui tratti, prima o poi lo paghi.';
    return c.bio||'È un lavoro che mi tiene occupato più del previsto.';
  }
  function respond(c,raw){
    const t=raw.toLowerCase().trim();
    c.dialogueCount=(c.dialogueCount||0)+1;
    if(!t)return voice(c,['Dimmi pure.','Ti ascolto, che succede?','Vai, sono qui.'],1);
    if(/(che ora|che ore|orario|ora è)/.test(t)){
      const hour=Math.floor(simMinutes/60)%24;
      const context=hour<6?'La città a quest’ora è quasi irriconoscibile.':hour<12?'La mattina qui parte sempre troppo in fretta.':hour<18?'Il traffico sta aumentando con la fine dei turni.':'Le luci si accendono e il quartiere cambia faccia.';
      return voice(c,['Sono le '+clockText(simMinutes)+'. '+context,clockText(simMinutes)+', per l’esattezza. '+context,'Guarda l’ora: '+clockText(simMinutes)+'. '+context],2);
    }
    if(/(meteo|piove|tempo fuori|caldo|temperatura)/.test(t)){
      const detail=weather.toLowerCase().includes('pioggia')?'Le strade diventano scivolose e la visibilità cala.':weather.toLowerCase().includes('foschia')?'Con questa foschia si fa fatica a vedere oltre l’incrocio.':'Per ora si sta bene fuori, ma sulla costa il tempo cambia in fretta.';
      return voice(c,['Adesso è '+weather.toLowerCase()+'. '+detail,'Direi '+weather.toLowerCase()+'. '+detail,'Ho dato un’occhiata fuori: '+weather.toLowerCase()+'. '+detail],3);
    }
    if(/(rapin|dammi i soldi|svuota le tasche|portafoglio)/.test(t))return robbery(c);
    if(/(ti uccido|ti ammazzo|ti faccio male|ti sparo|minacci)/.test(t)){
      c.fear=clamp(c.fear+35,0,100);c.trust=clamp(c.trust-28,0,100);
      const witnesses=nearbyWitnesses(c);
      if(witnesses.length)callPolice(witnesses[0],'Minaccia denunciata da un cittadino');else changeWanted(1,'Minaccia in luogo pubblico');
      c.action='flee';c.wait=1;
      return voice(c.fear>70?['Va bene, calmati. Non voglio problemi, mi allontano.','Non avvicinarti. Prendi quello che vuoi, ma lasciami stare.','Ti prego, non fare sciocchezze.']:['Fai un passo indietro. Non sto scherzando.','Non mi piace il tono. Stai lontano.','Ho già visto come finisce: non costringermi a chiamare aiuto.'],4);
    }
    const give=t.match(/(?:offro|offri|ti do|ti dò|dare|regalo|pago|pagarti|ecco)\s+(?:\$|€)?\s*(\d{1,6})/);
    if(give){
      const amount=Number(give[1]);
      if(amount>0&&amount<=cash){
        cash-=amount;c.gratitude=clamp(c.gratitude+Math.min(35,amount/8),0,100);c.trust=clamp(c.trust+Math.min(28,amount/12),0,100);
        updateTop();post(c.name,'Qualcuno mi ha aiutato con '+money(amount)+'.','RETE DI CONTATTI');
        return voice(c,amount>250?['Non dovevi farlo. È una somma importante, non la dimenticherò.','Questo cambia parecchio le cose per me. Grazie davvero.','Non so come ricambiare un gesto del genere.']:['Grazie, mi dai una mano concreta.','Lo apprezzo, sul serio.','Non me l’aspettavo. Ti devo un favore.'],5);
      }
      return amount>cash?'Non hai abbastanza contanti con te.':'Non ho capito quanto vuoi offrirmi.';
    }
    if(/(come ti chiami|tu chi sei|il tuo nome|nome hai)/.test(t))
      return voice(c,['Sono '+c.name+'. Ho '+c.age+' anni e lavoro come '+c.job.toLowerCase()+'.','Mi chiamo '+c.name+'. Qui mi conoscono soprattutto per il mio lavoro da '+c.job.toLowerCase()+'.',c.name+'. '+c.age+' anni, residente a '+c.home+'. Il resto lo scoprirai conoscendomi.'],6,false);
    if(/(quanti anni|che età|anni hai)/.test(t))
      return voice(c,['Ne ho '+c.age+'. Abbastanza per aver imparato qualche lezione.','Ho '+c.age+' anni. Non è l’età che mi definisce, comunque.','Sono classe di '+(2026-c.age)+'. Il tempo passa, eh?'],7);
    if(/(che lavoro|cosa fai|di cosa ti occupi|professione)/.test(t))
      return voice(c,[c.job+'. '+workDetail(c),'Lavoro come '+c.job.toLowerCase()+'. '+workDetail(c),'Mi occupo di '+c.job.toLowerCase()+'. '+workDetail(c)],8);
    if(/(dove vivi|dove abiti|casa tua|quartiere)/.test(t))
      return voice(c,['Sto a '+c.home+'. '+neighborhoodNote(c),'Vivo a '+c.home+'. '+neighborhoodNote(c),'Il mio quartiere è '+c.home+'. '+neighborhoodNote(c)],9);
    if(/(sposat|fidanzat|single|relazione|famiglia|figli)/.test(t))
      return voice(c,['La mia situazione? '+c.marital+'. Non è una storia da raccontare in due parole.','Sono '+c.marital.toLowerCase()+'. La vita privata qui è già abbastanza complicata.','Diciamo che sono '+c.marital.toLowerCase()+'. Preferisco conoscere le persone prima di parlare di famiglia.'],10);
    if(/(come stai|tutto bene|come va|ciao|salve|buongiorno|buonasera)/.test(t)){
      if(c.fear>60)return voice(c,['Non proprio. Preferirei che tu mi lasciassi un po’ di spazio.','Sto in allerta da quando sei arrivato. Non cerco guai.','Meglio non avvicinarti troppo, almeno per ora.'],11);
      if(c.gratitude>50)return voice(c,['Meglio da quando ci siamo conosciuti. Come posso ricambiare?','Oggi va decisamente meglio. Mi ricordo di quello che hai fatto.','Bene, e devo anche ringraziare te per questo.'],12);
      return voice(c,['Giornata lunga. '+neighborhoodNote(c),'Non mi lamento. Ho un paio di cose da sistemare prima di sera.','Si va avanti. '+workDetail(c)],13);
    }
    if(/(scusa|mi dispiace|perdon|non volevo)/.test(t)){
      c.anger=clamp(c.anger-22,0,100);c.trust=clamp(c.trust+8,0,100);
      return voice(c,['Apprezzo che tu l’abbia detto. Vediamo cosa succede adesso.','Va bene, accetto le scuse. Ma dammi un motivo per fidarmi.','Non è tutto risolto, però almeno hai avuto il coraggio di parlarne.'],14);
    }
    if(/(polizia|poliziotto|agente|911)/.test(t)){
      if(wanted)return voice(c,['La polizia è già in allerta. Non peggiorare la situazione.','Ho visto una pattuglia poco fa. Ti conviene calmarti.','Non so cosa tu abbia fatto, ma le radio stanno parlando di te.'],15);
      return c.job==='Agente di polizia fuori servizio'
        ?voice(c,['Sono un agente, anche se oggi non porto la divisa. Mantieni la calma.','Conosco le procedure. Se c’è un problema reale, dimmelo chiaramente.'],16)
        :voice(c,['Le pattuglie passano spesso da qui, soprattutto la sera.','Quando serve davvero, non sempre arrivano in tempo.','Se c’è un pericolo concreto, chiama il 911. Io posso testimoniare.'],17);
    }
    if(/(lavoro|assum|soldi|debito|guadagn|affare|contratto)/.test(t)){
      if(/meccanic|elettric/.test(c.job.toLowerCase()))return voice(c,['Portami l’auto e ti faccio un preventivo. Una riparazione semplice parte da 180 dollari.','In officina c’è sempre posto per chi sa lavorare. Prima però fammi vedere il problema.'],18);
      if(/avvocat/.test(c.job.toLowerCase()))return voice(c,['Posso assisterti, ma prima devo capire i fatti e sapere con chi ho a che fare.','Un accordo serio parte da documenti chiari, non da promesse.'],19);
      if(/imprend|immobiliar/.test(c.job.toLowerCase()))return voice(c,['Gli affari si fanno con garanzie e fiducia. Hai una proposta concreta?','Valuto investimenti e collaborazioni, ma non metto soldi su un’intuizione.'],20);
      if(/cuoc|chef|camerier|barista/.test(c.job.toLowerCase()))return voice(c,['Nel mio locale cerco persone affidabili. Passa prima dell’apertura e parliamo.','Se sai lavorare sotto pressione, nel settore della ristorazione c’è sempre bisogno.'],21);
      return voice(c,['Non ho un posto libero adesso, ma posso dirti dove cercano personale: prova a chiedere in '+c.home+'.','Sto cercando di sistemare le mie cose prima di prendere altri impegni.','La città offre occasioni, ma devi conoscere qualcuno che si fidi di te.'],22);
    }
    if(/(aiut|ferit|medic|ambulanz|male)/.test(t)){
      if(/paramedic|infermier/.test(c.job.toLowerCase()))return voice(c,['Sono del pronto soccorso. Dimmi dove si trova la persona ferita e cosa è successo.','Posso aiutare in un’emergenza. Non spostare la persona se sospetti una lesione alla schiena.'],23);
      return voice(c,['Non sono un medico, ma posso indicarti la clinica più vicina a '+c.home+'.','Se è grave, chiama subito i soccorsi. Posso restare qui come testimone.'],24);
    }
    if(/(bella|bellissima|compliment|piacere|simpatic)/.test(t)){
      c.trust=clamp(c.trust+5,0,100);
      return voice(c,['Grazie, è gentile da parte tua.','Non sono abituato a complimenti così diretti.','Mi hai fatto sorridere, lo ammetto.','Apprezzo. Anche tu sembri una persona interessante.'],25);
    }
    if(/(ricord|promess|ultima volta|già parlato)/.test(t)){
      const memory=memories[c.id]||{},last=(records[c.id]||[]).filter(m=>m.who==='player').slice(-2);
      if(c.memory==='sfumata'&&c.interactions>3)return voice(c,['Mi ricordo di te, ma i dettagli mi sfuggono. Dammi un indizio.','Il tuo volto non mi è nuovo. È stata una giornata confusa, però.'],26);
      if(c.memory==='discontinua'&&c.interactions>4)return voice(c,['Aspetta, mi ricordi dove ci siamo conosciuti? Ho avuto una settimana piena.','So di averti già visto, ma non voglio inventare ricordi.'],27);
      return memory.firstMeeting?voice(c,['Certo. La prima volta ci siamo incontrati alle '+memory.firstMeeting+'.','Mi ricordo: era circa le '+memory.firstMeeting+'. L’ultima volta mi avevi chiesto: '+(last[last.length-1]?.text||'parlato del quartiere')+'.'],28):'Non ci conosciamo ancora bene, ma ricordo questa conversazione.';
    }
    if(/(grazie|gentile)/.test(t)){c.gratitude=clamp(c.gratitude+4,0,100);return voice(c,['Figurati. Ogni tanto bisogna darsi una mano.','Non c’è di che. Magari un giorno potrò ricambiare.','Tranquillo, non l’ho fatto per avere qualcosa in cambio.'],29);}
    if(/(cosa ti piace|tempo libero|hobby|passioni|musica|mangi|cibo|sport)/.test(t)){
      const interest=INTERESTS[(c.voiceIndex*3+c.id.length)%INTERESTS.length],hobby=HOBBIES[(c.voiceIndex*5+c.age)%HOBBIES.length];
      return voice(c,['Quando stacco, '+hobby+'. Mi piace anche '+interest+'.','Mi prendo tempo per '+interest+'. Non capita spesso, ma mi aiuta a staccare.','La mia piccola passione è '+interest+'. Fuori dal lavoro '+hobby+'.'],30);
    }
    if(/(quartiere|zona|strada|città|vice coast)/.test(t))return voice(c,[neighborhoodNote(c),'A '+c.home+' la gente si conosce ancora, anche se il quartiere sta cambiando. '+neighborhoodNote(c),'Dipende dall’ora: di giorno '+c.home+' è un posto, la sera ne diventa un altro. '+neighborhoodNote(c)],31);
    if(/(perché|come mai|secondo te|che ne pensi|opinione)/.test(t))return voice(c,[c.bio+' '+neighborhoodNote(c),'Per me conta soprattutto '+(c.temper>.65?'potersi fidare delle persone.':'non farsi trascinare nei problemi degli altri.')+' '+workDetail(c),'Non ho una risposta semplice. '+workDetail(c)],32);
    const generic=[
      ['Non è una domanda che mi fanno spesso. Tu cosa ne pensi?','A essere sincero, oggi ho la testa piena. Di cosa volevi parlare?','Questo mi ricorda una cosa successa al lavoro. '+workDetail(c)],
      ['Sai, a '+c.home+' ho imparato a osservare prima di parlare. '+neighborhoodNote(c),'Non sono del tutto d’accordo, ma capisco il tuo punto.','Mi hai fatto venire in mente '+INTERESTS[(c.voiceIndex+3)%INTERESTS.length]+'.'],
      ['Interessante. Nel mio lavoro vedo spesso il lato meno evidente delle cose. '+workDetail(c),'Dipende da chi lo chiede e da quanto è disposto ad ascoltare.','Non ho una risposta pronta. Preferisco pensarci un momento.'],
      ['Non so ancora se posso fidarmi di te. '+neighborhoodNote(c),'Forse. Ma non voglio parlare troppo di certe cose in strada.','Ho imparato a non raccontare tutto al primo incontro.'],
      ['Questa città è piena di storie. '+c.bio,'Mi è successa una cosa simile la settimana scorsa, ma è una lunga storia.','Aspetta, questa cosa mi ricorda il turno di ieri. '+workDetail(c)],
      ['Ah, se avessi un dollaro per ogni volta che sento questa domanda...','Bella domanda. La risposta cambia a seconda di chi paga il conto.','Potrei risponderti seriamente, ma rovinerei la serata.']
    ];
    return voice(c,generic[c.voiceIndex%generic.length],33);
  }

  function renderPhone(){
    const content=$('vc-phone-content');
    document.querySelectorAll('.vc-tabs button').forEach(b=>b.classList.toggle('active',b.dataset.tab===phoneTab));
    if(phoneTab==='home'){
      content.innerHTML='<div class="vc-overline">VICE COAST · '+esc(clockText(simMinutes))+'</div><div class="vc-section-title">Buona serata, cittadino.</div><p class="vc-muted">La città continua a vivere mentre ti muovi. Le persone che incontri possono ricordare favori, minacce e conversazioni.</p><div class="vc-stat-row"><span>Contanti</span><strong>'+money(cash)+'</strong></div><div class="vc-stat-row"><span>Saldo bancario</span><strong>'+money(bank)+'</strong></div><div class="vc-stat-row"><span>Contatti conosciuti</span><strong>'+known.size+' / '+citizens.length+'</strong></div><div class="vc-stat-row"><span>Livello ricercato</span><strong>'+wanted+' / 5</strong></div><div class="vc-overline" style="margin-top:17px">SUGGERIMENTO</div><p class="vc-muted">Avvicinati a un cittadino e premi F per iniziare una conversazione libera. Usa frasi come “come ti chiami?”, “che lavoro fai?” oppure “ti offro 50”.</p>';
    }else if(phoneTab==='dossier'){
      const list=citizens.filter(c=>known.has(c.id));
      content.innerHTML='<div class="vc-overline">DOSSIER CITTADINI · '+list.length+' PROFILI</div>'+(list.length?list.map(c=>'<div class="vc-entry"><strong>'+esc(c.name)+'</strong><small>'+esc(c.job.toUpperCase())+' · '+c.age+' ANNI · '+esc(c.home.toUpperCase())+'</small><p>'+esc(c.bio)+'</p><span class="vc-chip">'+esc(relationship(c).toUpperCase())+'</span><span class="vc-chip">'+esc(mood(c))+'</span><span class="vc-chip">'+esc(c.marital.toUpperCase())+'</span><div class="vc-actions"><button class="vc-action" data-action="history" data-id="'+c.id+'">CRONOLOGIA</button><button class="vc-action" data-action="contact" data-id="'+c.id+'">PARLA</button></div></div>').join(''):'<div class="vc-empty">Nessun profilo ancora.<br>Conosci qualcuno per aggiungerlo al dossier.</div>');
    }else if(phoneTab==='bank'){
      content.innerHTML='<div class="vc-overline">VICE NATIONAL BANK</div><div class="vc-muted">SALDO DISPONIBILE</div><div class="vc-balance">'+money(bank)+'</div><div class="vc-stat-row"><span>Contanti</span><strong>'+money(cash)+'</strong></div><div class="vc-actions"><button class="vc-action" data-action="deposit">DEPOSITA $100</button><button class="vc-action" data-action="withdraw">PRELEVA $100</button></div><p class="vc-muted" style="margin-top:16px">I contanti sono anonimi. I movimenti bancari possono essere tracciati quando diventano parte di un’indagine.</p>';
    }else{
      content.innerHTML='<div class="vc-overline">SOCIAL · '+social.length+' AGGIORNAMENTI</div>'+(social.length?social.map(p=>'<div class="vc-feed"><strong>'+esc(p.author)+' <span style="color:#829792;font-weight:500">/ '+esc(p.tag)+'</span></strong><p>'+esc(p.message)+'</p><small>'+esc(p.time)+'</small></div>').join(''):'<div class="vc-empty">Nessun nuovo post.</div>');
    }
  }
  function openPhone(tab){
    phoneOpen=true;phoneTab=tab||phoneTab;$('vc-phone').classList.remove('vc-hidden');renderPhone();
  }
  function closePhone(){phoneOpen=false;$('vc-phone').classList.add('vc-hidden');}
  function closeChat(){activeCitizen=null;$('vc-chat').classList.add('vc-hidden');}
  function handlePhoneAction(button){
    const action=button.dataset.action,id=button.dataset.id;
    if(action==='phone-close'){closePhone();return;}
    if(action==='chat-close'){closeChat();return;}
    if(action==='deposit'||action==='withdraw'){
      const amount=100;
      if(action==='deposit'&&cash>=amount){cash-=amount;bank+=amount;showToast('DEPOSITO COMPLETATO · '+money(amount));}
      else if(action==='withdraw'&&bank>=amount){bank-=amount;cash+=amount;showToast('PRELIEVO COMPLETATO · '+money(amount));}
      else showToast('FONDI INSUFFICIENTI');
      updateTop();renderPhone();persist();return;
    }
    if(action==='history'){
      const c=citizens.find(x=>x.id===id);if(!c)return;
      contentHistory(c);return;
    }
    if(action==='contact'){
      const c=citizens.find(x=>x.id===id);if(!c)return;
      closePhone();openChat(c);return;
    }
  }
  function contentHistory(c){
    const history=records[c.id]||[];
    const content=$('vc-phone-content');
    content.innerHTML='<div class="vc-overline">CRONOLOGIA · '+esc(c.name.toUpperCase())+'</div><div class="vc-actions"><button class="vc-action" data-tab="dossier">← DOSSIER</button></div>'+(history.length?history.slice().reverse().map(m=>'<div class="vc-entry"><small>'+esc(m.time)+' · '+(m.who==='player'?'TU':esc(c.name.toUpperCase()))+'</small><p>'+esc(m.text)+'</p></div>').join(''):'<div class="vc-empty">Nessuna conversazione archiviata.</div>');
  }

  function nearestCitizen(){
    const p=position();let best=null,distance=Infinity;
    citizens.forEach(c=>{
      const d=Math.hypot(c.x-p.x,c.z-p.z);
      if(d<distance){distance=d;best=c;}
    });
    nearestDistance=distance;
    return distance<5.8?best:null;
  }
  function interact(){
    const c=nearestCitizen();
    if(c){openChat(c);return;}
    if(isInVehicle&&isInVehicle())showToast('AVVICINATI A UN CITTADINO');
    else showToast('NESSUNO NELLE VICINANZE');
  }

  function updateCitizens(dt,time){
    const p=position();
    citizens.forEach((c,i)=>{
      const playerDistance=Math.hypot(c.x-p.x,c.z-p.z);
      c.wait-=dt;
      if(c.action==='calling'&&c.wait<=0)c.action='routine';
      if(c.action==='flee'){
        const away=c.routeAxis==='x'?Math.sign(c.x-p.x):Math.sign(c.z-p.z);
        const direction=away||((i%2)?1:-1);
        if(c.routeAxis==='x'){c.targetX=clamp(c.x+direction*24,c.routeMin,c.routeMax);c.targetZ=c.lane;}
        else{c.targetZ=clamp(c.z+direction*24,c.routeMin,c.routeMax);c.targetX=c.lane;}
        c.wait=0;c.action='escaping';
      }
      if(c.action==='escaping'&&playerDistance>35)c.action='routine';
      const dx=c.routeAxis==='x'?c.targetX-c.x:0;
      const dz=c.routeAxis==='z'?c.targetZ-c.z:0;
      const dist=Math.hypot(dx,dz);
      if(dist>.35&&c.wait<=0&&c.action!=='calling'){
        const step=Math.min(dist,c.speed*dt*(c.action==='escaping'?1.65:1));
        c.x+=dx/(dist||1)*step;c.z+=dz/(dist||1)*step;
        c.model.rotation.y=Math.atan2(dx,dz);
        c.model.userData.walking=true;
      }else{
        c.model.userData.walking=false;
        if(c.wait<=0&&c.action==='routine'){
          const destination=c.routeMin+Math.random()*(c.routeMax-c.routeMin);
          if(c.routeAxis==='x'){c.targetX=destination;c.targetZ=c.lane;}
          else{c.targetZ=destination;c.targetX=c.lane;}
          c.wait=2.5+Math.random()*5;
        }
      }
      c.model.position.set(c.x,0,c.z);
      c.model.visible=playerDistance<235;
      const phase=time*(3.25+c.speed*.9)+c.phase;
      const gait=c.model.userData.walking?1:0;
      c.model.userData.legs.forEach((leg,j)=>{
        const swing=Math.sin(phase+j*Math.PI);
        leg.rotation.x=swing*.43*gait;
        c.model.userData.knees[j].rotation.x=Math.max(0,-swing)*.72*gait;
      });
      c.model.userData.arms.forEach((arm,j)=>{
        arm.rotation.x=-Math.sin(phase+j*Math.PI)*.34*gait;
        arm.rotation.z=(j===0?-1:1)*.025;
        c.model.userData.elbows[j].rotation.x=(.12+Math.max(0,Math.sin(phase+j*Math.PI))*.28)*gait;
      });
      c.model.userData.torso.position.y=1.34+(gait?Math.abs(Math.sin(phase*2))*.025:0);
      c.model.userData.torso.rotation.z=gait?Math.sin(phase)*.025:0;
      c.model.userData.head.rotation.y=Math.sin(time*.7+c.phase)*.055;
      if(!known.has(c.id)&&playerDistance<2.9&&c.temper<.3&&Math.random()<dt*.1){
        c.model.rotation.y=Math.atan2(p.x-c.x,p.z-c.z);
      }
    });
  }

  function updatePolice(dt){
    if(dispatchClock>=0){dispatchClock-=dt;if(dispatchClock<=0&&!police.visible){
      const p=position();const a=Math.atan2(p.x+70,p.z+70);
      police.position.set(p.x-70,0,p.z-70);police.rotation.y=a;police.visible=true;
      showToast('UNITÀ DI POLIZIA IN ARRIVO');
      post('VICE COAST POLICE','Una pattuglia è stata inviata nella zona.','DISPATCH');
    }}
    if(!police.visible)return;
    const p=position();const dx=p.x-police.position.x,dz=p.z-police.position.z,dist=Math.hypot(dx,dz);
    if(dist>5){
      const step=Math.min(dist,dt*(wanted>=3?18:13));
      police.position.x+=dx/dist*step;police.position.z+=dz/dist*step;
      police.rotation.y=Math.atan2(dx,dz);
    }
    const flash=Math.sin(elapsed*13)>0;
    policeLights.forEach((light,i)=>{light.material.opacity=flash?(i%2===0?1:.22):(i%2===0?.22:1);light.material.transparent=true;});
    if(dist<8&&Math.abs(getSpeed())<5){
      const fine=180*Math.max(1,wanted);
      cash=Math.max(0,cash-fine);wanted=0;dispatchClock=-1;police.visible=false;policeCooldown=60;
      updateTop();showToast('FERMATO · MULTA '+money(fine));
      post('VICE COAST POLICE','Il sospettato è stato fermato e identificato.','POLICE SCANNER');
      persist();
    }
    if(dist>190&&getSpeed()>13)policeCooldown=Math.max(0,policeCooldown-dt);
  }

  function updateWeather(dt,time){
    weatherClock+=dt;feedClock+=dt;
    simMinutes+=dt*1.45;
    if(weatherClock>115){
      weatherClock=0;
      const next=(weatherIndex+1+Math.floor(Math.random()*3))%weatherNames.length;
      weatherIndex=next;weather=weatherNames[next];
      if(rain)rain.visible=weather==='Pioggia tropicale';
      if(roadMaterial){
        roadMaterial.roughness=weather==='Pioggia tropicale'?.34:.88;
        roadMaterial.color.set(weather==='Pioggia tropicale'?0x777e81:0xb1b4b0);
        roadMaterial.needsUpdate=true;
      }
      post('VICE COAST WEATHER','Il tempo sta cambiando: '+weather.toLowerCase()+'.','METEO');
      showToast('METEO · '+weather.toUpperCase());
    }
    if(rain&&rain.visible){
      const p=position();rain.position.set(p.x,0,p.z);
      const attr=rain.geometry.attributes.position;
      for(let i=0;i<attr.count;i++){
        attr.array[i*3+1]-=dt*22;
        attr.array[i*3]+=dt*2.3;
        if(attr.array[i*3+1]<0){attr.array[i*3+1]=28+Math.random()*10;attr.array[i*3+2]=(Math.random()-.5)*95;}
      }
      attr.needsUpdate=true;
    }
    if(sunLight){
      const hour=(simMinutes%1440)/60;
      const daylight=clamp((Math.sin((hour-6)/12*Math.PI)+.15),.12,1);
      sunLight.intensity=1.0+daylight*2.35;
      sunLight.position.set(-190,80+daylight*150,-150);
    }
    if(feedClock>75){
      feedClock=0;
      const c=citizens[Math.floor(Math.random()*citizens.length)];
      const quiet=[
        'Traffico lento verso il centro, scegliete strade alternative.',
        'Qualcuno conosce un buon meccanico aperto a quest’ora?',
        'Il tramonto sul lungomare stasera è incredibile.',
        'Ricordatevi di chiudere l’auto: negli ultimi giorni ci sono stati furti.',
        'Qualcuno ha visto un cane smarrito vicino al porto?'
      ];
      post(c.name,quiet[Math.floor(Math.random()*quiet.length)],'CITY FEED');
    }
    if(wanted>0){
      heatClock+=dt;
      if(heatClock>150&&!police.visible){wanted=Math.max(0,wanted-1);heatClock=0;updateTop();if(!wanted)showToast('ALLERTA RIENTRATA');persist();}
    }
  }

  function update(dt,time){
    elapsed=time;updateCitizens(dt,time);updateWeather(dt,time);updatePolice(dt);
    const near=nearestCitizen();
    if(near!==lastNearest){
      lastNearest=near;
      if(near&&!activeCitizen&&!phoneOpen){
        $('vc-interact-label').textContent=(known.has(near.id)?'PARLA CON '+near.name.toUpperCase():'PARLA CON IL CITTADINO');
        $('vc-interact').classList.remove('vc-hidden');
      }else $('vc-interact').classList.add('vc-hidden');
    }else if(near&&!activeCitizen&&!phoneOpen){
      $('vc-interact').classList.remove('vc-hidden');
    }
    if(activeCitizen){
      const c=activeCitizen;
      if(c.fear>0)c.fear=Math.max(0,c.fear-dt*.012);
      if(c.anger>0)c.anger=Math.max(0,c.anger-dt*.006);
      c.relationship=relationship(c);
    }
    updateTop();
    saveClock+=dt;if(saveClock>18){saveClock=0;persist();}
  }

  function keydown(e){
    const tag=e.target&&e.target.tagName;
    const typing=tag==='INPUT'||tag==='TEXTAREA'||e.target.isContentEditable;
    if(e.code==='Escape'&&(activeCitizen||phoneOpen)){
      e.preventDefault();e.stopPropagation();
      if(activeCitizen)closeChat();else closePhone();
      return;
    }
    if(typing){e.stopPropagation();return;}
    if(e.code==='Tab'){
      e.preventDefault();e.stopPropagation();
      if(phoneOpen)closePhone();else openPhone('home');
    }else if(e.code==='KeyF'&&!e.repeat&&!phoneOpen&&!activeCitizen){
      e.preventDefault();e.stopPropagation();interact();
    }
  }
  function click(e){
    const button=e.target.closest('button');
    if(!button)return;
    if(button.dataset.tab){
      phoneTab=button.dataset.tab;
      if(phoneOpen)renderPhone();
      else if(button.dataset.tab==='dossier')renderPhone();
      return;
    }
    if(button.dataset.action){handlePhoneAction(button);return;}
    if(button.id==='vc-phone-toggle'){phoneOpen?closePhone():openPhone('home');}
    if(button.id==='vc-interact')interact();
  }
  function submit(e){
    e.preventDefault();
    const text=$('vc-chat-input').value.trim();
    if(!activeCitizen||!text)return;
    $('vc-chat-input').value='';say(activeCitizen,text);
  }
  root.addEventListener('click',click);
  $('vc-chat-form').addEventListener('submit',submit);
  document.addEventListener('keydown',keydown,true);
  window.addEventListener('beforeunload',persist);

  social=social.length?social:[
    {author:'VICE COAST WEATHER',message:'Serata calda sul lungomare. Possibili rovesci più tardi.','tag':'METEO',time:clockText(simMinutes)},
    {author:'Jay Parker',message:'Chi conosce una scorciatoia per arrivare al porto senza traffico?','tag':'CITY FEED',time:clockText(simMinutes)},
    {author:'Sofia Chen',message:'Sto raccogliendo testimonianze sul quartiere. Scrivetemi se avete una storia.','tag':'CITY FEED',time:clockText(simMinutes)}
  ];
  updateTop();
  return {
    update,
    interact,
    openPhone:()=>openPhone('home'),
    destroy(){persist();root.remove();style.remove();document.removeEventListener('keydown',keydown,true);window.removeEventListener('beforeunload',persist);}
  };
}
