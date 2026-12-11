const W={f:.3,d:.3,k:.4};
/* Hədəfin yerinə yetirilmə dərəcəsi: ≥95% aşır, ≥80% uyğun, ≥70% qismən, qalanı uyğun deyil */
const STATES={up:["Gözləntini aşır",100],ok:["Gözləntiyə uyğun",85],part:["Qismən uyğun",55],no:["Uyğun deyil",20]};
const REP={up:1.0,ok:.88,part:.75,no:.55};
const bandOf=a=>a>=.95?"up":a>=.8?"ok":a>=.7?"part":"no";
const CELLS=[["Yüksək potensial","Gələcək lider","Ulduz"],["Perspektivli","Əsas oyunçu","Güclü icraçı"],["Risk altında","Sabit icraçı","Ekspert"]];
const MIN_C=10;
const S={view:"login",user:null,emps:[],approved:null,fkReady:false,cur:null,ev:{},modal:null,note:"",add:null,delAsk:null,hrDept:"",hr:null,busy:false,lerr:"",q:"",qd:"",toast:""};
const M=id=>S.emps.find(m=>m.id===(id||S.cur));
const E=()=>S.ev[S.cur];
const DU=()=>E().duties,KP=()=>E().kpis;
const dIdx=()=>DU().map((_,i)=>i).filter(i=>!E().rm.d[i]);
const kIdx=()=>KP().map((_,i)=>i).filter(i=>!E().rm.k[i]);
["duty","kpi","sent","sameOk","step"].forEach(k=>Object.defineProperty(S,k,{get(){return E()[k]},set(v){E()[k]=v}}));
function withM(id,fn){const o=S.cur;S.cur=id;try{return fn()}finally{S.cur=o}}
const $=s=>document.querySelector(s);

/* ===== Server ilə əlaqə (Apps Script) ===== */
async function api(action,data){
  const body=JSON.stringify(Object.assign({action,token:sessionStorage.getItem("tk")||""},data||{}));
  try{
    const r=await fetch((window.CFG||{}).API,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body});
    const j=await r.json();
    if(j&&j.auth&&action!=="login"){hardLogout("Sessiya bitib, yenidən daxil olun.")}
    return j}
  catch(e){return{ok:false,error:"Serverə qoşulmaq alınmadı. İnternet bağlantısını yoxlayın."}}
}
let toastT;
function toast(t){const el=$("#toast");el.textContent=t;el.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>el.hidden=true,4500)}
function hardLogout(msg){sessionStorage.removeItem("tk");Object.keys(timers).forEach(k=>clearTimeout(timers[k]));S.user=null;S.view="login";S.modal=null;S.emps=[];S.ev={};S.hr=null;S.busy=false;S.lerr=msg||"";S.q="";S.qd="";render()}
const mapKpi=x=>{let dir=x.dir==="az yaxşı"?"lo":"hi";const tg=(x.target===null||x.target===""||x.target===undefined)?null:Number(x.target);
  if(tg===0&&x.dir==="dəqiq")dir="lo";const unit=x.unit||"";
  return{t:x.t,d:x.d||"",unit,target:(tg===null||isNaN(tg))?null:tg,dir,cap:unit==="%"?100:1e7,w:(x.w===null||x.w===""||x.w===undefined)?null:Number(x.w),meyar:x.meyar||""}};
const isLoaded=id=>!!(S.ev[id]&&S.ev[id].loaded);
function makeEv(r){const mn=r.mine||{};
  return{loaded:true,baseD:r.funcs.length,baseK:r.kpis.length,
    duties:r.funcs.map(f=>[f.t,""]).concat((mn.addD||[]).map(x=>[x.t,x.d||"",1])),
    kpis:r.kpis.map(mapKpi).concat((mn.addK||[]).map(x=>Object.assign({add:1},x))),
    duty:mn.duty||{},kpi:mn.kpi||{},rm:mn.rm||{d:{},k:{}},sameOk:!!mn.sameOk,sent:false,step:0,celeb:r.done?{d:1,k:1}:{},others:r.others||[],locked:!!r.locked}}
async function load(id){
  if(isLoaded(id))return S.ev[id];
  const r=await api("emp",{emp:id});
  if(!r.ok){toast(r.error||"Yüklənmədi");return null}
  const ev=makeEv(r);
  S.ev[id]=ev;const m=M(id);if(m&&r.fk!=null&&m.fk==null)m.fk=r.fk;
  return ev}
const timers={};
function setSave(s,msg){const el=$("#saveSt");if(!el)return;el.hidden=!s;el.textContent=s==="ok"?"Yadda saxlanıb ✓":s==="busy"?"Saxlanılır…":(msg||"Saxlanmadı");el.style.background=s==="err"?"#f8d9d5":"";el.style.color=s==="err"?"#bb3a2c":""}
const locked=()=>S.confirmed&&S.cur&&M()&&isMust(M());
function touch(){if(!S.cur||locked())return;const id=S.cur;clearTimeout(timers[id]);setSave("busy");timers[id]=setTimeout(()=>doSave(id),700)}
function payload(id){return withM(id,()=>{const e=S.ev[id],done=evalDone();
  return{duty:e.duty,kpi:e.kpi,rm:e.rm,sameOk:e.sameOk,addD:e.duties.slice(e.baseD).map(x=>({t:x[0],d:x[1]})),addK:e.kpis.slice(e.baseK),
    d:done?dutyScore():null,k:done?kpiScore():null,mqs:done?mqs().total:null,done}})}
async function doSave(id){
  delete timers[id];const e=S.ev[id];if(!e||!e.loaded)return;
  const p=payload(id),r=await api("save",{emp:id,data:p,done:p.done});
  if(!r.ok){setSave("err",r.error);toast(r.error||"Saxlanmadı");return}
  const m=M(id);if(m){m.done=p.done;m.d=p.d;m.k=p.k;m.started=true}
  if(!timers[id])setSave("ok")}
async function flush(){const ids=Object.keys(timers);ids.forEach(id=>clearTimeout(timers[id]));await Promise.all(ids.map(doSave))}
function applyMe(r){S.emps=(r.emps||[]).map(e=>({id:e.id,n:e.name,p:e.pos,dept:e.dept,unit:e.unit,grp:e.grp,fk:e.fk,d:e.d,k:e.k,t:e.t,done:e.done,empty:e.empty,started:e.started}));
  S.approved=r.approved;S.confirmed=!!r.approved;S.fkReady=r.fkReady;S.ver=r.ver||"köhnə";
  (r.emps||[]).forEach(e=>{if(e.L&&!isLoaded(e.id))S.ev[e.id]=makeEv({funcs:e.L.f,kpis:e.L.k,mine:e.m,done:e.done,others:[],locked:false})})}
async function loadHr(){const r=await api("hr_data");if(!r.ok){toast(r.error);return false}S.hr=r;return true}
async function enter(user,init){
  S.user=user;S.q="";S.qd="";S.showOpt=false;S.mergeOpt=!!user.all;S.open={};
  if(user.role==="hr"){S.view="hr";if(init&&init.ok)S.hr=init;else await loadHr()}
  else{const r=init&&init.ok?init:await api("me");if(!r.ok){hardLogout(r.error);return}applyMe(r);S.view="team"}
  S.busy=false;render();window.scrollTo({top:0});prefetch()}
/* növbəti işçinin məlumatını arxa planda əvvəlcədən yükləyir ki, açılış gözləməsin */
function prefetch(afterId){const l=mine().filter(m=>!ofMember(m));const n=afterId?nextOf(afterId):l[0];if(n&&!isLoaded(n.id))load(n.id)}
async function boot(){
  render();const t=sessionStorage.getItem("tk");if(!t)return;
  S.busy=true;render();const r=await api("me");
  if(!r.ok){S.busy=false;sessionStorage.removeItem("tk");render();return}
  S.user=r.user;S.showOpt=false;S.mergeOpt=!!r.user.all;S.open={};
  if(r.user.role==="hr"){S.view="hr";await loadHr()}else{applyMe(r);S.view="team"}
  S.busy=false;render();prefetch()}

const esc=t=>String(t).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const STEPS=["Funksiyalar","KPI","Yekun nəticə"];
const num=(v,k)=>{const f=parseFloat(String(v).replace(",","."));return isNaN(f)||f<0||f>k.cap?null:f};
const att=(f,k)=>k.dir==="hi"?f/k.target:(f===0?9:k.target/f);
const derive=(f,k)=>bandOf(att(f,k));
const fmt=x=>String(Math.round(x*10)/10);
function repVal(s,k){const r=REP[s];return fmt(k.dir==="hi"?Math.min(k.cap,k.target*r):k.target/r)}
function kAtt(i){const k=KP()[i],a=S.kpi[i];const f=a?num(a.f,k):null;return f===null?0:att(f,k)}

