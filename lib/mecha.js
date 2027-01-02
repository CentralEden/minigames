/* =====================================================================
   MECHA — hard-surface animal robots for コアフォレスト (Three.js r128)
   ---------------------------------------------------------------------
   Drop-in replacement for the old builder (g_bots.js: buildBot / animBot).
   Every robot = ONE SkinnedMesh (one merged geometry, one shared material)
   [+ one outline draw for the 'toon' / 'std+ol' styles].  Bones move the
   head, jaw, ears, legs (hip→knee→ankle→foot), wings and tail, so there is
   no per-part mesh and no per-part draw call.

   API
   ---
     MECHA.init(THREE, renderer, {style})   once. style: 'toon' (default: toon 3-step + rim + outline, matches the
                                            game's MeshToon world) | 'std' (PBR metal/rough + env, 1 draw) | 'std+ol'
     MECHA.setStyle(style)                  switch shared materials (existing bots: call MECHA.restyle(bot))
     MECHA.setLight(k)                      k = 0 night … 1 day: scales env reflections / emissive glow
     const bot = MECHA.build(spec)          spec (same shape as the game's coreSpec / wildSpec):
        { head:{a,st}, body:{a,st}, legs:{a,st}, back:{a,st}, tail:{a,st},   // a: 'r'|'d'|'b', st: 1..4 (★)
          pal: {main,sub[,light,glow,eye]}   // the core's palette (one per robot)
             | 'snow'…'steel' (id from MECHA.PALETTES) | 'own' (default: spec.core seed → palette,
               no core → classic animal colours) | 'wild' | 'night' | 'npc' (presets by body animal)
          look: {palId, pattern}            // THE core's look (save this per core); overrides pal. Also 'palId/pattern'.
          pattern: 'std'|'vest'|…           // paint pattern alone (with pal as an id)
          core: seed (number|string)        // with pal 'own' and no look: MECHA.palFromSeed(core) (legacy)
          eye / glow: 0xRRGGBB              // optional overrides of the palette's glow colours
          shape:0..3 (eye style), scale:1.25 }   // scale like the old SZ (root scale = scale × UNIT 1.6)
        any slot may be null (no body → floating core orb).
        returns bot = { pal (resolved palette), root, lift, body, head, seat, seatY, bodyY, legs[], wings[], tail[], spec,
                        ph, atkT, tris, draws, mesh }
          root  : THREE.Group to add to the scene (position / rotation.y = the robot's).
          seat  : Object3D on the body bone — add the hero to it (hero origin = his seat point).
          seatY : seat height in world units (already scaled), like the old bot.seatY.
          sc    : root scale; a hero parented to bot.seat should get scale 1/bot.sc.
     MECHA.animate(bot, dt, {spd, air, t})  per frame. spd = ground speed (units/s), air = in the air.
                                            bot.atkT = 0.22 → head lunge (bite / peck).
     MECHA.dispose(bot)                     remove + free the per-robot geometry.
     MECHA.PALETTES                         53 curated colour pairs [{id, jp, main, sub, glow[, light]}]
     MECHA.PATTERNS                         6 paint patterns [{id, jp, swap:[slots whose main/sub trade]}]
     MECHA.LOOKS                            179 allowed looks [{key:'palId/pattern', palId, pattern, jp}] =
                                            palettes × patterns minus near-duplicates (lookDist < LOOK_MIN)
     MECHA.pickLook(usedLooks, seed)        → {palId, pattern} not in usedLooks, as far as possible from the looks
                                            in use (new colour pairs first); deterministic for seed. All taken →
                                            least-used look with dup:true. usedLooks: [{palId,pattern}|'id/pat'|'id']
     MECHA.lookDist(a, b)                   game-distance difference of two looks (0 = same; ≥ LOOK_MIN = distinct)
     MECHA.lookFromSeed(seed)               any allowed look from a seed (no uniqueness)
     MECHA.palFromSeed(seed) / palIndex(seed)  deterministic palette for a core (hash of seed; legacy)
     MECHA.resolvePal(spec)                 → {main, sub, light, frame, glow, eye, pattern} actually used

   Attach points (body-local, body bone origin = body centre, +z = forward, +y = up)
   -----------------------------------------------------------------------------
     neck   [x,y,z]   head part origin (head is authored with its neck joint at 0,0,0)
     seat   [x,y,z]   hero seat surface
     back   {y,z,w}   back part centre; w = half width for side-mounted parts (wings, panniers)
     tail   [x,y,z]   tail part origin (tail authored pointing -z)
     hipsQ  [[x,y,z]×4] FL, FR, HL, HR for 4-legged leg parts (rabbit / dog)
     hipsB  [[x,y,z]×2] L, R for 2-legged leg parts (bird)
   Legs are authored as chains of 3 segments + foot; the build computes the
   standing hip height from the chain, and lifts the body so feet touch y=0.
   COLOUR: one palette per robot (その子の色, decided by the core). Every part,
   whatever animal, is painted with the same zones (main / sub / light / frame /
   glow — see "palettes" below), so swapping parts never changes the robot's
   colours; the animal reads from SHAPE only. ★2 adds plates / details + gold
   trim, ★3 cyan glowing trim, ★4 magenta trim (guardian) — trim ignores the palette.
   ===================================================================== */
(function(global){
'use strict';
let THREE=null,R=null;
const M={style:'std',light:1};
const UNIT=1.6; // model units → old game units: spec.scale 1.25 (old SZ) gives the old robots' size
const U={lift:{value:.1},envDiff:{value:.18},emi:{value:1.25},ol:{value:.0065},olc:{value:null},rim:{value:.35}};

/* ---------- palettes: ONE palette per robot (その子の色 = the core's colour) ----------
   Paint zones (tokens used by every part painter, whatever the animal):
     a  main plates      → pal.main     (big armour: shell, chest, helmet, thighs, wing blades)
     c  sub plates       → pal.sub      (spine / flank / shin plates, visor housing, alt. feathers)
     b  light accents    → pal.light    (ear insides, lip, keel, beak, chin; derived from main if omitted)
     f  frame            → FRAME        (shared dark metal skeleton — the same on every robot)
     s  steel  r rubber  k lens black  w white (teeth only)   — neutral, never tinted
     e  eye / light strips → pal.eye    g core → pal.glow    (emissive)
     t  rarity trim      → ★2 gold / ★3 cyan glow / ★4 magenta (independent of the palette) */
const FRAME=0x464d59;
const TRIM=[0,0,0xffcf4a,0x6fe8ff,0xff6ad5];
/* Core palettes: each is a distinct, high-contrast PAIR of colours (main + sub). Patterns (below) decide which
   of the two dominates, so a pair and its reverse are never both listed. Curated by hand, then checked by the
   look-distance test. id = stable save key (old ids kept with their colours); jp = name shown in the game. */
const W_=0xeceef0,CR=0xefebe3,CH=0x34363f,GLD=0xf2c12e;
const PALETTES=[
  {id:'snow',    jp:'ゆきしろ',   main:W_,      sub:0x3a6fcf,glow:0x45e2ff},
  {id:'hero',    jp:'ゆうしゃ',   main:0xf0eee9,sub:0xd8413a,glow:0x5ae6ff},
  {id:'panda',   jp:'パンダ',     main:W_,      sub:0x2e3038,glow:0x7dff8a},
  {id:'ruby',    jp:'えんじ',     main:0xa8354c,sub:0xe9dfcc,glow:0xffc54a},
  {id:'bamboo',  jp:'ささ',       main:0x3f9a52,sub:CR,     glow:0xff7a5a},
  {id:'mint',    jp:'ミント',     main:0x36bca5,sub:0xf1eee5,glow:0xfff07a},
  {id:'sky',     jp:'そら',       main:0x63cde8,sub:0xf3f5f7,glow:0xffd34a},
  {id:'violet',  jp:'すみれ',     main:0x7a55cc,sub:0xeeeaf6,glow:0x6ff3ff},
  {id:'peach',   jp:'もも',       main:0xf090b6,sub:0xf7f2f0,glow:0x7ff3ff},
  {id:'navy',    jp:'こん',       main:0x2f3e72,sub:0xc5ccd8,glow:0xff4a6a},
  {id:'steel',   jp:'はがね',     main:0xb5bdc9,sub:0xee8a2c,glow:0x5ae8ff},
  {id:'galaxy',  jp:'ぎんが',     main:0xb5bdc9,sub:0x6a3fb8,glow:0xff6ad0},
  {id:'bee',     jp:'はちみつ',   main:GLD,     sub:CH,     glow:0xff5f3a},
  {id:'flame',   jp:'ほのお',     main:0xd9443a,sub:0x3b3d47,glow:0xffd23a},
  {id:'sunset',  jp:'ゆうやけ',   main:0xef8f2f,sub:0x4d4a55,glow:0x5ff0ff},
  {id:'sprout',  jp:'わかば',     main:0xa3cf3e,sub:0x3a3d40,glow:0xfff27a},
  {id:'jade',    jp:'ひすい',     main:0x36bca5,sub:0x2f3a40,glow:0x7dffd0},
  {id:'sakura',  jp:'さくら',     main:0xf090b6,sub:0x4b4659,glow:0x7ff3ff},
  {id:'abyss',   jp:'しんかい',   main:0x484c57,sub:0x35c4e8,glow:0x45f0ff,light:0x9aa0ac},
  {id:'ember',   jp:'ひのこ',     main:0xd9443a,sub:GLD,    glow:0xfff0a0},
  {id:'ninja',   jp:'しのび',     main:0x2f3e72,sub:0xd8413a,glow:0xff4a4a},
  {id:'brave',   jp:'ゆうき',     main:0xd9443a,sub:0x2d62c8,glow:0x7af6ff},
  {id:'camellia',jp:'つばき',     main:0xa8354c,sub:0x2a9a80,glow:0xffd040},
  {id:'brocade', jp:'にしき',     main:0xa8354c,sub:0xe8b43a,glow:0x7af6ff},
  {id:'ocean',   jp:'うみ',       main:0x2d74d4,sub:0xf2952e,glow:0x7af6ff},
  {id:'kaki',    jp:'かき',       main:0xef8f2f,sub:0x3a8a46,glow:0xfff27a},
  {id:'star',    jp:'ほし',       main:GLD,     sub:0x2f5fc0,glow:0xff7a3a},
  {id:'night',   jp:'よぞら',     main:0x2f3e72,sub:0xe8b23a,glow:0x7af6ff},
  {id:'royal',   jp:'みやび',     main:0x7a55cc,sub:GLD,    glow:0x6ff3ff},
  {id:'clover',  jp:'クローバー', main:0x3f9a52,sub:0xf0c03a,glow:0x7af6ff},
  {id:'grape',   jp:'ぶどう',     main:0xa3cf3e,sub:0x6a4aa8,glow:0xfff27a},
  {id:'forest',  jp:'もり',       main:0x3f9a52,sub:0x4b4136,glow:0xffc040,light:0xd8ecb8},
  {id:'coral',   jp:'さんご',     main:0x36bca5,sub:0xf07a5a,glow:0xfff07a},
  {id:'aurora',  jp:'オーロラ',   main:0x7a55cc,sub:0x48d6b0,glow:0xfff27a},
  {id:'ice',     jp:'こおり',     main:0x63cde8,sub:0x2f4870,glow:0xfff27a},
  {id:'ramune',  jp:'ラムネ',     main:0x63cde8,sub:0xf08ab0,glow:0xfff27a},
  {id:'dream',   jp:'ゆめ',       main:0xf090b6,sub:0x6a4aa8,glow:0xfff27a},
  {id:'desert',  jp:'すな',       main:0xd8bf8a,sub:0x635545,glow:0x7dff6a},
  {id:'oasis',   jp:'オアシス',   main:0xd8bf8a,sub:0x2a8a8a,glow:0xffd34a},
  {id:'brick',   jp:'れんが',     main:0xd8bf8a,sub:0xb04a32,glow:0x7af6ff},
  {id:'pumpkin', jp:'かぼちゃ',   main:0xef8f2f,sub:0x5a3f9a,glow:0x8dff6a},
  {id:'frog',    jp:'かえる',     main:0xa3cf3e,sub:0x2d6fc8,glow:0xffa040},
  {id:'macaron', jp:'マカロン',   main:0xf090b6,sub:0x5fd0b0,glow:0xfff27a},
  {id:'melon',   jp:'すいか',     main:0x3f9a52,sub:0xe04a4a,glow:0xfff27a},
  {id:'meadow',  jp:'のはら',     main:0xd8bf8a,sub:0x3f8a48,glow:0xff7a5a},
  {id:'summer',  jp:'なつぞら',   main:0x63cde8,sub:0xef8a2a,glow:0xfff27a},
  {id:'lemon',   jp:'レモン',     main:0x63cde8,sub:GLD,    glow:0xff6ad0},
  {id:'cocoa',   jp:'ココア',     main:0x7a5236,sub:0xf2e6d0,glow:0x7af6ff},
  {id:'chocomint',jp:'チョコミント',main:0x5fd0b8,sub:0x6a4630,glow:0xff7ab0},
  {id:'tiger',   jp:'とら',       main:0xef8f2f,sub:0xf3efe6,glow:0x56e0ff},
  {id:'lilac',   jp:'ライラック', main:0xb79be8,sub:0x3a3550,glow:0xfff27a},
  {id:'azalea',  jp:'つつじ',     main:0xc8418f,sub:0xf3eef0,glow:0x7af6ff},
  {id:'teal',    jp:'あおみどり', main:0x1f8a8a,sub:GLD,    glow:0xff7ab0},
];
/* paint patterns: which colour of the pair goes on which part. Same paint zones, same geometry, same draw
   calls — only the vertex colours change. swap = parts whose main(a) / sub(c) zones trade colours.
   std / vest / limbs / inv differ in ≥ 45 % of the painted area from each other; twotone (legs+wings) / mask (all
   but the face) add ≥ 20 % variants. Looks that still read alike are removed by the distance test, not by hand. */
const PATTERNS=[
  {id:'std',   jp:'きほん',   swap:[]},
  {id:'vest',  jp:'ベスト',   swap:['body']},
  {id:'limbs', jp:'てあし',   swap:['head','legs','back']},
  {id:'inv',   jp:'はんてん', swap:['body','head','legs','back']},
  {id:'twotone',jp:'ツートン', swap:['legs','back']},
  {id:'mask',  jp:'おめん',   swap:['body','legs','back']},
];
/* default palette for an 'own' robot with no core given (full sets keep their classic look) */
const ANIMAL_PAL={
  r:{main:0xf1efea,sub:0x8b8ea6,light:0xffb3c9,glow:0x45e2ff},
  d:{main:0xe99f4c,sub:0x5f4a3c,light:0xfbe6c8,glow:0x45e2ff},
  b:{main:0x4fb2f5,sub:0x2c5f9e,light:0xffd54a,glow:0x45e2ff}
};
/* presets for non-player robots (go through the same unified path; chosen by the body animal) */
const PRESETS={
  wild:a=>{const p=ANIMAL_PAL[a];const g=0x8d8a96;return {main:mix(p.main,g,.45),sub:mix(p.sub,g,.45),light:mix(p.light,g,.45),glow:0x9a6ee0,eye:0xb890ff,frame:0x3a3b44};},
  night:a=>({main:0x2e3654,sub:0x1f2440,light:0x56608a,glow:0xff3030,eye:0xff3030,frame:0x16182a}),
  npc:a=>{const p=ANIMAL_PAL[a];const g=0xb88a5a;return {main:mix(p.main,g,.3),sub:0x8a6a4a,light:mix(p.light,g,.3),glow:0x9fe8ff,frame:0x40342c};}
};
function mix(x,y,k){const a=new THREE.Color(x);return a.lerp(new THREE.Color(y),k).getHex();}
function lum(x){const c=new THREE.Color(x);return .299*c.r+.587*c.g+.114*c.b;}
/* light accent: a pale tint of the main colour (a cool light grey when main is already near white) */
function lightOf(p){if(p.light!=null)return p.light;return lum(p.main)>.8?mix(p.main,0x8e97a6,.32):mix(p.main,0xfbf6ec,.62);}
function normPal(p){return {main:p.main,sub:p.sub,light:lightOf(p),frame:p.frame!=null?p.frame:FRAME,
  glow:p.glow!=null?p.glow:0x45e2ff,eye:p.eye!=null?p.eye:(p.glow!=null?p.glow:0x45e2ff),id:p.id||null,pattern:'std'};}
function hash32(seed){let h=2166136261>>>0;const s=String(seed);for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}
  h=(h^(h>>>15))>>>0;h=Math.imul(h,2246822519)>>>0;h=(h^(h>>>13))>>>0;return h>>>0;}
/* seed (number or string, e.g. a core id) → one of the palettes, deterministic */
function palIndex(seed){return hash32(seed)%PALETTES.length;}
function palFromSeed(seed){return PALETTES[palIndex(seed)];}
const PAL_BY_ID={};PALETTES.forEach((p,i)=>{p.i=i;PAL_BY_ID[p.id]=p;});
const PAT_BY_ID={};PATTERNS.forEach(p=>PAT_BY_ID[p.id]=p);
/* old palette ids that became a pattern of another pair */
const ALIAS={shadow:'flame/inv'};

/* ---------- looks = palette × pattern; distance check so no two looks read alike at game distance ----------
   Signature: for each part slot, the colour of its main-zone and its sub-zone (after the pattern swap),
   compared in OKLab, weighted by how much painted area that zone has on an average mixed build (SLOT_W,
   measured with MECHA._tally). A look is kept only if it is ≥ LOOK_MIN from every look kept before it
   (all palettes' standard look first, then each pattern in order). */
const SLOTS=['body','head','legs','back','tail'];
// [main zone, sub zone] = % of painted area on the 81 mixed builds (body 18.7/7.7, head 5.5/1.8 → ×1.45: the face draws the eye, legs 5/2.6, back 3.3/2.3, tail .9/.3)
const SLOT_W={body:[18.7,7.7],head:[8,2.6],legs:[5,2.6],back:[3.3,2.3],tail:[.9,.3]};
const LOOK_MIN=.04;
function oklab(hex){const f=v=>{v/=255;return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4);};
  const r=f(hex>>16&255),g=f(hex>>8&255),b=f(hex&255);
  const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
  return [.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s];}
