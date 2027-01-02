/* コアフォレスト（開発中止）から残した研究所風の建物。lib/mecha.js の後に読み込む。
   labPlace は地面の高さ hgt(x,z) と scene があれば使う（なければ高さ0）。labFence はコアフォレストの地形専用。 */
/* =====================================================================
   研究所の見た目：建物・設備（MECHA.kit：ロボと同じトゥーン＋縁取り）
   1つの建物＝1つのスキン付きメッシュ＋縁取り。動く部品は骨、ランプの点灯は骨の大きさで切りかえる
   色：白〜灰色の板・こい金属の骨組み・建物ごとに1つのアクセント色・水色の光
   ===================================================================== */
const LABC={house:0x3a6fcf,shop:0xef8f2f,bench:0x2d74d4,store:0x1f9a8a,charge:0x22b5c9,furnace:0xd9443a,oil:0x6a4ac0,rubber:0x3f9a52,mill:0x2d9ad4,gen:0xf2b02e,beds:0x7a55cc,well:0x3a8ad0,tower:0xd8413a,sign:0x2d74d4};
function labMake(accent,fn,o){const K=MECHA.kit(Object.assign({accent},o||{}));fn(K.D,K);const r=K.done();r.root.userData.lab=r;return r;}
function labPlace(r,x,z,yaw,parent,dy){r.root.position.set(x,(typeof hgt==='function'?hgt(x,z):0)+(dy||0),z);r.root.rotation.y=yaw||0;(parent||scene).add(r.root);r.root.updateMatrixWorld(true);return r;}
const bvis=(b,on)=>MECHA.boneVis(b,on);
/* ---------- 部品 ---------- */
/* ランプ（点いている／消えているを骨で切りかえ）：tOn = 光る色のトークン */
function labLamp(D,K,name,parent,pos,r,tOn){
  if(!K.bones[name+'On']){K.bone(name+'On',parent||'root',[0,0,0]);K.bone(name+'Off',parent||'root',[0,0,0]);}
  D.ball(name+'On',tOn||'e',pos,r,1);D.ball(name+'Off','n',pos,r*.98,1);
}
/* 板の継ぎ目と角の柱がある、四角い研究所のブロック（底の中心が原点） */
function labBlock(D,bn,x,y,z,w,h,d,t,o){
  o=o||{};const c=o.c==null?Math.min(w,h,d)*.06:o.c;
  D.box(bn,'f',[x,y+.09,z],[w+.14,.18,d+.14],{c:.04});
  D.box(bn,t||'p',[x,y+.18+(h-.18)/2,z],[w,h-.18,d],{c});
  if(o.seams!==false){const ny=Math.max(2,Math.round(w/1.4)),nz=Math.max(2,Math.round(d/1.4)),hy=y+.18+(h-.18)/2;
    D.lines(bn,[x,hy,z+d/2+.004],w,h-.18,'z',ny);D.lines(bn,[x,hy,z-d/2-.004],w,h-.18,'z',ny);
    D.lines(bn,[x+w/2+.004,hy,z],d,h-.18,'x',nz);D.lines(bn,[x-w/2-.004,hy,z],d,h-.18,'x',nz);}
  if(o.corners!==false)for(const sx of[-1,1])for(const sz of[-1,1])D.box(bn,'f',[x+sx*w/2,y+.18+(h-.18)/2,z+sz*d/2],[.16,h-.18,.16],{c:.03});
  if(o.band)D.box(bn,o.band,[x,y+h*.72,z],[w+.05,.16,d+.05],{c:.03});
}
/* 屋上の機械（換気扇・アンテナ・パラボラ） */
function labRoofKit(D,bn,x,y,z,s,o){
  o=o||{};s=s||1;
  D.box(bn,'q',[x,y+.2*s,z],[.9*s,.4*s,.7*s],{c:.05*s});for(let k=0;k<3;k++)D.box(bn,'f',[x-.25*s+k*.25*s,y+.22*s,z+.355*s],[.12*s,.26*s,.02],{c:0});
  D.cyl(bn,'m',[x,y+.43*s,z],.26*s,.06*s,{seg:10});D.cyl(bn,'d',[x,y+.47*s,z],.2*s,.03*s,{seg:10});
  if(o.antenna!==false){const ax=x+(o.ax!=null?o.ax:-.9)*s,az=z+(o.az||0)*s;D.box(bn,'f',[ax,y+.06,az],[.24*s,.12,.24*s],{c:.02});D.rod(bn,'m',[ax,y,az],[ax,y+1.6*s,az],.035*s,{seg:6});
    D.rod(bn,'s',[ax-.22*s,y+1.2*s,az],[ax+.22*s,y+1.2*s,az],.02*s,{seg:5});D.ball(bn,'x',[ax,y+1.66*s,az],.075*s,1);}
  if(o.dish){const dx=x+o.dish[0]*s,dz=z+o.dish[1]*s;D.cyl(bn,'f',[dx,y+.2*s,dz],.06*s,.4*s,{seg:6});D.cyl(bn,'p',[dx,y+.48*s,dz],.42*s,.1*s,{r2:.18*s,seg:12,rot:[-.7,0,0]});D.rod(bn,'s',[dx,y+.5*s,dz],[dx,y+.75*s,dz+.28*s],.02*s,{seg:4});}
}
/* 縦のパイプ（とめ金つき） */
function labPipe(D,bn,a,b,r,t){D.rod(bn,t||'m',a,b,r,{seg:8});const n=Math.max(2,Math.round(Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])/1.1));
  for(let i=1;i<n;i++){const k=i/n;D.cyl(bn,'f',[a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k,a[2]+(b[2]-a[2])*k],r*1.35,r*1.2,{seg:8});}}
/* 金属のコンテナ箱 */
function labCrate(D,bn,x,y,z,s,t,ry){
  const o={rot:[0,ry||0,0]};const cr=Math.cos(ry||0),sr=Math.sin(ry||0),P=(lx,ly,lz)=>[x+lx*cr+lz*sr,y+ly,z-lx*sr+lz*cr];
  D.box(bn,t||'q',[x,y+s/2,z],[s*.96,s*.96,s*.96],Object.assign({c:s*.05},o));
  for(const sx of[-1,1])for(const sz of[-1,1])D.box(bn,'f',P(sx*s*.47,s/2,sz*s*.47),[s*.1,s,s*.1],Object.assign({c:.02},o));
  for(const sy of[0,1])D.box(bn,'f',P(0,s*(sy?.95:.05),0),[s*1.0,s*.08,s*1.0],Object.assign({c:.02},o));
  D.box(bn,'a',P(0,s*.62,s*.485),[s*.6,s*.12,.03],Object.assign({c:0},o));D.box(bn,'k',P(0,s*.4,s*.485),[s*.3,s*.16,.03],Object.assign({c:0},o));D.box(bn,'e',P(-s*.1,s*.4,s*.5),[s*.06,s*.06,.02],Object.assign({c:0},o));
}
/* 黄色と黒のしま（地面の帯） */
function labHazardPad(D,bn,x,y,z,w,d){D.box(bn,'d',[x,y+.03,z],[w,.06,d],{c:.02});
  const n=Math.max(4,Math.round(w/.4));D.stripes(bn,[x,y+.07,z+d/2-.1],w-.1,.03,.16,n,'x');D.stripes(bn,[x,y+.07,z-d/2+.1],w-.1,.03,.16,n,'x');}
