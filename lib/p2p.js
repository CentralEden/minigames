/* ミニゲーム目録 ── パソコン同士を直接つなぐ部屋（p2p.js）
 *
 * 目録を自分の置き場（GitHub Pages など）に置いたときに使う通信方式。
 * Claude のアカウントは不要。ブラウザ同士を WebRTC で直接つなぎ、
 * 最初の相手探しだけ PeerJS の無料公開サーバーを借りる。
 *
 * つなぎ方は「ホストを中心にした星形」：
 *   ゲストはホストにだけつながり、ホストが全員の状態を中継する。
 *
 * 目録（index.html）から見ると、Claude の部屋機能と同じ形で使える：
 *   const room = await MGCP2P.join(name, asHost);
 *   room.presence(patch) / room.onPeers(fn) / room.peers() / room.leave()
 *
 * テスト用：URL に ?peerhost=127.0.0.1:9000 を付けると、その相手探しサーバーを使う。
 */
(function(){
  if(window.MGCP2P)return;
  const LIB='https://cdnjs.cloudflare.com/ajax/libs/peerjs/1.5.5/peerjs.min.js';
  const PREFIX='mgc-catalog-v1-';     // 他のサイトとIDがぶつからないように
  let libP=null;
  function loadLib(){
    if(window.Peer)return Promise.resolve();
    if(libP)return libP;
    libP=new Promise((res,rej)=>{const s=document.createElement('script');s.src=LIB;s.async=true;s.onload=()=>res();s.onerror=()=>{libP=null;rej(Object.assign(new Error('peerjs'),{code:'lib_failed'}));};document.head.appendChild(s);});
    return libP;
  }
  function peerOptions(){
    const o={debug:0,config:{iceServers:[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun1.l.google.com:19302'}]}};
    const m=location.search.match(/[?&]peerhost=([^&]+)/);
    if(m){const [h,p]=decodeURIComponent(m[1]).split(':');Object.assign(o,{host:h,port:+p||9000,path:'/',secure:false,config:{iceServers:[]}});}
    return o;
  }
  const clean=v=>{try{return JSON.parse(JSON.stringify(v));}catch(e){return null;}};

  function makeRoom(name,asHost){
    const opts=peerOptions();
    const hostId=PREFIX+name;
    return loadLib().then(()=>new Promise((resolve,reject)=>{
      const peer=asHost?new window.Peer(hostId,opts):new window.Peer(opts);
      let myId=null,closed=false,mine={};
      const state=new Map();      // peerId -> {presence, t0}
      const conns=new Map();      // (ホスト) peerId -> DataConnection
      let hostConn=null;
      let listeners=[];
      let snapshot=Object.freeze([]);
      let emitQueued=false;
      function rebuild(){
        const list=[];
        for(const [id,v] of state)list.push(Object.freeze({peer:id,by:null,isMe:id===myId,sameTab:id===myId,kind:'viewer',guest:false,presence:v.presence,updatedAt:v.t}));
        snapshot=Object.freeze(list);
      }
      function emit(){
        if(emitQueued)return;emitQueued=true;
        setTimeout(()=>{emitQueued=false;rebuild();const ch={peers:snapshot,joined:[],left:[],updated:[]};for(const f of listeners.slice()){try{f(ch);}catch(e){console.error(e);}}},0);
      }
      function setPresence(id,p){const old=state.get(id);state.set(id,{presence:Object.freeze(p||{}),t:Date.now(),t0:old?old.t0:Date.now()});emit();}

      /* ---- ホスト ---- */
      function hostSend(c,msg){try{if(c.open)c.send(msg);}catch(e){}}
      function hostBroadcast(msg,except){for(const [id,c] of conns)if(id!==except)hostSend(c,msg);}
      function hostRoster(){return [...state.keys()];}
      let rosterTimer=0;
      function startHost(){
        setPresence(myId,mine);
        peer.on('connection',c=>{
          c.on('open',()=>{
            if(conns.size>=7){hostSend(c,{t:'full'});setTimeout(()=>c.close(),300);return;}
            conns.set(c.peer,c);
            setPresence(c.peer,{});
            // 新しい人に全員の状態を渡す
            for(const [id,v] of state)hostSend(c,{t:'pp',id,p:v.presence});
            hostBroadcast({t:'ids',ids:hostRoster()});
          });
          c.on('data',m=>{
            if(!m||typeof m!=='object')return;
            if(m.t==='p'){const p=clean(m.p);if(!p||JSON.stringify(p).length>4500)return;setPresence(c.peer,p);hostBroadcast({t:'pp',id:c.peer,p},c.peer);}
          });
          const gone=()=>{if(!conns.has(c.peer))return;conns.delete(c.peer);state.delete(c.peer);emit();hostBroadcast({t:'ids',ids:hostRoster()});};
          c.on('close',gone);c.on('error',gone);
        });
        rosterTimer=setInterval(()=>hostBroadcast({t:'ids',ids:hostRoster()}),2000);
      }

      /* ---- ゲスト ---- */
      let lastHostMsg=0,watch=0;
      function startGuest(){
        hostConn=peer.connect(hostId,{serialization:'json',reliable:true});
        let opened=false;
        const fail=setTimeout(()=>{if(!opened){finish();reject(Object.assign(new Error('timeout'),{code:'not_found'}));}},12000);
        hostConn.on('open',()=>{
          opened=true;clearTimeout(fail);lastHostMsg=Date.now();
          setPresence(myId,mine);
          hostConn.send({t:'p',p:mine});
          watch=setInterval(()=>{if(Date.now()-lastHostMsg>15000)hostGone();},1000);
          resolve(api);
        });
        hostConn.on('data',m=>{
          if(!m||typeof m!=='object')return;
          lastHostMsg=Date.now();
          if(m.t==='pp'&&typeof m.id==='string'){if(m.id!==myId)setPresence(m.id,clean(m.p));}
          else if(m.t==='ids'&&Array.isArray(m.ids)){
            const keep=new Set(m.ids.map(String));let ch=false;
            for(const id of [...state.keys()])if(id!==myId&&!keep.has(id)){state.delete(id);ch=true;}
            if(ch)emit();
          }else if(m.t==='full'){finish();reject(Object.assign(new Error('full'),{code:'limit_reached'}));}
        });
        hostConn.on('close',hostGone);hostConn.on('error',hostGone);
      }
      function hostGone(){
        // ホストがいなくなった：自分以外を消す（目録側が「ホストが部屋を出ました」を出す）
        let ch=false;for(const id of [...state.keys()])if(id!==myId){state.delete(id);ch=true;}
        if(ch)emit();
      }

      /* ---- 送信（毎秒30回まで、最新だけ） ---- */
      let pend=false,lastSend=0,sendTimer=0;
      function flush(){
        sendTimer=0;if(!pend||closed)return;pend=false;lastSend=performance.now();
        if(asHost)hostBroadcast({t:'pp',id:myId,p:mine});
        else if(hostConn&&hostConn.open){try{hostConn.send({t:'p',p:mine});}catch(e){}}
      }
      function schedule(){pend=true;const gap=33-(performance.now()-lastSend);if(gap<=0)flush();else if(!sendTimer)sendTimer=setTimeout(flush,gap);}

      const api={name,
        presence(patch){
          if(closed)return Promise.reject({code:'invalid_argument',message:'left'});
          const next=Object.assign({},mine);
          for(const k in patch){if(patch[k]===null)delete next[k];else next[k]=patch[k];}
          if(JSON.stringify(next).length>4096)return Promise.reject({code:'invalid_argument',message:'presence over 4 KiB'});
          mine=next;setPresence(myId,mine);schedule();return Promise.resolve();
        },
        onPeers(f){listeners.push(f);emit();return()=>{listeners=listeners.filter(x=>x!==f);};},
        peers(){return snapshot;},
        connected(){return !closed&&(asHost||!!(hostConn&&hostConn.open));},
        leave(){finish();return Promise.resolve();}
      };
      function finish(){
        if(closed)return;closed=true;
        clearInterval(rosterTimer);clearInterval(watch);clearTimeout(sendTimer);
        try{for(const c of conns.values())c.close();}catch(e){}
        try{if(hostConn)hostConn.close();}catch(e){}
        try{peer.destroy();}catch(e){}
        listeners=[];
      }

      peer.on('open',id=>{
        myId=id;
        if(asHost){startHost();resolve(api);}else startGuest();
      });
      peer.on('error',e=>{
        const t=e&&e.type;
        if(t==='peer-unavailable'){finish();reject(Object.assign(new Error('nf'),{code:'not_found'}));}
        else if(t==='unavailable-id'){finish();reject(Object.assign(new Error('taken'),{code:'id_taken'}));}
        else if(!myId){finish();reject(Object.assign(new Error(t||'net'),{code:'upstream_error'}));}
      });
      peer.on('disconnected',()=>{try{if(!closed)peer.reconnect();}catch(e){}});
    }));
  }
  window.MGCP2P={join:(name,asHost)=>makeRoom(name,asHost),loadLib};
})();
