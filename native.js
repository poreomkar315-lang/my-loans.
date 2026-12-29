// iPhone version: keeps data on the phone and connects the app to iOS features.
(()=>{
const P=()=>window.Capacitor.Plugins;
const KEY='docs';
let docs=null,listener=null,queue=Promise.resolve(),timer=0;

async function load(){
 if(docs)return;
 const {value}=await P().Preferences.get({key:KEY});
 docs=value?JSON.parse(value):{};
}
function emit(){
 listener&&listener({metadata:{fromCache:false},docs:Object.entries(docs).map(([id,d])=>({id,data:()=>JSON.parse(JSON.stringify(d))}))});
 clearTimeout(timer);timer=setTimeout(()=>schedule().catch(()=>{}),800);
}
// one write at a time; memory changes only after the phone has saved
function change(fn){
 const run=queue.then(async()=>{await load();const next={...docs};fn(next);await P().Preferences.set({key:KEY,value:JSON.stringify(next)});docs=next;setTimeout(emit)});
 queue=run.catch(()=>{});return run;
}
// receipt photos are files of their own, so the loan data stays small
const file=id=>({path:'receipts/'+id+'.txt',directory:'DATA',encoding:'utf8'});
const photo=id=>({
 set:d=>P().Filesystem.writeFile({...file(id),data:d.data,recursive:true}),
 get:()=>P().Filesystem.readFile(file(id)).then(r=>({exists:true,data:()=>({data:r.data})}),()=>({exists:false,data:()=>undefined})),
 delete:()=>P().Filesystem.deleteFile(file(id)).catch(()=>{})
});
const db={
 doc:p=>{const id=p.split('/').pop();if(p.includes('/lists/receipts/'))return photo(id);return {set:d=>change(x=>{x[id]=JSON.parse(JSON.stringify(d))}),delete:()=>change(x=>{delete x[id]})}},
 collection:()=>({onSnapshot:(ok,fail)=>{listener=ok;load().then(emit,fail)}})
};

// files (backup, PDF, image, calendar) open the iPhone share sheet
const base64=blob=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.onerror=no;r.readAsDataURL(blob)});
const downloads={save:async({filename,data})=>{
 const b=data instanceof Blob?data:new Blob([data]);
 const {uri}=await P().Filesystem.writeFile({path:filename,data:await base64(b),directory:'CACHE'});
 await P().Share.share({files:[uri]});
}};
window.claude={use:async n=>n==='db'?db:n==='downloads'?downloads:n==='user'?{id:async()=>'me'}:null};

// notifications: rebuilt after every change and every time the app opens
async function schedule(){
 const N=P().LocalNotifications;
 let perm=await N.checkPermissions();
 const list=loans.filter(l=>l.balance>0);
 if(list.length&&perm.display==='prompt')perm=await N.requestPermissions();
 if(perm.display!=='granted')return;
 const now=new Date(),out=[];
 const at=(d,h)=>new Date(d.getFullYear(),d.getMonth(),d.getDate(),h);
 const add=(when,title,body)=>{if(when>now)out.push({when,title:tr(title),body:tr(body)})};
 const paid=(l,d)=>(l.paid||[]).some(p=>!p.kind&&!p.extra&&(p.for||(typeOf(l)==='week'?p.week:p.month))===(typeOf(l)==='week'?weekOf(d):d.getFullYear()+'-'+(d.getMonth()+1)));
 const weekOf=d=>{const w=new Date(d);w.setDate(w.getDate()-(w.getDay()+6)%7);return ymd(w)};
 const ahead=new Map();
 const emi=(l,d,who)=>{
  if(paid(l,d)||(l.taken&&ymd(d)<=l.taken))return;
  // the first one or few EMIs can be a different amount
  const k=ahead.get(l)||0;ahead.set(l,k+1);
  const amt=l.first>0&&(l.paid||[]).filter(p=>!p.kind&&!p.extra).length+k<(l.firstN||1)?l.first:l.emi;
  const before=new Date(d);before.setDate(d.getDate()-1);
  add(at(before,9),'EMI due tomorrow',who+': '+rs(amt));
  add(at(d,9),'EMI due today',who+': '+rs(amt));
 };
 for(const l of list){
  const who=(l.owner?nameOf(l.owner)+' · ':'')+(l.lender||l.name||'Loan');
  if(typeOf(l)==='month'&&l.day)for(let i=0;i<12;i++){
   const last=new Date(now.getFullYear(),now.getMonth()+i+1,0).getDate();
   emi(l,new Date(now.getFullYear(),now.getMonth()+i,Math.min(l.day,last)),who);
  }
  if(typeOf(l)==='week')for(let i=0;i<12;i++){const d=new Date(now);d.setDate(d.getDate()+((l.wday||0)-d.getDay()+7)%7+i*7);emi(l,d,who)}
  const from=l.taken||l.start;
  const s=l.per==='year'?12:1;
  if(comp(l)&&l.rate&&from)for(let i=1,n=Math.floor(elapsed(from)/s);i<=(s===12?2:12);i++)add(at(due(from,(n+i)*s),9),'Interest added today',who+': open PayWise to see the new balance');
 }
 const old=await N.getPending();
 if(old.notifications.length)await N.cancel({notifications:old.notifications.map(x=>({id:x.id}))});
 // iOS keeps at most 64 waiting notifications
 const next=out.sort((a,b)=>a.when-b.when).slice(0,60);
 if(next.length)await N.schedule({notifications:next.map((x,i)=>({id:i+1,title:x.title,body:x.body,schedule:{at:x.when}}))});
}

// Android's back button steps out of the screen that is open before leaving the app
document.addEventListener('DOMContentLoaded',()=>{
 const A=P().App;if(!A||window.Capacitor.getPlatform?.()!=='android')return;
 A.addListener('backButton',()=>{
  const d=document.querySelector('dialog[open]');if(d)return d.close();
  if(!$('lock').hidden)return !$('lback').hidden?$('lback').click():A.exitApp();
  for(const [v,b] of [['person','back'],['alert','aback'],['sub','sback']])if(!$(v).hidden)return $(b).click();
  if($('dash').hidden)return $('tdash').click();
  A.exitApp();
 });
});

// Face ID on the lock screen; the PIN keeps working
document.addEventListener('DOMContentLoaded',async()=>{
 const B=P().NativeBiometric;
 try{if(!B||!(await B.isAvailable()).isAvailable)return}catch{return}
 const b=document.createElement('button');b.type='button';b.className='link';b.textContent=window.Capacitor.getPlatform?.()==='android'?'Unlock with fingerprint':'Unlock with Face ID';b.hidden=true;
 document.querySelector('#lock form').append(b);
 let asked=false,asking=false;
 async function verify(){
  if(asking)return;asking=true;asked=true;
  try{await B.verifyIdentity({reason:'Unlock PayWise'});if(mode==='enter'){wrong=0;keepTries();unlocked=true;mode='';showLock('open')}}catch{}
  asking=false;
 }
 const auto=()=>{if($('intro')&&!$('intro').hidden)return void setTimeout(auto,300);if(!asked&&!document.hidden&&!$('lock').hidden&&mode==='enter')verify()};
 b.onclick=verify;
 const original=showLock;
 showLock=m=>{original(m);b.hidden=m!=='enter';if(m==='open')asked=false;else setTimeout(auto,300)};
 document.addEventListener('visibilitychange',()=>setTimeout(auto,300));
 b.hidden=mode!=='enter';auto();
});
})();