/* 研究所の建物（村の家・工房）。w×d×h、正面 +z */
function labHouse(w,d,h,accent,o){
  o=o||{};
  return labMake(accent,(D,K)=>{const R='root',y0=.0,top=h+.18;
    labBlock(D,R,0,y0,0,w,h,d,'p',{band:'q'});
    // 屋根：アクセント色の板と、上の箱
    D.box(R,'a',[0,top+.11,0],[w+.42,.22,d+.42],{c:.06});D.box(R,'c',[0,top+.25,0],[w+.3,.06,d+.3],{c:.02});
    D.box(R,'q',[-w*.12,top+.42,d*.05],[w*.5,.36,d*.5],{c:.05});D.lines(R,[-w*.12,top+.42,d*.05+d*.25+.004],w*.5,.36,'z',3);
    labRoofKit(D,R,w*.28,top+.22,-d*.18,1,{dish:o.big?[-w*.62,-.1]:null,ax:o.big?-.2:-.9,az:o.big?.9:0});
    // 正面：扉（または大きなシャッター）
    const fz=d/2;
    if(o.garage){const gw=Math.min(3.4,w*.36),gh=Math.min(2.8,h*.66),gx=w*.22;
      D.box(R,'f',[gx,.18+gh/2,fz+.04],[gw+.3,gh+.2,.1],{c:.03});D.box(R,'m',[gx,.18+gh/2,fz+.09],[gw,gh,.06],{c:0});
      for(let k=1;k<7;k++)D.box(R,'f',[gx,.18+gh*k/7,fz+.125],[gw,.04,.02],{c:0});
      D.stripes(R,[gx,.24,fz+.14],gw,.12,.04,8,'x');D.box(R,'e',[gx,.18+gh+.18,fz+.1],[gw*.8,.07,.05],{c:0});
      labHazardPad(D,R,gx,0,fz+.75,gw+.4,1.2);}
    const dx=o.garage?-w*.24:0;
    D.box(R,'f',[dx,.18+1.0,fz+.04],[1.36,2.1,.1],{c:.03});D.box(R,'m',[dx,.18+.95,fz+.09],[1.14,1.9,.06],{c:0});D.box(R,'f',[dx,.18+.95,fz+.125],[.03,1.9,.02],{c:0});
    D.box(R,'k',[dx,.18+1.45,fz+.12],[.8,.36,.03],{c:0});D.box(R,'e',[dx,.18+2.15,fz+.1],[1.0,.07,.05],{c:0});
    D.box(R,'f',[dx+.82,.18+1.1,fz+.07],[.18,.3,.06],{c:.01});D.box(R,'e',[dx+.82,.18+1.14,fz+.105],[.08,.1,.02],{c:0});
    D.box(R,'d',[dx,.06,fz+.45],[1.5,.12,.7],{c:.02});D.stripes(R,[dx,.13,fz+.72],1.4,.02,.12,6,'x');
    // 窓（水色にうすく光る）
    const win=(x,y,z,ax,ww,hh)=>{if(ax==='z'){D.box(R,'f',[x,y,z+.03],[ww+.14,hh+.14,.07],{c:.02});D.box(R,'w',[x,y,z+.06],[ww,hh,.03],{c:0});D.box(R,'f',[x,y,z+.08],[.03,hh,.02],{c:0});}
      else{D.box(R,'f',[x+.03*ax,y,z],[.07,hh+.14,ww+.14],{c:.02});D.box(R,'w',[x+.06*ax,y,z],[.03,hh,ww],{c:0});}};
    const wy=.18+(h-.18)*.58,wh=Math.min(.9,h*.22);
    if(!o.garage){win(-w*.3,wy,fz,'z',w*.2,wh);win(w*.3,wy,fz,'z',w*.2,wh);}
    win(-w*.25,wy,-fz-.06,'z',w*.22,wh);win(w*.25,wy,-fz-.06,'z',w*.22,wh);
    for(const sx of[-1,1])win(sx*(w/2),wy,0,sx,d*.3,wh);
    // 横のパイプとケーブル
    labPipe(D,R,[w/2+.16,.18,-d*.3],[w/2+.16,top+.05,-d*.3],.07,'m');labPipe(D,R,[w/2+.16,.18,-d*.12],[w/2+.16,top-.3,-d*.12],.05,'a');
    D.box(R,'q',[w/2+.2,.6,-d*.21],[.25,.7,.55],{c:.03});D.box(R,'y',[w/2+.335,.75,-d*.21],[.02,.12,.4],{c:0});D.box(R,'g',[w/2+.335,.5,-d*.32],[.02,.06,.06],{c:0});
    labPipe(D,R,[-w/2-.14,.18,d*.25],[-w/2-.14,top+.05,d*.25],.06,'m');
    // 正面の上のアクセントの帯
    D.box(R,'a',[0,top-.25,fz+.03],[w*.98,.14,.04],{c:0});
    if(o.stack){const sx=o.stack[0],sz=o.stack[1];D.cyl(R,'q',[sx,top+1.4,sz],.45,2.8,{seg:10});for(const yy of[.5,1.4,2.3])D.cyl(R,'f',[sx,top+yy,sz],.5,.12,{seg:10});
      D.cyl(R,'a',[sx,top+2.8,sz],.5,.2,{seg:10});D.cyl(R,'d',[sx,top+2.92,sz],.34,.08,{seg:10});D.box(R,'y',[sx,top+2.0,sz+.47],[.3,.12,.02],{c:0});}
  });
}
/* 看板：画面つきの金属の柱 */
function labSign(){
  return labMake(LABC.sign,(D,K)=>{const R='root';D.box(R,'f',[0,.08,0],[.5,.16,.4],{c:.03});D.box(R,'m',[0,.7,0],[.14,1.2,.14],{c:.03});
    D.box(R,'p',[0,1.35,0],[1.34,.66,.14],{c:.05});D.box(R,'a',[0,1.71,0],[1.34,.08,.15],{c:.01});D.box(R,'w',[0,1.33,.075],[1.12,.44,.02],{c:0});
    for(let k=0;k<3;k++)D.box(R,'e',[-.3+k*.25,1.33,.09],[.16,.05,.01],{c:0});D.box(R,'w',[0,1.33,-.075],[1.12,.44,.02],{c:0});});
}
/* 工事の目じるし（まだ作っていない設備の場所） */
function labMarker(){
  return labMake(0xff8a3d,(D,K)=>{const R='root';
    for(let k=0;k<3;k++){const a=k/3*Math.PI*2;D.rod(R,'m',[Math.cos(a)*.35,0,Math.sin(a)*.35],[0,1.3,0],.03,{seg:5});}
    D.cyl(R,'f',[0,1.35,0],.12,.14,{seg:8});labLamp(D,K,'mk','root',[0,1.5,0],.1,'o');
    D.box(R,'a',[.3,1.05,0],[.5,.3,.03],{c:0});D.stripes(R,[.3,.94,.02],.5,.06,.01,5,'x');
    for(const [dx,dz] of [[-1.4,-1.4],[1.4,-1.4],[-1.4,1.4],[1.4,1.4]]){D.box(R,'d',[dx,.03,dz],[.5,.06,.12],{c:0});D.stripes(R,[dx,.07,dz],.48,.02,.1,4,'x');D.box(R,'y',[dx+(dx<0?.2:-.2),.06,dz+(dz<0?.2:-.2)],[.1,.06,.38],{c:0});}
  });
}
/* 光る輪（骨 name で回す）：充電台・寝床の充電の柱 */
function labRing(D,K,name,parent,pos,r,n){K.bone(name,parent||'root',pos);n=n||10;
  for(let k=0;k<n;k++){const a=k/n*Math.PI*2;D.box(name,k%2?'f':'e',[Math.cos(a)*r,0,Math.sin(a)*r],[r*.5,.07,.07],{c:0,rot:[0,-a+Math.PI/2,0]});}}