function dE(a,b){return Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);}
/* at game distance, colours closer than JND read as the same (charcoal≈navy, red≈ruby, white≈cream): only the excess counts */
const JND=.06;function zd(a,b){return Math.max(0,dE(a,b)-JND);}
function lookKey(l){if(!l)return null;if(typeof l==='string')return ALIAS[l]||(l.indexOf('/')<0?l+'/std':l);const id=l.palId||l.id;return ALIAS[id]&&(!l.pattern||l.pattern==='std')?ALIAS[id]:id+'/'+(l.pattern||'std');}
function parseLook(l){const k=lookKey(l);if(!k)return null;const [palId,pattern]=k.split('/');return {palId,pattern:pattern||'std'};}
const SIG_CACHE={};
function lookSig(l){const k=lookKey(l);if(SIG_CACHE[k])return SIG_CACHE[k];const L=parseLook(k),p=PAL_BY_ID[L.palId];if(!p)return null;
  const sw=(PAT_BY_ID[L.pattern]||PATTERNS[0]).swap,M=oklab(p.main),S=oklab(p.sub);
  return SIG_CACHE[k]=SLOTS.map(s=>sw.indexOf(s)>=0?[S,M]:[M,S]);}
function lookDist(x,y){const A=lookSig(x),B=lookSig(y);if(!A||!B)return 1;let d=0,w=0;
  SLOTS.forEach((s,i)=>{const W=SLOT_W[s];d+=W[0]*zd(A[i][0],B[i][0])+W[1]*zd(A[i][1],B[i][1]);w+=W[0]+W[1];});return d/w;}
let LOOKS=null,REJECTED=null;
function allLooks(){if(LOOKS)return LOOKS;LOOKS=[];REJECTED=[];
  for(const pat of PATTERNS)for(const p of PALETTES){const k=p.id+'/'+pat.id;let near=null,nd=9;
    for(const o of LOOKS){const d=lookDist(k,o.key);if(d<nd){nd=d;near=o.key;}}
    if(nd>=LOOK_MIN)LOOKS.push({key:k,palId:p.id,pattern:pat.id,jp:p.jp+(pat.id==='std'?'':'・'+pat.jp)});else REJECTED.push({key:k,near,d:+nd.toFixed(3)});}
  return LOOKS;}
/* pick a look for a new core: not in usedLooks, as different as possible from the looks in use,
   deterministic for a seed. usedLooks: array of {palId,pattern} | 'palId/pattern' | 'palId'.
   If every look is taken, returns the least-used one (dup:true). */
function pickLook(usedLooks,seed){
  const L=allLooks(),used=(usedLooks||[]).map(lookKey).filter(Boolean),U=new Set(used),h=hash32(seed==null?used.length:seed);
  const out=o=>({palId:o.palId,pattern:o.pattern});
  let cand=L.filter(o=>!U.has(o.key));
  if(!cand.length){const cnt={};used.forEach(k=>cnt[k]=(cnt[k]||0)+1);const mn=Math.min(...L.map(o=>cnt[o.key]||0));
    const pool=L.filter(o=>(cnt[o.key]||0)===mn);return Object.assign(out(pool[h%pool.length]),{dup:true});}
  if(!used.length){const std=cand.filter(o=>o.pattern==='std');return out(std[h%std.length]);}
  const usedPal=new Set(used.map(k=>k.split('/')[0]));
  // score = distance to the nearest look in use; a colour pair already in use counts half (prefer new pairs)
  const sc=cand.map(o=>{let m=9;for(const k of U){const d=lookDist(o.key,k);if(d<m)m=d;}return usedPal.has(o.palId)?m*.5:m;});
  const best=Math.max(...sc),pool=cand.filter((o,i)=>sc[i]>=best*.8);
  return out(pool[h%pool.length]);}
function lookFromSeed(seed){const L=allLooks();const o=L[hash32('look:'+seed)%L.length];return {palId:o.palId,pattern:o.pattern};}
/* the robot's ONE palette: spec.pal = {main,sub[,light,glow,eye]} | palette id | 'own' | 'wild' | 'night' | 'npc'
   spec.look = {palId, pattern} (or 'palId/pattern') overrides pal; spec.pattern sets the paint pattern alone.
   spec.core (seed) picks a curated palette when pal is 'own'; spec.glow / spec.eye override the glow colours. */
function resolvePal(spec){
  const a=(spec.body&&spec.body.a)||(spec.head&&spec.head.a)||'r';let p=spec.pal,pat=spec.pattern||'std';
  const lk=spec.look?parseLook(spec.look):null;
  if(lk&&PAL_BY_ID[lk.palId]){p=PAL_BY_ID[lk.palId];pat=lk.pattern;}
  else if(p&&typeof p==='object')p=p;
  else if(PRESETS[p])p=PRESETS[p](a);
  else if(typeof p==='string'&&p!=='own'){if(ALIAS[p]&&!spec.pattern){const k=parseLook(ALIAS[p]);p=PAL_BY_ID[k.palId];pat=k.pattern;}else p=PAL_BY_ID[p]||ANIMAL_PAL[a];}
  else p=spec.core!=null?palFromSeed(spec.core):ANIMAL_PAL[a];
  const P=normPal(p);P.pattern=PAT_BY_ID[pat]?pat:'std';
  if(!PRESETS[spec.pal]){if(spec.glow!=null)P.glow=spec.glow;if(spec.eye!=null)P.eye=spec.eye;else if(spec.glow!=null)P.eye=spec.glow;}
  return P;
}
/* kept for older callers: per-animal palette in the old {a,b,c,f,eye,core} shape */
function palOf(a,kind,spec){const P=resolvePal(Object.assign({},spec||{},{pal:kind||'own',body:{a}}));return {a:P.main,b:P.light,c:P.sub,f:P.frame,eye:P.eye,core:P.glow};}
/* token → [hex, metal, rough, emissive] */
function tokens(P,st,swap){
  const tr=TRIM[Math.min(st|0,4)]||0xf2c14e,A=swap?P.sub:P.main,C=swap?P.main:P.sub;
  const T={a:[A,0,.38,0],b:[P.light,0,.4,0],c:[C,0,.42,0],f:[P.frame,.6,.42,0],s:[0xb9c2ce,.95,.24,0],
    r:[0x24252b,0,.85,0],k:[0x0d0f14,.4,.12,0],e:[P.eye,0,.5,1],g:[P.glow,0,.5,1],w:[0xf2f2f0,.2,.4,0],
    t:[tr,st>=3?.3:.35,.32,st>=3?.85:.22]};
  for(const k in T)T[k].n=k;return T;
}

