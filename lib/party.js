/* =====================================================================
   party.js — ミニゲーム共通の土台
   入力（キーボード2人＋パッド4台）、参加画面、ラウンド進行、HUD、
   ロボの見た目と動き、アリーナ、効果音、CPU の基本動作をまとめたもの。
   各ゲームは Party.start({...}) に自分のルールだけを書く。

   読み込みの順番：
   1. 参加画面と入力をすぐに出す（この時点で参加・CPU追加・スタート予約ができる）
   2. 3D ライブラリ（three.js）を後から読み込み、届いたらアリーナを作って表示する
   ===================================================================== */
(function(){
'use strict';
const SELF_SRC=(document.currentScript&&document.currentScript.src)||'';
const THREE_URL='https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
const COL=[0xff4d5e,0x3d7bff,0xffc531,0x2ed39a];
const CSS=['#ff4d5e','#3d7bff','#ffc531','#2ed39a'];
const TXT=['#fff','#fff','#1d1b2e','#1d1b2e'];
const CNAME=['赤','青','黄','緑'];
const KB={
  kbA:{up:'KeyW',down:'KeyS',left:'KeyA',right:'KeyD',dash:'Space',jump:'ShiftLeft'},
  kbB:{up:'ArrowUp',down:'ArrowDown',left:'ArrowLeft',right:'ArrowRight',dash:'Period',jump:'Slash'}
};
const GAME_KEYS=new Set(['Space','ShiftLeft','Period','Slash','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter','NumpadEnter','Escape']);
const BASE={g:-26,accel:36,fric:2.8,maxSpd:8.5,dashSpd:19,dashT:.22,dashCd:1.1,jumpV:9.5,r:.7,bounce:.5,hit:6};

let threePromise=null;
function loadThree(){
  if(window.THREE)return Promise.resolve();
  if(!threePromise)threePromise=new Promise((res,rej)=>{
    const s=document.createElement('script');s.src=THREE_URL;s.async=true;
    s.onload=()=>window.THREE?res():rej(new Error('three missing'));s.onerror=rej;
    document.head.appendChild(s);
  });
  return threePromise;
}

const STYLE=`
:root{color-scheme:light;--ink:#1d1b2e;--panel:#fffdf7;--soft:#f1ebdf;--accent:#ff4d8d}
*{box-sizing:border-box;min-width:0}
html,body{margin:0;height:100%;overflow:hidden}
body{background:#2fa8f5;color:var(--ink);font:16px/1.5 'M PLUS Rounded 1c',system-ui,sans-serif}
#app{position:fixed;inset:0;overflow:hidden;background:var(--sky)}
#app canvas{position:absolute;inset:0;width:100%;height:100%;display:block;opacity:0;transition:opacity .5s}
#app.ready canvas{opacity:1}
#loading{position:absolute;top:0;bottom:0;left:min(422px,40%);right:0;display:grid;place-items:center;pointer-events:none;transition:opacity .4s}
#loading .box{display:flex;flex-direction:column;align-items:center;gap:14px;padding:26px 34px;border-radius:24px;background:rgba(255,253,247,.92);box-shadow:0 8px 0 rgba(29,27,46,.16);text-align:center}
#loading .dots{display:flex;gap:12px;height:44px;align-items:flex-end}
#loading .dots i{width:30px;height:30px;border-radius:50%;box-shadow:inset 0 -5px 0 rgba(0,0,0,.18);animation:hop .9s ease-in-out infinite}
#loading .dots i:nth-child(1){background:#ff4d5e}
#loading .dots i:nth-child(2){background:#3d7bff;animation-delay:.12s}
#loading .dots i:nth-child(3){background:#ffc531;animation-delay:.24s}
#loading .dots i:nth-child(4){background:#2ed39a;animation-delay:.36s}
#loading b{font-size:20px}
#loading small{font-size:14px;color:#6a6478;max-width:260px}
#app.ready #loading{opacity:0}
#app.net-guest #cpuBtn,#app.net-guest #targetBtn,#app.net-guest #againBtn,#app.net-guest #lobbyBtn{display:none}
#app.net-guest #result .row::after{content:'ホストの操作を待っています…';font-weight:800;color:#6a6478}
/* 大会・陣取りから1試合だけ呼ばれたとき（#mgc-match） */
#app.match #lobby,#app.match #againBtn,#app.match #lobbyBtn{display:none}
#app.match #loading{left:0}
#app.match #result .row::after{content:'まもなく次へ進みます…（Enter / Start で進む）';font-weight:800;color:#6a6478}
#app.match.net-guest #result .row::after{content:'まもなく次へ進みます…'}
#mwait{position:absolute;inset:0;display:grid;place-items:center;pointer-events:none}
#mwait .box{padding:22px 34px;border-radius:24px;background:rgba(255,253,247,.94);box-shadow:0 8px 0 rgba(29,27,46,.16);text-align:center}
#mwait b{display:block;font-size:26px}
#mwait small{font-size:15px;color:#6a6478}
@keyframes hop{0%,100%{transform:translateY(0)}40%{transform:translateY(-16px)}}
.hidden{display:none!important}
button{font:inherit}
.btn{min-height:44px;padding:0 18px;border:0;border-radius:12px;background:var(--soft);color:var(--ink);font-weight:800;cursor:pointer}
.btn:hover{filter:brightness(.96)}
.btn.primary{background:var(--ink);color:#fff}
.btn:focus-visible,.x:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
kbd{display:inline-block;min-width:1.7em;padding:0 6px;border-radius:6px;background:var(--soft);border-bottom:2px solid #d8cfbd;font:800 13px/1.6 'M PLUS Rounded 1c',sans-serif;text-align:center}
#labels{position:absolute;inset:0;pointer-events:none}
.tag{position:absolute;left:0;top:0;padding:1px 9px;border-radius:999px;font-weight:800;font-size:13px;white-space:nowrap;box-shadow:0 2px 0 rgba(0,0,0,.18)}
#top{position:absolute;top:12px;left:50%;transform:translateX(-50%);display:flex;gap:14px;align-items:center;padding:6px 16px;border-radius:999px;background:rgba(255,253,247,.92);font-weight:800;font-size:15px;box-shadow:0 4px 0 rgba(0,0,0,.12);white-space:nowrap}
#top .t{font-variant-numeric:tabular-nums;color:#6a6478}
#top .t.low{color:#e0344b}
#hud{position:absolute;left:0;right:0;bottom:12px;display:flex;justify-content:center;flex-wrap:wrap;gap:8px;padding:0 12px;pointer-events:none}
.card{display:flex;gap:10px;align-items:center;padding:8px 14px 8px 10px;border-radius:16px;background:rgba(255,253,247,.94);box-shadow:0 4px 0 rgba(0,0,0,.12);transition:opacity .3s}
.card.out{opacity:.45}
.card b{display:block;font-size:15px;line-height:1.2}
.card .sc{font-weight:800;font-size:18px;font-variant-numeric:tabular-nums;margin-left:4px}
.chip{width:26px;height:26px;border-radius:50%;flex:none;box-shadow:inset 0 -4px 0 rgba(0,0,0,.18)}
.wins{display:flex;gap:4px;margin:3px 0}
.wins i{width:10px;height:10px;border-radius:50%;background:#ddd5c5}
.wins i.on{background:var(--c)}
.cd{width:64px;height:5px;border-radius:3px;background:#e6dfd1;overflow:hidden}
.cd i{display:block;height:100%;width:100%;background:var(--ink)}
#big{position:absolute;inset:0;display:grid;place-items:center;pointer-events:none;font-weight:800;font-size:clamp(44px,11vw,112px);line-height:1.05;color:#fff;text-align:center;padding:0 16px;-webkit-text-stroke:8px var(--ink);paint-order:stroke fill;text-shadow:0 8px 0 rgba(29,27,46,.35);transition:opacity .2s;opacity:0}
#big span{display:inline-block}
#big.pop span{animation:pop .5s cubic-bezier(.2,1.6,.4,1)}
@keyframes pop{from{transform:scale(.3);opacity:0}to{transform:scale(1);opacity:1}}
#toast{position:absolute;top:60px;left:50%;transform:translateX(-50%);padding:6px 16px;border-radius:999px;background:var(--ink);color:#fff;font-weight:800;font-size:15px;white-space:nowrap;transition:opacity .3s;opacity:0;pointer-events:none}
#toast.on{opacity:1}
#lobby{position:absolute;left:16px;top:16px;bottom:16px;width:min(390px,calc(100% - 32px));overflow:auto;padding:22px;border-radius:22px;background:var(--panel);box-shadow:0 8px 0 rgba(29,27,46,.16)}
#lobby h1{margin:0;font-size:42px;line-height:1.05;font-weight:800}
#lobby .lead{margin:8px 0 16px;color:#544e63}
#slots{list-style:none;margin:0 0 12px;padding:0;display:grid;gap:8px}
#slots li{display:flex;gap:10px;align-items:center;min-height:52px;padding:8px 10px;border-radius:14px;background:var(--soft)}
#slots li.empty{background:transparent;border:2px dashed #ddd3c0}
#slots li.empty .chip{opacity:.35}
#slots b{width:3.2em}
#slots .dev{flex:1;font-size:14px;color:#544e63}
.x{width:36px;height:36px;border:0;border-radius:10px;background:#fff;font-weight:800;font-size:18px;cursor:pointer;color:var(--ink)}
.row{display:flex;flex-wrap:wrap;gap:8px}
.row .btn{flex:1 1 auto}
#startBtn{width:100%;margin-top:8px;font-size:18px;min-height:52px}
#startBtn.wait{background:#5a566c}
#lobby h2{font-size:16px;margin:20px 0 6px}
.keys{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 12px;font-size:14px;align-items:center}
.keys span:nth-child(odd){font-weight:800}
.note{font-size:13px;color:#6a6478;margin:10px 0 0}
.howto{font-size:15px;margin:0}
.screen{position:absolute;inset:0;display:grid;place-items:center;padding:16px;background:rgba(29,27,46,.38)}
.dlg{width:min(440px,100%);padding:26px;border-radius:22px;background:var(--panel);box-shadow:0 8px 0 rgba(29,27,46,.2);text-align:center}
.dlg h2{font-size:34px;line-height:1.1;margin:0 0 14px}
.dlg .row{margin-top:18px}
#resTable{width:100%;border-collapse:collapse;font-size:15px}
#resTable td,#resTable th{padding:6px 4px;border-bottom:1px solid #ebe3d3}
#resTable th{font-size:13px;color:#6a6478;font-weight:500}
#resTable td:first-child{text-align:left}
#resTable .chip{display:inline-block;width:14px;height:14px;vertical-align:-2px;margin-right:6px}
#err{position:absolute;right:16px;bottom:16px;max-width:360px;padding:14px 18px;border-radius:16px;background:#fff;color:var(--ink);font-weight:800;font-size:15px}
@media(max-width:720px){
 #lobby{top:auto;left:0;right:0;bottom:0;width:auto;max-height:56%;border-radius:22px 22px 0 0;padding:18px}
 #lobby h1{font-size:32px}
 #loading{left:0;bottom:56%}
 #loading small{display:none}
}
@media(prefers-reduced-motion:reduce){#big.pop span{animation:none}#loading .dots i{animation:none}}
`;

function html(G){
  return `<div id="app">
  <canvas id="c"></canvas>
  <div id="labels"></div>
  <div id="loading" role="status"><div class="box"><div class="dots"><i></i><i></i><i></i><i></i></div><b>3Dを読み込み中…</b><small>待っている間も、左の画面で参加やCPUの追加ができます</small></div></div>
  <div id="top" class="hidden"><span id="roundTxt">ラウンド 1</span><span class="t" id="timeTxt">0:00</span></div>
  <div id="hud"></div>
  <div id="big"><span></span></div>
  <div id="toast"></div>
  <div id="mwait" class="hidden"><div class="box"><b>まもなく開始…</b><small id="mlabel">${G.title}</small></div></div>
  <section id="lobby" aria-label="参加画面">
    <h1>${G.title}</h1>
    <p class="lead">${G.lead}</p>
    <ul id="slots"></ul>
    <div class="row">
      <button class="btn" id="cpuBtn">CPUを追加</button>
      <button class="btn" id="targetBtn">先取 1勝</button>
    </div>
    <button class="btn primary" id="startBtn">スタート</button>
    ${G.howto?`<h2>ルール</h2><p class="howto">${G.howto}</p>`:''}
    <h2>参加のしかた</h2>
    <div class="keys">
      <span>キーボード左</span><span><kbd>Space</kbd> を押す</span>
      <span>キーボード右</span><span><kbd>.</kbd> を押す</span>
      <span>パッド</span><span>A・B・X・Y のどれかを押す</span>
    </div>
    <h2>操作</h2>
    <div class="keys">
      <span>キーボード左</span><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 移動　<kbd>Space</kbd> ダッシュ　<kbd>Shift</kbd> ジャンプ</span>
      <span>キーボード右</span><span><kbd>↑</kbd><kbd>←</kbd><kbd>↓</kbd><kbd>→</kbd> 移動　<kbd>.</kbd> ダッシュ　<kbd>/</kbd> ジャンプ</span>
      <span>パッド</span><span>スティック 移動　X / B / RB ダッシュ　A ジャンプ</span>
      <span>一時停止</span><span><kbd>Esc</kbd> / Start</span>
    </div>
    <p class="note">${G.note?G.note+' ':''}参加中はこの画面のまま練習できます。ゲームパッドはつないだあとにボタンを1回押すと認識されます。</p>
  </section>
  <section id="pause" class="screen hidden" aria-label="一時停止">
    <div class="dlg"><h2>一時停止</h2>
      <div class="row"><button class="btn primary" id="resumeBtn">続ける</button><button class="btn" id="quitBtn">参加画面へ</button></div>
    </div>
  </section>
  <section id="result" class="screen hidden" aria-label="結果">
    <div class="dlg"><h2 id="resTitle"></h2><table id="resTable"></table>
      <div class="row"><button class="btn primary" id="againBtn">もう一回 <span style="font-weight:500;font-size:14px">Enter</span></button><button class="btn" id="lobbyBtn">メンバー変更</button></div>
    </div>
  </section>
</div>`;
}

function start(G){
  G=Object.assign({target:1,mode:'survive',time:0},G);
  const A=Object.assign({shape:'circle',size:6.5,walls:false,top:[0xfff7e4,0xffd79c],side:0xe9875e,wall:0xffffff,sky:'linear-gradient(#1f9cf0 0%,#7fcfff 48%,#ffe4ae 100%)'},G.arena||{});
  const P=Object.assign({},BASE,G.phys||{});
  const old=document.getElementById('boot');if(old)old.remove();
  const st=document.createElement('style');st.textContent=STYLE;document.head.appendChild(st);
  document.body.insertAdjacentHTML('afterbegin',html(G));
  const $=id=>document.getElementById(id);
  const app=$('app');app.style.setProperty('--sky',A.sky);
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;

  const T=1.6;
  const wallR=(A.size+.5)*T;
  const rockR=Math.min(5,wallR*.5);
  let ready=false;

  /* 3D まわり（init3D で中身を作る） */
  let THREE,renderer,scene,camera,mWarn,gBody,gVisor,gEye,gAnt,gBulb,gHover,gRing,mVisor,mEye,gPart,camLook,camPos,tmp;
  const tiles=[],tmap=new Map(),deco=[],parts=[],waves=[];

  function resetArena(){
    for(const t of tiles){t.state=0;t.t=0;t.vy=0;t.data={};t.m.visible=true;t.m.material[2]=t.top;t.m.position.set(t.x,-.5,t.z);t.m.rotation.set(0,0,0);}
  }
  function tileAt(x,z){const t=tmap.get(Math.round(x/T)+','+Math.round(z/T));return t&&t.state<2?t:null;}
  function safeAt(x,z){const t=tileAt(x,z);return !!t&&t.state===0;}
  function dropTile(t,delay){if(t.state!==0)return;t.state=1;t.t=delay==null?1.2:delay;t.m.material[2]=mWarn;}
  function randomTile(f){const c=tiles.filter(t=>t.state===0&&(!f||f(t)));return c.length?c[Math.random()*c.length|0]:null;}

  function makeBot(i){
    const root=new THREE.Group(),rig=new THREE.Group();root.add(rig);
    const body=new THREE.Mesh(gBody,new THREE.MeshToonMaterial({color:COL[i]}));body.castShadow=true;rig.add(body);
    const visor=new THREE.Mesh(gVisor,mVisor);visor.scale.set(1,.62,.55);visor.position.set(0,.14,.5);rig.add(visor);
    const eyes=new THREE.Group();eyes.position.set(0,.16,.74);rig.add(eyes);
    for(const x of[-.16,.16]){const e=new THREE.Mesh(gEye,mEye);e.scale.set(.75,1.35,.5);e.position.x=x;eyes.add(e);}
    const ant=new THREE.Mesh(gAnt,mVisor);ant.position.y=.85;rig.add(ant);
    const bulbMat=new THREE.MeshBasicMaterial({color:COL[i]});const bulb=new THREE.Mesh(gBulb,bulbMat);bulb.position.y=1.06;rig.add(bulb);
    const hover=new THREE.Mesh(gHover,mVisor);hover.rotation.x=Math.PI/2;hover.position.y=-.56;rig.add(hover);
    scene.add(root);
    const ring=new THREE.Mesh(gRing,new THREE.MeshBasicMaterial({color:COL[i],transparent:true,opacity:.85,depthWrite:false}));ring.rotation.x=-Math.PI/2;scene.add(ring);
    return {root,rig,eyes,bulbMat,hover,ring,bodyMat:body.material};
  }
  function particle(x,y,z,color,vx,vy,vz,life,grav,size){
    let p=parts.find(q=>!q.on);
    if(!p){if(parts.length>360)return;p={m:new THREE.Mesh(gPart,new THREE.MeshBasicMaterial({color,transparent:true}))};scene.add(p.m);parts.push(p);}
    p.on=true;p.m.visible=true;p.m.material.color.setHex(color);p.m.position.set(x,y,z);
    Object.assign(p,{vx,vy,vz,life,max:life,grav,size:size||1});
  }
  function burst(x,y,z,color,n,spd){netEv('u',r2(x),r2(y),r2(z),color,n,spd);burst0(x,y,z,color,n,spd);}
  function burst0(x,y,z,color,n,spd){
    for(let k=0;k<n;k++){const a=Math.random()*Math.PI*2,u=Math.random()*2-1,s=spd*(.4+Math.random()*.8),h=Math.sqrt(1-u*u);
      particle(x,y,z,color,Math.cos(a)*h*s,Math.abs(u)*s+2,Math.sin(a)*h*s,.5+Math.random()*.5,true,1+Math.random());}
  }
  function wave(x,z,color,size){netEv('w',r2(x),r2(z),color,size);wave0(x,z,color,size);}
  function wave0(x,z,color,size){
    const m=new THREE.Mesh(new THREE.RingGeometry(.85,1.15,48),new THREE.MeshBasicMaterial({color,transparent:true,depthWrite:false,side:THREE.DoubleSide}));
    m.rotation.x=-Math.PI/2;m.position.set(x,.25,z);scene.add(m);waves.push({m,t:0,s:size||16});
  }

  function init3D(){
    THREE=window.THREE;
    renderer=new THREE.WebGLRenderer({canvas:$('c'),antialias:true,alpha:true});
    renderer.setPixelRatio(Math.min(devicePixelRatio,2));
    renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    scene=new THREE.Scene();
    scene.fog=new THREE.Fog(A.fog||0xcdeaff,45,115);
    camera=new THREE.PerspectiveCamera(42,1,.1,300);
    scene.add(new THREE.HemisphereLight(0xffffff,0x9cc6e6,.72));
    const sun=new THREE.DirectionalLight(0xfff4e0,.75);
    sun.position.set(9,20,12);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
    Object.assign(sun.shadow.camera,{left:-15,right:15,top:15,bottom:-15,near:1,far:60});
    sun.shadow.bias=-.0008;scene.add(sun);

    /* アリーナ */
    const gTile=new THREE.BoxGeometry(T*.94,1,T*.94);
    const mSide=new THREE.MeshToonMaterial({color:A.side}),mUnder=new THREE.MeshToonMaterial({color:new THREE.Color(A.side).multiplyScalar(.75)});
    const mTopA=new THREE.MeshToonMaterial({color:A.top[0]}),mTopB=new THREE.MeshToonMaterial({color:A.top[1]});
    mWarn=new THREE.MeshToonMaterial({color:0xff6a4d});
    const R=Math.ceil(A.size+1);
    for(let i=-R;i<=R;i++)for(let j=-R;j<=R;j++){
      const d=Math.hypot(i,j);
      if(A.shape==='circle'?d>A.size+(A.walls?.8:0):(Math.abs(i)>A.size||Math.abs(j)>A.size))continue;
      const top=((i+j)&1)?mTopB:mTopA;
      const m=new THREE.Mesh(gTile,[mSide,mSide,top,mUnder,mSide,mSide]);m.receiveShadow=true;scene.add(m);
      const t={i,j,d,x:i*T,z:j*T,m,top,state:0,t:0,vy:0,data:{}};tiles.push(t);tmap.set(i+','+j,t);
    }
    {const rock=new THREE.Mesh(new THREE.CylinderGeometry(rockR,.4,9,9),new THREE.MeshToonMaterial({color:0xa0674d}));rock.position.y=-5.7;scene.add(rock);}
    if(A.walls){
      const mW=new THREE.MeshToonMaterial({color:A.wall});
      if(A.shape==='circle'){const w=new THREE.Mesh(new THREE.TorusGeometry(wallR+.15,.24,10,72),mW);w.rotation.x=Math.PI/2;w.position.y=.22;w.castShadow=true;scene.add(w);}
      else for(let k=0;k<4;k++){const w=new THREE.Mesh(new THREE.BoxGeometry(wallR*2+.9,.55,.45),mW);w.castShadow=true;w.position.y=.25;
        if(k<2)w.position.z=(k?1:-1)*(wallR+.22);else{w.rotation.y=Math.PI/2;w.position.x=(k===3?1:-1)*(wallR+.22);}scene.add(w);}
    }

    /* 背景 */
    const mCloud=new THREE.MeshLambertMaterial({color:0xffffff,emissive:0x333333});
    const gC=new THREE.SphereGeometry(1,12,8);
    const cloud=(x,y,z,s)=>{const g=new THREE.Group();
      for(let k=0;k<5;k++){const b=new THREE.Mesh(gC,mCloud);b.scale.set(s*(1+Math.random()*.6),s*(.6+Math.random()*.4),s*(1+Math.random()*.5));b.position.set((k-2)*s*1.1,Math.random()*s*.4,(Math.random()-.5)*s);g.add(b);}
      g.position.set(x,y,z);scene.add(g);deco.push({o:g,spd:.3+Math.random()*.6});};
    for(let k=0;k<30;k++){const a=Math.random()*Math.PI*2,r=16+Math.random()*55;cloud(Math.cos(a)*r,-15-Math.random()*6,Math.sin(a)*r,2+Math.random()*2.5);}
    // 上の雲はカメラと場の間に入らないよう、場の奥（カメラの反対側）だけに置く
    for(let k=0;k<8;k++)cloud(-70+Math.random()*140,2+Math.random()*10,-48-Math.random()*30,1.6+Math.random()*1.6);
    const mRock=new THREE.MeshToonMaterial({color:0xb87a5a}),mGrass=new THREE.MeshToonMaterial({color:0x7fd46e});
    for(let k=0;k<6;k++){
      const a=-Math.PI*.15-k*Math.PI*.15-Math.random()*.1,r=48+Math.random()*18,s=1.4+Math.random()*1.6;
      const g=new THREE.Group();
      const c=new THREE.Mesh(new THREE.CylinderGeometry(3*s,.3,5*s,7),mRock);c.position.y=-2.5*s;g.add(c);
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(3.2*s,3*s,.7*s,7),mGrass));
      g.position.set(Math.cos(a)*r,-8+Math.random()*6,Math.sin(a)*r);scene.add(g);deco.push({o:g,bob:Math.random()*6,y:g.position.y});
    }

    /* ロボとエフェクトの部品 */
    gBody=new THREE.SphereGeometry(.7,32,24);gVisor=new THREE.SphereGeometry(.45,24,16);gEye=new THREE.SphereGeometry(.075,12,8);
    gAnt=new THREE.CylinderGeometry(.03,.03,.35,6);gBulb=new THREE.SphereGeometry(.11,12,8);gHover=new THREE.TorusGeometry(.42,.08,8,24);
    gRing=new THREE.RingGeometry(.82,1.02,36);
    mVisor=new THREE.MeshToonMaterial({color:0x22203a});mEye=new THREE.MeshBasicMaterial({color:0xffffff});
    gPart=new THREE.BoxGeometry(.18,.18,.18);
    camLook=new THREE.Vector3();camPos=new THREE.Vector3(0,26,21);tmp=new THREE.Vector3();

    ctx.THREE=THREE;ctx.scene=scene;ctx.camera=camera;
    resetArena();
    if(G.init)G.init(ctx);
    if(G.round)G.round(ctx);
    const ro=new ResizeObserver(resize);ro.observe(app);resize();
    ready=true;
    syncPlayers();renderLobby();renderHud();
    try{renderer.compile(scene,camera);}catch(e){}
    requestAnimationFrame(()=>app.classList.add('ready'));
    if(S.wantStart){S.wantStart=false;startMatch();}
    matchReady();
  }
  function resize(){if(!renderer)return;const w=app.clientWidth,h=app.clientHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}

  /* ---------- 音 ---------- */
  let AC=null;
  function audio(){try{if(!AC)AC=new(window.AudioContext||window.webkitAudioContext)();if(AC.state==='suspended')AC.resume().catch(()=>{});}catch(e){}}
  function tone(f,d,type,v,f2,delay){
    if(!AC||AC.state!=='running')return;
    const t=AC.currentTime+(delay||0),o=AC.createOscillator(),g=AC.createGain();
    o.type=type||'square';o.frequency.setValueAtTime(f,t);if(f2)o.frequency.exponentialRampToValueAtTime(f2,t+d);
    g.gain.setValueAtTime(v||.06,t);g.gain.exponentialRampToValueAtTime(.0001,t+d);
    o.connect(g).connect(AC.destination);o.start(t);o.stop(t+d+.03);
  }
  let lastHitSfx=0;
  const SFX={
    dash:()=>tone(260,.16,'triangle',.07,900),
    jump:()=>tone(380,.13,'sine',.09,820),
    hit:s=>{const n=performance.now();if(n-lastHitSfx<60)return;lastHitSfx=n;tone(150,.2,'square',.07*s,55);tone(1100,.07,'triangle',.05*s,300);},
    out:()=>tone(760,.7,'sawtooth',.05,70),
    pick:()=>{tone(660,.08,'square',.05);tone(990,.14,'square',.05,0,.07);},
    coin:()=>{tone(988,.06,'square',.04);tone(1319,.12,'square',.04,0,.05);},
    boom:()=>{tone(110,.5,'sawtooth',.08,40);tone(500,.25,'square',.04,120);},
    tick:()=>tone(1500,.04,'square',.04),
    beep:()=>tone(520,.14,'square',.06),
    go:()=>tone(1040,.35,'square',.07),
    join:()=>{tone(520,.08,'triangle',.07);tone(780,.12,'triangle',.07,0,.08);},
    win:()=>[523,659,784,1046].forEach((f,i)=>tone(f,.24,'square',.055,0,i*.12))
  };

  const SFX0=Object.assign({},SFX);
  for(const k in SFX0)SFX[k]=a=>{SFX0[k](a);netEv('s',k,a);};

  /* ---------- 入力 ---------- */
  const keys=new Set(),pressed=new Set();
  addEventListener('keydown',e=>{audio();if(GAME_KEYS.has(e.code))e.preventDefault();if(!e.repeat)pressed.add(e.code);keys.add(e.code);});
  addEventListener('keyup',e=>{keys.delete(e.code);if(GAME_KEYS.has(e.code))e.preventDefault();});
  addEventListener('blur',()=>keys.clear());
  addEventListener('pointerdown',()=>{audio();window.focus();});
  let padCur=[],padPrev=[];
  function pollPads(){
    padPrev=padCur;padCur=[];
    let list=[];try{list=navigator.getGamepads?navigator.getGamepads():[];}catch(e){}
    for(let i=0;i<4;i++){const g=list&&list[i];padCur[i]=g&&g.connected?{axes:g.axes.slice(),btn:g.buttons.map(b=>b.pressed||b.value>.5)}:null;}
  }
  function padEdge(i,bs){const c=padCur[i],p=padPrev[i];if(!c)return false;return bs.some(b=>c.btn[b]&&!(p&&p.btn[b]));}
  function devInput(dev){
    const o={x:0,z:0,dash:false,jump:false};
    if(dev==='kbA'||dev==='kbB'){
      const k=KB[dev];
      o.x=(keys.has(k.right)?1:0)-(keys.has(k.left)?1:0);o.z=(keys.has(k.down)?1:0)-(keys.has(k.up)?1:0);
      o.dash=pressed.has(k.dash);o.jump=pressed.has(k.jump);return o;
    }
    const i=+dev.slice(3),g=padCur[i];if(!g)return o;
    let x=g.axes[0]||0,z=g.axes[1]||0;if(Math.hypot(x,z)<.22){x=0;z=0;}
    if(g.btn[14])x=-1;if(g.btn[15])x=1;if(g.btn[12])z=-1;if(g.btn[13])z=1;
    o.x=x;o.z=z;o.dash=padEdge(i,[1,2,5,7]);o.jump=padEdge(i,[0]);return o;
  }

  const r2=v=>Math.round(v*100)/100;
  const escH=t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  /* ---------- 状態 ---------- */
  const S={mode:'lobby',slots:[null,null,null,null],target:G.target,round:0,time:0,clock:0,cd:0,lastCount:0,endT:0,endWait:0,shake:0,off:0,prev:null,champion:null,wantStart:false};
  const players=[null,null,null,null];
  const labels=$('labels');
  const all=()=>players.filter(Boolean);
  const alive=()=>players.filter(p=>p&&p.alive);
  function pName(i){const s=S.slots[i];return s&&s.cpu?'CPU'+CNAME[i]:(s&&s.net?s.nick||('P'+(i+1)):'P'+(i+1));}

  /* ---------- オンライン（目録の部屋から開かれたとき） ----------
     ホストがすべてを計算して状態を配り、ゲストは入力だけを送る。 */
  /* ---------- 1試合モード（大会・陣取り合戦から呼ばれたとき：#mgc-match） ----------
     参加画面を出さず、親（目録）から届いた席で1試合だけ遊び、順位を親へ返す。
     ハッシュがないときは何もしない（hello を1通送るだけ）。 */
  const inFrame=window.parent!==window;
  const MATCH={on:inFrame&&location.hash==='#mgc-match',cfg:null,token:null,label:'',readySent:null,go:false,sent:null,order:null,ranks:null,resT:0,ff:false};
  function mpost(m){if(inFrame)try{window.parent.postMessage(Object.assign({mgc:'match',v:1},m),'*');}catch(e){}}
  function matchSlots(){
    // 席：オンラインでは部屋のメンバーの席はそのまま、それ以外は親が決めた CPU か空席
    const c=MATCH.cfg.slots||[];
    for(let i=0;i<4;i++){
      const s=c[i],cur=S.slots[i];
      if(NET.on&&cur&&cur.net)continue;
      S.slots[i]=s&&s.cpu?{cpu:true}:(!NET.on&&s&&typeof s.dev==='string'&&/^(kbA|kbB|pad\d)$/.test(s.dev))?{dev:s.dev}:null;
    }
  }
  function matchReady(){
    if(!MATCH.on||!MATCH.cfg||!ready||!NET.settled||MATCH.readySent===MATCH.token)return;
    MATCH.readySent=MATCH.token;mpost({type:'ready',token:MATCH.token});
  }
  function rankList(list,key){
    // 同じ値なら同じ順位（1,2,2,4）
    const r=new Map();let prev=null,rank=0;
    list.forEach((p,k)=>{const kk=key(p).join();if(kk!==prev){rank=k+1;prev=kk;}r.set(p,rank);});
    return r;
  }
  function roundOrder(w){
    let list=null;
    if(G.rank){try{const x=G.rank(ctx);if(Array.isArray(x)&&x.length)list=x.filter(Boolean);}catch(e){console.error(e);}}
    const out=p=>p.alive?1e9:(p.outAt==null?-1:p.outAt),sc=p=>Math.floor(p.score||0);
    const key=G.mode==='score'?p=>[p===w?1:0,sc(p),out(p)]:p=>[p===w?1:0,out(p),sc(p)];
    if(list){const m=new Map(list.map((p,k)=>[p,k]));for(const p of all())if(!m.has(p))m.set(p,99);return rankList(all().sort((a,b)=>m.get(a)-m.get(b)),p=>[m.get(p)]);}
    const cmp=(a,b)=>{const x=key(a),y=key(b);for(let k=0;k<x.length;k++)if(x[k]!==y[k])return y[k]-x[k];return 0;};
    return rankList(all().sort(cmp),key);
  }
  function finalRanks(){
    // 先取1：最後のラウンドの順位。先取2以上：勝ち数 → 合計点 → 最後のラウンドの順位
    const last=MATCH.order||new Map();
    const lr=p=>last.has(p)?last.get(p):9;
    const key=p=>[-p.wins,-p.total,lr(p)];
    const list=all().sort((a,b)=>{const x=key(a),y=key(b);for(let k=0;k<3;k++)if(x[k]!==y[k])return x[k]-y[k];return 0;});
    const r=rankList(list,key);
    return [0,1,2,3].map(i=>players[i]&&r.has(players[i])?r.get(players[i]):null);
  }
  function sendResult(){
    if(!MATCH.on||(NET.on&&!NET.host)||MATCH.sent===MATCH.token||!MATCH.ranks)return;
    MATCH.sent=MATCH.token;MATCH.resT=0;
    mpost({type:'result',token:MATCH.token,ranks:MATCH.ranks,rounds:S.round,kind:G.mode,
      stats:players.map(p=>p?{wins:p.wins,score:p.total,hits:p.hits,out:p.alive?-1:Math.round((p.outAt||0)*10)/10,cpu:!!p.cpu}:null)});
  }
  addEventListener('message',e=>{
    if(e.source!==window.parent||!MATCH.on)return;
    const m=e.data;if(!m||m.mgc!=='match')return;
    if(m.type==='match'){
      if(MATCH.token===m.token)return;
      MATCH.cfg=m;MATCH.token=String(m.token||'');MATCH.label=String(m.label||'').slice(0,40);
      S.target=[1,2,3,5].includes(m.target)?m.target:1;
      $('mlabel').textContent=MATCH.label||G.title;
      if(!(NET.on&&!NET.host)){matchSlots();syncPlayers();}
      renderLobby();renderHud();matchReady();
    }else if(m.type==='go'&&m.token===MATCH.token&&!MATCH.go){
      MATCH.go=true;startMatch();
    }
  });
  mpost({type:'hello',engine:'party',match:MATCH.on});
  if(MATCH.on){app.classList.add('match');$('mwait').classList.remove('hidden');$('quitBtn').textContent='やめる';}

  const NET={on:false,host:false,seat:-1,seats:[],lastIn:[],dc:0,jc:0,inKey:'',inT:0,pubT:0,evq:[],evId:0,lastEv:0,snap:null,snapT:0,applied:null};
  function netEv(...a){if(!NET.on||!NET.host)return;NET.evq.push([++NET.evId,...a]);if(NET.evq.length>12)NET.evq.shift();}
  function netSetup(net){
    NET.settled=true;
    NET.on=!!net.online;NET.cpu=!!net.cpuFill;NET.host=!!net.isHost;NET.seat=net.seat;NET.seats=net.seats||[];NET.hostSeat=net.hostSeat||0;
    app.classList.toggle('net',NET.on);app.classList.toggle('net-guest',NET.on&&!NET.host);
    if(!NET.on){for(let i=0;i<4;i++)if(S.slots[i]&&S.slots[i].net)S.slots[i]=null;if(MATCH.cfg)matchSlots();syncPlayers();if(S.mode!=='lobby'&&!MATCH.on){S.mode='play';toLobby();}renderLobby();renderHud();matchReady();return;}
    if(NET.host){
      // 席：部屋のメンバーを固定。抜けた席はCPUに
      for(let i=0;i<4;i++){
        const m=NET.seats.find(s=>s.seat===i),s=S.slots[i];
        if(m)S.slots[i]={net:true,me:m.me,nick:m.nick};
        else if(s&&s.net)S.slots[i]={cpu:true};
        else if(s&&!s.cpu)S.slots[i]=null;
      }
      if(MATCH.cfg)matchSlots();
      if(ready)for(let i=0;i<4;i++)if(players[i]&&S.slots[i]){players[i].name=pName(i);}
      syncPlayers();
    }
    renderLobby();renderHud();matchReady();
  }
  function devAny(){
    const o={x:0,z:0,dash:false,jump:false};
    for(const d of['kbA','kbB','pad0','pad1','pad2','pad3']){const v=devInput(d);o.x+=v.x;o.z+=v.z;o.dash=o.dash||v.dash;o.jump=o.jump||v.jump;}
    o.x=Math.max(-1,Math.min(1,o.x));o.z=Math.max(-1,Math.min(1,o.z));return o;
  }
  function remoteInput(i){
    const d=window.MGCNet&&MGCNet.get(i),o={x:0,z:0,dash:false,jump:false};
    if(!d||!Array.isArray(d.in))return o;
    const [x,z,dc,jc]=d.in,L=NET.lastIn[i]||(NET.lastIn[i]={dc,jc});
    o.x=Math.max(-1,Math.min(1,+x||0));o.z=Math.max(-1,Math.min(1,+z||0));
    if(dc!==L.dc){o.dash=true;L.dc=dc;}if(jc!==L.jc){o.jump=true;L.jc=jc;}
    return o;
  }
    function netPublishState(){
    const st={m:S.mode,r:S.round,t:r2(S.time),cd:r2(S.cd),tg:S.target,ch:S.champion?S.champion.i:-1,
      sl:S.slots.map(s=>s?(s.net?1:2):0),
      P:players.map(p=>p?[r2(p.pos.x),r2(p.pos.y),r2(p.pos.z),r2(p.vel.x),r2(p.vel.y),r2(p.vel.z),r2(p.faceT),r2(p.rT),p.alive?1:0,p.wins,p.total,p.hits,r2(p.dashCd),(p.stunT>0?1:0)|(p.hitT>0?2:0)|(p.dashT>0?4:0),Math.floor(p.score||0),G.hud&&S.mode!=='lobby'?String(G.hud(p,ctx)):'',p.trailColor==null?-1:p.trailColor]:0),
      T:tiles.map(t=>t.state).join(''),E:NET.evq};
    if(G.netPack){try{st.x=G.netPack(ctx);}catch(e){console.error(e);}}
    if(MATCH.on){st.rk=MATCH.ranks;st.ff=MATCH.ff?1:0;}
    MGCNet.publish({st});
  }
  function netGuestInput(dt){
    const v=devAny();if(v.dash)NET.dc++;if(v.jump)NET.jc++;
    const key=[r2(v.x),r2(v.z),NET.dc,NET.jc];const k=key.join();
    NET.inT-=dt;
    if(k!==NET.inKey||NET.inT<=0){NET.inKey=k;NET.inT=.25;MGCNet.publish({in:key});}
  }
  function netApply(st){
    if(!st||!Array.isArray(st.P)||!Array.isArray(st.sl))return;   // 切り替え直後に前のページのデータが届くことがある
    // 席
    let ch=false;
    for(let i=0;i<4;i++){
      const w=st.sl[i],s=S.slots[i],m=NET.seats.find(q=>q.seat===i);
      const want=w===1?'n':w===2?'c':'-',have=s?(s.net?'n':'c'):'-';
      if(want!==have){ch=true;S.slots[i]=w===1?{net:true,me:i===NET.seat,nick:m?m.nick:'P'+(i+1)}:w===2?{cpu:true}:null;}
    }
    if(ch){syncPlayers();renderLobby();renderHud();}
    if(S.target!==st.tg){S.target=st.tg;renderLobby();renderHud();}
    // 画面の切り替え
    const prev=S.mode;
    S.round=st.r;S.time=st.t;S.cd=st.cd;
    if(MATCH.on){MATCH.ranks=Array.isArray(st.rk)?st.rk:null;MATCH.ff=!!st.ff;if(st.m!=='lobby')$('mwait').classList.add('hidden');}
    if(st.m!==prev){
      if(st.m==='lobby'){S.mode='lobby';['result','pause','top'].forEach(id=>$(id).classList.add('hidden'));$('lobby').classList.remove('hidden');$('big').style.opacity=0;}
      else if(st.m==='result'){S.mode='result';S.champion=players[st.ch]||(MATCH.on?null:all()[0]);if(S.champion||MATCH.on)showResult();}
      else{S.mode=st.m;$('lobby').classList.add('hidden');$('result').classList.add('hidden');$('top').classList.remove('hidden');}
      renderLobby();renderHud();
    }
    // プレイヤー
    const now=performance.now();
    st.P.forEach((a,i)=>{const p=players[i];if(!p||!a)return;
      p.net={x:a[0],y:a[1],z:a[2],vx:a[3],vy:a[4],vz:a[5],t:now};
      p.vel.set(a[3],a[4],a[5]);p.faceT=a[6];p.rT=a[7];
      const al=!!a[8];if(p.alive&&!al){p.root.visible=false;}else if(!p.alive&&al){p.root.visible=true;p.pos.set(a[0],a[1],a[2]);}
      p.alive=al;p.wins=a[9];p.total=a[10];p.hits=a[11];p.dashCd=a[12];
      p.stunT=a[13]&1?.1:0;p.hitT=a[13]&2?.1:0;p.dashT=a[13]&4?.05:0;p.score=a[14];p.netHud=a[15];p.trailColor=a[16]<0?null:a[16];
    });
    // 床
    const T=st.T||'';
    tiles.forEach((t,k)=>{const s=+T[k]||0;if(s===t.state)return;
      if(s===0){t.state=0;t.t=0;t.vy=0;t.m.visible=true;t.m.material[2]=t.top;t.m.position.set(t.x,-.5,t.z);t.m.rotation.set(0,0,0);}
      else if(s===1){t.state=1;t.t=99;t.m.material[2]=mWarn;}
      else if(s===2){if(t.state<1)t.m.material[2]=mWarn;t.state=2;t.vy=0;}
      else{t.state=3;t.m.visible=false;}
    });
    // 出来事（音・文字・エフェクト）
    for(const e of st.E||[]){
      if(e[0]<=NET.lastEv)continue;NET.lastEv=e[0];
      const [,ty,a,b,c,d,f,g]=e;
      if(ty==='s'&&SFX0[a])SFX0[a](b);
      else if(ty==='t')toast0(a);
      else if(ty==='b')showBig0(a,b,c);
      else if(ty==='u')burst0(a,b,c,d,f,g);
      else if(ty==='w')wave0(a,b,c,d);
    }
    if(G.netUnpack&&st.x!==undefined){try{G.netUnpack(ctx,st.x);}catch(e){console.error(e);}}
  }
  function netGuestFrame(dt){
    netGuestInput(dt);
    const d=MGCNet.get(NET.hostSeat==null?0:NET.hostSeat);
    if(d&&d.st&&d!==NET.applied){NET.applied=d;netApply(d.st);}
    const now=performance.now();
    for(const p of all()){
      const n=p.net;if(!n)continue;
      const age=Math.min(.15,(now-n.t)/1000);
      tmp.set(n.x+n.vx*age,n.y+n.vy*age,n.z+n.vz*age);
      if(p.pos.distanceTo(tmp)>3)p.pos.copy(tmp);else p.pos.lerp(tmp,1-Math.exp(-18*dt));
      p.r+=(p.rT-p.r)*Math.min(1,dt*8);
    }
    for(const t of tiles){
      if(t.state===1){t.m.position.x=t.x+(Math.random()-.5)*.08;t.m.position.z=t.z+(Math.random()-.5)*.08;}
      else if(t.state===2){t.vy+=P.g*.8*dt;t.m.position.y+=t.vy*dt;t.m.rotation.x+=dt*(t.i%2?.6:-.5);t.m.rotation.z+=dt*(t.j%2?.5:-.4);if(t.m.position.y<-30)t.m.visible=false;}
    }
    S.clock+=dt;
    if(G.netFrame)G.netFrame(ctx,dt);
  }
  function makePlayer(i){
    const v=makeBot(i);
    const tag=document.createElement('div');tag.className='tag';tag.style.background=CSS[i];tag.style.color=TXT[i];labels.appendChild(tag);
    return Object.assign(v,{i,tag,name:'',cpu:false,dev:null,pos:new THREE.Vector3(),vel:new THREE.Vector3(),face:0,faceT:0,r:P.r,rT:P.r,mass:1,
      alive:true,grounded:false,airDash:true,dashT:0,dashCd:0,knockT:0,hitT:0,stunT:0,speedMul:1,squash:0,trail:0,trailColor:null,blink:2,
      wantDash:false,wantJump:false,inp:{x:0,z:0},lastHit:null,wins:0,hits:0,score:0,total:0,data:{},
      ai:{think:0,goal:null,skill:.6+Math.random()*.3}});
  }
  function removePlayer(i){const p=players[i];if(!p)return;scene.remove(p.root);scene.remove(p.ring);p.tag.remove();players[i]=null;}
  // 参加者（キーボード・パッド・CPU）を同じタブの中で引き継ぐ。一覧に戻って別のゲームを開いても、同じ顔ぶれで始まる
  const SEAT_KEY='mgc-seats-v1';
  function saveSeats(){
    if(NET.on||MATCH.on)return;
    try{sessionStorage.setItem(SEAT_KEY,JSON.stringify({slots:S.slots.map(s=>!s?null:s.cpu?{cpu:true}:s.dev?{dev:s.dev}:null),target:S.target}));}catch(e){}
  }
  function loadSeats(){
    try{
      const d=JSON.parse(sessionStorage.getItem(SEAT_KEY)||'null');
      if(!d||!Array.isArray(d.slots))return;
      S.slots=[0,1,2,3].map(i=>{const s=d.slots[i];return !s?null:s.cpu?{cpu:true}:(typeof s.dev==='string'&&/^(kbA|kbB|pad\d)$/.test(s.dev))?{dev:s.dev}:null;});
      if([1,2,3,5].includes(d.target))S.target=d.target;
    }catch(e){}
  }
  function syncPlayers(){
    saveSeats();
    if(!ready)return;
    for(let i=0;i<4;i++){
      const s=S.slots[i];let p=players[i];
      if(s&&!p){p=players[i]=makePlayer(i);spawn(p,true);}
      if(!s&&p){removePlayer(i);continue;}
      if(p){p.cpu=!!s.cpu;p.dev=s.dev||null;p.name=pName(i);p.tag.textContent=p.cpu?'CPU':p.name;}
    }
  }
  function spawnPoint(i){
    const act=players.map((p,k)=>p?k:-1).filter(k=>k>=0);
    const n=Math.max(act.length,2),idx=Math.max(0,act.indexOf(i));
    if(G.spawn)return G.spawn(idx,n,ctx);
    const a=Math.PI*.75+idx*Math.PI*2/n,r=Math.min(6.2,wallR*.6);
    return [Math.cos(a)*r,Math.sin(a)*r];
  }
  function spawn(p,drop){
    const [x,z]=spawnPoint(p.i);
    p.pos.set(x,drop?7:P.r,z);p.vel.set(0,0,0);p.face=p.faceT=Math.atan2(-x,-z);
    Object.assign(p,{alive:true,grounded:false,airDash:true,dashT:0,dashCd:0,knockT:0,hitT:0,stunT:0,speedMul:1,r:P.r,rT:P.r,mass:1,lastHit:null,wantDash:false,wantJump:false,trailColor:null,outAt:-1});
    p.root.visible=true;
  }

  /* ---------- CPU ---------- */
  function nearestSafe(x,z){
    let best=null,bd=1e9;
    for(const t of tiles){if(t.state!==0)continue;const d=Math.hypot(t.x-x,t.z-z)+t.d*.35;if(d<bd){bd=d;best=t;}}
    return best?[best.x,best.z]:[0,0];
  }
  function nearest(p,list){
    list=list||alive().filter(q=>q!==p&&q.pos.y>-1);
    let best=null,bd=1e9;for(const q of list){const d=Math.hypot(q.pos.x-p.pos.x,q.pos.z-p.pos.z);if(d<bd){bd=d;best=q;}}
    return best;
  }
  function chase(p,q,aggr){
    if(!q)return {goal:[0,0]};
    const d=Math.hypot(q.pos.x-p.pos.x,q.pos.z-p.pos.z);
    let gx=q.pos.x,gz=q.pos.z;
    if(!A.walls){const l=Math.hypot(gx,gz)||1;gx-=gx/l*1.4;gz-=gz/l*1.4;}
    return {goal:[gx,gz],dash:d<4.6&&d>1&&Math.random()<p.ai.skill*(aggr==null?.5:aggr),dashAt:q};
  }
  function aiInput(p,dt){
    const ai=p.ai,o={x:0,z:0,dash:false,jump:false};
    if(!A.walls&&!p.grounded&&!tileAt(p.pos.x,p.pos.z)&&p.pos.y<1.2&&p.pos.y>-3){
      const [sx,sz]=nearestSafe(p.pos.x,p.pos.z),dx=sx-p.pos.x,dz=sz-p.pos.z,l=Math.hypot(dx,dz)||1;
      o.x=dx/l;o.z=dz/l;if(p.airDash&&p.dashCd<=0&&Math.random()<ai.skill)o.dash=true;return o;
    }
    ai.think-=dt;
    if(ai.think<=0){
      ai.think=.12+Math.random()*.2;
      const c=(G.ai&&G.ai(p,ctx))||chase(p,nearest(p));
      ai.goal=c.goal||null;
      if(c.jump&&p.grounded)o.jump=true;
      if(c.dash&&p.dashCd<=0&&p.grounded){
        let tx,tz;
        if(c.dashAt){tx=c.dashAt.pos.x;tz=c.dashAt.pos.z;}else if(c.goal){tx=c.goal[0];tz=c.goal[1];}
        if(tx!==undefined){const dx=tx-p.pos.x,dz=tz-p.pos.z,l=Math.hypot(dx,dz)||1;o.x=dx/l;o.z=dz/l;o.dash=true;return o;}
      }
    }
    if(ai.goal){
      let dx=ai.goal[0]-p.pos.x,dz=ai.goal[1]-p.pos.z;const l=Math.hypot(dx,dz);
      if(l>.3){dx/=l;dz/=l;}else{dx=0;dz=0;}
      if(!A.walls){
        const ax=p.pos.x+dx*1.5+p.vel.x*.25,az=p.pos.z+dz*1.5+p.vel.z*.25;
        if(!safeAt(ax,az)||!safeAt(p.pos.x+p.vel.x*.35,p.pos.z+p.vel.z*.35)){
          const [sx,sz]=nearestSafe(p.pos.x*.6,p.pos.z*.6),cx=sx-p.pos.x,cz=sz-p.pos.z,cl=Math.hypot(cx,cz)||1;dx=cx/cl;dz=cz/cl;
        }
      }
      o.x=dx;o.z=dz;
    }
    return o;
  }

  /* ---------- 物理 ---------- */
  function movePlayer(p,h){
    const sp=p.speedMul;
    let ix=p.inp.x,iz=p.inp.z,m=Math.hypot(ix,iz);
    if(p.stunT>0){ix=iz=m=0;p.wantDash=p.wantJump=false;}
    if(m>1){ix/=m;iz/=m;m=1;}
    if(m>.15)p.faceT=Math.atan2(ix,iz);
    if(p.wantJump){p.wantJump=false;if(p.grounded){p.vel.y=P.jumpV;p.grounded=false;p.squash=-.25;SFX.jump();}}
    if(p.wantDash){
      p.wantDash=false;
      if(p.dashCd<=0&&(p.grounded||p.airDash)){
        let dx=ix,dz=iz;
        if(m<.15){dx=Math.sin(p.face);dz=Math.cos(p.face);}else{dx/=m;dz/=m;}
        p.vel.x=dx*P.dashSpd*sp;p.vel.z=dz*P.dashSpd*sp;p.vel.y=Math.max(p.vel.y,p.grounded?1.5:4.5);
        if(!p.grounded)p.airDash=false;
        p.dashT=P.dashT;p.dashCd=P.dashCd;p.faceT=p.face=Math.atan2(dx,dz);p.squash=.18;SFX.dash();
      }
    }
    if(p.dashT>0)p.dashT-=h;
    else{
      const c=p.grounded?1:.5;
      p.vel.x+=ix*P.accel*sp*c*h;p.vel.z+=iz*P.accel*sp*c*h;
      const f=Math.exp(-(p.grounded?P.fric:.5)*h);p.vel.x*=f;p.vel.z*=f;
      const hs=Math.hypot(p.vel.x,p.vel.z),cap=P.maxSpd*sp;
      if(hs>cap&&p.knockT<=0){const k=Math.max(cap/hs,Math.exp(-8*h));p.vel.x*=k;p.vel.z*=k;}
    }
    p.vel.y+=P.g*(p.dashT>0?.25:1)*h;
    p.r+=(p.rT-p.r)*Math.min(1,h*8);p.mass=(p.r/P.r)**2;
    p.pos.addScaledVector(p.vel,h);
    if(A.walls){
      const lim=wallR-p.r;
      if(A.shape==='circle'){
        const d=Math.hypot(p.pos.x,p.pos.z);
        if(d>lim){const nx=p.pos.x/d,nz=p.pos.z/d;p.pos.x=nx*lim;p.pos.z=nz*lim;const vn=p.vel.x*nx+p.vel.z*nz;if(vn>0){p.vel.x-=nx*vn*1.6;p.vel.z-=nz*vn*1.6;}}
      }else for(const k of['x','z']){
        if(p.pos[k]>lim){p.pos[k]=lim;if(p.vel[k]>0)p.vel[k]*=-.6;}
        else if(p.pos[k]<-lim){p.pos[k]=-lim;if(p.vel[k]<0)p.vel[k]*=-.6;}
      }
    }
    if(G.solid)G.solid(p,ctx);
    const t=tileAt(p.pos.x,p.pos.z),bottom=p.pos.y-p.r;
    if(t&&bottom<=0&&bottom>-.6&&p.vel.y<=0){
      if(!p.grounded&&p.vel.y<-6)p.squash=Math.min(.3,-p.vel.y*.02);
      p.pos.y=p.r;p.vel.y=0;p.grounded=true;p.airDash=true;
    }else p.grounded=false;
    if(p.pos.y<-14)eliminate(p);
  }
  function hitBy(v,a,nx,nz){
    const k=P.hit*Math.min(2,Math.max(.4,a.mass/v.mass));
    v.vel.x+=nx*k;v.vel.z+=nz*k;v.vel.y+=4;v.knockT=.6;v.hitT=.55;v.lastHit={by:a,t:S.clock};
    a.dashT=0;a.vel.x*=.3;a.vel.z*=.3;
    if(S.mode==='play'){a.hits++;if(G.onHit)G.onHit(a,v,ctx);}
  }
  function collide(){
    for(let x=0;x<4;x++)for(let y=x+1;y<4;y++){
      const a=players[x],b=players[y];
      if(!a||!b||!a.alive||!b.alive)continue;
      const dx=b.pos.x-a.pos.x,dz=b.pos.z-a.pos.z,dy=b.pos.y-a.pos.y,min=a.r+b.r;
      if(Math.abs(dy)>min)continue;
      const dh=Math.hypot(dx,dz),d=Math.hypot(dh,dy);
      if(d>=min)continue;
      let nx=1,nz=0;if(dh>1e-4){nx=dx/dh;nz=dz/dh;}
      const ia=1/a.mass,ib=1/b.mass,s=ia+ib,ov=min-d;
      a.pos.x-=nx*ov*ia/s;a.pos.z-=nz*ov*ia/s;b.pos.x+=nx*ov*ib/s;b.pos.z+=nz*ov*ib/s;
      if(S.mode==='play'&&G.onContact)G.onContact(a,b,ctx);
      const rel=(a.vel.x-b.vel.x)*nx+(a.vel.z-b.vel.z)*nz;
      if(rel<=0)continue;
      const j=(1+P.bounce)*rel/s;
      a.vel.x-=nx*j*ia;a.vel.z-=nz*j*ia;b.vel.x+=nx*j*ib;b.vel.z+=nz*j*ib;
      const ad=a.dashT>0,bd=b.dashT>0;let power=j;
      if(ad&&bd){
        a.vel.x-=nx*7;a.vel.z-=nz*7;b.vel.x+=nx*7;b.vel.z+=nz*7;a.vel.y+=3;b.vel.y+=3;
        a.dashT=b.dashT=0;a.knockT=b.knockT=.45;a.hitT=b.hitT=.4;
        a.lastHit={by:b,t:S.clock};b.lastHit={by:a,t:S.clock};power+=12;
      }else if(ad){hitBy(b,a,nx,nz);power+=8;}
      else if(bd){hitBy(a,b,-nx,-nz);power+=8;}
      else if(j>2.5){a.lastHit={by:b,t:S.clock};b.lastHit={by:a,t:S.clock};}
      if(power>3){
        const cx=a.pos.x+nx*a.r,cz=a.pos.z+nz*a.r,cy=(a.pos.y+b.pos.y)/2,n=Math.min(18,power|0);
        for(let k=0;k<n;k++)particle(cx,cy,cz,k&1?0xffffff:0xffe066,(Math.random()-.5)*10,Math.random()*7+2,(Math.random()-.5)*10,.35+Math.random()*.3,true,1);
        SFX.hit(Math.min(1.5,power/12));S.shake=Math.max(S.shake,Math.min(.6,power*.03));
      }
    }
  }
  function eliminate(p,why){
    if(!p.alive)return;
    if(S.mode==='lobby'){spawn(p,true);return;}
    p.alive=false;p.root.visible=false;p.outAt=S.clock;
    burst(p.pos.x,Math.max(p.pos.y,-10),p.pos.z,COL[p.i],20,9);
    SFX.out();
    if(G.onOut)G.onOut(p,ctx);
    if(why){toast(why);return;}
    const k=p.lastHit&&S.clock-p.lastHit.t<5?p.lastHit.by:null;
    toast(k&&k!==p?`${k.name} が ${p.name} を落とした！`:`${p.name} アウト！`);
  }

  /* ---------- 進行 ---------- */
  let bigTimer=0,toastTimer=0;
  function showBig(text,color,hold){netEv('b',text,color,hold);showBig0(text,color,hold);}
  function showBig0(text,color,hold){
    const el=$('big'),sp=el.firstElementChild;
    sp.textContent=text;sp.style.color=color||'#fff';
    el.classList.remove('pop');void el.offsetWidth;el.classList.add('pop');el.style.opacity=1;bigTimer=hold||1;
  }
  function toast(t){netEv('t',t);toast0(t);}
  function toast0(t){const el=$('toast');el.textContent=t;el.classList.add('on');toastTimer=1.8;}
  function startMatch(){
    if(NET.on&&!NET.host)return;
    let n=S.slots.filter(Boolean).length;
    if(n===0){S.slots[0]={dev:'kbA'};n=1;}
    if(NET.on?NET.cpu:n<2)for(let i=0;i<4;i++)if(!S.slots[i])S.slots[i]={cpu:true};
    if(!ready){S.wantStart=true;renderLobby();return;}
    syncPlayers();
    for(const p of all()){p.wins=0;p.hits=0;p.total=0;}
    S.round=0;S.champion=null;
    $('lobby').classList.add('hidden');$('result').classList.add('hidden');$('top').classList.remove('hidden');
    nextRound();
  }
  function nextRound(){
    S.round++;resetArena();if(MATCH.on)$('mwait').classList.add('hidden');
    for(const p of all()){spawn(p,false);p.score=0;p.data={};}
    S.mode='countdown';S.cd=3.9;S.lastCount=0;S.time=0;S.endWait=0;
    if(G.round)G.round(ctx);
    showBig('ラウンド '+S.round,'#fff',.9);renderHud();
  }
  function endRound(w){
    if(S.mode!=='play')return;
    S.mode='roundEnd';S.endT=3;
    for(const p of all())p.total+=Math.floor(p.score||0);
    if(w){w.wins++;showBig(w.name+' の勝ち！',CSS[w.i],2.6);SFX.win();}
    else showBig('引き分け','#fff',2.6);
    if(w&&w.wins>=S.target)S.champion=w;
    if(MATCH.on)MATCH.order=roundOrder(w);
    if(G.roundEnd)G.roundEnd(w,ctx);
    renderHud();
  }
  function scoreWinner(){
    const ps=all().slice().sort((a,b)=>b.score-a.score);
    if(!ps.length)return null;
    if(ps[1]&&Math.floor(ps[1].score)===Math.floor(ps[0].score))return null;
    return ps[0];
  }
  function showResult(){
    S.mode='result';
    const w=S.champion;
    if(MATCH.on&&!(NET.on&&!NET.host)){MATCH.ranks=finalRanks();MATCH.resT=3;}
    const rk=MATCH.on&&Array.isArray(MATCH.ranks)?MATCH.ranks:null;
    if(w){$('resTitle').textContent=w.name+(MATCH.on?' の勝ち！':' の優勝！');$('resTitle').style.color=w.i===2?'#c98f00':(w.i===3?'#13a57a':CSS[w.i]);}
    else{$('resTitle').textContent='引き分け';$('resTitle').style.color='';}
    const rows=all().sort(rk?(a,b)=>(rk[a.i]||9)-(rk[b.i]||9):(a,b)=>b.wins-a.wins||b.total-a.total);
    const extra=G.resultLabel?`<th>${G.resultLabel}</th>`:'';
    $('resTable').innerHTML=`<tr>${rk?'<th>順位</th>':''}<th style="text-align:left">プレイヤー</th><th>勝利</th>${extra}<th>${G.hitLabel||'ダッシュ命中'}</th></tr>`+
      rows.map(p=>`<tr>${rk?`<td>${rk[p.i]||'-'}位</td>`:''}<td><span class="chip" style="background:${CSS[p.i]}"></span>${p.name}</td><td>${p.wins}</td>${G.resultLabel?`<td>${p.total}</td>`:''}<td>${G.hitStat?G.hitStat(p):p.hits}</td></tr>`).join('');
    $('result').classList.remove('hidden');
  }
  function toLobby(){
    if(NET.on&&!NET.host)return;
    S.mode='lobby';resetArena();
    if(G.round)G.round(ctx);
    for(const p of all())spawn(p,true);
    ['result','pause','top'].forEach(id=>$(id).classList.add('hidden'));$('lobby').classList.remove('hidden');
    $('big').style.opacity=0;renderLobby();renderHud();
  }
  function pause(on){
    if(on){if(S.mode!=='play'&&S.mode!=='countdown')return;S.prev=S.mode;S.mode='paused';$('pause').classList.remove('hidden');}
    else{if(S.mode!=='paused')return;S.mode=S.prev;$('pause').classList.add('hidden');}
  }
  function updateGame(dt){
    S.clock+=dt;
    for(const p of all()){p.dashCd=Math.max(0,p.dashCd-dt);p.knockT-=dt;p.hitT-=dt;p.stunT-=dt;}
    if(S.mode==='countdown'){
      S.cd-=dt;
      if(S.cd<=3){const n=Math.ceil(S.cd);if(n!==S.lastCount&&n>0){S.lastCount=n;showBig(String(n),'#fff',.9);SFX.beep();}}
      if(S.cd<=0){S.mode='play';showBig('GO!','#ffe066',.7);SFX.go();}
    }else if(S.mode==='play'){
      S.time+=dt;
      if(G.update)G.update(ctx,dt);
      if(S.mode==='play'){
        if(G.mode==='survive'){
          const al=alive();
          if(al.length<=1){S.endWait+=dt;if(S.endWait>.8)endRound(al[0]||null);}
        }
        if(G.time&&S.time>=G.time)endRound(G.mode==='score'?scoreWinner():(alive().length===1?alive()[0]:null));
      }
    }else if(S.mode==='roundEnd'){
      S.endT-=dt;if(S.endT<=0){if(S.champion||(MATCH.on&&S.round>=S.target*2+1))showResult();else nextRound();}
    }else if(S.mode==='lobby'&&G.lobby)G.lobby(ctx,dt);
    for(const t of tiles){
      if(t.state===1){t.t-=dt;t.m.position.x=t.x+(Math.random()-.5)*.08;t.m.position.z=t.z+(Math.random()-.5)*.08;if(t.t<=0){t.state=2;t.vy=0;}}
      else if(t.state===2){
        t.vy+=P.g*.8*dt;t.m.position.y+=t.vy*dt;t.m.rotation.x+=dt*(t.i%2?.6:-.5);t.m.rotation.z+=dt*(t.j%2?.5:-.4);
        if(t.m.position.y<-30||(Math.hypot(t.x,t.z)<rockR&&t.m.position.y<-1.4)){t.m.visible=false;t.state=3;}
      }
    }
  }

  /* ---------- メニュー ---------- */
  function devName(s){if(s.cpu)return 'コンピューター';if(s.net)return s.me?'あなた（オンライン）':'オンライン';if(s.dev==='kbA')return 'キーボード左';if(s.dev==='kbB')return 'キーボード右';return 'パッド '+(+s.dev.slice(3)+1);}
  function renderLobby(){
    $('slots').innerHTML=S.slots.map((s,i)=>s
      ?`<li><span class="chip" style="background:${CSS[i]}"></span><b>${s.cpu?'CPU':s.net?escH(s.nick):'P'+(i+1)}</b><span class="dev">${devName(s)}</span>${s.net||(NET.on&&!NET.host)?'':`<button class="x" data-i="${i}" aria-label="${escH(pName(i))}を外す">×</button>`}</li>`
      :`<li class="empty"><span class="chip" style="background:${CSS[i]}"></span><b>空き</b><span class="dev">${NET.on?(NET.cpu?'スタートでCPUが入ります':'空き（人だけで遊ぶ）'):'ボタンを押して参加'}</span></li>`).join('');
    $('targetBtn').textContent='先取 '+S.target+'勝';
    const sb=$('startBtn');
    sb.classList.toggle('wait',!ready&&S.wantStart);
    if(NET.on&&!NET.host){sb.classList.add('wait');sb.textContent='ホストの開始を待っています…';return;}
    sb.innerHTML=!ready&&S.wantStart?'準備ができたら始まります…':'スタート <span style="font-weight:500;font-size:14px">Enter / Start</span>';
  }
  let hudRefs=[];
  function renderHud(){
    $('hud').innerHTML=players.map((p,i)=>p?`<div class="card" style="--c:${CSS[i]}"><span class="chip" style="background:${CSS[i]}"></span><div><b>${p.name}</b>`+
      (S.mode==='lobby'?'':`<div class="wins">${Array.from({length:S.target},(_,k)=>`<i class="${k<p.wins?'on':''}"></i>`).join('')}</div>`)+
      `<div class="cd"><i></i></div></div>${G.hud?'<span class="sc"></span>':''}</div>`:'').join('');
    const cards=[...$('hud').children];let c=0;
    hudRefs=players.map(p=>{if(!p)return null;const el=cards[c++];return {el,bar:el.querySelector('.cd i'),sc:el.querySelector('.sc'),last:null};});
  }
  function join(dev){
    if(NET.on||MATCH.on)return;
    if(S.slots.some(s=>s&&s.dev===dev))return;
    let idx=S.slots.indexOf(null);if(idx<0)idx=S.slots.findIndex(s=>s&&s.cpu);if(idx<0)return;
    if(ready)removePlayer(idx);
    S.slots[idx]={dev};syncPlayers();renderLobby();renderHud();SFX.join();
  }
  function leave(i){if(MATCH.on)return;if(NET.on&&(!NET.host||(S.slots[i]&&S.slots[i].net)))return;S.slots[i]=null;syncPlayers();renderLobby();renderHud();}
  function addCpu(){if(MATCH.on||(NET.on&&!NET.host))return;const i=S.slots.indexOf(null);if(i<0)return;S.slots[i]={cpu:true};syncPlayers();renderLobby();renderHud();SFX.join();}
  $('slots').addEventListener('click',e=>{const b=e.target.closest('.x');if(b)leave(+b.dataset.i);});
  const click=(id,fn)=>$(id).addEventListener('click',e=>{audio();e.currentTarget.blur();fn();});
  click('cpuBtn',addCpu);
  click('targetBtn',()=>{if(MATCH.on||(NET.on&&!NET.host))return;S.target=S.target===1?2:S.target===2?3:S.target===3?5:1;saveSeats();renderLobby();renderHud();});
  click('startBtn',startMatch);click('resumeBtn',()=>pause(false));click('quitBtn',()=>{if(MATCH.on){pause(false);mpost({type:'quit',token:MATCH.token});return;}toLobby();});click('againBtn',startMatch);click('lobbyBtn',toLobby);
  function menuInput(){
    if(MATCH.on){
      // 1試合モード：始まりは親の合図（go）だけ。結果は Enter / Start で早めに返せる
      const st=pressed.has('Enter')||pressed.has('NumpadEnter')||[0,1,2,3].some(i=>padEdge(i,[9]));
      const esc=pressed.has('Escape');
      if(S.mode==='result'){if(st)sendResult();}
      else if(!NET.on){
        if(S.mode==='play'||S.mode==='countdown'){if(esc||st)pause(true);}
        else if(S.mode==='paused'){if(esc||st)pause(false);}
      }
      return;
    }
    if(NET.on){
      const st=pressed.has('Enter')||pressed.has('NumpadEnter')||[0,1,2,3].some(i=>padEdge(i,[9]));
      if(NET.host&&st&&(S.mode==='lobby'||S.mode==='result'))startMatch();
      return;
    }
    const st=pressed.has('Enter')||pressed.has('NumpadEnter')||[0,1,2,3].some(i=>padEdge(i,[9]));
    const esc=pressed.has('Escape');
    if(S.mode==='lobby'){
      if(pressed.has('Space')||pressed.has('ShiftLeft'))join('kbA');
      if(pressed.has('Period')||pressed.has('Slash'))join('kbB');
      for(let i=0;i<4;i++){
        if(padEdge(i,[0,1,2,3]))join('pad'+i);
        if(padEdge(i,[8])){const k=S.slots.findIndex(s=>s&&s.dev==='pad'+i);if(k>=0)leave(k);}
      }
      if(st)startMatch();
    }else if(S.mode==='play'||S.mode==='countdown'){if(esc||st)pause(true);}
    else if(S.mode==='paused'){if(esc||st)pause(false);}
    else if(S.mode==='result'){if(st)startMatch();if(esc)toLobby();}
  }

  /* ---------- 描画 ---------- */
  function updateCamera(dt){
    let fx=0,fz=0,n=0;
    const act=alive().filter(p=>p.pos.y>-5);
    for(const p of act){fx+=p.pos.x;fz+=p.pos.z;n++;}
    if(n){fx/=n;fz/=n;}
    fx*=.5;fz*=.5;
    let spread=0;for(const p of act)spread=Math.max(spread,Math.hypot(p.pos.x-fx,p.pos.z-fz));
    const wide=Math.min(1,app.clientWidth/app.clientHeight),base=wallR/10.4;
    let dist=(S.mode==='lobby'||!n?33*Math.max(.8,base):Math.min(33,Math.max(19,16+spread*1.4)))/Math.max(.6,wide);
    if(G.camera==='fixed'||S.mode==='lobby'){fx=0;fz=0;if(G.camera==='fixed'&&S.mode!=='lobby')dist=30*Math.max(.8,base)/Math.max(.6,wide);}
    const k=1-Math.exp(-2.5*dt);
    camLook.x+=(fx-camLook.x)*k;camLook.z+=(fz-camLook.z)*k;camLook.y+=(-.5-camLook.y)*k;
    tmp.set(camLook.x,dist*.8,camLook.z+dist*.62);camPos.lerp(tmp,k);
    camera.position.copy(camPos);
    if(S.shake>0&&!reduce){camera.position.x+=(Math.random()-.5)*S.shake;camera.position.y+=(Math.random()-.5)*S.shake;}
    S.shake=Math.max(0,S.shake-dt*1.6);
    camera.lookAt(camLook);
    const w=app.clientWidth,h=app.clientHeight;
    const offT=S.mode==='lobby'&&w>720?Math.min(410,w*.34)/2:0;
    S.off+=(offT-S.off)*k;
    if(Math.abs(S.off)>.5)camera.setViewOffset(w,h,-S.off,0,w,h);else camera.clearViewOffset();
  }
  function angDiff(a,b){let d=(b-a)%(Math.PI*2);if(d>Math.PI)d-=Math.PI*2;if(d<-Math.PI)d+=Math.PI*2;return d;}
  function updateVisuals(dt){
    const w=app.clientWidth,h=app.clientHeight;
    for(const p of all()){
      p.face+=angDiff(p.face,p.faceT)*Math.min(1,dt*12);
      p.root.position.copy(p.pos);p.root.rotation.y=p.face;p.root.scale.setScalar(p.r/P.r);
      p.squash*=Math.exp(-9*dt);const sq=p.squash;p.rig.scale.set(1+sq,1-sq,1+sq);
      const hs=Math.hypot(p.vel.x,p.vel.z);p.rig.rotation.x=Math.min(.45,hs*.03)+(p.hitT>0?-.3:0);
      p.rig.rotation.z=p.stunT>0?Math.sin(S.clock*30)*.2:0;
      p.blink-=dt;if(p.blink<-.12)p.blink=1.5+Math.random()*3;
      p.eyes.scale.y=p.hitT>0||p.stunT>0?.25:(p.blink<0?.15:1);
      p.hover.rotation.z+=dt*(4+hs);
      p.bulbMat.color.setHex(p.dashCd<=0?COL[p.i]:0x55526a);
      const t=p.alive&&tileAt(p.pos.x,p.pos.z);
      p.ring.visible=!!t&&p.pos.y<9;
      if(p.ring.visible){p.ring.position.set(p.pos.x,.02,p.pos.z);p.ring.scale.setScalar(p.r/P.r);}
      if(p.alive&&(p.dashT>0||p.trailColor!=null)){
        p.trail-=dt;
        if(p.trail<=0){p.trail=p.dashT>0?.018:.06;particle(p.pos.x+(Math.random()-.5)*.4,p.pos.y-.2+(Math.random()-.5)*.4,p.pos.z+(Math.random()-.5)*.4,p.dashT>0||p.trailColor==null?COL[p.i]:p.trailColor,0,.5,0,.35,false,1.4*p.r/P.r);}
      }
      if(p.alive&&p.pos.y>-4){
        tmp.set(p.pos.x,p.pos.y+p.r+.75,p.pos.z).project(camera);
        p.tag.style.display=tmp.z<1?'':'none';
        p.tag.style.transform=`translate(${((tmp.x+1)/2*w).toFixed(1)}px,${((1-tmp.y)/2*h).toFixed(1)}px) translate(-50%,-100%)`;
      }else p.tag.style.display='none';
      const r=hudRefs[p.i];
      if(r){
        r.bar.style.width=((1-p.dashCd/P.dashCd)*100).toFixed(0)+'%';r.el.classList.toggle('out',!p.alive);
        if(r.sc){const s=S.mode==='lobby'?'':(NET.on&&!NET.host?(p.netHud||''):G.hud(p,ctx));if(s!==r.last){r.sc.textContent=s;r.last=s;}}
      }
    }
    for(const q of parts){
      if(!q.on)continue;
      q.life-=dt;if(q.life<=0){q.on=false;q.m.visible=false;continue;}
      if(q.grav)q.vy+=P.g*.6*dt;
      q.m.position.x+=q.vx*dt;q.m.position.y+=q.vy*dt;q.m.position.z+=q.vz*dt;
      q.m.rotation.x+=dt*5;q.m.rotation.y+=dt*4;
      q.m.scale.setScalar(q.size*(q.life/q.max));q.m.material.opacity=Math.min(1,q.life/q.max*1.6);
    }
    for(let n=waves.length-1;n>=0;n--){
      const v=waves[n];v.t+=dt;v.m.scale.setScalar(1+v.t*v.s);v.m.material.opacity=Math.max(0,1-v.t/.45);
      if(v.t>.45){scene.remove(v.m);v.m.geometry.dispose();v.m.material.dispose();waves.splice(n,1);}
    }
    for(const d of deco){
      if(d.spd){d.o.position.x+=d.spd*dt;if(d.o.position.x>75)d.o.position.x=-75;}
      else{d.bob+=dt;d.o.position.y=d.y+Math.sin(d.bob*.6)*.6;}
    }
  }
  function updateText(dt){
    if(MATCH.resT>0){MATCH.resT-=dt;if(MATCH.resT<=0)sendResult();}
    if(bigTimer>0){bigTimer-=dt;if(bigTimer<=0)$('big').style.opacity=0;}
    if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)$('toast').classList.remove('on');}
    if(S.mode!=='lobby'&&S.mode!=='result'){
      $('roundTxt').textContent='ラウンド '+S.round+(MATCH.ff?' ▶▶ 早送り':'');
      const tt=$('timeTxt');
      const s=G.time?Math.max(0,Math.ceil(G.time-S.time)):Math.floor(S.time);
      tt.textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
      tt.classList.toggle('low',!!G.time&&s<=5&&S.mode==='play');
    }
  }

  /* ---------- ゲームに渡す道具箱 ---------- */
  const ctx={THREE:null,scene:null,camera:null,T,P,A,S,tiles,tileAt,safeAt,dropTile,randomTile,wallR,players:all,alive,
    particle,burst,wave,toast,showBig,sfx:SFX,tone,eliminate,endRound,nearest,chase,COL,CSS,
    get playing(){return S.mode==='play';},
    rand:(a,b)=>a+Math.random()*(b-a),
    inArena:(x,z,m)=>{m=m||0;return A.shape==='circle'?Math.hypot(x,z)<wallR-m:Math.abs(x)<wallR-m&&Math.abs(z)<wallR-m;},
    shake:v=>{S.shake=Math.max(S.shake,v);}
  };

  /* ---------- ループ ---------- */
  let last=performance.now(),acc=0;const H=1/120;
  function frame(now){
    requestAnimationFrame(frame);
    const dt=Math.min(.05,(now-last)/1000);last=now;
    pollPads();
    if(ready&&NET.on&&!NET.host){netGuestFrame(dt);}
    else if(ready&&S.mode!=='paused'){
      // 1試合モードの生き残りラウンドで、人が全員落ちたら残りを3倍速で進める
      MATCH.ff=MATCH.on&&S.mode==='play'&&G.mode==='survive'&&all().some(p=>!p.cpu)&&all().every(p=>p.cpu||!p.alive)&&alive().length>1;
      for(let k=MATCH.ff?3:1;k>0;k--){
      const canMove=S.mode==='lobby'||S.mode==='play'||S.mode==='roundEnd';
      for(const p of all()){
        let inp={x:0,z:0,dash:false,jump:false};
        if(canMove&&p.alive){const sl=S.slots[p.i];inp=p.cpu?aiInput(p,dt):sl&&sl.net?(sl.me?devAny():remoteInput(p.i)):devInput(p.dev);}
        p.inp=inp;if(inp.dash)p.wantDash=true;if(inp.jump)p.wantJump=true;
      }
      acc+=dt;
      while(acc>=H){for(const p of all())if(p.alive)movePlayer(p,H);collide();acc-=H;}
      updateGame(dt);
      if(G.frame)G.frame(ctx,dt);
      }
      if(NET.on&&NET.host){NET.pubT-=dt;if(NET.pubT<=0){NET.pubT=.05;netPublishState();}}
    }
    menuInput();
    if(ready){updateCamera(dt);updateVisuals(dt);renderer.render(scene,camera);}
    updateText(dt);
    pressed.clear();
  }
  function boot(data){
    if(data&&[1,2,3,5].includes(data.target))S.target=data.target;
    if(!NET.on){loadSeats();if(ready)syncPlayers();}
    renderLobby();renderHud();
    requestAnimationFrame(t=>{last=t;frame(t);});
  }
  window.claude?.hot?.snapshot?.(()=>({target:S.target}));
  window.claude?.hot?.ready?window.claude.hot.ready(boot):boot(window.claude?.hot?.data??{});
  // オンライン接続口（目録の部屋から開かれたときだけ有効になる）
  (function(){
    const go=()=>{MGCNet.ready.then(netSetup);MGCNet.onSeats(()=>netSetup(MGCNet));MGCNet.onEnd(()=>netSetup({online:false}));};
    if(window.MGCNet)go();
    else if(window.parent!==window){const sc=document.createElement('script');sc.src=SELF_SRC?new URL('net.js',SELF_SRC).href:'../lib/net.js';sc.onload=go;document.head.appendChild(sc);}
  })();
  loadThree().then(()=>{try{init3D();}catch(e){showErr();throw e;}}).catch(showErr);
  function showErr(){
    if($('err'))return;
    $('loading').classList.add('hidden');
    const e=document.createElement('div');e.id='err';e.textContent='3D表示用のライブラリを読み込めませんでした。通信を確認して、ページを再読み込みしてください。';app.appendChild(e);
  }
}
window.Party={start,COL,CSS,loadThree};
})();