function dutyDone(i){const a=S.duty[i];if(!a||!a.s)return false;return (a.s==="up"||a.s==="no"||a.s==="na")?a.c.trim().length>=MIN_C:true}
function kpiState(i){const a=S.kpi[i];return a&&a.s?a.s:null}
function kpiDone(i){const k=KP()[i],a=S.kpi[i];if(!a||!a.s)return false;if(a.s==="na")return a.c.trim().length>=MIN_C;
  if(k.target!=null&&num(a.f,k)===null)return false;return a.s!=="no"||a.c.trim().length>=MIN_C}
const avg=v=>v.length?Math.round(v.reduce((a,b)=>a+b,0)/v.length):null;
const dutyScore=()=>avg(Object.keys(S.duty).filter(i=>!E().rm.d[i]).filter(i=>S.duty[i].s&&S.duty[i].s!=="na").map(i=>STATES[S.duty[i].s][1]));
const kpiScore=()=>{const it=kIdx().filter(i=>{const s=kpiState(i);return s&&s!=="na"});if(!it.length)return null;
  const ws=it.map(i=>+KP()[i].w>0?+KP()[i].w:0),hasW=ws.some(x=>x>0),sw=hasW?ws.reduce((a,b)=>a+b,0):it.length;
  return Math.round(it.reduce((s,i,n)=>s+(hasW?ws[n]:1)*STATES[kpiState(i)][1],0)/sw)};
function allSame(){const ks=dIdx();return ks.length>0&&ks.every(i=>S.duty[i]&&S.duty[i].s==="ok")}
const step1Done=()=>dIdx().every(i=>dutyDone(i))&&(!allSame()||S.sameOk);
const step2Done=()=>kIdx().every(i=>kpiDone(i));
const evalDone=()=>dIdx().length+kIdx().length>0&&step1Done()&&step2Done();
const level=x=>x>=90?"Üstün":x>=75?"Yüksək":x>=60?"Gözləntiyə uyğun":"İnkişaf tələb olunur";
const comb=(a)=>{const p=a.filter(x=>x[1]!=null);if(!p.length)return null;const sw=p.reduce((s,x)=>s+x[0],0);return Math.round(p.reduce((s,x)=>s+x[0]*x[1],0)/sw)};
const mk=(fk,d,k)=>({fk,d,k,c:comb([[W.d,d],[W.k,k]]),t:comb([[W.f,fk],[W.d,d],[W.k,k]])});
function ofMember(m){
  if(isLoaded(m.id)){const r=withM(m.id,()=>{if(!evalDone())return null;return mk(m.fk,dutyScore(),kpiScore())});if(r||!m.done)return r}
  if(m.done)return mk(m.fk,m.d,m.k);
  return null}
function itemsOf(m){
  return withM(m.id,()=>dIdx().map(i=>({n:DU()[i][0],ty:"Funksiya",s:S.duty[i]?S.duty[i].s:"na",a:0})).concat(kIdx().map(i=>({n:KP()[i].t,ty:"KPI",s:S.kpi[i]?S.kpi[i].s:"na",a:kAtt(i)}))).filter(x=>x.s&&x.s!=="na"));
}
const cellOf=p=>[p.fk>=85?0:p.fk>=70?1:2,p.c>=85?2:p.c>=70?1:0];
const mine=()=>S.emps.filter(m=>m.grp==="main"&&!m.empty);
const isMust=m=>m.grp==="main";
const short=n=>{const t=n.split(" ");return t[0]+" "+(t[1]?t[1][0]+".":"")};
const pending=()=>mine().filter(m=>!ofMember(m));
function nextOf(id){const l=mine();const i=l.findIndex(m=>m.id===id);const rest=l.slice(i+1).concat(l.slice(0,Math.max(i,0)));return rest.find(m=>!ofMember(m)&&m.id!==id)}

/* Rəhbərin qiymətləndirmə keyfiyyəti, 100 ballıq */
function mqs(){
  const items=[...Object.keys(S.duty).map(i=>S.duty[i]),...Object.keys(S.kpi).map(i=>S.kpi[i])];
  const ext=items.filter(a=>a.s==="up"||a.s==="no"||a.s==="na").filter(a=>!(a.s==="up"&&a.f!==undefined));
  const cm=ext.length?Math.round(ext.reduce((s,a)=>s+Math.min(1,a.c.trim().length/40),0)/ext.length*100):100;
  const sts=new Set(items.map(a=>a.s).filter(s=>s&&s!=="na"));
  const diff=sts.size>=3?100:sts.size===2?75:40;
  const filled=Math.round((dIdx().filter(i=>dutyDone(i)).length+kIdx().filter(i=>kpiDone(i)).length)/(dIdx().length+kIdx().length)*100);
  const rows=[["Vaxtında tamamlama",20,100,"nümunə: dövr sonuna 2 gün qalmış"],["Dolğunluq",20,filled,"boş sahə yoxdur"],["Şərhlərin keyfiyyəti",25,cm,"ekstremal qiymətlərə şərhin uzunluğu və olması"],["Fərqləndirmə",25,diff,sts.size+" fərqli qiymət növü işlədilib"],["Prosedura uyğunluq",10,100,"bütün tələb olunan sahələr doldurulub"]];
  return{rows,total:Math.round(rows.reduce((s,r)=>s+r[1]*r[2]/100,0))}}

function chrome(){
  const hr=S.view==="hr",team=S.view==="team"||hr,m=M();
  const lg=S.view==="login";document.body.classList.toggle("islogin",lg);document.querySelector(".top").style.display=lg?"none":"";
  if(lg){$("#steps").style.display=$("#progWrap").style.display=$("#side").style.display="none";document.querySelector("main.wrap").style.gridTemplateColumns="minmax(0,1fr)";return}
  $("#tabs").innerHTML=team?`<span class="uin">${esc(S.user.name)} · ${hr?"HR":"Rəhbər"}</span><button class="lo" data-logout>Çıxış ↩</button>`:`<button data-view="team">← Komanda icmalı</button><button class="lo" data-logout>Çıxış ↩</button>`;
  $("#whoH").textContent=hr?"HR paneli":team?"Komanda icmalı":m.n;
  $("#whoS").textContent=hr?"Şirkət üzrə qiymətləndirmənin izlənməsi":team?"Komanda üzvlərinin qiymətləndirilməsi":m.p+" · "+m.dept;
  $("#steps").style.display=$("#progWrap").style.display=$("#side").style.display=team?"none":"";
  document.querySelector("main.wrap").style.gridTemplateColumns=team?"minmax(0,1fr)":"";
  if(team)return;
  const dn=[step1Done(),step2Done(),evalDone()];
  $("#steps").innerHTML=STEPS.map((n,i)=>`<button data-go="${i}" ${i===S.step?'aria-current="step"':''} class="${dn[i]?'done':''}"><span>Addım ${i+1}</span><b>${n}</b></button>`).join("");
  const items=Math.max(1,dIdx().length+kIdx().length);
  const got=dIdx().filter(i=>dutyDone(i)).length+kIdx().filter(i=>kpiDone(i)).length;
  $("#bar").style.width=(got/items*100)+"%";
  $("#progTxt").textContent=`${got}/${items} tamamlanıb`;
  const left=items-got;$("#etaTxt").textContent=left?`təxminən ${Math.max(1,Math.ceil(left*0.25))} dəq qalıb`:"hamısı hazırdır";
  const d=dutyScore(),k=kpiScore();
  $("#liveF").textContent=m.fk==null?"–":m.fk;$("#liveD").textContent=d===null?"–":d;$("#liveK").textContent=k===null?"–":k;$("#liveTot").textContent=(d!==null||k!==null)&&evalDone()?mk(m.fk,d,k).t+" / 100":"–";
}
function cbox(kind,i,a,need){
  if(!a||!need)return"";const ok=a.c.trim().length>=MIN_C;
  return `<div class="cm"><textarea data-kind="${kind}" data-i="${i}" data-c="1" placeholder="Qısa şərh (konkret nümunə və ya fakt)" aria-label="Şərh">${esc(a.c)}</textarea>${ok?"":`<div class="need">Ən azı ${MIN_C} simvol yazın.</div>`}</div>`}