/* ---------- primitive generators (local, convex, centred → outward winding check) ---------- */
function triOut(T,a,b,c,oa,ob,oc){
  const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
  const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
  if(nx*nx+ny*ny+nz*nz<1e-14)return;
  const mx=a[0]+b[0]+c[0],my=a[1]+b[1]+c[1],mz=a[2]+b[2]+c[2];
  if(nx*mx+ny*my+nz*mz<0)T.push([a,c,b,oa,oc,ob]);else T.push([a,b,c,oa,ob,oc]);
}
const nz3=v=>{const l=Math.hypot(v[0],v[1],v[2])||1;return [v[0]/l,v[1]/l,v[2]/l];};
/* chamfered box w×h×d, chamfer c; o:{tx,tz top scale, bx,bz bottom scale, fx,fz top shift} */
function cbox(w,h,d,c,o){
  o=o||{};const H=[w/2,h/2,d/2];
  if(!(c>0))return pbox(H,o);
  c=Math.min(c,H[0]*.9,H[1]*.9,H[2]*.9);
  const Q=(ax,s,sg)=>{const v=[0,0,0];for(let i=0;i<3;i++)v[i]=i===ax?s*H[i]:sg[i]*(H[i]-c);return v;};
  const quads=[];
  for(let ax=0;ax<3;ax++)for(const s of[-1,1]){const a1=(ax+1)%3,a2=(ax+2)%3;const pts=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>{const g=[0,0,0];g[a1]=u;g[a2]=v;return Q(ax,s,g);});quads.push(pts);}
  for(let a1=0;a1<3;a1++)for(let a2=a1+1;a2<3;a2++){const a3=3-a1-a2;for(const s1 of[-1,1])for(const s2 of[-1,1]){
    const g=(m)=>{const x=[0,0,0];x[a2]=s2;x[a1]=s1;x[a3]=m;return x;};
    quads.push([Q(a1,s1,g(-1)),Q(a1,s1,g(1)),Q(a2,s2,g(1)),Q(a2,s2,g(-1))]);}}
  const tris=[];
  for(const sx of[-1,1])for(const sy of[-1,1])for(const sz of[-1,1])tris.push([Q(0,sx,[0,sy,sz]),Q(1,sy,[sx,0,sz]),Q(2,sz,[sx,sy,0])]);
  const tx=o.tx==null?1:o.tx,tz=o.tz==null?1:o.tz,bx=o.bx==null?1:o.bx,bz=o.bz==null?1:o.bz,fx=o.fx||0,fz=o.fz||0;
  const def=v=>{const t=(v[1]+H[1])/(2*H[1]);return [v[0]*(bx+(tx-bx)*t)+fx*t,v[1],v[2]*(bz+(tz-bz)*t)+fz*t];};
  const on=v=>nz3([v[0]/H[0],v[1]/H[1],v[2]/H[2]]);
  const T=[];
  const add=(a,b,cc)=>triOut(T,a,b,cc,on(a),on(b),on(cc));
  for(const q of quads){add(q[0],q[1],q[2]);add(q[0],q[2],q[3]);}
  for(const t of tris)add(t[0],t[1],t[2]);
  // deform after the winding check
  return T.map(t=>[def(t[0]),def(t[1]),def(t[2]),t[3],t[4],t[5]]);
}
function pbox(H,o){
  const tx=o.tx==null?1:o.tx,tz=o.tz==null?1:o.tz,bx=o.bx==null?1:o.bx,bz=o.bz==null?1:o.bz,fx=o.fx||0,fz=o.fz||0;
  const def=v=>{const t=(v[1]+H[1])/(2*H[1]);return [v[0]*(bx+(tx-bx)*t)+fx*t,v[1],v[2]*(bz+(tz-bz)*t)+fz*t];};
  const T=[],C=[];for(const x of[-1,1])for(const y of[-1,1])for(const z of[-1,1])C.push([x*H[0],y*H[1],z*H[2]]);
  const on=v=>nz3([Math.sign(v[0]),Math.sign(v[1]),Math.sign(v[2])]);
  const F=[[0,1,3,2],[4,5,7,6],[0,1,5,4],[2,3,7,6],[0,2,6,4],[1,3,7,5]];
  for(const f of F){const a=C[f[0]],b=C[f[1]],c=C[f[2]],d=C[f[3]];triOut(T,a,b,c,on(a),on(b),on(c));triOut(T,a,c,d,on(a),on(c),on(d));}
  return T.map(t=>[def(t[0]),def(t[1]),def(t[2]),t[3],t[4],t[5]]);
}
/* bevelled cylinder along Y: top radius r1, bottom r2, height h, seg sides, bevel b */
function cyl(r1,r2,h,seg,b){
  seg=seg||8;const hy=h/2;b=b==null?(Math.max(r1,r2)>.052?Math.min(r1,r2,hy)*.25:0):b;
  const rings=b>0.0005?[[r1-b,hy],[r1,hy-b],[r2,-hy+b],[r2-b,-hy]]:[[r1,hy],[r2,-hy]];
  const T=[],off=Math.PI/seg;const rm=Math.max(r1,r2);
  const P=(r,y,k)=>{const a=off+k/seg*Math.PI*2;return [Math.cos(a)*r,y,Math.sin(a)*r];};
  const on=v=>nz3([v[0]/rm,v[1]/hy*.8,v[2]/rm]);
  const add=(a,bb,c)=>triOut(T,a,bb,c,on(a),on(bb),on(c));
  for(let k=0;k<seg;k++){
    for(let i=0;i<rings.length-1;i++){const A=P(rings[i][0],rings[i][1],k),B=P(rings[i][0],rings[i][1],k+1),C=P(rings[i+1][0],rings[i+1][1],k+1),D=P(rings[i+1][0],rings[i+1][1],k);add(A,B,C);add(A,C,D);}
    const t=rings[0],bt=rings[rings.length-1];add([0,hy,0],P(t[0],t[1],k),P(t[0],t[1],k+1));add([0,-hy,0],P(bt[0],bt[1],k),P(bt[0],bt[1],k+1));
  }
  return T;
}
let ICO=null;
function ball(r,detail){
  const key=detail|0;ICO=ICO||{};
  if(!ICO[key]){let g=new THREE.IcosahedronGeometry(1,key);if(g.index)g=g.toNonIndexed();const p=g.attributes.position.array,T=[];
    for(let i=0;i<p.length;i+=9){const a=[p[i],p[i+1],p[i+2]],b=[p[i+3],p[i+4],p[i+5]],c=[p[i+6],p[i+7],p[i+8]];triOut(T,a,b,c,a,b,c);}ICO[key]=T;}
  return ICO[key].map(t=>[t[0].map(x=>x*r),t[1].map(x=>x*r),t[2].map(x=>x*r),t[3],t[4],t[5]]);
}

/* ---------- geometry accumulator (one robot) ---------- */
let TALLY=null;
class GeoAcc{
  constructor(){this.p=[];this.n=[];this.c=[];this.m=[];this.o=[];this.si=[];this.tris=0;
    this._m=new THREE.Matrix4();this._l=new THREE.Matrix4();this._q=new THREE.Quaternion();this._e=new THREE.Euler();this._v=new THREE.Vector3();this._s=new THREE.Vector3(1,1,1);this._nm=new THREE.Matrix3();this._col=new THREE.Color();}
  emit(T,boneIdx,boneMat,pos,rot,q,tok,ow){ow=(ow==null?1:ow)*(this.owK||1);
    if(q)this._q.copy(q);else{this._e.set(rot?rot[0]:0,rot?rot[1]:0,rot?rot[2]:0);this._q.setFromEuler(this._e);}
    this._l.compose(this._v.set(pos[0],pos[1],pos[2]),this._q,this._s);
    this._m.multiplyMatrices(boneMat,this._l);this._nm.getNormalMatrix(this._m);
    const e=this._m.elements,nm=this._nm.elements;
    this._col.setHex(tok[0]);const cr=this._col.r,cg=this._col.g,cb=this._col.b;
    const X=v=>[e[0]*v[0]+e[4]*v[1]+e[8]*v[2]+e[12],e[1]*v[0]+e[5]*v[1]+e[9]*v[2]+e[13],e[2]*v[0]+e[6]*v[1]+e[10]*v[2]+e[14]];
    const N=v=>nz3([nm[0]*v[0]+nm[3]*v[1]+nm[6]*v[2],nm[1]*v[0]+nm[4]*v[1]+nm[7]*v[2],nm[2]*v[0]+nm[5]*v[1]+nm[8]*v[2]]);
    for(const t of T){
      const a=X(t[0]),b=X(t[1]),c=X(t[2]);
      const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
      if(TALLY&&tok.n){const sl=TALLY[TALLY.slot]||(TALLY[TALLY.slot]={});const cx=uy*vz-uz*vy,cy=uz*vx-ux*vz,cz=ux*vy-uy*vx;sl[tok.n]=(sl[tok.n]||0)+Math.hypot(cx,cy,cz)/2;}
      const fn=nz3([uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx]);
      for(let k=0;k<3;k++){const v=k===0?a:k===1?b:c,on=N(t[3+k]);
        this.p.push(v[0],v[1],v[2]);this.n.push(fn[0],fn[1],fn[2]);this.c.push(cr,cg,cb);this.m.push(tok[1],tok[2],tok[3]);this.o.push(on[0]*ow,on[1]*ow,on[2]*ow);this.si.push(boneIdx);}
      this.tris++;
    }
  }
  build(){
    const g=new THREE.BufferGeometry(),n=this.si.length;
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(this.n,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3));
    g.setAttribute('mre',new THREE.Float32BufferAttribute(this.m,3));
    g.setAttribute('onrm',new THREE.Float32BufferAttribute(this.o,3));
    const si=new Uint16Array(n*4),sw=new Float32Array(n*4);for(let i=0;i<n;i++){si[i*4]=this.si[i];sw[i*4]=1;}
    g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(si,4));
    g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(sw,4));
    g.computeBoundingSphere();g.boundingSphere.radius*=1.35;
    return g;
  }
}

/* ---------- drawing context handed to part painters ---------- */
function makeDraw(acc,bones,boneIdx,tok){
  const BM=n=>{const b=bones[n];if(!b)throw new Error('no bone '+n);return b.userData.rest;};
  const D={
    tok,
    box(bn,t,pos,size,o){o=o||{};if(t==='t')size=size.map(v=>Math.max(v,.02));const mn=Math.min(size[0],size[1],size[2]);acc.emit(cbox(size[0],size[1],size[2],mn<.03&&!o.bev?0:(o.c==null?mn*.22:o.c),o),boneIdx[bn],BM(bn),pos,o.rot,o.q,tok[t],Math.max(size[0],size[1],size[2])<.06||mn<.012||t==='e'?0:1);},
    cyl(bn,t,pos,r,h,o){o=o||{};acc.emit(cyl(r,o.r2==null?r:o.r2,h,o.seg||8,o.b),boneIdx[bn],BM(bn),pos,o.rot,o.q,tok[t],r<.03||h<.015||t==='e'?0:1);},
    /* cylinder whose axis runs along X (joint pins) */
    pin(bn,t,pos,r,len,o){o=o||{};D.cyl(bn,t,pos,r,len,Object.assign({},o,{rot:[0,0,Math.PI/2]}));},
    /* cylinder whose axis runs along Z (lenses, core, nozzles) */
    zcyl(bn,t,pos,r,len,o){o=o||{};D.cyl(bn,t,pos,r,len,Object.assign({},o,{rot:[Math.PI/2+(o.rx||0),o.ry||0,0]}));},
    ball(bn,t,pos,r,det){acc.emit(ball(r,det==null?1:det),boneIdx[bn],BM(bn),pos,null,null,tok[t],r<.04?0:1);},
    /* rod between two points (same bone) */
    rod(bn,t,a,b,r,o){o=o||{};const d=new THREE.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]),L=d.length();const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());
      acc.emit(cyl(r,o.r2==null?r:o.r2,L,o.seg||6,o.b==null?0:o.b),boneIdx[bn],BM(bn),[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2],null,q,tok[t],r<.015?0:1);},
    /* hydraulic piston: dark sleeve (a→60%) + steel rod */
    piston(bn,a,b,r){const m=[a[0]+(b[0]-a[0])*.58,a[1]+(b[1]-a[1])*.58,a[2]+(b[2]-a[2])*.58];D.rod(bn,'f',a,m,r,{seg:6});D.rod(bn,'s',m,b,r*.55,{seg:5});},
    bolt(bn,pos,ax,r){r=r||.011;const s=ax==='x'?[r*1.2,r*1.6,r*1.6]:ax==='z'?[r*1.6,r*1.6,r*1.2]:[r*1.6,r*1.2,r*1.6];acc.emit(cbox(s[0],s[1],s[2],0),boneIdx[bn],BM(bn),pos,null,null,tok.s,0);},
  };
  return D;
}

/* =====================================================================
   PARTS
   ===================================================================== */
