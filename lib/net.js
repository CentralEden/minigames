/* ミニゲーム目録 ── ゲーム側のオンライン接続口（net.js）
 *
 * 目録ページ（index.html）が部屋（ネット経由の同時接続）を持ち、
 * ゲームは iframe の中から postMessage でやりとりする。
 *
 *  - ホスト（部屋を作った人）がゲームの状態を持ち、全員に配る。
 *  - ゲスト（部屋に入った人）は自分の入力（や選んだ行動）だけを送る。
 *  - 送るものは「いまの状態」をまるごと（差分ではなく）。届かない回があってもよいように。
 *  - 1回に送れる量は約3KBまで。毎秒30回くらいまで。
 *
 * 使い方（ゲーム側）
 *   <script src="../lib/net.js"></script>
 *   MGCNet.ready.then(net => {
 *     if(!net.online){ ...ふつうの1台プレイ... }
 *     net.seat     // 自分の席（0〜3）。ホストは0
 *     net.seats    // [{seat, nick, me, host}] 部屋のメンバー（席順）
 *     net.isHost
 *     net.cpuFill  // 空いた席にCPUを入れるか（ホストが部屋で選ぶ）。false なら人だけで遊ぶ
 *     net.publish(obj)            // 自分のデータを全員へ（最新だけが届く）
 *     net.onData((seat,obj)=>{})  // だれかのデータが変わった
 *     net.get(seat)               // その席の最新データ
 *     net.onEnd(()=>{})           // 部屋が解散・メンバーが抜けた
 *   });
 *
 * 目録の外（ゲーム単体で開いたとき）は online:false で、すぐ resolve する。
 */
(function(){
  if(window.MGCNet)return;
  const N={
    online:false,cpuFill:false,role:'local',isHost:false,seat:-1,seats:[],hostSeat:0,
    publish,onData,get,onEnd,onSeats,
    ready:null
  };
  const data=new Map();          // seat -> 最新データ
  const dataL=[],endL=[],seatL=[];
  const inFrame=window.parent&&window.parent!==window;
  let pending=null,timer=0,lastSent=0;

  function post(msg){try{window.parent.postMessage(Object.assign({mgc:'net'},msg),'*');}catch(e){}}

  function publish(obj){
    if(!N.online)return;
    pending=obj;
    const now=performance.now(),gap=34;   // 約30回/秒まで
    if(now-lastSent>=gap){flush();}
    else if(!timer){timer=setTimeout(flush,gap-(now-lastSent));}
  }
  function flush(){
    timer=0;if(pending==null)return;
    lastSent=performance.now();
    post({type:'pres',data:pending});
    // 自分のデータは自分にもすぐ見えるように
    setData(N.seat,pending);
    pending=null;
  }
  function setData(seat,obj){
    if(seat<0)return;
    data.set(seat,obj);
    for(const f of dataL){try{f(seat,obj);}catch(e){console.error(e);}}
  }
  function onData(f){dataL.push(f);return()=>{const i=dataL.indexOf(f);if(i>=0)dataL.splice(i,1);};}
  function onEnd(f){endL.push(f);}
  function onSeats(f){seatL.push(f);}
  function get(seat){return data.get(seat);}

  let resolveReady;
  N.ready=new Promise(r=>resolveReady=r);
  let settled=false;
  const settle=()=>{if(!settled){settled=true;resolveReady(N);}};

  addEventListener('message',e=>{
    if(e.source!==window.parent)return;
    const m=e.data;if(!m||m.mgc!=='net')return;
    if(m.type==='session'){
      N.online=!!m.online;
      N.cpuFill=!!m.cpu;
      N.seats=Array.isArray(m.seats)?m.seats.map(s=>({seat:s.seat|0,nick:String(s.nick||'').slice(0,12),me:!!s.me,host:!!s.host})):[];
      const me=N.seats.find(s=>s.me);
      N.seat=me?me.seat:-1;
      N.isHost=!!(me&&me.host);
      N.role=N.online?(N.isHost?'host':'guest'):'local';
      N.hostSeat=(N.seats.find(s=>s.host)||{seat:0}).seat;
      for(const f of seatL){try{f(N.seats);}catch(err){console.error(err);}}
      settle();
    }else if(m.type==='data'){
      // 他の人のデータ（自分の分は publish 時に反映済み）
      if(!N.online)return;
      const seat=m.seat|0;
      if(seat===N.seat)return;
      const prev=data.get(seat);
      if(prev===undefined||m.v!==prev.__v){
        const obj=m.data;
        if(obj&&typeof obj==='object')Object.defineProperty(obj,'__v',{value:m.v,enumerable:false});
        setData(seat,obj);
      }
    }else if(m.type==='end'){
      const was=N.online;
      N.online=false;N.role='local';
      if(was)for(const f of endL){try{f(m.reason||'');}catch(err){console.error(err);}}
    }
  });

  if(inFrame){
    post({type:'hello'});
    setTimeout(settle,400);   // 目録の外、または1台プレイ
  }else settle();

  window.MGCNet=N;
})();