function seg(kind,i,a){
  return `<div class="seg" role="group" aria-label="Qiymət">${Object.entries(STATES).map(([k,v])=>`<button data-kind="${kind}" data-i="${i}" data-s="${k}" aria-pressed="${!!a&&a.s===k}">${v[0]}</button>`).join("")}<button class="nab" data-kind="${kind}" data-i="${i}" data-s="na" aria-pressed="${!!a&&a.s==="na"}">Tətbiq olunmur</button></div>`}
const naBtn=(kind,i,a)=>`<button class="na" data-kind="${kind}" data-i="${i}" data-s="na" aria-pressed="${!!a&&a.s==="na"}">Tətbiq olunmur</button>`;
function dutyRow(i,n){
  const a=S.duty[i],[t,d]=DU()[i];const cls=a&&a.s&&a.s!=="na"?a.s:a&&a.s==="na"?"nax":"";
  return `<article class="r ${cls}"><div class="rt"><b>${n+1}</b>${d?`<details><summary>${esc(t)}</summary><p>${esc(d)}</p></details>`:`<span class="ts">${esc(t)}</span>`}${delBtn("duty",i)}</div>${seg("duty",i,a)}${cbox("duty",i,a,a&&(a.s==="up"||a.s==="no"||a.s==="na"))}</article>`}
function kpiRow(i,n){
  const k=KP()[i],a=S.kpi[i];const cls=a&&a.s&&a.s!=="na"?a.s:a&&a.s==="na"?"nax":"";const locked=a&&a.auto;
  const goal=k.target==null?"":k.dir==="hi"?`Hədəf: ≥ ${k.target} ${k.unit}`:`Hədəf: ≤ ${k.target} ${k.unit} (az olması yaxşıdır)`;
  const extra=k.target==null?`<div class="nr"><span class="pill">Rəqəmli hədəf müəyyən edilməyib, qiyməti seçin</span>${k.w?`<span class="pill">Çəki: ${k.w}%</span>`:""}</div>`:`<div class="nr"><label>Faktiki, ${esc(k.unit)}<input type="text" inputmode="decimal" data-f="1" data-i="${i}" value="${esc(a&&a.f!==undefined?a.f:"")}" ${locked?"disabled":""} placeholder="${locked?"":"yazın"}"></label><span class="pill">${goal}</span>${k.w?`<span class="pill">Çəki: ${k.w}%</span>`:""}${locked?`<span class="pill lk">Qiymətə görə avtomatik</span><button class="na" data-unlock="${i}">Rəqəmi dəyiş</button>`:`<span class="fine">Rəqəm yazın, qiymət özü təyin olunur. Və ya qiymət seçin, rəqəm özü yazılsın.</span>`}</div>`;
  return `<article class="r ${cls}"><div class="rt"><b>${n+1}</b><details><summary>${esc(k.t)}</summary><p>${esc(k.d||"")}${k.meyar?`<br><b>Meyar:</b> ${esc(k.meyar)}`:""}</p></details>${delBtn("kpi",i)}</div>${seg("kpi",i,a)}${a&&a.s==="na"?"":extra}${cbox("kpi",i,a,a&&(a.s==="na"||a.s==="no"))}</article>`}

function boxGrid(hl,pts){
  const cells={};pts.forEach(m=>{if(m.fk==null||m.c==null)return;const [r,c]=cellOf(m);(cells[r+"-"+c]=cells[r+"-"+c]||[]).push(m)});
  return `<div class="nine"><div class="yax">Potensial (fərdi keyfiyyətlər) ↑</div><div class="grid9">${CELLS.map((row,r)=>row.map((lab,c)=>{
    const here=(cells[r+"-"+c]||[]).map(m=>`<span class="chip ${m.id===hl?"me":""}" title="${esc(m.n)}">${esc(short(m.n))}</span>`).join("");
    return `<div class="cell t${(2-r)+c} ${here?"on":""}"><i>${lab}</i>${here}</div>`}).join("")).join("")}</div><div class="xax">Nəticə (vəzifə və KPI) →</div></div>
  <div class="lg">${[[4,"Ulduz","potensial və nəticə yüksəkdir. Əsas kadr ehtiyatı: karyera inkişafı və saxlama tədbirləri üçün prioritetdir."],[3,"Gələcək lider","potensial yüksək, nəticə orta səviyyədədir. Rəhbərlik rolu üçün hazırlanır: mentorinq və genişləndirilmiş məsuliyyət tövsiyə olunur."],[3,"Güclü icraçı","nəticə yüksək, potensial orta səviyyədədir. Cari rolda etibarlı və səmərəlidir: peşəkar inkişaf və təltif məqsədəuyğundur."],[2,"Yüksək potensial","potensial yüksək, nəticə hələ aşağıdır. Səbəb adətən təcrübə və ya uyğunlaşma ilə bağlıdır: hədəflər aydınlaşdırılmalı, dəstək verilməlidir."],[2,"Əsas oyunçu","potensial və nəticə orta səviyyədədir. Komandanın əsas hissəsini təşkil edir: sabit icra və tədricən inkişaf gözlənilir."],[2,"Ekspert","nəticə yüksək, potensial məhduddur. Dar sahədə dərin təcrübəyə malikdir: bilik paylaşımı və mütəxəssis rolu tövsiyə olunur."],[1,"Perspektivli","potensial orta, nəticə aşağıdır. İnkişaf planı və müntəzəm rəy tələb olunur."],[1,"Sabit icraçı","potensial aşağı, nəticə orta səviyyədədir. Mövcud rolda tələbləri ödəyir: iş yükü və rol uyğunluğu izlənilməlidir."],[0,"Risk altında","potensial və nəticə aşağıdır. Fərdi performans planı, yaxın nəzarət və rolun yenidən qiymətləndirilməsi tələb olunur."]].map(x=>`<div><i class="sw t${x[0]}"></i><span><b>${x[1]}</b>: ${x[2]}</span></div>`).join("")}</div>`}

/* Yekun nəticə kartı: həm nəticə addımında, həm də komanda siyahısındakı pəncərədə */
function card(m){
  const p=ofMember(m);if(!p)return"";
  const bar=(n,v,w)=>`<div class="rb"><span>${n}<small>${w}</small></span><div class="bar"><i style="width:${v}%"></i></div><b>${v}</b></div>`;
  const items=itemsOf(m).map(x=>({...x,sc:STATES[x.s][1]}));
  const mx=Math.max(...items.map(x=>x.sc)),mn=Math.min(...items.map(x=>x.sc));
  const strong=[...items].sort((a,b)=>b.sc-a.sc||b.a-a.a).filter(x=>mx===mn||x.sc>mn).slice(0,3);
  const weak=[...items].sort((a,b)=>a.sc-b.sc||a.a-b.a).filter(x=>mx===mn||x.sc<mx).slice(0,3);
  const li=x=>`<li><span class="ty">${x.ty}</span> ${esc(x.n)} <em>${STATES[x.s][0]}</em></li>`;
  return `<div class="reveal"><p class="fine">Yekun nəticə</p><h2>${esc(m.n)}</h2><p class="fine" style="margin-top:-8px">${esc(m.p)}</p>
   <div class="score"><div class="big2" id="sc" data-v="${p.t}">${p.t}</div><div><div class="lvl">${level(p.t)}</div><div class="fine">100 ballıq şkala</div></div></div>
   <div class="bars">${p.fk==null?"":bar("Fərdi keyfiyyətlər",p.fk,"yekunun 30%")}${p.d==null?"":bar("Vəzifə öhdəlikləri",p.d,"yekunun 30%")}${p.k==null?"":bar("KPI",p.k,"yekunun 40%")}</div>
   <p class="fine">Yekun = 30% fərdi keyfiyyət + 30% vəzifə funksiyaları + 40% KPI.${p.fk==null?" Fərdi keyfiyyət balı hələ daxil edilməyib, yekun yalnız funksiya və KPI üzrə hesablanıb.":""}${p.d==null||p.k==null?" Çəkilər mövcud hissələr arasında bölüşdürülüb.":""}</p>
   <div class="two"><div><h3>Ən güclü tərəflər</h3><ul>${strong.length?strong.map(li).join(""):"<li>Fərq yoxdur</li>"}</ul></div>
   <div><h3>Ən zəif tərəflər</h3><ul>${weak.length?weak.map(li).join(""):"<li>Fərq yoxdur</li>"}</ul></div></div>
   ${p.fk==null?"":`<h3>Komanda 9-qutusunda yeri</h3>${boxGrid(m.id,pts())}`}</div>`}