/* ---- bodies: sockets + painter ---- */
const BODIES={
  /* イヌ型の胴：長く、胸が厚い */
  d:{neck:[0,.13,.40],seat:[0,.215,-.03],back:{y:.13,z:-.06,w:.235},tail:[0,.12,-.42],
     hipsQ:[[-.165,-.1,.27],[.165,-.1,.27],[-.165,-.1,-.27],[.165,-.1,-.27]],hipsB:[[-.13,-.12,-.03],[.13,-.12,-.03]],bottom:-.17,
     draw(D,st){const B='body';
      // underframe
      D.box(B,'f',[0,-.01,0],[.30,.22,.82],{c:.04});
      for(const z of[-.08,.0,.08])D.box(B,'f',[0,-.02,z],[.36,.2,.035],{c:.01});
      D.box(B,'e',[0,-.125,0],[.05,.012,.3],{c:.004}); // belly light line
      // chest block + rear block (painted, bevelled, panel gaps between)
      D.box(B,'a',[0,.03,.25],[.44,.27,.33],{c:.05,tx:.82,tz:.92,bx:.9});
      D.box(B,'a',[0,.04,-.25],[.42,.25,.32],{c:.05,tx:.84,tz:.9,bx:.92});
      // spine plates
      D.box(B,'c',[0,.17,.25],[.26,.04,.26],{c:.012,tx:.85});
      D.box(B,'c',[0,.165,-.26],[.24,.04,.22],{c:.012,tx:.85});
      // chest keel (cream)
      D.box(B,'b',[0,-.075,.4],[.2,.14,.06],{c:.018,rot:[-.35,0,0],tx:1.25,bx:.55});
      // core light
      D.zcyl(B,'f',[0,.05,.42],.082,.05,{seg:10});D.zcyl(B,'g',[0,.05,.445],.058,.03,{seg:10});D.zcyl(B,'s',[0,.05,.44],.09,.012,{seg:10});
      for(const sx of[-1,1]){
        // shoulder & haunch armour
        D.box(B,'a',[sx*.225,.0,.25],[.07,.22,.26],{c:.03,tx:.6,bz:.85});
        D.box(B,'b',[sx*.262,.03,.25],[.012,.05,.2],{c:.004});
        D.box(B,'a',[sx*.22,.0,-.25],[.07,.22,.26],{c:.03,tx:.6,bz:.85});
        // flank plate over exposed frame
        D.box(B,'c',[sx*.19,.04,0],[.03,.12,.17],{c:.008});
        // vents behind shoulder
        for(let k=0;k<3;k++)D.box(B,'f',[sx*.205,-.05,.055-k*.045],[.02,.06,.016],{c:.004});
        D.bolt(B,[sx*.262,-.06,.32],'x');D.bolt(B,[sx*.262,-.06,.18],'x');D.bolt(B,[sx*.258,-.06,-.32],'x');
        // panel lines
        D.box(B,'f',[sx*.115,.155,.25],[.006,.006,.3],{c:.002});
      }
      D.box(B,'c',[0,.03,-.41],[.3,.17,.04],{c:.012,tx:.85});for(const sx of[-1,1])D.box(B,'e',[sx*.1,.07,-.432],[.05,.014,.01]);D.box(B,'f',[0,-.02,-.433],[.12,.04,.01]);
      seatDraw(D,B,this.seat);
      if(st>=2){spineFins(D,B,.18,-.2);for(const sx of[-1,1]){D.box(B,'c',[sx*.2,-.1,.02],[.05,.08,.5],{c:.015,tx:1.2});D.box(B,'t',[sx*.226,-.06,.02],[.008,.012,.48],{c:.003});
          D.box(B,'t',[sx*.262,.12,.25],[.012,.012,.22],{c:.003});D.box(B,'t',[sx*.258,.12,-.25],[.012,.012,.22],{c:.003});}
        D.box(B,'a',[0,.12,.43],[.2,.06,.05],{c:.012,rot:[-.5,0,0]});D.box(B,'t',[0,.14,.44],[.16,.012,.02],{c:.003,rot:[-.5,0,0]});}
     }},
  /* ウサギ型の胴：短く丸い、背中がもり上がる */
  r:{neck:[0,.15,.30],seat:[0,.24,-.04],back:{y:.16,z:-.12,w:.22},tail:[0,.07,-.34],
     hipsQ:[[-.13,-.12,.2],[.13,-.12,.2],[-.19,-.07,-.17],[.19,-.07,-.17]],hipsB:[[-.12,-.12,-.03],[.12,-.12,-.03]],bottom:-.17,
     draw(D,st){const B='body';
      D.box(B,'f',[0,-.02,-.02],[.26,.2,.5],{c:.05});
      D.box(B,'a',[0,.06,-.07],[.45,.29,.46],{c:.1,tx:.76,tz:.76});          // big rounded shell
      D.box(B,'a',[0,-.0,.18],[.34,.26,.2],{c:.07,tx:.82,tz:.8,fz:-.02});     // chest armour
      D.box(B,'b',[0,-.105,.27],[.13,.05,.05],{c:.012,rot:[-.4,0,0]});       // pink chin plate
      D.box(B,'c',[0,-.12,-.06],[.24,.04,.34],{c:.012});                     // belly plate
      D.box(B,'c',[0,.2,-.08],[.22,.04,.28],{c:.015,tx:.8});
      D.zcyl(B,'f',[0,.03,.29],.072,.04,{seg:10});D.zcyl(B,'g',[0,.03,.31],.05,.03,{seg:10});D.zcyl(B,'s',[0,.03,.305],.08,.012,{seg:10});
      for(const sx of[-1,1]){
        D.box(B,'c',[sx*.21,.02,-.04],[.03,.14,.24],{c:.01,tz:.8});
        D.box(B,'b',[sx*.226,.02,-.04],[.008,.02,.18],{c:.003});
        for(let k=0;k<3;k++)D.box(B,'f',[sx*.19,-.07,.13-k*.04],[.02,.05,.014],{c:.004});
        D.bolt(B,[sx*.225,-.06,.05],'x');D.bolt(B,[sx*.225,-.06,-.13],'x');
        D.box(B,'f',[sx*.1,.18,-.07],[.006,.006,.3],{c:.002});
      }
      seatDraw(D,B,this.seat);
      if(st>=2){spineFins(D,B,.2,-.2);for(const sx of[-1,1]){D.box(B,'a',[sx*.2,.12,-.08],[.06,.08,.3],{c:.02,rot:[0,0,-sx*.5]});D.box(B,'t',[sx*.235,.1,-.08],[.01,.012,.26],{c:.003,rot:[0,0,-sx*.5]});}
        D.box(B,'t',[0,.215,-.08],[.012,.01,.26],{c:.003});}
     }},
  /* トリ型の胴：卵形で胸のキール、前が高い */
  b:{neck:[0,.2,.27],seat:[0,.235,-.08],back:{y:.13,z:.02,w:.21},tail:[0,.06,-.3],
     hipsQ:[[-.15,-.12,.19],[.15,-.12,.19],[-.15,-.12,-.19],[.15,-.12,-.19]],hipsB:[[-.12,-.13,-.04],[.12,-.13,-.04]],bottom:-.18,
     draw(D,st){const B='body';
      D.box(B,'f',[0,0,-.02],[.24,.22,.48],{c:.05});
      D.box(B,'a',[0,.05,-.05],[.38,.28,.46],{c:.08,tx:.72,tz:.8,bz:.85});
      D.box(B,'a',[0,.12,.2],[.3,.22,.16],{c:.05,tx:.8,rot:[-.35,0,0]});
      D.box(B,'c',[0,-.115,-.03],[.26,.05,.36],{c:.015,bx:.8});               // belly plate
      D.box(B,'b',[0,-.02,.255],[.15,.2,.08],{c:.03,rot:[-.3,0,0],bx:.45,bz:.6}); // keel (yellow)
      D.zcyl(B,'f',[0,.08,.31],.07,.05,{seg:10,rx:-.35});D.zcyl(B,'g',[0,.088,.332],.05,.03,{seg:10,rx:-.35});D.zcyl(B,'s',[0,.085,.326],.078,.012,{seg:10,rx:-.35});
      for(const sx of[-1,1]){
        for(let k=0;k<3;k++)D.box(B,k===1?'c':'a',[sx*(.19-k*.005),.0-k*.035,.08-k*.12],[.03,.14,.18],{c:.01,tz:.6,rot:[.25,0,0]});
        for(let k=0;k<3;k++)D.box(B,'f',[sx*.17,-.08,.17-k*.035],[.02,.05,.014],{c:.004});
        D.bolt(B,[sx*.2,.06,-.18],'x');
        D.box(B,'f',[sx*.09,.19,-.06],[.006,.006,.32],{c:.002});
      }
      seatDraw(D,B,this.seat);
      if(st>=2){spineFins(D,B,.18,-.22);D.box(B,'c',[0,.2,.14],[.16,.05,.12],{c:.015,rot:[-.35,0,0]});D.box(B,'t',[0,.1,.33],[.12,.012,.02],{c:.003,rot:[-.35,0,0]});
        for(const sx of[-1,1])D.box(B,'t',[sx*.205,.06,-.05],[.01,.012,.34],{c:.003});}
     }}
};
function spineFins(D,B,y,z){for(let k=0;k<3;k++){const zz=z-k*.075,h=.07-k*.012;
  D.box(B,'c',[0,y+h/2,zz],[.022,h,.07],{tx:.3,fz:-.03});D.box(B,'t',[0,y+h-.004,zz-.018],[.02,.02,.04],{rot:[.5,0,0]});}}
function seatDraw(D,B,s){const [x,y,z]=s;
  D.box(B,'f',[x,y-.035,z],[.2,.04,.22],{c:.012});
  D.box(B,'r',[x,y-.005,z-.01],[.18,.035,.18],{c:.012});
  D.box(B,'r',[x,y+.05,z-.11],[.17,.08,.035],{c:.012,rot:[-.25,0,0]});
  D.box(B,'f',[x,y+.0,z-.13],[.19,.11,.02],{c:.006,rot:[-.25,0,0]});
  D.rod(B,'s',[x-.07,y-.02,z+.13],[x-.07,y+.05,z+.13],.009);D.rod(B,'s',[x+.07,y-.02,z+.13],[x+.07,y+.05,z+.13],.009);
  D.rod(B,'s',[x-.075,y+.05,z+.13],[x+.075,y+.05,z+.13],.011);
  D.box(B,'f',[x,y-.03,z+.14],[.12,.03,.05],{c:.008});D.box(B,'e',[x,y-.012,z+.155],[.05,.006,.012],{c:.002});
}