/* ---------- 組み立て台 ---------- */
function labBench(){
  return labMake(LABC.bench,(D,K)=>{const R='root';
    for(const sx of[-1,1])for(const sz of[-1,1])D.box(R,'f',[sx*1.12,.42,sz*.52],[.14,.84,.14],{c:.03});
    D.box(R,'q',[0,.26,0],[2.3,.06,1.1],{c:.02});
    D.box(R,'p',[-.72,.52,0],[.82,.58,1.1],{c:.04});for(let k=0;k<2;k++){D.box(R,'f',[-.72,.37+k*.29,.555],[.78,.02,.02],{c:0});D.box(R,'s',[-.72,.45+k*.29-.0,.57],[.24,.04,.03],{c:0});}
    D.box(R,'s',[0,.88,0],[2.62,.1,1.32],{c:.03});D.box(R,'a',[0,.88,.67],[2.64,.12,.04],{c:0});D.box(R,'a',[0,.88,-.67],[2.64,.12,.04],{c:0});
    D.box(R,'f',[-1.0,.99,.32],[.26,.12,.3],{c:.02});D.box(R,'m',[-1.0,1.08,.32],[.2,.08,.12],{c:.01}); // vise
    D.box(R,'q',[.15,.96,.18],[.62,.06,.42],{c:.01});for(let k=0;k<3;k++)D.box(R,'d',[-.05+k*.2,.995,.18],[.16,.02,.34],{c:0}); // tray
    D.box(R,'p',[-.95,1.15,-.42],[.5,.36,.08],{c:.02,rot:[-.35,0,0]});D.box(R,'w',[-.95,1.16,-.38],[.42,.27,.02],{c:0,rot:[-.35,0,0]});D.box(R,'f',[-.95,.98,-.48],[.08,.12,.08],{c:0});
    // robot arm
    K.bone('arm0','root',[.95,.93,-.36]);K.bone('arm1','arm0',[0,.16,0],[.5,0,0]);K.bone('arm2','arm1',[0,.52,0],[-1.6,0,0]);K.bone('arm3','arm2',[0,.42,0],[.6,0,0]);
    D.cyl('arm0','f',[0,.04,0],.18,.08,{seg:10});D.cyl('arm0','a',[0,.11,0],.13,.12,{seg:10});D.box('arm0','y',[0,.11,.13],[.12,.05,.02],{c:0});
    D.pin('arm1','f',[0,0,0],.07,.2,{seg:8});D.box('arm1','a',[0,.26,0],[.1,.5,.1],{c:.02});D.box('arm1','f',[0,.26,.055],[.03,.4,.02],{c:0});
    D.pin('arm2','f',[0,0,0],.06,.17,{seg:8});D.box('arm2','q',[0,.2,0],[.08,.4,.08],{c:.015});D.rod('arm2','r',[.06,0,0],[.06,.36,0],.012,{seg:4});
    D.box('arm3','f',[0,.06,0],[.12,.12,.12],{c:.02});D.rod('arm3','s',[0,.1,0],[0,.24,0],.02,{seg:6});D.ball('arm3','e',[0,.26,0],.03,0);
    // beacon
    D.rod(R,'m',[1.22,.93,.55],[1.22,1.45,.55],.025,{seg:5});labLamp(D,K,'bl','root',[1.22,1.5,.55],.07,'g');
  });
}
function labBench2(){
  return labMake(LABC.bench,(D,K)=>{const R='root',z=-.8;
    for(const sx of[-1,1])D.box(R,'f',[sx*1.24,1.25,z],[.12,2.5,.12],{c:.02});
    D.box(R,'p',[0,1.8,z],[2.4,1.3,.1],{c:.03});D.box(R,'a',[0,2.5,z],[2.6,.14,.16],{c:.02});
    D.box(R,'w',[-.62,2.0,z+.06],[.8,.5,.02],{c:0});D.box(R,'w',[.5,2.05,z+.06],[.5,.36,.02],{c:0});for(let k=0;k<4;k++)D.box(R,'e',[-.9+k*.18,1.86,z+.075],[.1,.04,.01],{c:0});
    for(let k=0;k<5;k++){D.box(R,'s',[.2+k*.2,1.45,z+.08],[.05,.4-k*.03,.04],{c:0});}
    D.box(R,'f',[0,2.62,z+.4],[2.2,.08,.12],{c:0});D.box(R,'e',[0,2.57,z+.4],[2.0,.04,.08],{c:0});
    D.box(R,'q',[1.6,.5,z+.2],[.6,1.0,.6],{c:.04});D.box(R,'a',[1.6,1.02,z+.2],[.64,.06,.64],{c:0});D.box(R,'y',[1.6,.6,z+.505],[.4,.08,.02],{c:0});
  });
}
/* ---------- 倉庫 ---------- */
function labCrates(){
  return labMake(LABC.store,(D,K)=>{const R='root';
    labHazardPad(D,R,.7,0,.5,3.4,2.6);
    labCrate(D,R,0,.06,0,1.2,'q',.0);labCrate(D,R,1.4,.06,.2,1.0,'p',.12);labCrate(D,R,.6,.06,1.2,.9,'a',-.1);labCrate(D,R,.7,1.25,.4,.8,'p',.3);
  });
}
function labShed(n){
  return labMake(LABC.store,(D,K)=>{const R='root',w=3.4,d=3,h=2.4;
    labBlock(D,R,0,0,0,w,h,d,'q',{seams:false});
    for(let k=0;k<7;k++){const x=-w/2+.3+k*(w-.6)/6;D.box(R,'m',[x,h/2+.1,d/2+.03],[.08,h-.4,.06],{c:0});}
    for(let k=0;k<6;k++){const z=-d/2+.35+k*(d-.7)/5;for(const sx of[-1,1])D.box(R,'m',[sx*(w/2+.03),h/2+.1,z],[.06,h-.4,.08],{c:0});}
    D.box(R,'f',[0,1.0,-d/2-.04],[1.5,1.9,.1],{c:.02});D.box(R,'m',[0,.95,-d/2-.09],[1.24,1.7,.05],{c:0});for(let k=1;k<8;k++)D.box(R,'f',[0,.1+k*.21,-d/2-.12],[1.24,.03,.02],{c:0});
    D.stripes(R,[0,.2,-d/2-.13],1.24,.12,.03,6,'x');D.box(R,'e',[0,2.0,-d/2-.08],[1.2,.06,.04],{c:0});
    D.box(R,'a',[0,h+.1,0],[w+.32,.2,d+.32],{c:.04});D.box(R,'c',[0,h+.22,0],[w*.6,.08,d*.6],{c:.02});
    for(let k=0;k<n;k++)D.box(R,'e',[-w/2+.5+k*.22,2.12,-d/2-.07],[.12,.12,.03],{c:0});
    labLamp(D,K,'sl','root',[w/2-.3,h+.32,-d/2+.3],.09,'o');
    labPipe(D,R,[-w/2-.12,.15,d*.3],[-w/2-.12,h+.05,d*.3],.06,'a');
  });
}
/* ---------- 充電台（村） ---------- */
function labCharger(){
  return labMake(LABC.charge,(D,K)=>{const R='root';
    D.box(R,'d',[0,.04,.6],[4.6,.08,2.4],{c:.02});D.stripes(R,[0,.1,1.75],4.5,.02,.12,12,'x');
    for(const sx of[-1,1]){const x=sx*1.6,z=1.2;D.cyl(R,'q',[x,.1,z],.62,.08,{seg:16});D.cyl(R,'e',[x,.15,z],.54,.03,{seg:16});D.cyl(R,'f',[x,.17,z],.46,.04,{seg:16});D.cyl(R,'a',[x,.2,z],.18,.03,{seg:10});
      D.rod(R,'r',[sx*.3,.1,.1],[x-sx*.5,.12,z-.3],.04,{seg:5});}
    D.box(R,'f',[0,.12,0],[.9,.24,.7],{c:.03});D.box(R,'p',[0,.95,0],[.62,1.5,.5],{c:.06});D.box(R,'a',[0,.6,0],[.64,.12,.52],{c:0});
    D.box(R,'w',[0,1.25,.255],[.44,.36,.02],{c:0});for(let k=0;k<4;k++)D.box(R,'g',[-.15+k*.1,1.1,.26],[.06,.04,.01],{c:0});
    D.cyl(R,'f',[0,1.78,0],.2,.16,{seg:10});labRing(D,K,'ring','root',[0,1.86,0],.32,10);D.cyl(R,'q',[0,1.98,0],.16,.1,{seg:10});
    labLamp(D,K,'cl','root',[0,2.1,0],.1,'e');
  });
}
/* ---------- 炉 ---------- */
function labFurnaceBase(){
  return labMake(LABC.furnace,(D,K)=>{const R='root';
    D.cyl(R,'f',[0,.12,0],1.38,.24,{seg:14});D.cyl(R,'q',[0,1.05,0],1.16,1.7,{seg:14});
    for(const y of[.42,1.62])D.cyl(R,'a',[0,y,0],1.21,.16,{seg:14});D.cyl(R,'f',[0,1.02,0],1.2,.06,{seg:14});
    for(let k=0;k<12;k++){const a=k/12*Math.PI*2;D.bolt(R,[Math.cos(a)*1.21,1.25,Math.sin(a)*1.21],'x',.02);}
    D.cyl(R,'m',[0,2.05,0],1.0,.3,{r2:1.14,seg:14});D.cyl(R,'d',[0,2.42,0],.52,.46,{r2:.9,seg:12});D.cyl(R,'f',[0,2.68,0],.56,.08,{seg:12});
    D.cyl(R,'m',[.5,3.25,.3],.22,1.8,{seg:10});for(const y of[2.7,3.4,4.0])D.cyl(R,'f',[.5,y,.3],.26,.1,{seg:10});D.cyl(R,'d',[.5,4.18,.3],.3,.08,{seg:10});
    D.box(R,'f',[0,.88,-1.08],[1.14,1.0,.3],{c:.04});D.stripes(R,[0,.33,-1.24],1.14,.1,.03,6,'x');
    D.box(R,'a',[0,1.46,-1.12],[1.0,.12,.26],{c:.02});
    labPipe(D,R,[-.9,.2,.6],[-.9,1.9,.6],.07,'m');D.rod(R,'m',[-.9,1.9,.6],[-.4,2.3,.3],.07,{seg:8});
  });
}
function labFurnaceBroken(){
  return labMake(LABC.furnace,(D,K)=>{const R='root';
    D.box(R,'k',[0,.88,-1.24],[.84,.64,.04],{c:0});D.rod(R,'n',[-.3,.7,-1.27],[.2,1.1,-1.27],.012,{seg:4});
    D.box(R,'q',[1.45,.12,-.6],[.7,.08,.5],{c:.01,rot:[.2,.5,.1]});D.box(R,'m',[1.1,.1,-1.4],[.5,.06,.4],{c:.01,rot:[-.15,1.1,0]});D.box(R,'a',[-1.4,.12,-.9],[.55,.08,.35],{c:.01,rot:[.1,-.4,.2]});
    D.rod(R,'m',[-1.7,.1,-.1],[-1.2,.12,-1.4],.07,{seg:8});D.box(R,'f',[.9,.08,-1.8],[.2,.16,.2],{c:.02,rot:[0,.6,0]});
  });
}
function labFurnaceFixed(){
  return labMake(LABC.furnace,(D,K)=>{const R='root';
    for(let k=0;k<5;k++)D.box(R,'f',[-.32+k*.16,.88,-1.255],[.04,.64,.04],{c:0});
    D.box(R,'p',[-1.35,.5,-.6],[.55,.9,.5],{c:.04});D.box(R,'w',[-1.35,.72,-.86],[.36,.26,.02],{c:0});D.box(R,'y',[-1.35,.3,-.86],[.4,.06,.02],{c:0});
    labLamp(D,K,'fl','root',[-1.22,1.0,-.86],.06,'o');D.ball(R,'g',[-1.47,1.0,-.86],.05,0);
    D.rod(R,'r',[-1.1,.8,-.5],[-.9,1.2,-.6],.03,{seg:4});
  });
}
function labFurnace2(){
  return labMake(LABC.furnace,(D,K)=>{const R='root';
    D.cyl(R,'m',[-.5,3.6,.45],.24,2.2,{seg:10});for(const y of[2.9,3.8,4.6])D.cyl(R,'f',[-.5,y,.45],.28,.1,{seg:10});D.cyl(R,'a',[-.5,4.72,.45],.31,.12,{seg:10});
    D.cyl(R,'a',[1.55,.75,.1],.38,1.3,{seg:12});D.cyl(R,'f',[1.55,1.42,.1],.4,.06,{seg:12});D.cyl(R,'q',[1.55,1.5,.1],.3,.12,{seg:12});
    D.rod(R,'m',[1.3,1.2,.1],[.9,1.6,0],.07,{seg:8});D.box(R,'f',[1.55,.12,.1],[.9,.24,.9],{c:.02});D.stripes(R,[1.55,.3,.56],.8,.1,.03,5,'x');
  });
}
/* ---------- 油田 ---------- */
function labOilBase(){return labMake(LABC.oil,(D,K)=>{const R='root';D.box(R,'d',[0,.03,0],[4.4,.06,3.4],{c:.03});D.box(R,'j',[0,.07,0],[4.0,.04,3.0],{c:.02});});}
function labPump(){
  return labMake(LABC.oil,(D,K)=>{const R='root';
    D.box(R,'f',[0,.16,0],[3.0,.32,1.1],{c:.04});D.stripes(R,[0,.2,.56],2.9,.12,.03,10,'x');
    D.box(R,'a',[-1.05,.62,0],[.75,.6,.66],{c:.06});D.box(R,'f',[-1.05,.62,.34],[.6,.4,.02],{c:0});for(let k=0;k<4;k++)D.box(R,'m',[-1.05,.48+k*.09,.345],[.56,.03,.01],{c:0});
    for(const sz of[-1,1]){D.rod(R,'m',[-.35,.32,sz*.45],[0,2.82,sz*.08],.06,{seg:6});D.rod(R,'m',[.35,.32,sz*.45],[0,2.82,sz*.08],.06,{seg:6});D.rod(R,'f',[-.24,1.4,sz*.3],[.24,1.4,sz*.3],.03,{seg:4});}
    D.box(R,'f',[0,2.84,0],[.3,.16,.3],{c:.02});
    K.bone('beam','root',[0,2.95,0]);
    D.pin('beam','s',[0,0,0],.09,.4,{seg:8});D.box('beam','a',[0,.02,0],[3.4,.26,.3],{c:.04});D.box('beam','f',[0,.17,0],[3.2,.05,.2],{c:0});
    D.box('beam','q',[1.78,-.25,0],[.42,.8,.36],{c:.06,bx:.7});D.box('beam','y',[1.98,-.25,0],[.02,.6,.3],{c:0});D.box('beam','d',[-1.5,-.32,0],[.55,.55,.44],{c:.06});
    D.rod('beam','s',[1.95,-.6,0],[1.95,-1.6,0],.025,{seg:5});
    D.cyl(R,'m',[1.95,.45,0],.16,.3,{seg:8});D.cyl(R,'f',[1.95,.65,0],.12,.12,{seg:8});D.cyl(R,'q',[1.95,.2,0],.26,.16,{seg:8});
    // tank + level gauge
    D.cyl(R,'a',[2.4,1.05,1.2],.8,1.9,{seg:14});for(const y of[.35,1.05,1.75])D.cyl(R,'f',[2.4,y,1.2],.83,.08,{seg:14});D.cyl(R,'m',[2.4,2.08,1.2],.6,.18,{r2:.8,seg:14});D.cyl(R,'f',[2.4,2.2,1.2],.2,.1,{seg:8});
    D.box(R,'f',[1.58,1.05,1.2],[.08,1.86,.28],{c:.01});D.box(R,'p',[1.6,1.05,1.2],[.06,1.72,.18],{c:0});
    for(let k=0;k<7;k++)D.rod(R,'s',[3.1,.2+k*.27,1.55],[3.24,.2+k*.27,1.55],.015,{seg:4});D.rod(R,'s',[3.1,.1,1.55],[3.1,2.1,1.55],.02,{seg:4});D.rod(R,'s',[3.24,.1,1.55],[3.24,2.1,1.55],.02,{seg:4});
    D.rod(R,'r',[1.95,.4,.2],[2.0,.3,.7],.05,{seg:6});D.rod(R,'r',[2.0,.3,.7],[2.0,.3,1.0],.05,{seg:6});
    labLamp(D,K,'ol','root',[-1.05,1.02,0],.08,'g');
  });
}
function labOil2(){
  return labMake(LABC.oil,(D,K)=>{const R='root';
    D.cyl(R,'a',[2.4,1.05,-1.4],.8,1.9,{seg:14});for(const y of[.35,1.05,1.75])D.cyl(R,'f',[2.4,y,-1.4],.83,.08,{seg:14});D.cyl(R,'m',[2.4,2.08,-1.4],.6,.18,{r2:.8,seg:14});D.cyl(R,'f',[2.4,2.2,-1.4],.2,.1,{seg:8});
    labPipe(D,R,[2.4,.25,-.6],[2.4,.25,.4],.08,'m');D.rod(R,'m',[1.2,.9,-.1],[2.0,.9,-1.0],.1,{seg:8});D.box(R,'f',[1.2,.5,-.1],[.3,.8,.3],{c:.02});D.box(R,'y',[1.2,.7,.06],[.2,.1,.02],{c:0});
  });
}
/* ---------- ゴムの木（樹液をあつめる機械つき） ---------- */
function labRubberTree(){
  return labMake(LABC.rubber,(D,K)=>{const R='root';
    D.cyl(R,'l',[0,1.4,0],.3,2.8,{r2:.38,seg:8});D.rod(R,'l',[0,2.2,0],[.6,2.9,.2],.12,{seg:6});D.rod(R,'l',[0,2.4,0],[-.5,3.0,-.2],.11,{seg:6});
    D.ball(R,'v',[0,3.4,0],1.35,1);D.ball(R,'u',[.65,3.75,.3],.85,1);D.ball(R,'v',[-.6,3.6,-.4],.9,1);D.ball(R,'u',[.1,4.1,-.3],.7,1);
    D.cyl(R,'f',[0,.95,0],.37,.16,{seg:10});D.cyl(R,'a',[0,1.35,0],.35,.1,{seg:10});D.bolt(R,[.37,.95,0],'x',.025);
    D.rod(R,'s',[.32,1.0,-.12],[.62,.92,-.3],.03,{seg:5});
    D.cyl(R,'q',[.75,.32,-.45],.22,.56,{seg:10});D.cyl(R,'a',[.75,.62,-.45],.24,.08,{seg:10});D.cyl(R,'f',[.75,.06,-.45],.25,.08,{seg:10});D.box(R,'w',[.75,.3,-.22],[.1,.36,.04],{c:0});
    D.rod(R,'r',[.62,.92,-.3],[.75,.68,-.45],.02,{seg:4});
    D.rod(R,'f',[-.55,0,.5],[-.55,.95,.5],.03,{seg:5});D.box(R,'p',[-.55,1.02,.5],[.32,.26,.14],{c:.03});D.box(R,'w',[-.55,1.04,.575],[.22,.12,.01],{c:0});labLamp(D,K,'rl','root',[-.55,1.2,.5],.05,'g');
  });
}
function labSapling(){return labMake(LABC.rubber,(D,K)=>{const R='root';D.cyl(R,'l',[0,.3,0],.3,.6,{seg:8});D.cyl(R,'f',[0,.5,0],.33,.1,{seg:8});D.ball(R,'u',[.1,.75,0],.18,0);});}
/* ---------- 拠点の風車（小さな風力発電機） ---------- */
function labMill(){
  return labMake(LABC.mill,(D,K)=>{const R='root';
    labBlock(D,R,0,0,0,1.5,1.0,1.3,'p',{seams:false});D.box(R,'w',[0,.62,.66],[.7,.32,.02],{c:0});D.box(R,'a',[0,.96,0],[1.55,.08,1.35],{c:0});
    D.cyl(R,'q',[0,2.6,0],.24,3.2,{r2:.4,seg:10});for(const y of[1.4,2.6,3.7])D.cyl(R,'f',[0,y,0],.36-(y-1.4)*.05,.1,{seg:10});D.cyl(R,'a',[0,1.15,0],.45,.14,{seg:10});
    D.box(R,'a',[0,4.25,.05],[.6,.56,1.4],{c:.12,tz:.85});D.box(R,'f',[0,4.0,.05],[.5,.1,1.2],{c:0});D.box(R,'p',[0,4.5,-.2],[.4,.1,.5],{c:.02});
    D.ball(R,'x',[0,4.6,-.45],.06,0);
    K.bone('rot','root',[0,4.25,.9]);
    D.zcyl('rot','q',[0,0,0],.2,.28,{seg:10});D.zcyl('rot','p',[0,0,.18],.14,.14,{r2:.2,seg:10});
    for(let k=0;k<3;k++){const a=k/3*Math.PI*2,ca=Math.cos(a),sa=Math.sin(a);
      D.box('rot','p',[-sa*.95,ca*.95,0],[.24,1.55,.05],{c:.02,rot:[0,0,a],tx:.6});D.box('rot','a',[-sa*1.62,ca*1.62,0],[.15,.22,.055],{c:0,rot:[0,0,a]});}
  });
}
/* ---------- 発電機 ---------- */
function labGen(){
  return labMake(LABC.gen,(D,K)=>{const R='root';
    labBlock(D,R,0,0,0,2.2,1.6,1.4,'p',{band:'a'});
    D.box(R,'d',[0,1.62,0],[2.0,.06,1.2],{c:.01});for(let k=0;k<7;k++)D.box(R,'f',[-.84+k*.28,1.67,0],[.1,.05,1.1],{c:0});
    D.cyl(R,'m',[.62,2.2,.25],.16,1.1,{seg:8});D.cyl(R,'f',[.62,2.0,.25],.2,.1,{seg:8});D.cyl(R,'d',[.62,2.78,.25],.24,.08,{seg:8});
    for(let k=0;k<4;k++)D.box(R,'f',[.45+k*.14,.75,-.715],[.06,.5,.02],{c:0});
    D.box(R,'f',[-.45,1.0,-.72],[.8,.62,.04],{c:.01});D.zcyl(R,'k',[-.6,1.04,-.75],.22,.03,{seg:14});D.zcyl(R,'p',[-.6,1.04,-.765],.19,.01,{seg:14});
    for(let k=0;k<5;k++){const a=-1.1+k*.55;D.box(R,'d',[-.6+Math.sin(a)*.15,1.04+Math.cos(a)*.15,-.775],[.015,.05,.01],{c:0,rot:[0,0,-a]});}
    D.box(R,'x',[-.6+Math.sin(1.1)*.15,1.04+Math.cos(1.1)*.15,-.776],[.02,.05,.01],{c:0,rot:[0,0,-1.1]});
    K.bone('needle','root',[-.6,1.04,-.785]);D.box('needle','d',[0,.07,0],[.018,.15,.01],{c:0});D.zcyl('needle','f',[0,0,0],.025,.012,{seg:8});
    labLamp(D,K,'gl','root',[-.15,1.18,-.74],.06,'g');labLamp(D,K,'gf','root',[-.15,.92,-.74],.06,'o');
    D.stripes(R,[0,.28,-.72],2.1,.14,.03,10,'x');
    D.pin(R,'f',[1.14,.82,0],.5,.1,{seg:14});D.pin(R,'d',[1.12,.82,0],.42,.08,{seg:14});
    K.bone('fan','root',[1.2,.82,0]);for(let k=0;k<5;k++){const a=k/5*Math.PI*2;D.box('fan','q',[0,Math.cos(a)*.2,Math.sin(a)*.2],[.03,.34,.12],{c:0,rot:[a,0,0]});}D.pin('fan','a',[0,0,0],.08,.06,{seg:8});
    for(let k=0;k<4;k++)D.box(R,'f',[1.21,.82-.3+k*.2,0],[.02,.02,.9],{c:0});
    D.rod(R,'r',[-1.1,.3,.5],[-1.5,.05,.9],.05,{seg:5});
  });
}
/* ---------- 寝床と充電台 ---------- */
function labBeds(){
  return labMake(LABC.beds,(D,K)=>{const R='root';
    D.box(R,'q',[0,.06,0],[10,.12,5],{c:.03});D.lines(R,[0,.08,2.505],10,.1,'z',8);
    D.box(R,'p',[0,1.55,-2.4],[10,2.9,.25],{c:.04});D.lines(R,[0,1.55,-2.27],10,2.8,'z',7);D.box(R,'a',[0,2.6,-2.26],[10,.14,.04],{c:0});
    for(const x of[-3,0,3]){D.box(R,'f',[x,1.95,-2.26],[1.3,.7,.04],{c:.01});D.box(R,'w',[x,1.95,-2.24],[1.14,.56,.02],{c:0});}
    D.box(R,'a',[0,3.05,-1.2],[10.6,.16,3.3],{c:.04,rot:[.3,0,0]});D.box(R,'q',[0,2.95,-1.2],[10.4,.06,3.1],{c:0,rot:[.3,0,0]});
    for(const x of[-4.9,-1.65,1.65,4.9]){D.rod(R,'f',[x,.12,.35],[x,2.62,.35],.07,{seg:6});D.box(R,'f',[x,.14,.35],[.24,.08,.24],{c:.02});}
    D.box(R,'e',[0,2.52,.4],[9.6,.05,.06],{c:0});
    for(let k=0;k<4;k++){const bx=-3.75+k*2.5;
      D.box(R,'m',[bx,.27,-1.2],[1.7,.3,2.1],{c:.05});D.box(R,'b',[bx,.47,-1.25],[1.4,.14,1.6],{c:.05});
      for(const sx of[-1,1])D.box(R,'a',[bx+sx*.8,.5,-1.2],[.1,.2,2.0],{c:.02});
      D.box(R,'p',[bx,.78,-2.08],[1.6,.66,.34],{c:.06});D.box(R,'w',[bx,.86,-1.9],[.9,.22,.02],{c:0});}
    labLamp(D,K,'bd','root',[0,2.42,-2.2],.09,'e');
    // charge posts at CHARGE1 (local)
    for(let k=0;k<4;k++){const cx=-4.5+k*3,cz=3.4;
      D.cyl(R,'q',[cx,.04,cz],.5,.06,{seg:14});D.cyl(R,'e',[cx,.08,cz],.43,.02,{seg:14});D.cyl(R,'f',[cx,.1,cz],.36,.03,{seg:14});
      D.box(R,'f',[cx,.1,cz+.72],[.3,.2,.3],{c:.02});D.box(R,'p',[cx,.55,cz+.72],[.16,.8,.16],{c:.02});D.cyl(R,'f',[cx,.98,cz+.72],.12,.06,{seg:8});
      labRing(D,K,'cr'+k,'root',[cx,1.04,cz+.72],.17,8);D.rod(R,'r',[cx,.1,cz+.6],[cx,.06,cz+.4],.025,{seg:4});}
  });
}
/* ---------- 井戸（くみ上げポンプ） ---------- */
function labWellBase(){
  return labMake(LABC.well,(D,K)=>{const R='root';
    D.cyl(R,'j',[0,.45,0],1.1,.9,{seg:14});D.cyl(R,'a',[0,.3,0],1.13,.12,{seg:14});D.cyl(R,'f',[0,.92,0],1.16,.12,{seg:14});
    D.cyl(R,'w',[0,.87,0],.86,.04,{seg:14});for(let k=0;k<6;k++){const a=k/6*Math.PI*2;D.bolt(R,[Math.cos(a)*1.14,.3,Math.sin(a)*1.14],'x',.022);}
  });
}
function labWellBroken(){
  return labMake(LABC.well,(D,K)=>{const R='root';
    D.box(R,'j',[1.3,.2,.4],[.4,.36,.35],{c:.05,rot:[0,.4,.1]});D.box(R,'j',[-1.15,.18,-.8],[.36,.3,.3],{c:.05,rot:[.1,.8,0]});
    D.box(R,'m',[.2,.1,1.45],[1.7,.12,.16],{c:.02,rot:[0,.6,0]});D.rod(R,'f',[-.5,.06,1.2],[.4,.3,1.7],.05,{seg:6});D.pin(R,'q',[.9,.1,-1.3],.3,.08,{seg:10});
  });
}
function labWellFixed(){
  return labMake(LABC.well,(D,K)=>{const R='root';
    for(const sx of[-1,1]){D.box(R,'f',[sx*.98,1.55,0],[.14,1.5,.14],{c:.02});D.box(R,'f',[sx*.98,.98,0],[.3,.1,.3],{c:.01});}
    D.box(R,'m',[0,2.25,0],[2.1,.12,.16],{c:.02});
    for(const sx of[-1,1])D.box(R,'a',[sx*.55,2.62,0],[1.25,.1,1.6],{c:.03,rot:[0,0,sx*.32]});D.box(R,'f',[0,2.82,0],[.14,.1,1.66],{c:0});
    D.pin(R,'q',[0,1.75,0],.34,.08,{seg:14});D.pin(R,'f',[0,1.75,0],.1,.3,{seg:8});for(let k=0;k<4;k++){const a=k/4*Math.PI;D.box(R,'f',[0,1.75,0],[.04,.6,.03],{c:0,rot:[a,0,0]});}
    D.rod(R,'s',[0,1.65,0],[0,.9,0],.02,{seg:4});D.cyl(R,'a',[0,1.0,0],.12,.16,{seg:8});
    D.rod(R,'m',[.95,.85,0],[1.45,.85,0],.06,{seg:8});D.rod(R,'m',[1.45,.85,0],[1.45,.6,0],.06,{seg:8});D.ball(R,'e',[1.36,2.1,.1],.05,0);
  });
}
function labPile(){
  return labMake(LABC.store,(D,K)=>{const R='root';
    D.cyl(R,'q',[0,.35,0],.72,.7,{seg:12});D.cyl(R,'y',[0,.7,0],.76,.1,{seg:12});D.cyl(R,'f',[0,.06,0],.76,.12,{seg:12});
    for(let k=0;k<6;k++){const a=k/6*Math.PI*2;D.box(R,'h',[Math.cos(a)*.765,.7,Math.sin(a)*.765],[.06,.105,.24],{c:0,rot:[0,-a,0]});}
    D.box(R,'a',[0,.42,.72],[.36,.12,.03],{c:0});
  });
}
/* ---------- 見張り塔（鉄骨の塔） ---------- */
function labTowerBase(){
  return labMake(LABC.tower,(D,K)=>{const R='root';
    for(const sx of[-1,1])for(const sz of[-1,1]){D.rod(R,'m',[sx*1.85,0,sz*1.85],[sx*1.45,9,sz*1.45],.14,{seg:6});D.box(R,'f',[sx*1.85,.15,sz*1.85],[.5,.3,.5],{c:.04});}
    const L=(y)=>1.85-(y/9)*.4;
    for(let i=0;i<4;i++){const y0=.3+i*2.15,y1=y0+2.15,a=L(y0),b=L(y1);
      for(const s of[-1,1]){D.rod(R,'f',[-a,y0,s*a],[b,y1,s*b],.05,{seg:4});D.rod(R,'f',[a,y0,s*a],[-b,y1,s*b],.05,{seg:4});
        D.rod(R,'f',[s*a,y0,-a],[s*b,y1,b],.05,{seg:4});D.rod(R,'f',[s*a,y0,a],[s*b,y1,-b],.05,{seg:4});}
      for(const s of[-1,1]){D.rod(R,i%2?'a':'q',[-b,y1,s*b],[b,y1,s*b],.07,{seg:5});D.rod(R,i%2?'a':'q',[s*b,y1,-b],[s*b,y1,b],.07,{seg:5});}}
    D.box(R,'p',[1.2,1.0,1.2],[.6,1.2,.5],{c:.04});D.box(R,'w',[1.2,1.2,1.46],[.4,.3,.02],{c:0});
  });
}
function labTowerBroken(){
  return labMake(LABC.tower,(D,K)=>{const R='root';
    D.box(R,'q',[.4,9.1,0],[3.2,.25,2.2],{c:.04,rot:[0,0,.25]});D.box(R,'f',[.4,8.95,0],[3.0,.1,2.0],{c:0,rot:[0,0,.25]});
    D.box(R,'p',[0,.12,2.7],[1.5,.16,1.0],{c:.03,rot:[.08,.4,0]});D.box(R,'a',[-.8,.1,3.2],[1.0,.1,.25],{c:.02,rot:[0,-.3,.05]});
    D.rod(R,'r',[1.2,8.6,.8],[1.6,6.2,1.2],.03,{seg:4});
  });
}
function labTowerFixed(){
  return labMake(LABC.tower,(D,K)=>{const R='root';
    D.box(R,'q',[0,9.1,0],[4.1,.3,4.1],{c:.05});D.box(R,'a',[0,9.0,0],[4.2,.14,4.2],{c:.02});
    for(const s of[-1,1]){D.rod(R,'s',[-1.95,9.9,s*1.95],[1.95,9.9,s*1.95],.04,{seg:5});D.rod(R,'s',[s*1.95,9.9,-1.95],[s*1.95,9.9,1.95],.04,{seg:5});}
    for(const sx of[-1,1])for(const sz of[-1,1])D.rod(R,'s',[sx*1.95,9.25,sz*1.95],[sx*1.95,9.9,sz*1.95],.04,{seg:5});
    labBlock(D,R,0,9.25,-.7,2.3,1.7,1.9,'p',{seams:false});D.box(R,'a',[0,11.05,-.7],[2.6,.16,2.2],{c:.03});
    for(const sx of[-1,1])D.box(R,'w',[sx*.55,10.3,.27],[.7,.5,.02],{c:0});D.box(R,'w',[0,10.3,-1.67],[1.6,.5,.02],{c:0});
    D.cyl(R,'f',[0,11.35,-.7],.1,.5,{seg:6});K.bone('radar','root',[0,11.6,-.7]);D.box('radar','q',[0,.05,0],[1.2,.36,.06],{c:.02,rot:[-.3,0,0]});D.box('radar','e',[0,.05,.04],[1.0,.04,.02],{c:0,rot:[-.3,0,0]});
    D.rod(R,'m',[.9,11.1,-1.4],[.9,12.6,-1.4],.04,{seg:5});labLamp(D,K,'tl','root',[.9,12.7,-1.4],.12,'x');
    for(const sx of[-1,1])D.rod(R,'s',[sx*.45,0,1.8],[sx*.45,9.9,1.8],.04,{seg:5});for(let k=1;k<28;k++)D.rod(R,'s',[-.45,k*.34,1.8],[.45,k*.34,1.8],.025,{seg:4});
    D.box(R,'y',[1.4,9.32,1.9],[.9,.12,.03],{c:0});
  });
}
/* ---------- 風車の丘の大きな風車（風力発電の塔） ---------- */
function labHillMill(){
  return labMake(LABC.tower,(D,K)=>{const R='root';
    D.cyl(R,'f',[0,.2,0],2.1,.4,{seg:14});D.cyl(R,'p',[0,4.2,0],1.0,7.6,{r2:1.6,seg:14});
    for(const y of[1.6,4.0,6.4])D.cyl(R,'a',[0,y,0],1.55-(y/8)*.55,.24,{seg:14});
    D.box(R,'f',[0,1.2,1.5],[1.1,2.0,.3],{c:.04});D.box(R,'m',[0,1.12,1.62],[.86,1.8,.1],{c:0});D.box(R,'e',[0,2.3,1.6],[.8,.08,.08],{c:0});
    for(const y of[3.2,5.4])D.box(R,'w',[0,y,1.42-(y/8)*.5],[.4,.6,.1],{c:0,rot:[-.07,0,0]});
    D.box(R,'q',[0,7.9,.4],[1.9,1.5,3.0],{c:.12,tz:.85,tx:.9});D.box(R,'a',[0,8.7,.4],[1.6,.14,2.6],{c:.02});D.box(R,'f',[0,7.9,1.92],[1.5,1.1,.06],{c:0});
    labRoofKit(D,R,0,8.75,-.3,.8,{antenna:true,ax:.6});
    K.bone('hub','root',[0,7.0,2.25]);D.zcyl('hub','q',[0,0,0],.5,.5,{seg:12});D.zcyl('hub','a',[0,0,.35],.34,.3,{r2:.46,seg:12});
    for(let k=0;k<4;k++){const b='bl'+k;K.bone(b,'hub',[0,0,0],[0,0,k*Math.PI/2]);
      D.box(b,'f',[0,3.2,0],[.16,5.6,.12],{c:.02});D.box(b,'p',[.36,3.7,-.03],[.56,4.5,.06],{c:.02});D.box(b,'a',[.36,6.1,-.03],[.56,.32,.07],{c:0});
      for(let i=0;i<4;i++)D.box(b,'f',[.36,1.8+i*1.15,.01],[.6,.04,.04],{c:0});}
  });
}
function labFallenBlade(){
  return labMake(LABC.tower,(D,K)=>{const R='root';D.box(R,'f',[0,0,0],[.16,5.6,.12],{c:.02});D.box(R,'p',[.36,.5,-.03],[.56,4.5,.06],{c:.02});D.box(R,'a',[.36,2.9,-.03],[.56,.32,.07],{c:0});});
}
/* ---------- 村のさくと街灯（ぜんぶで1つ） ---------- */
function labFence(lamps){
  return labMake(0x2d74d4,(D,K)=>{const R='root';
    for(let a=0;a<40;a++){const t=a/40*Math.PI*2;if(Math.abs(Math.sin(t))>.97||Math.abs(Math.cos(t))>.985)continue;
      const x=Math.cos(t)*56,z=Math.sin(t)*56,y=hgt(x,z+292);D.box(R,'m',[x,y+.45,z],[.16,.9,.16],{c:.03});D.box(R,'a',[x,y+.92,z],[.2,.08,.2],{c:.02});
      const t2=(a+.5)/40*Math.PI*2,x2=Math.cos(t2)*56,z2=Math.sin(t2)*56,y2=hgt(x2,z2+292);
      D.box(R,'q',[x2,y2+.68,z2],[.08,.1,8.6],{c:0,rot:[0,-t2,0]});D.box(R,'q',[x2,y2+.36,z2],[.06,.06,8.6],{c:0,rot:[0,-t2,0]});}
    for(const [x,z0] of lamps){const z=z0-292,y=hgt(x,z0);D.box(R,'f',[x,y+.1,z],[.4,.2,.4],{c:.03});D.cyl(R,'m',[x,y+1.35,z],.07,2.5,{seg:6});D.box(R,'a',[x,y+1.0,z],[.14,.3,.14],{c:.01});
      D.box(R,'p',[x,y+2.68,z],[.42,.22,.42],{c:.05});D.box(R,'f',[x,y+2.56,z],[.46,.05,.46],{c:0});}
  });
}