const pts=()=>S.emps.map(m=>{const p=ofMember(m);return p&&p.fk!=null&&p.c!=null?{id:m.id,n:m.n,fk:p.fk,c:p.c}:null}).filter(Boolean);
const noFk=()=>S.emps.filter(m=>{const p=ofMember(m);return p&&p.fk==null});
function othersBox(e){
  const o=(e&&e.others)||[];
  if(!o.length)return `<div class="warnbox">Başqa qiymətləndirən hələ nəticə təqdim etməyib.</div>`;
  return `<div class="sbox"><h2>Digər qiymətləndirənlərin nəticəsi</h2>${o.map(x=>`<div class="row"><span>${esc(x.name)}${x.must?" · məcburi":" · könüllü"}</span><b>Funksiya ${x.d==null?"–":x.d} · KPI ${x.k==null?"–":x.k} · Yekun ${x.t==null?"–":x.t}</b></div>`).join("")}<p class="fine">Bu nəticələr məlumat üçündür. Könüllü qiymətləndirmə yekun təsdiqə təsir etmir.</p></div>`}
const THEAD=`<thead><tr><th>İşçi</th><th title="30%">Fərdi keyfiyyət</th><th title="30%">Vəzifə</th><th title="40%">KPI</th><th>Yekun</th><th>Səviyyə</th><th>Status</th></tr></thead>`;
function empRow(m){
  const p=ofMember(m),must=isMust(m),lk=S.confirmed&&must;
  const hasData=!lk&&(m.started||m.done||(isLoaded(m.id)&&(Object.keys(S.ev[m.id].duty).length||Object.keys(S.ev[m.id].kpi).length)));
  const rs=hasData?`<button class="na" data-reset="${m.id}">${S.rsAsk===m.id?"Əminsiniz? Sıfırla":"Sıfırla"}</button>`:"";
  const act=!p?`<button class="btn sm" data-open="${m.id}">${m.started?"Davam et":"Qiymətləndir"}</button>${rs}`:`<span class="st ${lk?"sn":""}">${lk?"Təsdiq edilib":"Tamamlanıb"}</span><button class="btn sm ghost" data-view-res="${m.id}">Bax</button>${!lk?`<button class="na" data-open="${m.id}">Redaktə</button>`:""}${rs}`;
  return `<tr class="${p?"":"pend"}"><td><b>${esc(m.n)}</b>${must?"":' <span class="vtag">könüllü</span>'}${m.empty&&!p?' <span class="vtag" style="background:#e6e1f3;color:#4b3a85">funksiya/KPI məlumatı yoxdur</span>':""}<small>${esc(m.p||"")}</small></td>${p?`<td>${p.fk==null?"–":p.fk}</td><td>${p.d==null?"–":p.d}</td><td>${p.k==null?"–":p.k}</td><td class="tot"><b>${p.t}</b></td><td><span class="lv">${level(p.t)}</span></td>`:`<td>${m.fk==null?"–":m.fk}</td><td>–</td><td>–</td><td class="tot">–</td><td><span class="lv gr">Gözləyir</span></td>`}<td class="act">${act}</td></tr>`}
/* şöbə başlıqları: vurulanda həmin şöbənin işçiləri açılır */
function grpBlock(list,pre,forceOpen){
  const by={};list.forEach(m=>{const k=m.unit||m.dept||"–";(by[k]=by[k]||[]).push(m)});
  const keys=Object.keys(by).sort((a,b)=>a.localeCompare(b,"az"));
  return keys.map(u=>{
    const g=by[u].slice().sort((a,b)=>{const x=ofMember(a),y=ofMember(b);return (y?y.t:-1)-(x?x.t:-1)||a.n.localeCompare(b.n,"az")});
    const key=pre+u,open=S.open[key]!==undefined?S.open[key]:(forceOpen||keys.length===1);
    const dn=g.filter(m=>ofMember(m)).length;
    const head=`<button class="grp" data-grp="${esc(key)}" data-open0="${open}"><span class="gi">${open?"▾":"▸"}</span><b>${esc(u)}</b><span class="gc">${dn}/${g.length} qiymətləndirilib</span></button>`;
    return `<div class="grpw">${head}${open?`<div class="tw"><table class="tt">${THEAD}<tbody>${g.map(empRow).join("")}</tbody></table></div>`:""}</div>`}).join("")}
function teamView(){
  const main=mine(),emp=S.emps.filter(m=>m.grp==="main"&&m.empty);
  const rows=main.map(m=>({m,p:ofMember(m)}));
  const done=rows.filter(r=>r.p),av=done.length?Math.round(done.reduce((s,r)=>s+r.p.t,0)/done.length):null,cf=S.confirmed;
  const wait=main.filter(m=>!ofMember(m)),allDone=wait.length===0&&main.length>0;
  const cfBox=cf?`<div class="sbox okb"><h2>✓ Yekun təsdiq edilib</h2><p class="fine">Komandanın nəticələri təsdiq edilib və HR panelində yekun kimi görünür. Dəyişiklik üçün HR ilə əlaqə saxlayın.</p></div>`:`<div class="sbox"><h2>Yekun təsdiq</h2><p class="fine">${allDone?"Bütün məcburi işçilər qiymətləndirilib. Təsdiq etdikdən sonra nəticələr HR panelində yekun kimi görünəcək və dəyişdirilə bilməyəcək.":wait.length?"Təsdiq üçün əvvəlcə qalan "+wait.length+" işçini qiymətləndirin.":"Qiymətləndirməli işçiniz yoxdur."}</p><div class="foot"><span class="pill">${done.length} işçinin nəticəsi saxlanılıb</span><button class="btn" id="confirm" ${allDone?"":"disabled"}>Təsdiq et və göndər</button></div></div>`;
  const opt=S.emps.filter(m=>m.grp==="opt");
  const mainAll=S.emps.filter(m=>m.grp==="main");
  const mainList=S.mergeOpt?mainAll.concat(opt):mainAll;
  let optBox="";
  if(!S.mergeOpt&&opt.length){
    if(!S.showOpt)optBox=`<div class="sbox"><h2>Şöbənizin digər əməkdaşları (${opt.length})</h2><p class="fine">Bu işçilərin məcburi qiymətləndiricisi başqasıdır. İstəsəniz onların nəticəsinə baxa və könüllü qiymət verə bilərsiniz.</p><div class="foot"><span></span><button class="btn ghost" data-showopt="1">Göstər</button></div></div>`;
    else{const q=S.q.trim().toLowerCase(),fo=opt.filter(m=>!q||m.n.toLowerCase().includes(q));
      optBox=`<div class="hrh"><h2>Şöbənizin digər əməkdaşları (${opt.length})</h2><button class="btn sm ghost" data-showopt="0">Gizlət</button></div><div class="intro"><p>Bu işçilərin məcburi qiymətləndiricisi başqasıdır. Şöbə başlığını vuranda işçilər açılır. "Bax" ilə məcburi qiymətləndirənin nəticəsini görə, istəsəniz könüllü qiymət verə bilərsiniz. Bu məcburi deyil və yekun təsdiqə təsir etmir.</p></div>
      <div class="hrh"><input id="qs" class="srch" type="search" placeholder="Ad üzrə axtar" value="${esc(S.q)}"></div>${fo.length?grpBlock(fo,"o:",!!q):'<p class="fine">Nəticə tapılmadı.</p>'}`}}
  return `<div class="tiles"><div class="sbox"><span class="fine">Qiymətləndirilib</span><div class="big">${done.length}/${main.length}</div></div><div class="sbox"><span class="fine">Komanda ortalaması</span><div class="big">${av===null?"–":av}</div></div><div class="sbox"><span class="fine">Qalır</span><div class="big">${wait.length}</div></div></div>
  ${mainList.length?`<div class="hrh"><h2>Qiymətləndirəcəyim əməkdaşlar</h2></div>${S.mergeOpt?'<p class="fine">"Könüllü" işarəli işçilər üçün qiymət vermək məcburi deyil və yekun təsdiqə təsir etmir.</p>':""}${grpBlock(mainList,"m:",false)}`:'<div class="intro"><p>Sizin məcburi qiymətləndirəcəyiniz işçi yoxdur.</p></div>'}
  <p class="fine">Yekun = 30% fərdi keyfiyyət + 30% vəzifə + 40% KPI.${S.fkReady?"":" Fərdi keyfiyyət balları hələ sistemə daxil edilməyib, yekun hələlik funksiya və KPI üzrə hesablanır."}${emp.length?" "+emp.length+" işçi üçün funksiya və KPI məlumatı hələ sistemə daxil edilməyib (siyahıda bənövşəyi işarə ilə), ona görə təsdiq üçün məcburi sayılmır. İstəsəniz funksiya və KPI-nı özünüz əlavə edib qiymətləndirə bilərsiniz.":""}</p>
  ${main.length?`<div class="reveal"><h2>Komanda 9-qutuda</h2><p class="fine">Potensial oxu fərdi keyfiyyət balından, nəticə oxu vəzifə və KPI-dan hesablanır. Hədlər 70 və 85.</p>${S.fkReady?boxGrid(null,pts()):'<p class="fine">Fərdi keyfiyyət balları daxil ediləndə görünəcək.</p>'}${noFk().length?`<p class="fine">Fərdi keyfiyyət balı olmadığı üçün qutuda göstərilmir: ${noFk().map(m=>esc(short(m.n))).join(", ")}.</p>`:""}${wait.length?`<p class="fine">Hələ qiymətləndirilməyib: ${wait.map(m=>esc(short(m.n))).join(", ")}.</p>`:""}</div>`:""}${cfBox}${optBox}<p class="fine" style="opacity:.6">Server: ${esc(S.ver||"")}</p>`}