/* ---- heads (origin = neck joint) ---- */
function eyePair(D,bn,P,shape,size){ // P: [x,y,z, rotY(outward), rotZ]
  for(const sx of[-1,1]){const x=sx*P[0],y=P[1],z=P[2],ry=sx*(P[3]||0),rz=sx*(P[4]||0),s=size||1;
    if(shape===2){D.box(bn,'k',[x,y,z-.004],[.085*s,.036*s,.02],{c:.006,rot:[0,ry,rz]});D.box(bn,'e',[x,y,z+.004],[.07*s,.022*s,.012],{c:.004,rot:[0,ry,rz]});}
    else if(shape===1){D.box(bn,'k',[x,y,z-.004],[.045*s,.075*s,.02],{c:.008,rot:[0,ry,rz]});D.box(bn,'e',[x,y,z+.005],[.03*s,.058*s,.012],{c:.006,rot:[0,ry,rz]});}
    else{D.zcyl(bn,'k',[x,y,z-.005],.036*s,.022,{seg:10,ry});D.zcyl(bn,'e',[x,y,z+.004],.025*s,.012,{seg:10,ry});
      if(shape===3)D.zcyl(bn,'w',[x+.01*s*sx,y+.01*s,z+.011],.008*s,.006,{seg:6,ry});}
  }
}
const HEADS={
  /* イヌのかみつき：くさび形のマズルと下あご、とがった耳、つり目のバイザー */
  d:{bones:{jaw:[0,.03,.13],earL:[-.1,.22,.04],earR:[.1,.22,.04]},eye:2,
     draw(D,st,shape){const H='head';
      D.cyl(H,'f',[0,.02,0],.06,.09,{seg:8});D.pin(H,'s',[0,.0,0],.03,.13,{seg:8});
      D.box(H,'f',[0,.11,.08],[.2,.15,.2],{c:.03});
      D.box(H,'a',[0,.15,.07],[.27,.17,.24],{c:.05,tx:.78,tz:.85,fz:-.02});
      D.box(H,'a',[0,.09,.25],[.17,.1,.2],{c:.03,tx:.8,tz:.8,fz:-.01});           // upper muzzle
      D.box(H,'b',[0,.055,.27],[.15,.05,.18],{c:.015});                         // cream lip
      D.box(H,'k',[0,.12,.355],[.06,.035,.03],{c:.01});D.box(H,'s',[0,.1,.36],[.07,.008,.02],{c:.003});
      D.box(H,'c',[0,.23,.06],[.12,.025,.18],{c:.008,tx:.7}); // crest plate
      eyePair(D,H,[.075,.17,.19,.35,.22],shape,1);
      for(const sx of[-1,1]){D.box(H,'f',[sx*.13,.1,.08],[.025,.07,.1],{c:.008});for(let k=0;k<2;k++)D.box(H,'s',[sx*.143,.12-k*.03,.08],[.006,.012,.07],{c:.002});}
      D.rod(H,'s',[.12,.22,-.02],[.15,.34,-.06],.006);D.ball(H,'e',[.15,.345,-.06],.012,0);
      // jaw
      D.box('jaw','f',[0,-.01,.06],[.13,.04,.18],{c:.012});D.box('jaw','b',[0,-.02,.11],[.13,.035,.14],{c:.012,tx:.9});
      for(const sx of[-1,1])for(let k=0;k<2;k++)D.box('jaw','s',[sx*.045,.016,.155-k*.04],[.016,.03,.016],{c:.003,tx:.1,tz:.1});
      for(const sx of[-1,1]){const e=sx<0?'earL':'earR';D.cyl(e,'f',[0,0,0],.03,.04,{seg:6});
        D.box(e,'c',[0,.08,0],[.09,.15,.04],{c:.012,tx:.08,rot:[0,0,-sx*.1]});D.box(e,'b',[0,.07,.016],[.05,.1,.012],{c:.004,tx:.1,rot:[0,0,-sx*.1]});}
      if(st>=2){D.box(H,'t',[0,.27,.15],[.03,.09,.07],{tx:.1,tz:.3,rot:[.6,0,0]});D.box(H,'t',[0,.245,.06],[.03,.012,.17],{c:.003});for(const sx of[-1,1]){D.box(H,'a',[sx*.14,.17,.04],[.03,.09,.14],{c:.01,rot:[0,0,sx*.25]});D.box(H,'t',[sx*.158,.17,.04],[.008,.012,.12],{c:.003,rot:[0,0,sx*.25]});}}
      if(st>=3){D.box(H,'t',[0,.2,.17],[.2,.012,.02],{c:.003,rot:[-.6,0,0]});}
     }},
  /* ウサギの前歯：丸いヘルメット、長い耳、大きな前歯、丸いレンズの目 */
  r:{bones:{jaw:[0,.02,.15],earL:[-.075,.25,.01],earR:[.075,.25,.01]},eye:2,
     draw(D,st,shape){const H='head';
      D.cyl(H,'f',[0,.03,0],.06,.1,{seg:8});D.pin(H,'s',[0,.0,0],.03,.13,{seg:8});
      D.box(H,'f',[0,.12,.06],[.2,.16,.2],{c:.04});
      D.box(H,'a',[0,.165,.04],[.25,.2,.25],{c:.06,tx:.72,tz:.78,fz:.015});      // helmet
      D.box(H,'c',[0,.165,.165],[.21,.075,.07],{c:.02,rot:[-.15,0,0],tx:.9});     // visor housing
      D.box(H,'a',[0,.085,.185],[.17,.1,.13],{c:.035,tx:.85,tz:.9});            // muzzle
      D.box(H,'b',[0,.12,.252],[.045,.028,.02],{c:.006});                        // nose
      D.box(H,'w',[-.019,.035,.24],[.032,.055,.016]);D.box(H,'w',[.019,.035,.24],[.032,.055,.016]); // front teeth
      eyePair(D,H,[.062,.168,.205,.3,.12],shape,.95);
      for(const sx of[-1,1]){D.box(H,'a',[sx*.125,.1,.1],[.04,.11,.15],{c:.012,rot:[0,0,sx*.22],tz:.8});D.box(H,'f',[sx*.14,.15,.0],[.02,.06,.08],{c:.006});D.bolt(H,[sx*.15,.15,.0],'x',.013);}
      D.box('jaw','f',[0,-.005,.0],[.1,.03,.06],{c:.01});
      for(const sx of[-1,1]){const e=sx<0?'earL':'earR';D.pin(e,'f',[0,0,0],.026,.06,{seg:8});
        D.box(e,'a',[0,.17,-.01],[.075,.3,.035],{c:.014,tx:.55,bx:.7,rot:[-.12,0,0]});
        D.box(e,'b',[0,.17,.008],[.036,.22,.012],{tx:.5,rot:[-.12,0,0]});
        D.box(e,'e',[sx*.036,.16,-.01],[.006,.2,.012],{rot:[-.12,0,0]});
        D.box(e,'f',[0,.02,0],[.05,.04,.04],{c:.01});}
      if(st>=2){for(const sx of[-1,1]){const e=sx<0?'earL':'earR';D.box(e,'t',[0,.3,-.045],[.05,.05,.04],{tx:.4,rot:[-.12,0,0]});D.box(e,'c',[0,.06,-.02],[.06,.06,.02],{c:.008});}
        D.box(H,'t',[0,.265,.06],[.12,.012,.02],{c:.003});D.box(H,'c',[0,.25,.06],[.16,.03,.16],{c:.01,tx:.8});}
      if(st>=3)D.box(H,'t',[0,.04,.22],[.12,.01,.01],{c:.003});
     }},
  /* トリのくちばし：鋭いくちばし（上下）、とさかのフィン、横向きの目 */
  b:{bones:{jaw:[0,.07,.16],earL:[-.03,.24,.02],earR:[.03,.24,.02]},eye:2,
     draw(D,st,shape){const H='head';
      D.cyl(H,'f',[0,.03,0],.055,.1,{seg:8});D.pin(H,'s',[0,.0,0],.03,.12,{seg:8});
      D.box(H,'f',[0,.13,.05],[.19,.16,.19],{c:.04});
      D.box(H,'a',[0,.16,.05],[.25,.2,.24],{c:.07,tx:.75,tz:.85,fz:-.02});
      D.box(H,'c',[0,.15,.17],[.16,.1,.06],{c:.02});
      D.box(H,'b',[0,.12,.28],[.1,.2,.06],{c:.012,tx:.12,tz:.25,rot:[Math.PI/2+.1,0,0]}); // upper beak (yellow)
      D.box(H,'s',[0,.092,.26],[.07,.008,.13],{tx:.3,rot:[.1,0,0]});
      eyePair(D,H,[.095,.175,.135,.7,.25],shape,1);
      D.box(H,'f',[0,.25,.03],[.08,.03,.12],{c:.008});
      D.box('jaw','b',[0,-.01,.07],[.075,.15,.035],{c:.008,tx:.15,tz:.4,rot:[Math.PI/2+.05,0,0]});
      for(const sx of[-1,1]){const e=sx<0?'earL':'earR';
        D.box(e,'c',[sx*.005,.06,-.06],[.025,.12,.16],{c:.008,tx:.15,fz:-.1,rot:[0,0,-sx*.2]});
        D.box(e,'e',[sx*.016,.04,-.05],[.006,.08,.012],{c:.002,rot:[-.7,0,-sx*.2]});}
      D.box(H,'a',[0,.28,-.02],[.03,.14,.16],{c:.008,tx:.1,fz:-.12});
      for(const sx of[-1,1])D.bolt(H,[sx*.125,.12,.04],'x',.012);
      if(st>=2){D.box(H,'t',[0,.33,-.1],[.025,.1,.1],{tx:.1,fz:-.08});for(const sx of[-1,1]){D.box(H,'a',[sx*.13,.09,.05],[.03,.06,.14],{c:.01});D.box(H,'t',[sx*.146,.09,.05],[.008,.012,.12],{c:.003});}}
      if(st>=3)D.box(H,'t',[0,.2,.2],[.14,.012,.02],{c:.003});
     }},
  /* シカの角（★4・守り神のパーツ）：細長いマズル、横向きの耳、枝分かれした機械の角（先が光る） */
  k:{bones:{jaw:[0,.04,.15],earL:[-.105,.19,.0],earR:[.105,.19,.0]},eye:1,
     draw(D,st,shape){const H='head';
      D.cyl(H,'f',[0,.02,0],.058,.09,{seg:8});D.pin(H,'s',[0,.0,0],.03,.13,{seg:8});
      D.box(H,'f',[0,.12,.06],[.18,.15,.19],{c:.03});
      D.box(H,'a',[0,.155,.05],[.23,.16,.22],{c:.05,tx:.76,tz:.85,fz:-.01});           // helmet
      D.box(H,'a',[0,.105,.225],[.13,.095,.22],{c:.03,tx:.74,tz:.8,fz:.005});          // long muzzle
      D.box(H,'b',[0,.06,.25],[.115,.04,.18],{c:.012});                               // lip
      D.box(H,'c',[0,.15,.2],[.15,.03,.12],{c:.01,rot:[-.25,0,0],tx:.8});              // brow plate
      D.box(H,'k',[0,.115,.335],[.055,.032,.03],{c:.008});D.box(H,'s',[0,.095,.34],[.06,.008,.02],{c:.003});
      eyePair(D,H,[.068,.165,.165,.42,.12],shape,.9);
      for(const sx of[-1,1]){D.box(H,'f',[sx*.118,.11,.07],[.022,.07,.1],{c:.008});D.bolt(H,[sx*.13,.11,.07],'x',.012);}
      // antlers: dark core rods, light plates, glowing tips, trim bands
      for(const sx of[-1,1]){
        D.cyl(H,'f',[sx*.065,.235,.01],.034,.04,{seg:8});D.cyl(H,'t',[sx*.065,.258,.01],.03,.012,{seg:8});
        const P=[[sx*.065,.25,.01],[sx*.15,.4,-.04],[sx*.2,.56,-.02],[sx*.23,.66,.03]];
        for(let i=0;i<3;i++){D.rod(H,'f',P[i],P[i+1],.019-i*.003,{seg:6});D.rod(H,'b',[P[i][0]+sx*.004,P[i][1]+.01,P[i][2]+.006],[P[i+1][0]+sx*.004,P[i+1][1]-.01,P[i+1][2]+.006],.013-i*.002,{seg:5});}
        const tines=[[P[1],[sx*.12,.52,.09]],[P[2],[sx*.31,.6,-.07]],[[sx*.17,.47,-.03],[sx*.27,.47,-.09]]];
        for(const [a,b] of tines){D.rod(H,'f',a,b,.012,{seg:5});D.ball(H,'e',b,.018,0);}
        D.ball(H,'e',P[3],.022,0);
        D.box(H,'t',[sx*.11,.33,-.015],[.03,.022,.03],{c:.004,rot:[0,0,-sx*.55]});D.box(H,'t',[sx*.18,.49,-.03],[.026,.02,.026],{c:.004,rot:[0,0,-sx*.3]});
      }
      D.box('jaw','f',[0,-.008,.05],[.1,.03,.16],{c:.01});D.box('jaw','b',[0,-.018,.1],[.1,.03,.12],{c:.01,tx:.9});
      for(const sx of[-1,1]){const e=sx<0?'earL':'earR';D.pin(e,'f',[0,0,0],.022,.05,{seg:6});
        D.box(e,'a',[sx*.07,.015,-.01],[.13,.03,.065],{c:.01,tx:.6,rot:[0,0,sx*.35]});D.box(e,'b',[sx*.07,.026,-.004],[.08,.008,.035],{rot:[0,0,sx*.35]});}
      if(st>=2){D.box(H,'t',[0,.238,.05],[.03,.012,.17],{c:.003});for(const sx of[-1,1])D.box(H,'t',[sx*.105,.17,.12],[.008,.012,.12],{c:.003,rot:[0,0,sx*.25]});}
     }}
};