function resultView(){
  const m=M(),nx=isMust(m)?nextOf(m.id):null;
  const nb=`<div class="nextbar"><span>${nx?`Növbəti işçi: <b>${esc(nx.n)}</b> <small>${esc(nx.p)}</small>`:"Qiymətləndirilməli başqa işçi qalmayıb."}</span><span class="nbb">${nx?`<button class="btn" data-open="${nx.id}">Keç</button>`:""}<button class="btn ${nx?"ghost":""}" data-view="team">${nx?"Komanda icmalı":"Komanda icmalına keç və təsdiq et"}</button></span></div>`;
  return nb+card(m)+`<div class="foot"><span class="pill">Nəticə yadda saxlanıb. Yekun təsdiq komanda icmalında verilir.</span></div>`}


/* ===== Giriş ekranı ===== */
function eyeSvg(off){return off?`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.9 17.9A10.9 10.9 0 0 1 12 19c-6.4 0-10-7-10-7a18.7 18.7 0 0 1 4.1-5M9.9 5.2A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a18.7 18.7 0 0 1-2.2 3.2M1 1l22 22"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>`:`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>`}
function loginView(){
  return `<div class="lgn"><div class="lgl"><div class="lgm"><svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><rect width="34" height="34" rx="10" fill="rgba(255,255,255,.18)"/><path d="M6 20c3-4 5-4 8 0s5 4 8 0 4-3 6-1" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><path d="M6 14c3-4 5-4 8 0s5 4 8 0 4-3 6-1" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".6"/></svg><b>Seabreeze</b></div>
   <h1>Performansın idarə edilməsi</h1><p>Əməkdaşların vəzifə funksiyaları, KPI-ları və fərdi keyfiyyətləri üzrə qiymətləndirmə bir yerdə.</p>
   <ul><li>Əməkdaşların vəzifə funksiyalarının və KPI-larının qiymətləndirilməsi</li><li>Komanda üzvlərinin şəffaf qiymətləndirilməsi</li><li>Fərdi keyfiyyət və performans nəticələri üzrə analiz aparılması</li></ul></div>
  <div class="lgr"><h2>Daxil ol</h2><p class="fine">Öz login və parolunuzla daxil olun.</p>
   <form id="lf" autocomplete="off" novalidate>
    <label>Login<input id="lu" type="text" autocomplete="username" placeholder="Logininiz" autofocus></label>
    <label>Parol<span class="pw"><input id="lp" type="password" autocomplete="current-password" placeholder="Parolunuz"><button type="button" class="eyeb" data-eye aria-label="Parolu göstər" title="Parolu göstər">${eyeSvg(false)}</button></span></label>
    ${S.lerr?`<div class="lerr" role="alert">${esc(S.lerr)}</div>`:""}
    <button class="btn lgb" type="submit">Daxil ol</button>
   </form>
   <p class="fine" style="margin-top:14px">Login və parolu almamısınızsa HR ilə əlaqə saxlayın.</p>
  </div></div>`}
/* ===== HR paneli ===== */
function hrRows(){return (S.hr&&S.hr.evs||[]).map(e=>({id:e.id,n:e.name,dept:e.dept||"–",team:e.team,done:e.done,vol:e.vol,conf:!!e.approved,avg:e.avg,mqs:e.mqs}))}
const hrStatus=r=>r.team===0?["Məcburi işçi yoxdur","no"]:r.conf?["Təsdiq edilib","ok"]:r.done>=r.team?["Təsdiq gözləyir","wait"]:r.done>0?["Davam edir","go"]:["Başlamayıb","no"];
function hrCompany(rows){const w=rows.filter(r=>r.done>0&&r.avg!==null);const n=w.reduce((a,r)=>a+r.done,0);return n?Math.round(w.reduce((a,r)=>a+r.avg*r.done,0)/n):null}
function hrFlags(r,co){
  const f=[];if(r.avg!==null&&co!==null){const d=r.avg-co;if(d>=8)f.push("Yumşaq qiymətləndirmə ehtimalı");if(d<=-8)f.push("Sərt qiymətləndirmə ehtimalı")}
  if(r.mqs!==null&&r.mqs<65)f.push("Aşağı qiymətləndirmə keyfiyyəti");return f}
const sgn=d=>d>0?"+"+d:d<0?"−"+Math.abs(d):"0";
function hrView(){
  if(!S.hr)return `<div class="intro"><p>Məlumat yüklənmədi.</p><button class="btn" data-refresh>Yenilə</button></div>`;
  const all=hrRows().filter(r=>r.team>0||r.vol>0),co=hrCompany(all);
  const depts=[...new Set(all.map(r=>r.dept))].sort();
  const rows=S.hrDept?all.filter(r=>r.dept===S.hrDept):all;
  const sumT=all.reduce((a,r)=>a+r.team,0),sumD=all.reduce((a,r)=>a+r.done,0),cf=all.filter(r=>r.conf).length;
  const dtr=depts.map(d=>{const g=all.filter(r=>r.dept===d),t=g.reduce((a,r)=>a+r.team,0),dn=g.reduce((a,r)=>a+r.done,0);
    const w=g.filter(r=>r.done>0&&r.avg!==null),n=w.reduce((a,r)=>a+r.done,0),av=n?Math.round(w.reduce((a,r)=>a+r.avg*r.done,0)/n):null;
    const pc=t?Math.round(dn/t*100):0,c=g.filter(r=>r.conf).length;
    return `<tr><td><b>${esc(d)}</b></td><td>${g.length}</td><td>${dn}/${t}</td><td><div class="pbar"><i style="width:${pc}%"></i></div><small>${pc}%</small></td><td>${c}/${g.length}</td><td class="tot"><b>${av===null?"–":av}</b></td></tr>`}).join("");
  const etr=rows.map(r=>{
    const [st,k]=hrStatus(r),pc=r.team?Math.round(r.done/r.team*100):0,fl=hrFlags(r,co),d=r.avg!==null&&co!==null?r.avg-co:null;
    return `<tr><td><b>${esc(r.n)}</b><small>${esc(r.dept)}</small></td><td>${r.done}/${r.team}<div class="pbar"><i style="width:${pc}%"></i></div></td>
    <td><span class="sp sp-${k}">${st}</span></td><td class="tot"><b>${r.avg===null?"–":r.avg}</b></td>
    <td class="${d!==null&&Math.abs(d)>=8?"dv":""}">${d===null?"–":sgn(d)}</td><td class="${r.mqs!==null&&r.mqs<65?"lowq":""}">${r.mqs===null?"–":r.mqs}</td>
    <td>${fl.length?fl.map(x=>`<span class="fl">⚑ ${esc(x)}</span>`).join(""):'<span class="fine">–</span>'}</td><td><button class="btn sm ghost" data-hr="${r.id}">Bax</button></td></tr>`}).join("");
  const q=S.q.trim().toLowerCase(),res=S.hr.res.filter(x=>(!x.empty||x.t!=null)&&(!S.qd||x.dept===S.qd)&&(!q||x.name.toLowerCase().includes(q)));
  const rtr=res.slice(0,250).map(x=>`<tr><td><b>${esc(x.name)}</b><small>${esc(x.pos||"")}</small></td><td>${esc(x.dept)}</td><td>${esc(x.evName||"–")}</td><td>${x.fk==null?"–":x.fk}</td><td>${x.d==null?"–":x.d}</td><td>${x.k==null?"–":x.k}</td><td class="tot"><b>${x.t==null?"–":x.t}</b></td></tr>`).join("");
  const rdepts=[...new Set(S.hr.res.map(x=>x.dept))].sort();
  return `<div class="tiles tiles4"><div class="sbox"><span class="fine">Departament</span><div class="big">${depts.length}</div></div>
  <div class="sbox"><span class="fine">Qiymətləndirilən işçi</span><div class="big">${sumD}/${sumT}</div></div>
  <div class="sbox"><span class="fine">Təsdiq edən rəhbər</span><div class="big">${cf}/${all.filter(r=>r.team>0).length}</div></div>
  <div class="sbox"><span class="fine">Şirkət ortalaması</span><div class="big">${co===null?"–":co}</div></div></div>
  <div class="foot"><span class="fine">${S.hr.fkReady?"":"Fərdi keyfiyyət balları hələ daxil edilməyib, yekunlar funksiya və KPI üzrədir. "}</span><button class="btn sm ghost" data-refresh>Yenilə</button></div>
  <div class="hrh"><h2>Departamentlər üzrə</h2></div>
  <div class="tw"><table class="tt" style="min-width:640px"><thead><tr><th>Departament</th><th>Rəhbər</th><th>Qiymətləndirilib</th><th>Tamamlanma</th><th>Təsdiq</th><th>Orta bal</th></tr></thead><tbody>${dtr}</tbody></table></div>
  <div class="hrh"><h2>Qiymətləndirən rəhbərlər</h2><label class="fsel">Departament <select id="hrdept"><option value="">Hamısı</option>${depts.map(d=>`<option ${S.hrDept===d?"selected":""}>${esc(d)}</option>`).join("")}</select></label></div>
  <div class="tw"><table class="tt" style="min-width:760px"><thead><tr><th>Rəhbər</th><th>Qiymətləndirilib</th><th>Status</th><th title="Rəhbərin işçilərə verdiyi orta yekun bal">Verdiyi orta bal</th><th title="Şirkət ortalamasından fərq">Fərq</th><th title="Rəhbərin qiymətləndirmə keyfiyyəti, 100 ballıq">Keyfiyyət</th><th>Qeyd</th><th></th></tr></thead><tbody>${etr}</tbody></table></div>
  <p class="fine">Orta bal rəhbərin məcburi işçilərinə verdiyi yekun balların ortalamasıdır. Fərq şirkət ortalamasından kənarlaşmadır: ±8 və daha çox olarsa və ya qiymətləndirmə keyfiyyəti 65-dən aşağıdırsa, sətir kalibrləmə üçün işarələnir.</p>
  <div class="hrh"><h2>İşçilər üzrə nəticələr</h2><button class="btn sm ghost" data-csv>CSV yüklə</button></div>
  <div class="hrh"><input id="qs" class="srch" type="search" placeholder="Ad üzrə axtar" value="${esc(S.q)}"><label class="fsel">Departament <select id="qdept"><option value="">Hamısı</option>${rdepts.map(d=>`<option ${S.qd===d?"selected":""}>${esc(d)}</option>`).join("")}</select></label></div>
  <div class="tw"><table class="tt" style="min-width:720px"><thead><tr><th>İşçi</th><th>Departament</th><th>Qiymətləndirən</th><th>Fərdi</th><th>Vəzifə</th><th>KPI</th><th>Yekun</th></tr></thead><tbody>${rtr||'<tr><td colspan="7" class="fine">Nəticə tapılmadı.</td></tr>'}</tbody></table></div>${res.length>250?'<p class="fine">İlk 250 nəticə göstərilir. Hamısı üçün CSV yükləyin.</p>':""}`}