/* ---- legs: chain [thigh, shin, meta] lengths + rest angles (rad, +x = limb swings back), foot ---- */
const LEGS={
  d:{quad:true,F:{L:[.17,.17,.08],A:[.12,-.3,.2],foot:.05},H:{L:[.2,.18,.12],A:[-.55,1.15,-.85],foot:.05},gait:'trot',amp:[.55,.7],
     seg(D,bn,i,L,sx,st,hind){const out=sx*.04;
      if(i===0){D.pin(bn,'f',[0,0,0],.058,.11,{seg:8});D.pin(bn,st>=2?'t':'s',[sx*.06,0,0],.036,.02,{seg:8});
        D.box(bn,'f',[0,-L/2,0],[.055,L,.065],{c:.015});
        D.box(bn,'a',[out,-L*.42,.01],[.05,L*.95,hind?.15:.12],{c:.018,bz:.55,bx:.8});
        D.box(bn,'f',[out+sx*.026,-L*.4,.01],[.005,L*.6,.006],{c:.002});
        D.piston(bn,[0,-.02,-.045],[0,-L+.03,-.035],.017);D.bolt(bn,[out+sx*.027,-L*.2,.03],'x');
        if(st>=2){D.box(bn,'c',[out+sx*.02,-L*.2,.0],[.02,L*.4,.1],{c:.008});D.box(bn,'t',[out+sx*.032,-L*.2,.0],[.006,.01,.09],{c:.002});}}
      else if(i===1){D.pin(bn,'f',[0,0,0],.045,.095,{seg:8});if(st>=2)D.pin(bn,'t',[sx*.05,0,0],.028,.02,{seg:6});
        D.box(bn,'f',[0,-L/2,0],[.04,L,.045],{c:.012});
        D.box(bn,'c',[0,-L*.48,hind?-.03:.03],[.06,L*.72,.03],{c:.01,bx:.7});
        D.piston(bn,[0,-.03,hind?.03:-.03],[0,-L+.02,hind?.02:-.02],.012);}
      else{D.pin(bn,'f',[0,0,0],.032,.07,{seg:6});D.box(bn,'s',[0,-L/2,0],[.028,L,.028]);D.box(bn,'a',[0,-L*.45,hind?-.022:.022],[.045,L*.6,.018],{c:.006});}},
     foot(D,bn,f,sx,st){
      D.box(bn,'r',[0,-f+.012,.03],[.09,.024,.12],{c:.008});
      D.box(bn,'a',[0,-f+.035,.02],[.085,.035,.09],{c:.012,tx:.8,tz:.75});
      for(const q of[-1,0,1]){D.box(bn,'c',[q*.028,-f+.03,.085],[.024,.03,.04],{c:.006});D.box(bn,'s',[q*.028,-f+.02,.108],[.014,.016,.02],{c:.003,tz:.2,tx:.5});}}},
  r:{quad:true,F:{L:[.12,.12,.05],A:[.05,-.15,.1],foot:.045},H:{L:[.17,.17,.13],A:[-1.05,1.95,-1.25],foot:.045},gait:'hop',amp:[.6,.6],
     seg(D,bn,i,L,sx,st,hind){
      if(i===0){D.pin(bn,'f',[0,0,0],hind?.07:.05,.11,{seg:8});D.pin(bn,st>=2?'t':'s',[sx*.06,0,0],.038,.02,{seg:8});
        D.box(bn,'f',[0,-L/2,0],[.05,L,.06],{c:.015});
        if(hind){D.box(bn,'a',[sx*.05,-L*.4,0],[.085,L*1.3,.25],{c:.045,bz:.42,bx:.75});D.box(bn,'b',[sx*.094,-L*.36,0],[.008,.03,.15]);D.box(bn,'c',[sx*.093,-L*.75,0],[.01,.05,.06]);}
        else D.box(bn,'a',[sx*.03,-L*.45,.01],[.045,L*.9,.08],{c:.015,bz:.7});
        if(st>=2){D.box(bn,'t',[sx*(hind?.084:.055),-L*.2,0],[.006,.01,hind?.14:.07],{c:.002});}}
      else if(i===1){D.pin(bn,'f',[0,0,0],.04,.09,{seg:8});D.box(bn,'f',[0,-L/2,0],[.035,L,.04],{c:.01});
        D.box(bn,'c',[0,-L*.5,hind?-.025:.025],[.05,L*.7,.025],{c:.008,bx:.7});
        if(hind)D.piston(bn,[0,-.03,.03],[0,-L+.02,.02],.012);}
      else{D.pin(bn,'f',[0,0,0],.03,.065,{seg:8});D.box(bn,'s',[0,-L/2,0],[.028,L,.028],{c:.008});
        if(hind)D.box(bn,'a',[0,-L*.5,-.02],[.05,L*.8,.02],{c:.006});}},
     foot(D,bn,f,sx,st,hind){D.pin(bn,'f',[0,0,0],.028,.06,{seg:8});
      const len=hind?.2:.1;
      D.box(bn,'r',[0,-f+.012,len*.32],[.085,.024,len],{c:.008});
      D.box(bn,'a',[0,-f+.034,len*.28],[.08,.032,len*.85],{c:.012,tx:.8,tz:.85});
      D.box(bn,'c',[0,-f+.006,len*.32],[.05,.008,len*.7],{c:.003});
      for(const q of[-1,1])D.box(bn,'s',[q*.022,-f+.02,len*.32+len/2],[.016,.016,.022],{c:.003,tz:.3});}},
  b:{quad:false,B:{L:[.16,.24,.15],A:[-.75,1.45,-.7],foot:.035},gait:'biped',amp:[.6,.75],
     seg(D,bn,i,L,sx,st){
      if(i===0){D.pin(bn,'f',[0,0,0],.06,.12,{seg:8});D.pin(bn,st>=2?'t':'s',[sx*.065,0,0],.036,.02,{seg:8});
        D.box(bn,'f',[0,-L/2,0],[.055,L,.06],{c:.015});
        for(let k=0;k<3;k++)D.box(bn,k===1?'c':'a',[sx*.045,-L*(.18+k*.24),.02-k*.01],[.06,L*.55,.16-k*.03],{c:.016,bz:.5});
        if(st>=2)D.box(bn,'t',[sx*.066,-L*.2,.02],[.006,.01,.1],{c:.002});}
      else if(i===1){D.pin(bn,'f',[0,0,0],.042,.09,{seg:8});D.box(bn,'c',[0,-L/2,0],[.035,L,.04],{c:.01});
        D.box(bn,'a',[0,-L*.3,.025],[.05,L*.4,.03],{c:.008,bx:.6});
        D.piston(bn,[0,-.03,-.03],[0,-L+.03,-.02],.012);}
      else{D.pin(bn,'f',[0,0,0],.03,.06,{seg:8});D.box(bn,'s',[0,-L/2,0],[.024,L,.024],{c:.006});
        for(let k=0;k<3;k++)D.box(bn,'c',[0,-L*(.25+k*.25),0],[.034,.018,.034],{c:.004});}},
     foot(D,bn,f,sx,st){D.pin(bn,'f',[0,0,0],.026,.05,{seg:8});
      for(const a of[-.45,0,.45]){const ca=Math.cos(a),sa=Math.sin(a);
        D.box(bn,'f',[sa*.05,-f+.014,ca*.05],[.022,.022,.1],{c:.005,rot:[0,a,0],tz:.7});
        D.box(bn,'s',[sa*.105,-f+.012,ca*.105],[.016,.018,.03],{c:.003,rot:[.3,a,0],tz:.2,tx:.4});}
      D.box(bn,'f',[0,-f+.014,-.04],[.02,.02,.06],{c:.005});D.box(bn,'s',[0,-f+.01,-.075],[.014,.014,.02],{c:.003,tz:.2});}}
};

/* ---- back parts (origin = body back socket; w = side half-width) ---- */
const BACKS={
  /* ウサギの大きな耳：座席のうしろの、耳の形のセンサー板 2 枚 */
  r:{bones:w=>({backL:[-.1,.03,-.06],backR:[.1,.03,-.06]}),
     draw(D,st){D.box('body','f',[0,.0,-.06],[.22,.05,.08],{c:.012,usesSocket:1});
      for(const sx of[-1,1]){const b=sx<0?'backL':'backR';
        D.pin(b,'f',[0,0,0],.03,.06,{seg:8});
        const r=[-1.15,0,-sx*.55];
        D.box(b,'a',[sx*.05,.06,-.11],[.09,.26,.03],{c:.012,tx:.45,bx:.7,rot:r});
        D.box(b,'b',[sx*.052,.07,-.1],[.045,.18,.012],{tx:.4,rot:r});
        D.box(b,'e',[sx*.085,.05,-.1],[.006,.16,.012],{rot:r});
        if(st>=2)D.box(b,'t',[sx*.09,.11,-.21],[.03,.012,.02],{rot:r});}}},
  /* イヌの荷かご：わき腹の左右のコンテナとラック */
  d:{bones:w=>({}),
     draw(D,st,S){const w=S.w,B='body',y=S.y,z=S.z;
      for(const sx of[-1,1]){const x=sx*(w+.05);
        D.box(B,'f',[sx*(w+.005),y-.03,z],[.02,.06,.16],{c:.005});
        D.box(B,'c',[x,y-.07,z],[.085,.14,.22],{c:.018});
        D.box(B,'f',[x+sx*.044,y-.07,z],[.006,.1,.17],{c:.002});
        D.box(B,'a',[x,y+.005,z],[.095,.025,.23],{c:.008});
        for(const zz of[-.08,.08])D.box(B,'s',[x+sx*.044,y-.07,z+zz],[.008,.13,.012],{c:.002});
        D.box(B,'e',[x+sx*.048,y-.02,z],[.004,.01,.05],{c:.002});
        if(st>=2){D.box(B,'t',[x,y+.02,z],[.08,.008,.2],{c:.002});D.box(B,'a',[x+sx*.01,y-.15,z],[.07,.02,.2],{c:.006});}}
      D.rod(B,'s',[-w-.05,y+.02,z-.115],[w+.05,y+.02,z-.115],.008);
      D.rod(B,'s',[-w-.05,y+.02,z+.115],[w+.05,y+.02,z+.115],.008);}},
  /* トリの翼：肩から出る機械の翼（骨組み＋羽の板） */
  b:{bones:w=>({backL:[-w-.005,.03,.1],backR:[w+.005,.03,.1]}),
     draw(D,st){for(const sx of[-1,1]){const b=sx<0?'backL':'backR',o=sx*.03;
        D.pin(b,'f',[0,0,0],.035,.05,{seg:8});
        // leading-edge spar running back along the flank (folded)
        D.box(b,'f',[o,.01,-.13],[.035,.04,.28],{c:.01,rot:[-.12,0,0]});
        D.box(b,'a',[o+sx*.012,.035,-.12],[.05,.035,.3],{c:.012,rot:[-.12,0,0],tx:.7});
        D.box(b,'e',[o+sx*.03,.035,-.12],[.006,.01,.24],{rot:[-.12,0,0]});
        // feather blades layered back and down
        for(let k=0;k<5;k++){const t=k/4,len=.26+t*.1,y=-.005-t*.05,z=-.04-len/2-t*.02;
          D.box(b,k%2?'c':'a',[o+sx*(.01-t*.012),y,z],[.014,.07,len],{c:.004,rot:[-.18-t*.22,0,0],bz:.6});
          if(k>=3||st>=2)D.box(b,k>=3?'b':'t',[o+sx*(.018-t*.012),y-.004,z-len/2+.025],[.008,.05,.04],{rot:[-.18-t*.22,0,0]});}
        if(st>=2)D.box(b,'t',[o+sx*.038,.04,-.12],[.006,.012,.26],{rot:[-.12,0,0]});}}}
};

/* ---- tails (origin = body tail socket; authored pointing -z) ---- */
const TAILS={
  /* ウサギのまるいしっぽ：丸いスラスター */
  r:{bones:{tail0:[0,0,0]},
     draw(D,st){D.zcyl('tail0','f',[0,0,-.02],.05,.05,{seg:8});
      D.ball('tail0','b',[0,.0,-.08],.075,1);
      D.zcyl('tail0','f',[0,0,-.135],.05,.04,{seg:10});D.zcyl('tail0','e',[0,0,-.155],.034,.012,{seg:10});
      for(let k=0;k<4;k++){const a=k/4*Math.PI*2+Math.PI/4;D.box('tail0','c',[Math.cos(a)*.07,Math.sin(a)*.07,-.09],[.03,.03,.05],{c:.006,rot:[0,0,a]});}
      if(st>=2)D.zcyl('tail0','t',[0,0,-.12],.062,.012,{seg:10});}},
  /* イヌのふさふさしっぽ：2 関節の多節しっぽ、先が光る */
  d:{bones:{tail0:[0,0,0],tail1:[0,.09,-.12]},rest:[-.6,-.3],
     draw(D,st){D.pin('tail0','f',[0,0,0],.035,.07,{seg:8});
      D.box('tail0','f',[0,.045,-.06],[.04,.04,.15],{c:.01,rot:[.6,0,0]});
      D.box('tail0','a',[0,.06,-.06],[.06,.04,.13],{c:.012,rot:[.6,0,0],tx:.7});
      D.pin('tail1','f',[0,0,0],.028,.06,{seg:8});
      D.box('tail1','a',[0,.03,-.08],[.055,.045,.15],{c:.012,rot:[.3,0,0],tx:.7});
      D.box('tail1','b',[0,.05,-.17],[.05,.04,.07],{c:.012,rot:[.3,0,0],tx:.6,tz:.6});
      D.box('tail1','e',[0,.06,-.205],[.02,.02,.02],{c:.004});
      if(st>=2){D.box('tail1','t',[0,.056,-.08],[.012,.008,.12],{c:.002,rot:[.3,0,0]});}}},
  /* トリの尾羽：扇形のブレード */
  b:{bones:{tail0:[0,0,0]},
     draw(D,st){D.box('tail0','f',[0,0,-.03],[.08,.05,.08],{c:.012});
      for(let k=0;k<5;k++){const a=(k-2)*.28,len=.26-Math.abs(k-2)*.03;
        D.box('tail0',k===2?'c':'a',[Math.sin(a)*len*.5,.01+Math.abs(k-2)*.004,-.05-Math.cos(a)*len*.5],[.045,.012,len],{c:.005,rot:[-.15,a,0],tx:1});
        D.box('tail0',k===2?'b':'e',[Math.sin(a)*(len-.02),.018,-.05-Math.cos(a)*(len-.02)],[.03,.006,.03],{c:.002,rot:[-.15,a,0]});}
      if(st>=2)D.box('tail0','t',[0,.03,-.03],[.07,.01,.05],{c:.003});}}
};

/* =====================================================================
   materials
   ===================================================================== */
let MAT={},ENV=null;const GEO_CACHE=new Map();
function patchCommon(sh){
  sh.uniforms.emiBoost=U.emi;
  sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nattribute vec3 mre;\nvarying vec3 vMre;').replace('#include <begin_vertex>','#include <begin_vertex>\nvMre=mre;');
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vMre;\nuniform float emiBoost;');
}
function makeMats(){
  // A: PBR metal/rough per vertex + env reflections
  const std=new THREE.MeshStandardMaterial({vertexColors:true,metalness:1,roughness:1,envMap:ENV,envMapIntensity:1});
  std.skinning=true;
  std.onBeforeCompile=sh=>{patchCommon(sh);
    sh.fragmentShader=sh.fragmentShader
      .replace('#include <metalnessmap_fragment>','float metalnessFactor = metalness * vMre.x;')
      .replace('#include <roughnessmap_fragment>','float roughnessFactor = roughness * vMre.y;')
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vMre.z * emiBoost + diffuseColor.rgb * (1.0 - vMre.x) * paintLift;\ndiffuseColor.rgb *= (1.0 - vMre.z);')
      .replace('#include <lights_fragment_maps>','#include <lights_fragment_maps>\niblIrradiance *= envDiff;');
    sh.uniforms.envDiff=U.envDiff;sh.uniforms.paintLift=U.lift;sh.fragmentShader=sh.fragmentShader.replace('uniform float emiBoost;','uniform float emiBoost;\nuniform float envDiff;\nuniform float paintLift;');
  };
  std.customProgramCacheKey=()=>'mecha-std';
  // B: toon 3-step + rim + fake metal spec
  const gm=new Uint8Array([90,90,90,255, 170,170,170,255, 255,255,255,255]);
  const grad=new THREE.DataTexture(gm,3,1,THREE.RGBAFormat);grad.minFilter=grad.magFilter=THREE.NearestFilter;grad.needsUpdate=true;
  const toon=new THREE.MeshToonMaterial({vertexColors:true,gradientMap:grad});
  toon.skinning=true;
  toon.onBeforeCompile=sh=>{patchCommon(sh);sh.uniforms.rimK=U.rim;
    sh.fragmentShader=sh.fragmentShader.replace('uniform float emiBoost;','uniform float emiBoost;\nuniform float rimK;')
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vMre.z * emiBoost;\ndiffuseColor.rgb *= (1.0 - vMre.z);')
      .replace('#include <dithering_fragment>','{vec3 Vd=normalize(vViewPosition);vec3 Nn=normalize(vNormal);float ndv=clamp(dot(Nn,Vd),0.,1.);\n float rim=smoothstep(.55,.85,1.-ndv)*(1.-vMre.z);\n float spec=step(.93,max(dot(reflect(-Vd,Nn),normalize(vec3(.3,.8,.5))),0.))*vMre.x;\n gl_FragColor.rgb+=vec3(.9,.95,1.)*(rim*rimK*(.4+.6*vMre.x)+spec*.35);}\n#include <dithering_fragment>');
  };
  toon.customProgramCacheKey=()=>'mecha-toon';
  const ol=new THREE.MeshBasicMaterial({color:0x1a1c26,side:THREE.BackSide});
  ol.skinning=true;
  ol.onBeforeCompile=sh=>{sh.uniforms.olW=U.ol;
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nattribute vec3 onrm;\nuniform float olW;').replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed += onrm*olW;');};
  ol.customProgramCacheKey=()=>'mecha-ol';
  const orb=new THREE.MeshBasicMaterial({vertexColors:true});
  MAT={std,toon,ol,orb};
}
function makeEnv(){
  const sc=new THREE.Scene(),g=new THREE.SphereGeometry(10,32,16),p=g.attributes.position,col=[];
  const top=new THREE.Color(0x2a5a8a),hor=new THREE.Color(0x8a96a0),gnd=new THREE.Color(0x34502a),dk=new THREE.Color(0x1a2a16),c=new THREE.Color();
  for(let i=0;i<p.count;i++){const y=p.getY(i)/10;if(y>0)c.copy(hor).lerp(top,Math.pow(y,.6));else c.copy(hor).lerp(gnd,Math.min(1,-y*4)).lerp(dk,Math.max(0,-y-.3));col.push(c.r,c.g,c.b);}
  g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  sc.add(new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.BackSide})));
  const sun=new THREE.Mesh(new THREE.SphereGeometry(1.2,12,8),new THREE.MeshBasicMaterial({color:0xffffff}));sun.material.color.setRGB(4,3.8,3.4);sun.position.set(5,8,4);sc.add(sun);
  const pm=new THREE.PMREMGenerator(R);const rt=pm.fromScene(sc,.02);pm.dispose();return rt.texture;
}

/* =====================================================================
   build
   ===================================================================== */
function legChain(def){let ang=0,drop=0,dz=0;for(let i=0;i<3;i++){ang+=def.A[i];drop+=def.L[i]*Math.cos(ang);dz-=def.L[i]*Math.sin(ang);}return {H:drop+def.foot,dz};}
function partPal(slot,spec,P){const p=spec[slot];if(!p)return null;if(TALLY)TALLY.slot=slot;const pat=PAT_BY_ID[P.pattern]||PATTERNS[0];return {P,tok:tokens(P,p.st|0,pat.swap.indexOf(slot)>=0)};}

function build(spec){
  spec=Object.assign({pal:'own',scale:1.25},spec);const SC=spec.scale*UNIT;
  const root=new THREE.Group();root.name='mecha';
  const bot={root,spec,ph:Math.random()*6,atkT:0,legs:[],wings:[],tail:[],ears:[],tris:0,draws:0};
  if(!spec.body)return buildOrb(bot,spec);
  const body=BODIES[spec.body.a];
  // ---- legs: standing height ----
  let legDef=spec.legs?LEGS[spec.legs.a]:null,legInst=[];
  const scaleDef=(d,target)=>{const k=target/legChain(d).H;return {L:d.L.map(l=>l*k),A:d.A,foot:d.foot*k};};
  let bodyY=-body.bottom+.01;
  if(legDef){
    if(legDef.quad){const ref=body.hipsQ[2];bodyY=legChain(legDef.H).H-ref[1];
      body.hipsQ.forEach((h,i)=>legInst.push({hip:h,def:scaleDef(i<2?legDef.F:legDef.H,bodyY+h[1]),hind:i>=2,sx:h[0]<0?-1:1,i}));}
    else{const ref=body.hipsB[0];bodyY=legChain(legDef.B).H-ref[1];
      body.hipsB.forEach((h,i)=>legInst.push({hip:h,def:scaleDef(legDef.B,bodyY+h[1]),hind:false,sx:h[0]<0?-1:1,i}));}
  }
  // ---- skeleton ----
  const bones={},list=[],idx={};
  const mk=(name,parent,pos,rot)=>{const b=new THREE.Bone();b.name=name;b.position.set(pos[0],pos[1],pos[2]);if(rot)b.rotation.set(rot[0],rot[1],rot[2]);
    b.userData.p0=b.position.clone();b.userData.r0=b.rotation.clone();(parent?bones[parent]:null)?bones[parent].add(b):0;bones[name]=b;idx[name]=list.length;list.push(b);return b;};
  mk('lift',null,[0,0,0]);
  mk('body','lift',[0,bodyY,0]);
  if(spec.head){const hd=HEADS[spec.head.a];mk('head','body',body.neck);for(const [n,p] of Object.entries(hd.bones))mk(n,'head',p);}
  for(const L of legInst){let par='body';const d=L.def;
    mk('hip'+L.i,'body',L.hip,[d.A[0],0,0]);mk('knee'+L.i,'hip'+L.i,[0,-d.L[0],0],[d.A[1],0,0]);mk('ank'+L.i,'knee'+L.i,[0,-d.L[1],0],[d.A[2],0,0]);
    mk('foot'+L.i,'ank'+L.i,[0,-d.L[2],0],[-(d.A[0]+d.A[1]+d.A[2]),0,0]);}
  const BS=body.back;
  if(spec.back){const bk=BACKS[spec.back.a];for(const [n,p] of Object.entries(bk.bones(BS.w)))mk(n,'body',[p[0],BS.y+p[1],BS.z+p[2]]);}
  if(spec.tail){const tl=TAILS[spec.tail.a];let par='body',k=0;for(const [n,p] of Object.entries(tl.bones)){const pos=k===0?[body.tail[0]+p[0],body.tail[1]+p[1],body.tail[2]+p[2]]:p;mk(n,par,pos,tl.rest?[tl.rest[k],0,0]:null);par=n;k++;}}
  // rest matrices relative to root
  bones.lift.updateMatrixWorld(true);
  for(const b of list)b.userData.rest=b.matrixWorld.clone();
  // ---- geometry (cached per look: same parts / ★ / colours share one geometry) ----
  const PAL=resolvePal(spec);bot.pal=PAL;
  const key=JSON.stringify([spec.head,spec.body,spec.legs,spec.back,spec.tail,PAL,spec.shape]);
  let C=TALLY?null:GEO_CACHE.get(key);
  if(!C){
    const acc=new GeoAcc();
    const pt={};let t0=0;const mark=n=>{pt[n]=acc.tris-t0;t0=acc.tris;};
    {const pp=partPal('body',spec,PAL);body.draw(makeDraw(acc,bones,idx,pp.tok),spec.body.st|0);mark('body');}
    if(spec.head){const pp=partPal('head',spec,PAL),hd=HEADS[spec.head.a];hd.draw(makeDraw(acc,bones,idx,pp.tok),spec.head.st|0,spec.shape!=null?spec.shape:hd.eye);mark('head');}
    if(legDef){const pp=partPal('legs',spec,PAL),D=makeDraw(acc,bones,idx,pp.tok),st=spec.legs.st|0;
      for(const L of legInst){const n=['hip','knee','ank'];for(let i=0;i<3;i++)legDef.seg(D,n[i]+L.i,i,L.def.L[i],L.sx,st,L.hind);legDef.foot(D,'foot'+L.i,L.def.foot,L.sx,st,L.hind);}mark('legs');}
    if(spec.back){const pp=partPal('back',spec,PAL),bk=BACKS[spec.back.a];
      // back parts drawn on the body bone use socket-relative positions
      const D=makeDraw(acc,bones,idx,pp.tok);const D2=Object.assign({},D,{box(bn,t,pos,size,o){if(bn==='body'&&o&&o.usesSocket)pos=[pos[0],BS.y+pos[1],BS.z+pos[2]];return D.box(bn,t,pos,size,o);}});
      bk.draw(D2,spec.back.st|0,BS);mark('back');}
    if(spec.tail){const pp=partPal('tail',spec,PAL);TAILS[spec.tail.a].draw(makeDraw(acc,bones,idx,pp.tok),spec.tail.st|0);mark('tail');}
  C={geo:acc.build(),tris:acc.tris,pt,n:0};if(!TALLY)GEO_CACHE.set(key,C);
  }
  C.n++;const geo=C.geo,pt=C.pt;bot.key=key;
  const mesh=new THREE.SkinnedMesh(geo,M.style==='toon'?MAT.toon:MAT.std);
  root.add(bones.lift);root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(list));
  bot.mesh=mesh;bot.geo=geo;bot.tris=C.tris;bot.partTris=pt;
  if(M.style!=='std'){const o=new THREE.SkinnedMesh(geo,MAT.ol);root.add(o);o.bind(mesh.skeleton,mesh.bindMatrix);bot.outline=o;}
  bot.draws=bot.outline?2:1;
  // ---- handles for animation ----
  bot.lift=bones.lift;bot.body=bones.body;bot.head=bones.head||null;bot.jaw=bones.jaw||null;
  bot.ears=['earL','earR'].filter(n=>bones[n]).map(n=>bones[n]);
  bot.backB=['backL','backR'].filter(n=>bones[n]).map(n=>bones[n]);
  bot.wingy=spec.back&&spec.back.a==='b';
  for(const L of legInst)bot.legs.push({hip:bones['hip'+L.i],knee:bones['knee'+L.i],ank:bones['ank'+L.i],foot:bones['foot'+L.i],L,def:L.def});
  bot.gait=legDef?legDef.gait:null;bot.amp=legDef?legDef.amp:[0,0];
  bot.tail=['tail0','tail1'].filter(n=>bones[n]).map(n=>bones[n]);
  const seat=new THREE.Object3D();seat.position.set(body.seat[0],body.seat[1]+.005,body.seat[2]);bones.body.add(seat);bot.seat=seat;
  bot.bodyY=bodyY*SC;bot.seatY=(bodyY+body.seat[1])*SC;bot.sc=SC;
  root.scale.setScalar(SC);
  return bot;
}
/* core alone (no body): a floating core orb — same toon/outline materials as the robots (no extra shader) */
function buildOrb(bot,spec){
  const P=resolvePal(spec),b=new THREE.Bone();b.name='o';b.updateMatrixWorld(true);b.userData.rest=b.matrixWorld.clone();
  const key='orb|'+P.glow+'|'+P.eye+'|'+P.main+'|'+P.sub;let C=GEO_CACHE.get(key);
  if(!C){const acc=new GeoAcc(),tok=tokens(P,1),D=makeDraw(acc,{o:b},{o:0},tok);
    D.ball('o','g',[0,0,0],.17,1);
    D.cyl('o','f',[0,0,0],.235,.045,{seg:14,rot:[Math.PI/2,0,0]});D.cyl('o','a',[0,0,0],.215,.05,{seg:14,rot:[Math.PI/2,0,0]});
    D.cyl('o','f',[0,0,0],.205,.06,{seg:12,rot:[0,0,Math.PI/2]});D.cyl('o','c',[0,0,0],.19,.065,{seg:12,rot:[0,0,Math.PI/2]});
    for(const sx of[-1,1]){D.box('o','k',[sx*.06,.04,.16],[.045,.055,.02],{c:.006});D.box('o','e',[sx*.06,.04,.168],[.032,.042,.012],{c:.004});}
    for(const sy of[-1,1])D.box('o','s',[0,sy*.215,0],[.04,.03,.04],{c:.006});
    C={geo:acc.build(),tris:acc.tris,n:0};GEO_CACHE.set(key,C);}
  C.n++;bot.key=key;const geo=C.geo;
  const mesh=new THREE.SkinnedMesh(geo,MAT.toon);bot.root.add(b);bot.root.add(mesh);bot.root.updateMatrixWorld(true);mesh.bind(new THREE.Skeleton([b]));
  const o=new THREE.SkinnedMesh(geo,MAT.ol);bot.root.add(o);o.bind(mesh.skeleton,mesh.bindMatrix);bot.outline=o;
  b.position.y=.8;bot.core=b;bot.pal=P;bot.lift=b;bot.seat=b;bot.seatY=.9*spec.scale;bot.bodyY=.8*spec.scale;bot.tris=C.tris;bot.draws=2;bot.mesh=mesh;bot.geo=geo;bot.sc=spec.scale;bot.root.scale.setScalar(spec.scale);return bot;
}
/* =====================================================================
   KIT — static machines / buildings in the same toon + rim + outline style
   (one SkinnedMesh + outline per building; moving parts = bones, lamps on/off = bone scale)
   ===================================================================== */