function hrDetail(id){
  const all=hrRows(),co=hrCompany(all),r=all.find(x=>x.id===id);if(!r)return"";
  const [st]=hrStatus(r),fl=hrFlags(r,co),d=r.avg!==null&&co!==null?r.avg-co:null;
  const team=S.hr.res.filter(x=>x.ev===id&&(!x.empty||x.t!=null)).sort((a,b)=>(b.t==null?-1:b.t)-(a.t==null?-1:a.t));
  const pts2=team.filter(x=>x.t!=null).map(x=>({id:x.id,n:x.name,fk:x.fk,c:comb([[W.d,x.d],[W.k,x.k]])}));
  return `<div class="reveal"><p class="fine">${esc(r.dept)}</p><h2>${esc(r.n)}</h2>
  <div class="tiles tiles4 mt"><div class="sbox"><span class="fine">Status</span><b>${st}</b></div><div class="sbox"><span class="fine">Qiymətləndirilib</span><b>${r.done}/${r.team}</b></div><div class="sbox"><span class="fine">Verdiyi orta bal</span><b>${r.avg===null?"–":r.avg}</b></div><div class="sbox"><span class="fine">Keyfiyyət</span><b>${r.mqs===null?"–":r.mqs+" / 100"}</b></div></div>
  <p class="fine">${d===null?"Hələ müqayisə üçün kifayət qədər nəticə yoxdur.":`Şirkət ortalaması ${co}, rəhbərin ortalaması ${r.avg} (fərq ${sgn(d)}).`}</p>
  ${fl.length?`<ul class="flul">${fl.map(x=>`<li>⚑ ${esc(x)}</li>`).join("")}</ul>`:'<p class="fine">Kalibrləmə üçün işarə yoxdur.</p>'}
  ${r.conf?`<button class="btn ghost" data-unappr="${esc(id)}">Təsdiqi geri çək</button><p class="fine">Geri çəkdikdən sonra rəhbər nəticələri yenidən redaktə edə bilər.</p>`:""}
  <h3>Komandanın nəticələri</h3><div class="tw"><table class="tt" style="min-width:520px"><thead><tr><th>İşçi</th><th>Fərdi</th><th>Vəzifə</th><th>KPI</th><th>Yekun</th></tr></thead><tbody>${team.map(x=>`<tr><td><b>${esc(x.name)}</b></td>${x.t!=null?`<td>${x.fk==null?"–":x.fk}</td><td>${x.d==null?"–":x.d}</td><td>${x.k==null?"–":x.k}</td><td class="tot"><b>${x.t}</b></td>`:'<td>–</td><td>–</td><td>–</td><td>–</td>'}</tr>`).join("")}</tbody></table></div>
  ${S.hr.fkReady&&pts2.length?`<h3>9-qutuda</h3>${boxGrid(null,pts2)}`:""}</div>`}