const LAB={p:0xe6e9ec,q:0xbfc6cf,m:0x868e9a,f:0x3c424e,d:0x2a2e37,s:0xb9c2ce,r:0x24252b,k:0x0d1016,y:0xf2c12e,h:0x2a2c33,
  e:0x5ae8ff,o:0xff8a2a,g:0x6dff8a,x:0xff4a4a,w:0x3fb7d8,n:0x4a4f5a};
function labTokens(accent,extra){
  const A=accent==null?0x2d74d4:accent;
  const T={p:[LAB.p,0,.45,0],q:[LAB.q,.1,.45,0],m:[LAB.m,.35,.4,0],f:[LAB.f,.6,.42,0],d:[LAB.d,.5,.5,0],s:[LAB.s,.95,.24,0],r:[LAB.r,0,.85,0],
    k:[LAB.k,.4,.12,0],y:[LAB.y,0,.4,0],h:[LAB.h,.2,.5,0],a:[A,0,.38,0],b:[mix(A,0xffffff,.45),0,.4,0],c:[mix(A,0x1a1c24,.35),.1,.4,0],
    e:[LAB.e,0,.5,1],o:[LAB.o,0,.5,1],g:[LAB.g,0,.5,1],x:[LAB.x,0,.5,1],w:[LAB.w,0,.4,.55],n:[LAB.n,.2,.3,0],
    t:[0xffcf4a,.35,.32,.22],l:[0x8a5a3a,0,.8,0],v:[0x3f8f4a,0,.7,0],u:[0x5fb05a,0,.7,0],j:[0x9aa0a8,0,.8,0]};
  if(extra)for(const k in extra)T[k]=extra[k];
  for(const k in T)T[k].n=k;return T;
}
function kit(o){
  o=o||{};const acc=new GeoAcc();acc.owK=o.ol==null?4:o.ol;
  const bones={},list=[],idx={};
  const bone=(name,parent,pos,rot)=>{const b=new THREE.Bone();b.name=name;b.position.set(pos[0],pos[1],pos[2]);if(rot)b.rotation.set(rot[0],rot[1],rot[2]);
    b.userData.p0=b.position.clone();b.userData.r0=b.rotation.clone();if(parent)bones[parent].add(b);bones[name]=b;idx[name]=list.length;list.push(b);
    let top=b;while(top.parent)top=top.parent;top.updateMatrixWorld(true);b.userData.rest=b.matrixWorld.clone();return b;};
  bone('root',null,[0,0,0]);
  const T=labTokens(o.accent,o.tok);
  const D=makeDraw(acc,bones,idx,T);
  /* extra helpers on top of the robot painter */
  D.stripes=(bn,pos,len,h,d,n,ax)=>{ // hazard stripes along x (ax 'x') or z, on a face
    const seg=len/n;for(let i=0;i<n;i++){const p=ax==='z'?[pos[0],pos[1],pos[2]-len/2+seg*(i+.5)]:[pos[0]-len/2+seg*(i+.5),pos[1],pos[2]];
      D.box(bn,i%2?'h':'y',p,ax==='z'?[d,h,seg]:[seg,h,d],{c:0,fx:ax==='z'?0:seg*.6,fz:ax==='z'?seg*.6:0});}};
  D.panel=(bn,t,pos,size,o2)=>{o2=o2||{};D.box(bn,t,pos,size,Object.assign({c:Math.min(size[0],size[1],size[2])*.3},o2));}; // chamfered plate
  D.lines=(bn,pos,w,h,ax,nx)=>{ // dark panel seams on a face (ax: 'z' face normal z / 'x' normal x)
    for(let i=1;i<nx;i++){const u=-w/2+w*i/nx;D.box(bn,'f',ax==='x'?[pos[0],pos[1],pos[2]+u]:[pos[0]+u,pos[1],pos[2]],ax==='x'?[.018,h*.92,.025]:[.025,h*.92,.018],{c:0});}};
  const layers={};
  /* extra layer = another geometry on the same bones (drawn with its own material, e.g. glowing parts whose colour changes) */
  const layer=name=>{if(!layers[name]){const a2=new GeoAcc();a2.owK=0;layers[name]={acc:a2,D:makeDraw(a2,bones,idx,T)};}return layers[name].D;};
  return {D,T,bone,bones,acc,layer,
    done(){const geo=acc.build();geo.computeBoundingSphere();const L={};for(const k in layers)L[k]=layers[k].acc.build();
      const root=new THREE.Group();const mesh=new THREE.SkinnedMesh(geo,MAT.toon);root.add(bones.root);root.add(mesh);root.updateMatrixWorld(true);
      mesh.bind(new THREE.Skeleton(list));const ol=new THREE.SkinnedMesh(geo,MAT.ol);root.add(ol);ol.bind(mesh.skeleton,mesh.bindMatrix);
      const lm={};for(const k in L){if(!o.layerMat||!o.layerMat[k])continue;const m=new THREE.SkinnedMesh(L[k],o.layerMat[k]);root.add(m);m.bind(mesh.skeleton,mesh.bindMatrix);lm[k]=m;}
      return {root,mesh,ol,bones,tris:acc.tris,layers:L,layerMesh:lm};}};
}
/* bone used as an on/off switch for skinned geometry (lamps, broken / fixed pieces) */
function boneVis(b,on){if(b)b.scale.setScalar(on?1:1e-4);}

/* =====================================================================
   animation
   ===================================================================== */
function animate(bot,dt,o){
  o=o||{};const t=o.t!=null?o.t:(bot._t=(bot._t||0)+dt);const spd=o.spd||0;
  if(bot.core){bot.core.position.y=.8+Math.sin(t*2.4+bot.ph)*.08;bot.core.rotation.y+=dt*1.2;return;}
  const w=Math.min(1.3,spd/6);const run=w>.05;
  bot.ph+=dt*(5+spd*1.1);
  const ph=bot.ph,A=bot.amp,g=bot.gait;
  const k=Math.min(1,dt*16);
  for(const L of bot.legs){const d=L.def,i=L.L.i;
    // phase offsets: trot = diagonal pairs, hop = front pair / hind pair, biped = alternate
    let off=g==='trot'?((i===0||i===3)?0:Math.PI):g==='hop'?(L.L.hind?0:Math.PI*.6):(i===0?0:Math.PI);
    const s=Math.sin(ph+off),c=Math.cos(ph+off);
    let hip=d.A[0],kn=d.A[1],an=d.A[2];
    if(o.air){hip+=L.L.hind?.5:-.45;kn+=(d.A[1]>0?.3:-.25);}
    else if(run){const lift=Math.max(0,c);hip+=s*A[0]*w;const bend=lift*A[1]*w;kn+=d.A[1]>=0?bend:-bend;an+=(d.A[1]>=0?-bend*.6:bend*.5);}
    else{hip+=Math.sin(t*1.3+i)*.015;}
    L.hip.rotation.x+=(hip-L.hip.rotation.x)*k;L.knee.rotation.x+=(kn-L.knee.rotation.x)*k;L.ank.rotation.x+=(an-L.ank.rotation.x)*k;
    L.foot.rotation.x=-(L.hip.rotation.x+L.knee.rotation.x+L.ank.rotation.x)+(run&&!o.air?Math.max(0,-s)*.25*w:0);
  }
  // body bob / pitch
  let bob=0,pitch=0;
  if(o.air){pitch=-.08;}
  else if(run){bob=g==='hop'?Math.max(0,Math.sin(ph))*.09*w:Math.abs(Math.sin(ph))*.025*w;pitch=g==='hop'?Math.cos(ph)*.08*w:Math.sin(ph*2)*.015;}
  else{bob=Math.sin(t*2+bot.ph)*.006;}
  bot.lift.position.y=bob;bot.body.rotation.x=pitch;
  if(bot.head){bot.atkT=Math.max(0,(bot.atkT||0)-dt);const a=bot.atkT>0?Math.sin(bot.atkT/.22*Math.PI):0;
    const p0=bot.head.userData.p0;bot.head.position.z=p0.z+a*.12;
    bot.head.rotation.x=-a*.25+(run?Math.sin(ph*2)*.03:Math.sin(t*.9+bot.ph)*.05);
    bot.head.rotation.y=run?0:Math.sin(t*.45+bot.ph)*.25;
    if(bot.jaw)bot.jaw.rotation.x=a*.5+(run?0:Math.max(0,Math.sin(t*.7+1))*.0);}
  for(let e=0;e<bot.ears.length;e++){const E=bot.ears[e],sx=e?1:-1;E.rotation.x=run?.35*w:Math.sin(t*1.7+e)*.05;E.rotation.z=sx*(run?-.05:.08+Math.max(0,Math.sin(t*.6+e*2)-.9)*2);}
  if(bot.wingy){const md=o.wing||(o.air?'flap':'');const kw=Math.min(1,dt*(md==='flare'?22:16));
    for(let e=0;e<bot.backB.length;e++){const W=bot.backB[e],sx=e?1:-1;
      /* flap＝ふつうの羽ばたき glide＝広げてすべる flare＝着地の前に大きく羽ばたいて止まる spread＝広げて止まる（警告・予告） */
      const tgt=md==='flap'?Math.sin(t*14)*.5:md==='flare'?Math.sin(t*10)*.8+.15:md==='glide'?.06+Math.sin(t*2.2+bot.ph)*.05:md==='spread'?-.42+Math.sin(t*5)*.06:run?(Math.sin(ph)*.04):(Math.sin(t*1.5+bot.ph)*.02);
      W.rotation.z+=(sx*tgt-W.rotation.z)*kw;const fy=md?-sx*1.25:0;W.rotation.y+=(fy-W.rotation.y)*k;}}
  else for(let e=0;e<bot.backB.length;e++){const W=bot.backB[e],sx=e?1:-1;W.rotation.z=sx*(Math.sin(t*1.1+e)*.04);W.rotation.x=run?.2*w:0;}
  if(bot.tail.length){const sw=Math.sin(t*(run?12:4)+bot.ph)*(run?.4:.25);bot.tail[0].rotation.y=sw;if(bot.tail[1])bot.tail[1].rotation.y=sw*.8;}
}

function dispose(bot){if(!bot)return;if(bot.root.parent)bot.root.parent.remove(bot.root);
  if(bot.key){const C=GEO_CACHE.get(bot.key);if(C&&--C.n<=0){C.geo.dispose();GEO_CACHE.delete(bot.key);}}else if(bot.geo)bot.geo.dispose();
  if(bot.mesh&&bot.mesh.skeleton&&bot.mesh.skeleton.boneTexture)bot.mesh.skeleton.dispose();}
function restyle(bot){if(!bot.mesh||bot.core)return;bot.mesh.material=M.style==='toon'?MAT.toon:MAT.std;
  if(M.style!=='std'&&!bot.outline){const o=new THREE.SkinnedMesh(bot.geo,MAT.ol);bot.root.add(o);o.bind(bot.mesh.skeleton,bot.mesh.bindMatrix);bot.outline=o;}
  if(M.style==='std'&&bot.outline){bot.root.remove(bot.outline);bot.outline=null;}
  bot.draws=bot.outline?2:1;}

global.MECHA={
  init(T,renderer,o){THREE=T;R=renderer;ENV=makeEnv();makeMats();M.style=(o&&o.style)||'toon';U.olc.value=null;return this;},
  setStyle(s){M.style=s;},
  get style(){return M.style;},
  setLight(k){M.light=k;U.lift.value=.03+.07*k;MAT.std.envMapIntensity=.25+.75*k;U.emi.value=1.25+ (1-k)*.9;U.rim.value=.2+.25*k;MAT.ol.color.setHex(k>.5?0x1a1c26:0x07080f);},
  build,animate,dispose,restyle,kit,boneVis,LAB,labTokens,
  palOf,resolvePal,palFromSeed,palIndex,PALETTES,PATTERNS,pickLook,lookFromSeed,lookDist,lookKey,get LOOKS(){return allLooks();},get REJECTED(){allLooks();return REJECTED;},LOOK_MIN,SLOT_W,
  _tally(spec){TALLY={};const b=build(Object.assign({},spec,{pal:{main:0x010203,sub:0x030201}}));const t=TALLY;TALLY=null;dispose(b);delete t.slot;return t;},
  ANIMAL_PAL,PRESETS,FRAME,TRIM,BODIES,HEADS,LEGS,BACKS,TAILS,U,get MAT(){return MAT;}
};
})(typeof window!=='undefined'?window:globalThis);