function csvDownload(){
  const rows=[["İşçi","Departament","Şöbə","Vəzifə","Qiymətləndirən","Fərdi keyfiyyət","Vəzifə funksiyaları","KPI","Yekun"]].concat(S.hr.res.filter(x=>!x.empty||x.t!=null).map(x=>[x.name,x.dept,x.unit||"",x.pos||"",x.evName||"",x.fk==null?"":x.fk,x.d==null?"":x.d,x.k==null?"":x.k,x.t==null?"":x.t]));
  const q=v=>'"'+String(v).replace(/"/g,'""').replace(/^([=+\-@])/,"'$1")+'"';
  const blob=new Blob(["﻿"+rows.map(r=>r.map(q).join(";")).join("\r\n")],{type:"text/csv;charset=utf-8"});
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="performans_netice.csv";document.body.appendChild(a);a.click();a.remove()}

function render(){
  const p=$("#panel");let h="";
  if(S.busy&&S.view!=="login"){p.innerHTML=`<div class="intro"><p>Yüklənir…</p></div>`;if(S.user&&S.view!=="eval")chrome();return}
  if(S.view==="login"){h=loginView()}
  else if(S.view==="hr"){h=hrView()}
  else if(S.view==="team"){h=teamView()}
  else if(S.step===0){
    const none=Object.keys(S.duty).length===0,vol=!isMust(M());
    h=(S.note?`<div class="warnbox">${esc(S.note)}</div>`:"")+(vol?`<div class="warnbox">Könüllü qiymətləndirmə: bu işçinin məcburi qiymətləndiricisi başqasıdır, sizin qiymətiniz yekun təsdiqə təsir etmir.</div>`+othersBox(E()):"");
    if(!dIdx().length)h+=`<div class="intro"><p><b>Bu işçi üçün vəzifə funksiyası daxil edilməyib.</b> İstəsəniz əlavə edə bilərsiniz, yoxsa növbəti addıma keçin.</p></div>`+addBox("duty")+`<div class="foot"><span></span><button class="btn" data-next="1">Davam: KPI</button></div>`;
    else{h+=`<div class="intro"><p><b>Vəzifə funksiyaları (${dIdx().length}).</b> Bir kliklə hamısını "Gözləntiyə uyğun" edin, yalnız fərqli olanı dəyişin.</p><button class="btn" id="quick">${none?"Hamısı gözləntiyə uyğundur":"Qalanları da “Gözləntiyə uyğun” et"}</button></div><div class="list">`+dIdx().map((i,n)=>dutyRow(i,n)).join("")+"</div>"+addBox("duty");
      if(allSame())h+=`<div class="warnbox"><span>Heç bir funksiyada fərq göstərilməyib. Hamısı gözləntiyə uyğundursa, təsdiq edin.</span><label><input type="checkbox" id="same" ${S.sameOk?"checked":""}> Fərq olmadığını təsdiq edirəm</label></div>`;
      h+=`<div class="foot"><span class="fine">${dIdx().filter(i=>dutyDone(i)).length}/${dIdx().length} hazırdır</span><button class="btn" data-next="1" ${step1Done()?"":"disabled"}>Davam: KPI</button></div>`}
  }else if(S.step===1){
    h=(S.note?`<div class="warnbox">${esc(S.note)}</div>`:"");
    if(!kIdx().length)h+=`<div class="intro"><p><b>Bu işçi üçün KPI daxil edilməyib.</b> İstəsəniz əlavə edə bilərsiniz.</p></div>`+addBox("kpi")+`<div class="foot"><button class="btn ghost" data-next="0">Geri</button><button class="btn" data-next="2" ${evalDone()?"":"disabled"}>Yekun nəticə</button></div>`;
    else h+=`<div class="intro"><p><b>KPI-lar (${kIdx().length}).</b> Rəqəmli hədəfi olan KPI üçün faktiki rəqəmi yazın, qiymət özü təyin olunur. Və ya qiymət seçin, rəqəm özü yazılıb bloklanır. Hədəfi olmayan KPI üçün qiyməti özünüz seçin. Hədəfin yerinə yetirilmə dərəcəsi: 95% və yuxarı "aşır", 80%-dən yuxarı "uyğun", 70%-dən yuxarı "qismən", qalanı "uyğun deyil".</p></div><div class="list">`+kIdx().map((i,n)=>kpiRow(i,n)).join("")+`</div>${addBox("kpi")}<div class="foot"><button class="btn ghost" data-next="0">Geri</button><button class="btn" data-next="2" ${step2Done()?"":"disabled"}>Yekun nəticə</button></div>`;
  }else{
    h=evalDone()?(isMust(M())?"":othersBox(E()))+resultView():`<div class="intro"><p>Nəticə üçün əvvəlki addımlar tamamlanmalıdır.</p></div>`;
    h+=`<div class="foot"><button class="btn ghost" data-next="1">Geri</button></div>`;
  }
  const ae=document.activeElement,keep=ae&&ae.tagName==="TEXTAREA"?{i:ae.dataset.i,k:ae.dataset.kind,s:ae.selectionStart}:null;
  p.innerHTML=h;chrome();modal();if(S.view==="eval")celebrate();
  if(keep){const t=p.querySelector(`textarea[data-kind="${keep.k}"][data-i="${keep.i}"]`);if(t){t.focus();t.setSelectionRange(keep.s,keep.s)}}
  if(S.view==="eval"&&S.step===2)animate();
}
function modal(){
  const o=$("#ov");if(!S.modal){o.hidden=true;document.body.style.overflow="";return}
  if(String(S.modal).startsWith("hr:")){o.hidden=false;document.body.style.overflow="hidden";$("#mb").innerHTML=hrDetail(S.modal.slice(3));$("#mt").textContent="Rəhbər üzrə icmal";return}
  const m=M(S.modal);o.hidden=false;document.body.style.overflow="hidden";
  const e=S.ev[m.id];
  $("#mb").innerHTML=(isMust(m)?"":othersBox(e))+(ofMember(m)?card(m):`<div class="warnbox">Siz bu işçini hələ qiymətləndirməmisiniz.</div>`);$("#mt").textContent=isMust(m)?"Yekun nəticə":"Nəticələr";
}
function animate(){
  const el=$("#sc");if(!el||matchMedia("(prefers-reduced-motion:reduce)").matches||S._anim)return;S._anim=1;
  const v=+el.dataset.v,t0=performance.now();
  (function f(t){const x=Math.min(1,(t-t0)/900);el.textContent=Math.round(v*x*(2-x));if(x<1)requestAnimationFrame(f)})(t0);
}
function go(n){
  S.view="eval";S.note="";
  if(n===2&&!evalDone()){n=step1Done()?1:0;S.note="Yekun nəticəyə keçmək üçün əvvəl bu addımı tamamlayın."}
  S.step=n;S._anim=0;render();window.scrollTo({top:0})}
async function openEmp(id){
  if(!isLoaded(id)){S.busy=true;render()}
  const e=await load(id);S.busy=false;
  if(!e){render();return}
  S.cur=id;S.modal=null;S.note="";setSave(null);
  if(ofMember(M(id)))S.step=2;else S.step=step1Done()?(step2Done()?2:1):0;
  if(!dIdx().length&&!kIdx().length)S.step=0;
  S.view="eval";S._anim=0;render();window.scrollTo({top:0});prefetch(id)}
const CCOL=["#1f5f93","#1d8548","#a96a0a","#bb3a2c","#7fd09a","#bfe6a8","#bfe0f2","#f8d27a","#10263a"];
function confetti(){
  if(matchMedia("(prefers-reduced-motion:reduce)").matches)return;
  const cv=document.createElement("canvas");cv.className="cfc";cv.style.cssText="position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:50";
  const dpr=Math.min(2,devicePixelRatio||1),W0=innerWidth,H0=innerHeight;cv.width=W0*dpr;cv.height=H0*dpr;document.body.appendChild(cv);
  const g=cv.getContext("2d");g.scale(dpr,dpr);const P=[];
  [[0,1],[W0,-1]].forEach(([ox,d])=>{for(let i=0;i<80;i++){const a=-Math.PI/2+d*.45+(Math.random()-.5)*.9,sp=10+Math.random()*12;
    P.push({x:ox,y:H0,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,w:6+Math.random()*6,h:4+Math.random()*5,r:Math.random()*6,vr:(Math.random()-.5)*.4,c:CCOL[i%CCOL.length],round:Math.random()<.3,life:110+Math.random()*50})}});
  let f=0;(function tick(){f++;g.clearRect(0,0,W0,H0);let alive=0;
    P.forEach(p=>{p.life--;if(p.life<=0)return;alive++;p.vy+=.38;p.vx*=.985;p.vy*=.985;p.x+=p.vx;p.y+=p.vy;p.r+=p.vr;
      g.save();g.globalAlpha=Math.min(1,p.life/30);g.translate(p.x,p.y);g.rotate(p.r);g.fillStyle=p.c;
      if(p.round){g.beginPath();g.arc(0,0,p.w/2,0,7);g.fill()}else g.fillRect(-p.w/2,-p.h/2,p.w,p.h);g.restore()});
    if(alive&&f<300)requestAnimationFrame(tick);else cv.remove()})();
}
function celebrate(){
  if(S.view!=="eval")return;const c=E().celeb;
  if(S.step===2){c.d=1;c.k=1;return}
  if(S.step===0&&step1Done()&&!c.d){c.d=1;confetti()}
  if(S.step===1&&step2Done()&&!c.k){c.k=1;confetti()}
}
const delBtn=(kind,i)=>`<button class="na del" data-del="${kind}:${i}">${S.delAsk===kind+":"+i?"Silməni təsdiqlə":"Sil"}</button>`;
function addBox(kind){
  if(S.add!==kind)return `<button class="btn ghost addb" data-add="${kind}">＋ ${kind==="duty"?"Funksiya əlavə et":"KPI əlavə et"}</button>`;
  return `<div class="addf"><b>${kind==="duty"?"Yeni vəzifə funksiyası":"Yeni KPI"}</b>
  <label>Ad<input id="an" type="text" maxlength="120"></label>
  <label>Təsvir (istəyə görə)<textarea id="ad" rows="2"></textarea></label>
  ${kind==="kpi"?`<div class="nr2"><label>Ölçü vahidi<select id="au"><option>%</option><option>gün</option><option>ədəd</option><option>AZN</option></select></label><label>Hədəf<input id="at" type="text" inputmode="decimal" placeholder="Hədəf rəqəmini daxil edin"></label><label>Təsir istiqaməti<select id="adir"><option value="hi">Hədəfdən çox olarsa yaxşıdır</option><option value="lo">Hədəfdən az olarsa yaxşıdır</option></select></label></div>`:""}
  <div class="need" id="aerr"></div><div class="foot"><button class="btn ghost" data-add="">Ləğv et</button><button class="btn" id="addok">Əlavə et</button></div></div>`}
function addItem(){
  const kind=S.add,nm=$("#an").value.trim(),ds=$("#ad").value.trim(),er=$("#aerr");
  if(nm.length<3){er.textContent="Ad ən azı 3 simvol olmalıdır.";return}
  if(kind==="duty")DU().push([nm,ds||"Rəhbər tərəfindən əlavə edilib.",1]);
  else{const t=parseFloat($("#at").value.replace(",","."));if(isNaN(t)||t<=0){er.textContent="Hədəf müsbət rəqəm olmalıdır.";return}
    const u=$("#au").value,ws=kIdx().map(i=>+KP()[i].w).filter(x=>x>0),aw=ws.length?Math.round(ws.reduce((a,b)=>a+b,0)/ws.length):null;
    KP().push({t:nm,d:ds||"Rəhbər tərəfindən əlavə edilib.",unit:u,target:t,dir:$("#adir").value,cap:u==="%"?100:1e7,w:aw,add:1})}
  S.add=null;render();touch();
}
async function resetEmp(id){
  clearTimeout(timers[id]);delete timers[id];
  const r=await api("reset",{emp:id});if(!r.ok){toast(r.error||"Sıfırlanmadı");S.rsAsk=null;render();return}
  const e=S.ev[id];if(e){e.duties=e.duties.slice(0,e.baseD);e.kpis=e.kpis.slice(0,e.baseK);e.duty={};e.kpi={};e.rm={d:{},k:{}};e.sameOk=false;e.celeb={};e.step=0}
  const m=M(id);if(m){m.done=false;m.d=m.k=m.t=null;m.started=false}
  S.rsAsk=null;S.modal=null;render()}
function setKpi(i,s){
  const k=KP()[i];const a=S.kpi[i]||(S.kpi[i]={s:"",c:"",f:"",auto:false});
  if(k.target==null){a.s=s;a.auto=false;return}
  a.f=repVal(s,k);a.auto=true;a.s=s}

document.addEventListener("click",e=>{
  if(e.target.id==="ov"){S.modal=null;render();return}
  const b=e.target.closest("button");if(!b)return;
  if(S.view==="eval"&&locked()&&(b.dataset.kind||b.id==="quick"||b.dataset.del||b.dataset.unlock!==undefined||b.id==="addok"||b.dataset.add)){toast("Yekun təsdiq edilib, dəyişiklik mümkün deyil.");return}
  if(!b.dataset.del)S.delAsk=null;
  if(!b.dataset.reset)S.rsAsk=null;
  if(b.dataset.reset){if(S.rsAsk===b.dataset.reset)resetEmp(b.dataset.reset);else{S.rsAsk=b.dataset.reset;render()}return}
  if(b.dataset.add!==undefined){S.add=b.dataset.add||null;render();return}
  if(b.dataset.del){if(S.delAsk===b.dataset.del){const [kd,ix]=b.dataset.del.split(":");E().rm[kd==="duty"?"d":"k"][ix]=1;delete (kd==="duty"?S.duty:S.kpi)[ix];if(kd==="duty")S.sameOk=false;S.delAsk=null;touch()}else S.delAsk=b.dataset.del;render();return}
  if(b.id==="addok"){addItem();return}
  if(b.id==="confirm"){b.disabled=true;flush().then(()=>api("approve")).then(r=>{if(!r.ok){toast(r.error||"Təsdiq alınmadı");render();return}S.confirmed=true;render();confetti()});return}
  if(b.dataset.close!==undefined){S.modal=null;render();return}
  if(b.dataset.logout!==undefined){flush().then(()=>api("logout")).then(()=>{hardLogout("");window.scrollTo({top:0})});return}
  if(b.dataset.eye!==undefined){const i=$("#lp");const show=i.type==="password";i.type=show?"text":"password";b.innerHTML=eyeSvg(show);b.setAttribute("aria-label",show?"Parolu gizlət":"Parolu göstər");return}
  if(b.dataset.role){S.view=b.dataset.role==="hr"?"hr":"team";render();window.scrollTo({top:0});return}
  if(b.dataset.hr){S.modal="hr:"+b.dataset.hr;render();setTimeout(()=>$("#mclose").focus(),0);return}
  if(b.dataset.viewRes){const id=b.dataset.viewRes;load(id).then(e=>{if(!e)return;S.modal=id;render();setTimeout(()=>$("#mclose").focus(),0)});return}
  if(b.dataset.grp!==undefined){const k=b.dataset.grp;S.open[k]=!(b.dataset.open0==="true");render();return}
  if(b.dataset.showopt!==undefined){S.showOpt=b.dataset.showopt==="1";render();return}
  if(b.dataset.refresh!==undefined){S.busy=true;render();loadHr().then(()=>{S.busy=false;render()});return}
  if(b.dataset.csv!==undefined){csvDownload();return}
  if(b.dataset.unappr){const id=b.dataset.unappr;api("hr_unapprove",{ev:id}).then(r=>{if(!r.ok){toast(r.error);return}return loadHr()}).then(()=>{S.modal="hr:"+id;render()});return}
  if(b.dataset.open){openEmp(b.dataset.open);return}
  if(b.dataset.view){flush().then(()=>{S.view=b.dataset.view;S._anim=0;S.q="";S.qd="";setSave(null);render();window.scrollTo({top:0})});return}
  if(b.dataset.go!==undefined){go(+b.dataset.go);return}
  if(b.dataset.next!==undefined){go(+b.dataset.next);return}
  if(b.dataset.unlock!==undefined){S.kpi[b.dataset.unlock].auto=false;render();return}
  if(b.id==="quick"){dIdx().forEach(i=>{if(!S.duty[i])S.duty[i]={s:"ok",c:""}});render();touch();return}
  if(b.id==="send"){S.sent=true;render();return}
  if(b.dataset.kind==="duty"){const a=S.duty[b.dataset.i]||(S.duty[b.dataset.i]={s:"",c:""});a.s=b.dataset.s;S.sameOk=false;render();touch();return}
  if(b.dataset.kind==="kpi"){const i=+b.dataset.i;if(b.dataset.s==="na"){const a=S.kpi[i]||(S.kpi[i]={s:"",c:"",f:"",auto:false});a.s="na";a.auto=false}else setKpi(i,b.dataset.s);render();touch();return}
});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&S.modal){S.modal=null;render()}});
document.addEventListener("input",e=>{
  const t=e.target;
  if(S.view==="eval"&&locked())return;
  if(t.id==="qs"){S.q=t.value;const pos=t.selectionStart;render();const n=$("#qs");if(n){n.focus();n.setSelectionRange(pos,pos)}return}
  if(t.dataset.c){touch();const o=t.dataset.kind==="duty"?S.duty:S.kpi;o[t.dataset.i].c=t.value;chrome();
    const need=t.parentNode.querySelector(".need"),ok=t.value.trim().length>=MIN_C;if(need&&ok)need.remove();
    if(!need&&!ok){const d=document.createElement("div");d.className="need";d.textContent=`Ən azı ${MIN_C} simvol yazın.`;t.parentNode.appendChild(d)}
    const nx=document.querySelector("[data-next]:not(.ghost)");if(nx)nx.disabled=!(S.step===0?step1Done():step2Done());celebrate();return}
  if(t.dataset.f){const i=+t.dataset.i,k=KP()[i];touch();const a=S.kpi[i]||(S.kpi[i]={s:"",c:"",f:"",auto:false});a.f=t.value;const f=num(t.value,k);
    if(f!==null)a.s=derive(f,k);
    const pos=t.selectionStart;render();const n=document.querySelector(`input[data-f][data-i="${i}"]`);if(n&&!n.disabled){n.focus();n.setSelectionRange(pos,pos)}return}
});
document.addEventListener("submit",e=>{
  if(e.target.id!=="lf")return;e.preventDefault();if(S.busy)return;
  const u=$("#lu").value.trim(),p=$("#lp").value;
  if(!u||!p){S.lerr="Login və parolu daxil edin.";render();return}
  S.lerr="";S.busy=true;const btn=e.target.querySelector(".lgb");btn.disabled=true;btn.textContent="Yoxlanılır…";
  api("login",{login:u,password:p}).then(async r=>{
    if(!r.ok){S.busy=false;S.lerr=r.error||"Daxil olmaq alınmadı.";render();const f=$("#lu");if(f){f.value=u;f.focus()}return}
    sessionStorage.setItem("tk",r.token);await enter(r.user,r.init)})
});
document.addEventListener("change",e=>{if(e.target.id==="hrdept"){S.hrDept=e.target.value;render();return}
  if(e.target.id==="qdept"){S.qd=e.target.value;render();return}
  if(e.target.id==="same"&&!locked()){S.sameOk=e.target.checked;render();touch()}});
boot();
