"use strict";
/* Spending — simple personal spending tracker. All data stays in this browser (localStorage). */

const VERSION = "1.1.0";
const KEY = "spending.v1";
const COLORS = ["#0F766E","#2563EB","#D97706","#7C3AED","#DB2777","#059669","#DC2626","#0891B2","#6B7280","#65A30D","#9333EA","#EA580C"];
const DEFAULT_CATS = [
  {id:"groceries",  name:"Groceries",     color:"#0F766E"},
  {id:"eatingout",  name:"Eating out",    color:"#D97706"},
  {id:"goingout",   name:"Going out",     color:"#7C3AED"},
  {id:"subs",       name:"Subscriptions", color:"#2563EB"},
  {id:"personal",   name:"Personal care", color:"#DB2777"},
  {id:"household",  name:"Household",     color:"#059669"},
  {id:"study",      name:"Study",         color:"#0891B2"},
  {id:"transport",  name:"Transport",     color:"#65A30D"},
  {id:"rent",       name:"Rent & bills",  color:"#9333EA", fixed:true},
  {id:"other",      name:"Other",         color:"#6B7280"}
];
const KEYWORDS = [
  [/\bhuur\b|kamerhuur|\brent\b|verhuur|vastgoed|vesteda|trudo|woonbedrijf|woonstichting|sscw|holland2stay|xior|the social hub|student experience|servicekosten|energie|eneco|vattenfall|essent|greenchoice|budget energie|brabant water|gemeentelijke belasting|bsd|zorgverzekering|zilveren kruis|cz groep|menzis|vgz|\bonvz\b/i,"rent"],
  [/albert ?heijn|\bah\b|ah to go|jumbo|lidl|aldi|\bplus\b|dirk|\bspar\b|picnic|crisp|vomar|coop|dekamarkt|hoogvliet|ekoplaza|toko|markt/i,"groceries"],
  [/thuisbezorgd|uber ?eats|deliveroo|pizza|domino|mcdonald|burger king|kfc|subway|new york pizza|febo|starbucks|coffee|koffie|caf[eé]|bakker|restaurant|snack|kebab|d[oö]ner|sushi|lunch|campus/i,"eatingout"],
  [/\bbar\b|kroeg|club|bioscoop|pathe|path[eé]|cinema|ticket|eventbrite|borrel|stratumseind|bowling|escape/i,"goingout"],
  [/spotify|netflix|youtube|disney|vodafone|t-mobile|odido|ziggo|\bkpn\b|lebara|simyo|ben\b|apple\.com|icloud|google|prime video|hbo|videoland|basic-fit|basic fit|gym|sportcentrum/i,"subs"],
  [/etos|kruidvat|apotheek|pharmac|trekpleister|kapper|barber|hairdress|da drogist/i,"personal"],
  [/action|hema|ikea|blokker|xenos|gamma|praxis|karwei|bol\.com|amazon|wibra|primark|zeeman/i,"household"],
  [/tu\/e|tue|studystore|boekhandel|bookstore|printing|copy|studie/i,"study"],
  [/\bns\b|ns groep|ov-chip|ovpay|hermes|arriva|connexxion|swapfiets|bike|fiets|shell|esso|tinq/i,"transport"]
];
const INCOME_HINT = /salaris|salary|loon|duo\b|toeslag|belastingdienst|terugbetaling|refund|retour|teruggave|storting|deposit|ontvangen|top.?up|rente|interest/i;
const SAVINGS_HINT = /spaarrekening|direct sparen|eigen rekening|spaarrek|kwartaalsparen|savings account|oranje spaarrekening|vrij sparen|\bsparen\b|spaarpot|naar spaar|van spaar/i;

/* ---------------- state ---------------- */
let S = load();
function blank(){ return {schema:2, tx:[], cats:DEFAULT_CATS.map(c=>({...c})), budget:45, memory:{}, ownIbans:[]}; }
function load(){
  try{
    const raw = localStorage.getItem(KEY);
    if(raw){
      const p = JSON.parse(raw);
      const s = blank();
      if(Array.isArray(p.cats) && p.cats.length) s.cats = p.cats.filter(c=>c && c.id && c.name);
      if(!(p.schema>=2) && !s.cats.some(c=>c.id==="rent")){
        const i = s.cats.findIndex(c=>c.id==="other");
        s.cats.splice(i<0?s.cats.length:i, 0, {id:"rent", name:"Rent & bills", color:"#9333EA", fixed:true});
      }
      if(!s.cats.some(c=>c.id==="other")) s.cats.push({id:"other",name:"Other",color:"#6B7280"});
      if(typeof p.budget==="number") s.budget = p.budget;
      if(p.memory && typeof p.memory==="object") s.memory = p.memory;
      if(Array.isArray(p.ownIbans)) s.ownIbans = p.ownIbans.filter(x=>typeof x==="string" && x);
      if(Array.isArray(p.tx)) s.tx = p.tx.filter(t=>t && t.date && isFinite(t.amount)).map(t=>({
        id:t.id||uid(), date:t.date, time:t.time||"", amount:+t.amount, where:t.where||"", cat:t.cat||"other", note:t.note||"", src:t.src||"manual"
      }));
      return s;
    }
  }catch(e){}
  return blank();
}
function save(){
  try{ localStorage.setItem(KEY, JSON.stringify(S)); }
  catch(e){ toast("Couldn't save — storage is full or blocked"); }
}
try{ if(navigator.storage && navigator.storage.persist) navigator.storage.persist(); }catch(e){}

/* ---------------- helpers ---------------- */
function uid(){ return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)+Math.random().toString(36).slice(2)); }
const $ = id => document.getElementById(id);
const fmtE = new Intl.NumberFormat("nl-NL",{style:"currency",currency:"EUR"});
const fmtE0 = new Intl.NumberFormat("nl-NL",{style:"currency",currency:"EUR",maximumFractionDigits:0,minimumFractionDigits:0});
function eur(n){ return fmtE.format(n||0); }
function eur0(n){ return fmtE0.format(Math.round(n||0)); }
function pad(n){ return String(n).padStart(2,"0"); }
function ymd(d){ return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate()); }
function parseYmd(s){ const [y,m,d]=s.split("-").map(Number); return new Date(y,m-1,d); }
function addDays(d,n){ const x=new Date(d); x.setDate(x.getDate()+n); return x; }
function monday(d){ const x=new Date(d.getFullYear(),d.getMonth(),d.getDate()); x.setDate(x.getDate()-((x.getDay()+6)%7)); return x; }
function today(){ const n=new Date(); return new Date(n.getFullYear(),n.getMonth(),n.getDate()); }
function esc(s){ return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function cat(id){ return S.cats.find(c=>c.id===id) || S.cats.find(c=>c.id==="other") || {id:"other",name:"Other",color:"#6B7280"}; }
// amounts: positive = money you spent, negative = money a friend paid back to you
function isFixed(t){ return !!cat(t.cat).fixed; }
function sumRange(from, to, all){ // inclusive date strings; leaves out fixed costs (rent) unless all
  let s=0; for(const t of S.tx){ if(t.date>=from && t.date<=to && (all || !isFixed(t))) s+=t.amount; } return s;
}
function fixedRange(from, to){ let s=0; for(const t of S.tx){ if(t.date>=from && t.date<=to && isFixed(t)) s+=t.amount; } return s; }
function paidBackRange(from, to){ let s=0; for(const t of S.tx){ if(t.date>=from && t.date<=to && t.amount<0) s-=t.amount; } return s; }
function ownKey(x){
  let s = String(x??"").toUpperCase().replace(/[\s.]/g,"");
  if(/^[A-Z]{2}\d{2}[A-Z]{4}[0-9A-Z]+$/.test(s)) s = s.slice(8);
  s = s.replace(/\D/g,"").replace(/^0+/,"");
  return s.length>=6 ? s : "";
}
function txRange(from,to){ return S.tx.filter(t=>t.date>=from && t.date<=to); }
function shortDate(d){ return d.toLocaleDateString("en-GB",{day:"numeric",month:"short"}); }
function round2(n){ return Math.round(n*100)/100; }
function whereKey(s){ return String(s||"").toLowerCase().replace(/\d+/g,"").replace(/[^a-zÀ-ɏ ]/g," ").replace(/\s+/g," ").trim(); }
function guessCat(where, note){
  const k = whereKey(where);
  if(k && S.memory[k] && S.cats.some(c=>c.id===S.memory[k])) return S.memory[k];
  const text = (where||"")+" "+(note||"");
  for(const [re,id] of KEYWORDS){ if(re.test(text) && S.cats.some(c=>c.id===id)) return id; }
  return "other";
}
function remember(where, catId){ const k=whereKey(where); if(k){ S.memory[k]=catId; } }

function toast(msg){
  const t=$("toast"); t.textContent=msg; t.classList.add("show");
  clearTimeout(t._h); t._h=setTimeout(()=>t.classList.remove("show"),2200);
}
function confirmBox(msg, yesLabel="Delete"){
  return new Promise(res=>{
    $("confirmMsg").textContent=msg; $("confirmYes").textContent=yesLabel;
    $("confirm").classList.remove("hidden");
    const done=v=>{ $("confirm").classList.add("hidden"); $("confirmYes").onclick=$("confirmNo").onclick=null; res(v); };
    $("confirmYes").onclick=()=>done(true); $("confirmNo").onclick=()=>done(false);
  });
}
function deltaHtml(cur, prev, el){
  const d = cur-prev;
  el.className = "delta " + (Math.abs(d)<0.005 ? "same" : d>0 ? "up" : "down");
  if(Math.abs(d)<0.005){ el.textContent = "same as before"; return; }
  const pct = prev>0 ? " ("+(d>0?"+":"")+Math.round(d/prev*100)+"%)" : "";
  el.textContent = (d>0?"▲ ":"▼ ")+eur(Math.abs(d)).replace("€ ","€")+(d>0?" more":" less")+pct;
}

/* ---------------- charts (plain SVG) ---------------- */
function niceStep(raw){
  if(raw<=0) return 5;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  for(const m of [1,2,2.5,5,10]){ if(m*p >= raw) return m*p; }
  return 10*p;
}
function barChart(el, opt){
  // opt: {labels, series:[{values,color}], budget, highlight, height, onPick, pickIndex}
  const W = Math.max(280, Math.round(el.clientWidth || 320));
  const H = opt.height || 170, L=36, R=6, T=12, B=22;
  const n = opt.labels.length, m = opt.series.length;
  const all = opt.series.flatMap(s=>s.values);
  const maxV = Math.max(1, opt.budget||0, ...all) * 1.05;
  const step = niceStep(maxV/4), top = step*Math.ceil(maxV/step), ticks = Math.round(top/step);
  const cw = W-L-R, ch = H-T-B, gw = cw/n;
  const bw = Math.min(m===1?22:12, (gw*0.72)/m);
  const y = v => T + ch - (v/top)*ch;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
  for(let i=0;i<=ticks;i++){
    const v=step*i, yy=y(v);
    s += `<line x1="${L}" x2="${W-R}" y1="${yy}" y2="${yy}" stroke="var(--grid)" stroke-width="1"/>`;
    s += `<text x="${L-5}" y="${yy+3}" text-anchor="end">${v>=1000?Math.round(v/100)/10+"k":Math.round(v)}</text>`;
  }
  const every = Math.ceil(n / Math.floor(cw/34));
  for(let i=0;i<n;i++){
    const gx = L + gw*i, cx = gx + gw/2;
    const sel = opt.pickIndex===i;
    if(sel) s += `<rect x="${gx+1}" y="${T}" width="${gw-2}" height="${ch}" rx="4" fill="var(--grid)"/>`;
    opt.series.forEach((ser,j)=>{
      const v = ser.values[i]||0, x = cx - (bw*m)/2 + j*bw, h = Math.max(v>0?2:0, (v/top)*ch);
      const col = opt.colorFn ? opt.colorFn(i, v, j) : ser.color;
      s += `<rect x="${x+0.5}" y="${T+ch-h}" width="${Math.max(1,bw-1)}" height="${h}" rx="2.5" fill="${col}"/>`;
    });
    if(i%every===0 || i===n-1) s += `<text x="${cx}" y="${H-6}" text-anchor="middle"${sel?' style="font-weight:700;fill:var(--text)"':''}>${esc(opt.labels[i])}</text>`;
    s += `<rect data-i="${i}" x="${gx}" y="0" width="${gw}" height="${H}" fill="transparent" style="cursor:pointer"/>`;
  }
  if(opt.budget>0){
    const yy=y(opt.budget);
    s += `<line x1="${L}" x2="${W-R}" y1="${yy}" y2="${yy}" stroke="var(--text)" stroke-opacity=".55" stroke-width="1.5" stroke-dasharray="5 4"/>`;
  }
  s += `</svg>`;
  el.innerHTML = s;
  el.querySelectorAll("rect[data-i]").forEach(r=>r.addEventListener("click",()=>opt.onPick && opt.onPick(+r.dataset.i)));
}

/* ---------------- overview ---------------- */
const pick = {weeks:null, days:null, months:null};
function renderOverview(){
  const t = today(), mon = monday(t), sun = addDays(mon,6);
  const monS = ymd(mon), todayS = ymd(t);
  const lastMon = addDays(mon,-7), lastSun = addDays(mon,-1);
  const week = sumRange(monS, ymd(sun));
  const lastSame = sumRange(ymd(lastMon), ymd(addDays(t,-7)));
  const lastFull = sumRange(ymd(lastMon), ymd(lastSun));
  $("ov-empty").classList.toggle("hidden", S.tx.length>0);
  $("ov-weekrange").textContent = shortDate(mon)+" – "+shortDate(sun);
  $("ov-week").textContent = eur(week);
  const b = S.budget||0;
  $("ov-meter").style.width = (b>0 ? Math.min(100, week/b*100) : 0)+"%";
  $("ov-meter").parentElement.classList.toggle("over", b>0 && week>b);
  $("ov-budget").textContent = b>0 ? "Budget "+eur0(b) : "No budget set";
  $("lg-budget").textContent = b>0 ? "Budget "+eur0(b) : "No budget";
  $("ov-left").textContent = b>0 ? (week<=b ? eur(b-week)+" left" : eur(week-b)+" over") : "";
  $("ov-left").style.color = b>0 && week>b ? "var(--up)" : "";
  $("ov-lastsame").textContent = eur(lastSame);
  deltaHtml(week, lastSame, $("ov-delta"));
  $("ov-lastfull").textContent = eur(lastFull);
  // 8-week average (complete weeks)
  let tot=0; for(let k=1;k<=8;k++){ const a=addDays(mon,-7*k); tot+=sumRange(ymd(a), ymd(addDays(a,6))); }
  $("ov-avg").textContent = "8-week avg "+eur(tot/8);

  // weekly chart (12 weeks)
  const wl=[], wv=[], wstart=[];
  for(let k=11;k>=0;k--){ const a=addDays(mon,-7*k); wstart.push(a); wl.push(a.getDate()+"/"+(a.getMonth()+1)); wv.push(round2(sumRange(ymd(a), ymd(addDays(a,6))))); }
  if(pick.weeks===null) pick.weeks = 11;
  const drawWeeks = ()=>{
    barChart($("ch-weeks"), {labels:wl, series:[{values:wv.map(v=>Math.max(0,v)), color:"var(--accent)"}], budget:b, pickIndex:pick.weeks,
      colorFn:(i,v)=> b>0 && v>b ? "var(--up)" : "var(--accent)",
      onPick:i=>{ pick.weeks=i; drawWeeks(); }});
    const i=pick.weeks, prev = i>0 ? wv[i-1] : null;
    let cap = `<b>Week of ${shortDate(wstart[i])}:</b> ${eur(wv[i])}`;
    if(prev!==null){ const d=wv[i]-prev; cap += ` <span class="${d>0?'delta up':'delta down'}" style="display:inline">${d>=0?"+":"−"}${eur(Math.abs(d))} vs week before</span>`; }
    $("cap-weeks").innerHTML = cap;
  };
  drawWeeks();

  // per-day this week vs last week
  const dl=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"], cur=[], prev=[];
  for(let i=0;i<7;i++){ const d=addDays(mon,i), p=addDays(lastMon,i);
    cur.push(d>t ? 0 : round2(sumRange(ymd(d),ymd(d)))); prev.push(round2(sumRange(ymd(p),ymd(p)))); }
  if(pick.days===null) pick.days = (t.getDay()+6)%7;
  const drawDays = ()=>{
    barChart($("ch-days"), {labels:dl, series:[{values:cur.map(v=>Math.max(0,v)),color:"var(--accent)"},{values:prev.map(v=>Math.max(0,v)),color:"var(--prev)"}], pickIndex:pick.days, height:150,
      onPick:i=>{ pick.days=i; drawDays(); }});
    const i=pick.days, d=addDays(mon,i);
    $("cap-days").innerHTML = `<b>${d.toLocaleDateString("en-GB",{weekday:"long"})}:</b> ${d>t?"—":eur(cur[i])} this week · ${eur(prev[i])} last week`;
  };
  drawDays();

  // categories
  const lastSameS = ymd(addDays(t,-7));
  const rows = S.cats.filter(c=>!c.fixed).map(c=>{
    const a = S.tx.filter(x=>x.cat===c.id && x.date>=monS && x.date<=todayS).reduce((s,x)=>s+x.amount,0);
    const p = S.tx.filter(x=>x.cat===c.id && x.date>=ymd(lastMon) && x.date<=ymd(lastSun)).reduce((s,x)=>s+x.amount,0);
    return {c,a,p};
  }).filter(r=>Math.abs(r.a)>0.004||Math.abs(r.p)>0.004).sort((x,y)=>(y.a+y.p)-(x.a+x.p));
  const mx = Math.max(1,...rows.flatMap(r=>[r.a,r.p]));
  const w = v => Math.max(0, v)/mx*100;
  $("ov-cats").innerHTML = rows.length ? rows.map(r=>{
    const d=r.a-r.p, cls=Math.abs(d)<0.005?"same":d>0?"up":"down";
    return `<div class="catrow"><div class="top2"><span><i class="dot" style="background:${r.c.color}"></i>${esc(r.c.name)}</span>
      <span class="nums"><b>${eur(r.a)}</b> <span class="p">/ ${eur(r.p)}</span> <span class="delta ${cls}" style="display:inline">${Math.abs(d)<0.005?"=":(d>0?"+":"−")+eur0(Math.abs(d))}</span></span></div>
      <div class="pair"><div class="c" style="width:${w(r.a)}%"></div><div class="p" style="width:${w(r.p)}%"></div></div></div>`;
  }).join("") + `<div class="legend"><span><i class="sw cur"></i>This week so far</span><span><i class="sw prev"></i>Last full week</span></div>`
  : `<p class="muted small">Nothing in the last two weeks.</p>`;
  void lastSameS;

  // month
  const mStart = new Date(t.getFullYear(), t.getMonth(), 1);
  const pmStart = new Date(t.getFullYear(), t.getMonth()-1, 1);
  const pmSame = new Date(t.getFullYear(), t.getMonth()-1, Math.min(t.getDate(), new Date(t.getFullYear(), t.getMonth(), 0).getDate()));
  const month = sumRange(ymd(mStart), todayS);
  const pmonth = sumRange(ymd(pmStart), ymd(pmSame));
  $("ov-monthname").textContent = t.toLocaleDateString("en-GB",{month:"long",year:"numeric"});
  $("ov-month").textContent = eur(month);
  deltaHtml(month, pmonth, $("ov-mdelta"));
  $("ov-mdelta").textContent += " than last month by today";
  const daysIn = new Date(t.getFullYear(), t.getMonth()+1, 0).getDate();
  $("ov-perday").textContent = eur(month / t.getDate());
  $("ov-proj").textContent = "on pace for "+eur0(month / t.getDate() * daysIn);
  const mEndS = ymd(new Date(t.getFullYear(), t.getMonth()+1, 0));
  const fixedM = fixedRange(ymd(mStart), mEndS), backM = paidBackRange(ymd(mStart), todayS);
  const extra = [];
  if(fixedM>0) extra.push(`Fixed costs this month (rent &amp; bills): <b>${eur(fixedM)}</b> · not counted above`);
  if(backM>0) extra.push(`Friends paid you back <b>${eur(backM)}</b> · already subtracted`);
  $("ov-fixed").innerHTML = extra.join("<br>");
  const ml=[], mv=[], mf=[], mdates=[];
  for(let k=5;k>=0;k--){ const a=new Date(t.getFullYear(), t.getMonth()-k, 1), e=new Date(t.getFullYear(), t.getMonth()-k+1, 0);
    mdates.push(a); ml.push(a.toLocaleDateString("en-GB",{month:"short"})); mv.push(round2(sumRange(ymd(a), ymd(e)))); mf.push(fixedRange(ymd(a), ymd(e))); }
  if(pick.months===null) pick.months = 5;
  const drawMonths = ()=>{
    barChart($("ch-months"), {labels:ml, series:[{values:mv.map(v=>Math.max(0,v)),color:"var(--accent)"}], pickIndex:pick.months, height:140,
      onPick:i=>{ pick.months=i; drawMonths(); }});
    const i=pick.months;
    $("cap-months").innerHTML = `<b>${mdates[i].toLocaleDateString("en-GB",{month:"long"})}:</b> ${eur(mv[i])}${i===5?" so far":""}`+
      (mf[i]>0?` <span class="muted">· plus ${eur(mf[i])} fixed</span>`:"");
  };
  drawMonths();

  // places this month (day-to-day spending only)
  const pm = {};
  for(const x of txRange(ymd(mStart), todayS)){ if(x.amount<=0 || isFixed(x)) continue; const k=x.where||"(no place)"; (pm[k]=pm[k]||{n:0,s:0}); pm[k].n++; pm[k].s+=x.amount; }
  const places = Object.entries(pm).sort((a,b)=>b[1].s-a[1].s).slice(0,8);
  $("ov-places").innerHTML = places.length ? places.map(([k,v])=>
    `<div class="place"><span class="n">${esc(k)} <span class="muted small">· ${v.n}×</span></span><span class="v">${eur(v.s)}</span></div>`).join("")
    : `<p class="muted small">No spending this month yet.</p>`;

  // recent
  const rec = sorted(S.tx).slice(0,5);
  $("ov-recent").innerHTML = rec.length ? rec.map(txRow).join("") : `<p class="muted small">Nothing yet.</p>`;
}
function sorted(list){ return list.slice().sort((a,b)=> (b.date+(b.time||"")).localeCompare(a.date+(a.time||"")) ); }
function txRow(t){
  const c = cat(t.cat), d = parseYmd(t.date);
  const when = d.toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short"}) + (t.time?" · "+t.time:"");
  const back = t.amount<0;
  const tag = back ? "paid back · " : c.fixed ? "fixed · " : "";
  return `<div class="tx" data-id="${esc(t.id)}"><i class="dot" style="background:${c.color}"></i>
    <div class="m"><div class="w">${esc(t.where||c.name)}</div><div class="s">${tag}${esc(c.name)} · ${esc(when)}${t.note?" · "+esc(t.note):""}</div></div>
    <div class="a${back?" in":""}">${back?"+":""}${eur(Math.abs(t.amount))}</div></div>`;
}

/* ---------------- transactions list ---------------- */
let period = "month";
function periodRange(p){
  const t=today(), mon=monday(t);
  if(p==="week") return [ymd(mon), ymd(addDays(mon,6))];
  if(p==="lastweek") return [ymd(addDays(mon,-7)), ymd(addDays(mon,-1))];
  if(p==="month") return [ymd(new Date(t.getFullYear(),t.getMonth(),1)), ymd(new Date(t.getFullYear(),t.getMonth()+1,0))];
  if(p==="lastmonth") return [ymd(new Date(t.getFullYear(),t.getMonth()-1,1)), ymd(new Date(t.getFullYear(),t.getMonth(),0))];
  return ["0000-00-00","9999-99-99"];
}
function renderCatFilter(){
  const sel=$("catFilter"), v=sel.value;
  sel.innerHTML = `<option value="">All categories</option>` + S.cats.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("");
  sel.value = S.cats.some(c=>c.id===v) ? v : "";
}
function renderList(){
  const [a,b] = periodRange(period);
  const q = $("q").value.trim().toLowerCase(), cf = $("catFilter").value;
  const list = sorted(S.tx.filter(t=>t.date>=a && t.date<=b && (!cf || t.cat===cf) &&
    (!q || (t.where+" "+t.note+" "+cat(t.cat).name).toLowerCase().includes(q))));
  const total = list.reduce((s,t)=>s+t.amount,0);
  const back = list.reduce((s,t)=>s+(t.amount<0?-t.amount:0),0);
  const fixed = list.reduce((s,t)=>s+(t.amount>0&&isFixed(t)?t.amount:0),0);
  $("ls-count").textContent = list.length+" item"+(list.length===1?"":"s")+(fixed>0?" · incl. "+eur0(fixed)+" fixed":"")+(back>0?" · "+eur(back)+" paid back":"");
  $("ls-total").textContent = eur(total);
  if(!list.length){ $("ls-list").innerHTML = `<div class="empty">Nothing here.</div>`; return; }
  const groups=[]; let cur=null;
  for(const t of list){ if(!cur || cur.date!==t.date){ cur={date:t.date,items:[],sum:0}; groups.push(cur); } cur.items.push(t); cur.sum+=t.amount; }
  $("ls-list").innerHTML = groups.map(g=>{
    const d=parseYmd(g.date);
    return `<div class="dayhead"><span>${d.toLocaleDateString("en-GB",{weekday:"long",day:"numeric",month:"long"})}</span><span>${eur(g.sum)}</span></div>
      <div class="daygroup">${g.items.map(txRow).join("")}</div>`;
  }).join("");
}

/* ---------------- add / edit sheet ---------------- */
let editing = null, formCat = "groceries", formKind = "out";
function renderFormKind(){
  document.querySelectorAll("#fKind .chip").forEach(b=>b.classList.toggle("on", b.dataset.k===formKind));
  $("fWhere").placeholder = formKind==="in" ? "e.g. Tikkie from Sam" : "e.g. Lidl Woensel";
  $("fCatLbl").textContent = formKind==="in" ? "What it was for" : "Category";
}
function openSheet(tx){
  editing = tx ? tx.id : null;
  $("sheetTitle").textContent = tx ? "Edit" : "Add";
  formKind = tx && tx.amount<0 ? "in" : "out";
  $("fAmount").value = tx ? String(Math.abs(tx.amount).toFixed(2)).replace(".",",") : "";
  $("fWhere").value = tx ? tx.where : "";
  $("fNote").value = tx ? tx.note : "";
  const n = new Date();
  $("fDate").value = tx ? tx.date : ymd(n);
  $("fTime").value = tx ? (tx.time||"") : pad(n.getHours())+":"+pad(n.getMinutes());
  formCat = tx ? tx.cat : (S.cats[0]?S.cats[0].id:"other");
  $("fDelete").classList.toggle("hidden", !tx);
  // place suggestions
  const seen = {}; sorted(S.tx).forEach(t=>{ if(t.where && !seen[t.where]) seen[t.where]=1; });
  $("whereList").innerHTML = Object.keys(seen).slice(0,60).map(w=>`<option value="${esc(w)}">`).join("");
  renderFormCats(); renderFormKind();
  $("sheet").classList.remove("hidden");
  if(!tx) setTimeout(()=>$("fAmount").focus(), 60);
}
function closeSheet(){ $("sheet").classList.add("hidden"); editing=null; }
function renderFormCats(){
  $("fCats").innerHTML = S.cats.map(c=>`<button type="button" class="chip${c.id===formCat?" on":""}" data-c="${esc(c.id)}">${esc(c.name)}</button>`).join("");
}
function parseAmount(s){
  s = String(s||"").trim().replace(/[€\s]/g,"");
  if(/,\d{1,2}$/.test(s)) s = s.replace(/\./g,"").replace(",",".");
  else s = s.replace(/,/g,"");
  const v = parseFloat(s); return isFinite(v) ? Math.abs(v) : NaN;
}
function saveForm(e){
  e.preventDefault();
  const amount = parseAmount($("fAmount").value);
  if(!(amount>0)){ toast("Enter an amount"); $("fAmount").focus(); return; }
  const where = $("fWhere").value.trim().replace(/\s+/g," ");
  const signed = formKind==="in" ? -round2(amount) : round2(amount);
  const rec = { date:$("fDate").value||ymd(new Date()), time:$("fTime").value||"", amount:signed, where, cat:formCat, note:$("fNote").value.trim() };
  const wasEditing = !!editing;
  if(editing){ const t=S.tx.find(x=>x.id===editing); if(t) Object.assign(t, rec); }
  else S.tx.push({id:uid(), src:"manual", ...rec});
  if(formKind==="out") remember(where, formCat);
  save(); closeSheet(); refresh();
  toast((wasEditing?"Saved ":"Added ")+(formKind==="in"?"payback ":"")+eur(amount));
}

/* ---------------- import ---------------- */
function loadScript(src){
  return new Promise((res,rej)=>{ const s=document.createElement("script"); s.src=src; s.onload=res; s.onerror=()=>rej(new Error("load "+src)); document.head.appendChild(s); });
}
const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
const PDFJS_WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
const XLSXJS = "https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js";

function parseCSV(text){
  text = text.replace(/^﻿/,"");
  const firstLine = (text.split(/\r?\n/).find(l=>l.trim())||"");
  const cnt = ch => (firstLine.match(new RegExp(ch==="\t"?"\\t":"\\"+ch,"g"))||[]).length;
  const delim = [";",",","\t"].sort((a,b)=>cnt(b)-cnt(a))[0];
  const rows=[]; let row=[], f="", q=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(q){ if(c==='"'){ if(text[i+1]==='"'){ f+='"'; i++; } else q=false; } else f+=c; }
    else if(c==='"') q=true;
    else if(c===delim){ row.push(f); f=""; }
    else if(c==="\n"||c==="\r"){ if(c==="\r"&&text[i+1]==="\n") i++; row.push(f); f=""; if(row.some(x=>x.trim()!=="")) rows.push(row); row=[]; }
    else f+=c;
  }
  row.push(f); if(row.some(x=>x.trim()!=="")) rows.push(row);
  return rows;
}
function parseDateCell(v){
  if(v instanceof Date && !isNaN(v)) return {date:ymd(v), time:""};
  if(typeof v==="number" && v>20000 && v<80000){ const d=new Date(Math.round((v-25569)*86400000)); return {date:ymd(new Date(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate())), time:""}; }
  const s=String(v||"").trim(); let m;
  const tm = (s.match(/(\d{1,2}):(\d{2})/)||[]); const time = tm[0] ? pad(tm[1])+":"+tm[2] : "";
  if((m=s.match(/^(\d{4})(\d{2})(\d{2})$/))) return ok(m[1],m[2],m[3],"");
  if((m=s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/))) return ok(m[1],m[2],m[3],time);
  if((m=s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/))) return ok(m[3],m[2],m[1],time);
  if((m=s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2})$/))) return ok("20"+m[3],m[2],m[1],"");
  return null;
  function ok(y,mo,d,t){ if(+mo<1||+mo>12||+d<1||+d>31) return null; return {date:y+"-"+pad(+mo)+"-"+pad(+d), time:t}; }
}
function parseNum(v){
  if(typeof v==="number") return v;
  let s=String(v||"").trim().replace(/[€\s]|EUR/gi,""); if(!s) return NaN;
  let neg=false;
  if(/^\(.*\)$/.test(s)){ neg=true; s=s.slice(1,-1); }
  if(/^-/.test(s)||/-$/.test(s)){ neg=true; s=s.replace(/-/g,""); }
  s=s.replace(/^\+/,"");
  if(/,\d{1,2}$/.test(s)) s=s.replace(/\./g,"").replace(",",".");
  else if(/\.\d{1,2}$/.test(s)) s=s.replace(/,/g,"");
  else s=s.replace(/[.,]/g,"");
  if(!/^\d+(\.\d+)?$/.test(s)) return NaN;
  const n=parseFloat(s); return neg?-n:n;
}
function cleanWhere(s){
  s = String(s||"");
  s = s.replace(/\b(BEA|GEA|SEPA|iDEAL|eCom|Betaalpas|Apple ?Pay|Google ?Pay|CCV\*|SumUp\s*\*|Zettle_\*|Incasso|Overboeking|Online bankieren|Betaalautomaat|Geldautomaat)\b/gi," ");
  s = s.replace(/\b(NR|Pasvolgnr|Transactie|Term|Valutadatum|Kenmerk|Machtiging|IBAN|BIC)[:\s]*\S+/gi," ");
  s = s.replace(/\b[A-Z]{2}\d{2}[A-Z]{4}\d{6,}\b/g," ");
  s = s.replace(/\b\d{1,2}[-.\/]\d{1,2}[-.\/]\d{2,4}\b/g," ").replace(/\b\d{1,2}[:.]\d{2}\b/g," ");
  s = s.replace(/[,;]/g," ").replace(/\s+/g," ").trim().replace(/\s(NLD|NL)$/i,"").trim();
  // tidy SHOUTING words (e.g. "EINDHOVEN" -> "Eindhoven"), keep short codes like "AH", "NS"
  s = s.replace(/\b[A-ZÀ-Ý]{4,}\b/g, w=>w.charAt(0)+w.slice(1).toLowerCase());
  return s.slice(0,48);
}
function rowsToTx(rows){
  const norm = s=>String(s??"").toLowerCase().trim();
  const find = (hdr, pats) => { for(const p of pats){ const i=hdr.findIndex(h=>p.test(norm(h))); if(i>=0) return i; } return -1; };
  // old tracker export
  for(let h=0; h<Math.min(5,rows.length); h++){
    const hdr = rows[h].map(norm);
    if(hdr.includes("category") && hdr.some(x=>x.startsWith("amount"))){
      const iD=hdr.indexOf("date"), iC=hdr.indexOf("category"), iA=hdr.findIndex(x=>x.startsWith("amount"));
      const iDe=hdr.indexOf("description")>=0 ? hdr.indexOf("description") : hdr.indexOf("where");
      const iT=hdr.indexOf("time"), iN=hdr.indexOf("note");
      return rows.slice(h+1).map(r=>{
        const d=parseDateCell(r[iD]), a=parseNum(r[iA]); if(!d||!isFinite(a)||a===0) return null;
        const where=String(r[iDe]||"").trim(), oldCat=String(r[iC]||"");
        const tm=iT>=0?String(r[iT]||"").match(/^(\d{1,2}):(\d{2})/):null;
        return {date:d.date, time:tm?pad(tm[1])+":"+tm[2]:"", amount:Math.abs(a), where, note:iN>=0?String(r[iN]||""):"",
          out:a>0, tikkie:a<0, cat:mapOldCat(oldCat, where)};
      }).filter(Boolean);
    }
  }
  // ABN AMRO Excel export: accountNumber | mutationcode | transactiondate | valuedate | startsaldo | endsaldo | amount | description
  for(let h=0; h<Math.min(5,rows.length); h++){
    const hdr = rows[h].map(norm);
    const iAcc=hdr.indexOf("accountnumber"), iD=hdr.indexOf("transactiondate"), iA=hdr.indexOf("amount"), iDe=hdr.indexOf("description");
    if(iD>=0 && iA>=0 && iDe>=0){
      return abnToItems(rows.slice(h+1).map(r=>({acc:iAcc>=0?r[iAcc]:"", date:r[iD], amount:parseNum(r[iA]), desc:r[iDe]})));
    }
  }
  // ABN AMRO TXT/TAB export (no header): account | EUR | date | startsaldo | endsaldo | valuedate | amount | description
  const abnTab = rows.filter(r=>r.length>=8 && String(r[1]).trim().toUpperCase()==="EUR" && /^\d{8}$/.test(String(r[2]).trim()));
  if(abnTab.length && abnTab.length >= rows.length*0.8){
    return abnToItems(abnTab.map(r=>({acc:r[0], date:r[2], amount:parseNum(r[6]), desc:r.slice(7).join(" ")})));
  }
  // other bank exports with headers (ING, Rabobank, bunq, Revolut, ...)
  for(let h=0; h<Math.min(8,rows.length); h++){
    const hdr = rows[h];
    const iDate = find(hdr,[/^datum$/,/^date$/,/^boekingsdatum/,/^transactiedatum/,/^completed date/,/^started date/,/^transaction date/,/^datum/,/date/]);
    const iAmt = find(hdr,[/^bedrag/,/^amount/,/^transactiebedrag/]);
    if(iDate<0 || iAmt<0) continue;
    const iSign = find(hdr,[/^af ?\/? ?bij$/,/^af bij$/,/^debit ?\/ ?credit$/,/^credit ?\/ ?debit$/]);
    const iName = find(hdr,[/naam ?\/ ?omschrijving/,/^naam tegenpartij/,/^counterparty/,/^merchant/,/^name$/,/^tegenpartij/,/^description$/,/^omschrijving(-1)?$/,/^naam/]);
    const iNote = find(hdr,[/^mededelingen/,/^omschrijving-?2/,/^description$/,/^omschrijving$/]);
    const iState = find(hdr,[/^state$/,/^status$/]);
    const iOwn = find(hdr,[/^rekening$/,/^iban\/bban$/,/^account$/]);
    const iCp = find(hdr,[/^tegenrekening/,/counterparty iban/,/^iban tegenpartij/]);
    const ownSet = new Set([...S.ownIbans, ...(iOwn>=0 ? rows.slice(h+1).map(r=>ownKey(r[iOwn])) : [])].filter(Boolean));
    return rows.slice(h+1).map(r=>{
      if(iState>=0 && /revert|declined|failed/i.test(r[iState]||"")) return null;
      const d=parseDateCell(r[iDate]); let a=parseNum(r[iAmt]); if(!d||!isFinite(a)||a===0) return null;
      let out = a<0;
      if(iSign>=0){ const sg=norm(r[iSign]); if(/^(af|d|debit|debet)/.test(sg)) out=true; else if(/^(bij|c|credit)/.test(sg)) out=false; }
      const note = iNote>=0 && iNote!==iName ? String(r[iNote]||"") : "";
      let time = d.time; const nt = note.match(/\d{2}-\d{2}-\d{4}\s+(\d{1,2}:\d{2})/); if(!time && nt) time = pad(nt[1].split(":")[0])+":"+nt[1].split(":")[1];
      const rawName = iName>=0 ? r[iName] : note;
      const text = rawName+" "+note;
      const cpKey = iCp>=0 ? ownKey(r[iCp]) : "";
      const internal = (!!cpKey && ownSet.has(cpKey)) || SAVINGS_HINT.test(text);
      const tikkie = /tikkie/i.test(text);
      let where = cleanWhere(rawName) || cleanWhere(note) || "Unknown";
      if(tikkie){ const f = String(note||rawName).match(/\bVan\s+([^,\/]+?)(?:,|\s+NL\d{2}|\/|$)/i); where = "Tikkie"+(f?" · "+cleanWhere(f[1]):""); }
      return {date:d.date, time, amount:Math.abs(a), where, note:"", out: out && (tikkie || !INCOME_HINT.test(text)),
        internal, tikkie: tikkie && !out, cpKey, acc: iOwn>=0 ? ownKey(r[iOwn]) : "", card: !cpKey, plain: !!cpKey && !tikkie};
    }).filter(Boolean);
  }
  // headerless: guess columns
  const ncol = Math.max(...rows.map(r=>r.length));
  const score = [];
  for(let c=0;c<ncol;c++){
    let dates=0, nums=0, negs=0, len=0;
    for(const r of rows){ const v=r[c]; if(v==null) continue; if(parseDateCell(v)) dates++; const n=parseNum(v); if(isFinite(n)){ nums++; if(n<0) negs++; } len+=String(v).length; }
    score.push({c,dates,nums,negs,len:len/rows.length});
  }
  const dc = score.filter(s=>s.dates>rows.length*0.6).sort((a,b)=>b.dates-a.dates)[0];
  const ac = score.filter(s=>s.nums>rows.length*0.6 && (!dc||s.c!==dc.c) && s.dates<rows.length*0.3).sort((a,b)=>b.negs-a.negs)[0];
  const tc = score.filter(s=>(!dc||s.c!==dc.c)&&(!ac||s.c!==ac.c)).sort((a,b)=>b.len-a.len)[0];
  if(!dc||!ac) return [];
  return rows.map(r=>{
    const d=parseDateCell(r[dc.c]), a=parseNum(r[ac.c]); if(!d||!isFinite(a)||a===0) return null;
    const raw = tc? String(r[tc.c]||""):"";
    const nm = raw.match(/(?:BEA|GEA)[^,]*?,\s*([^,]+?)(?:,|$)/i) || raw.match(/Naam:\s*([^/]+?)(?:\s{2,}|Omschrijving|$)/i) || raw.match(/\/NAME\/([^/]+)/i);
    const where = cleanWhere(nm ? nm[1] : raw) || "Unknown";
    const tm = raw.match(/\b(\d{1,2}):(\d{2})\b/);
    return {date:d.date, time: tm? pad(tm[1])+":"+tm[2] : "", amount:Math.abs(a), where, note:"", out: a<0 && !INCOME_HINT.test(raw)};
  }).filter(Boolean);
}
function mapOldCat(name, where){
  const n = name.toLowerCase();
  const direct = S.cats.find(c=>c.name.toLowerCase()===n); if(direct) return direct.id;
  if(/grocer/.test(n)) return "groceries";
  if(/eating|coffee/.test(n)) return "eatingout";
  if(/social|fun/.test(n)) return "goingout";
  if(/subscr|phone/.test(n)) return "subs";
  if(/health|personal/.test(n)) return "personal";
  if(/household|misc/.test(n)) return "household";
  if(/univ|study/.test(n)) return "study";
  if(/transport/.test(n)) return "transport";
  return guessCat(where,"");
}

/* ABN AMRO description field -> shop / counterparty, IBAN, payment note, time */
function abnInfo(raw){
  raw = String(raw??"");
  const flat = raw.replace(/\s+/g," ").trim();
  let name="", iban="", remi="", time="", card=false, m;
  if((m=raw.match(/\/IBAN\/([A-Z]{2}\d{2}[A-Z0-9]+)/i))) iban=m[1];
  else if((m=raw.match(/IBAN:\s*([A-Z]{2}\d{2}(?:\s?[A-Z0-9]){8,30}?)(?=\s{2,}|\s+BIC:|\s*$)/i))) iban=m[1].replace(/\s/g,"");
  if((m=raw.match(/\/NAME\/([^/]+)/i))) name=m[1];
  else if((m=raw.match(/Naam:\s*(.+?)(?=\s{2,}|\s+(?:Omschrijving|Kenmerk|Machtiging|IBAN|BIC|Incassant):|\s*$)/i))) name=m[1];
  if((m=raw.match(/\/REMI\/(.*?)(?:\/(?:EREF|ORDP|IBAN|BIC|NAME|CSID|MARF|RTRN|SVCL|ISDT)\/|$)/i))) remi=m[1].replace(/^(?:USTD|STRD\/CUR)\/+/i,"");
  else if((m=raw.match(/Omschrijving:\s*(.+?)(?=\s{2,}\S+:|\s*$)/i))) remi=m[1];
  if(/(^|\s)(BEA|GEA|eCom)\b/i.test(raw) || /,\s*PAS\s*\d+/i.test(raw)){
    card = true;
    const pm = raw.match(/([^,]*?),\s*PAS\s*\d+/i);
    if(pm){
      const parts = pm[1].split(/\s{2,}|\d{2}\.\d{2}\.\d{2}\/\d{2}[.:]\d{2}|NR:\s*\S+/).map(s=>s.trim()).filter(s=>s && !/^(BEA|GEA|eCom)$/i.test(s));
      name = parts[parts.length-1] || name;
    }
    const tm = raw.match(/\d{2}\.\d{2}\.\d{2}\/(\d{2})[.:](\d{2})/); if(tm) time = tm[1]+":"+tm[2];
    if(/(^|\s)GEA\b/i.test(raw)) name = "Cash withdrawal"+(name?" · "+name:"");
  }
  const tikkie = /tikkie/i.test(flat);
  let friend="", what="";
  if(tikkie){
    const fm = (remi||flat).match(/\bVan\s+([^,\/]+?)(?:,|\s+NL\d{2}|\/|$)/i); if(fm) friend = fm[1].trim();
    what = (remi||"").replace(/Tikkie ID\s*\d+,?/i,"").replace(/,?\s*Van\s+.*$/i,"").replace(/^[,\s]+|[,\s]+$/g,"");
  }
  return {name:name.trim(), iban, remi:remi.replace(/\s+/g," ").trim(), time, card, tikkie, friend, what, flat};
}
function abnToItems(list){
  list = list.filter(x=>x && isFinite(x.amount) && x.amount!==0 && parseDateCell(x.date));
  const ownSet = new Set([...list.map(x=>ownKey(x.acc)), ...S.ownIbans].filter(Boolean));
  const items = list.map(x=>{
    const info = abnInfo(x.desc), out = x.amount<0, d = parseDateCell(x.date);
    const cpKey = ownKey(info.iban);
    const internal = (!!cpKey && ownSet.has(cpKey)) || (!info.card && SAVINGS_HINT.test(info.flat));
    let where, note = "";
    if(info.tikkie && !out) where = "Tikkie · "+(cleanWhere(info.friend) || "a friend");
    else if(info.tikkie) where = "Tikkie · "+(cleanWhere(info.what) || cleanWhere(info.name) || "payment");
    else where = cleanWhere(info.name) || cleanWhere(info.remi) || cleanWhere(info.flat) || "Transfer";
    if(info.tikkie) note = info.what.slice(0,60);
    else if(!info.card && info.remi) note = cleanWhere(info.remi).slice(0,60);
    if(/^Cash withdrawal/.test(info.name)) where = info.name.replace(/ · (.*)$/, (m,p)=>" · "+cleanWhere(p));
    const plain = !info.card && !info.tikkie && /overboeking/i.test(info.flat);
    return {date:d.date, time:info.time||d.time, amount:Math.abs(x.amount), out, where, note, internal, plain,
      tikkie: info.tikkie && !out, cpKey, acc: ownKey(x.acc), card: info.card, hint: info.tikkie ? info.what : info.remi};
  });
  // money moving between two of your own accounts shows up twice: -X on one, +X on the other.
  // Only pair lines whose counterparty is unknown or IS the other account (so rent paid out
  // the same day your parents' money comes in is never mistaken for a transfer).
  for(let i=0;i<items.length;i++){
    const a = items[i]; if(a.internal || a.card || !a.acc) continue;
    for(let j=0;j<items.length;j++){
      const b = items[j];
      if(i===j || b.internal || b.card || !b.acc || b.acc===a.acc || b.out===a.out || Math.abs(b.amount-a.amount)>0.004) continue;
      if((a.cpKey && a.cpKey!==b.acc) || (b.cpKey && b.cpKey!==a.acc)) continue;
      if(Math.abs(parseYmd(a.date)-parseYmd(b.date)) > 2*86400000) continue;
      a.internal = b.internal = true; break;
    }
  }
  return items;
}
// best purchase a friend's payback belongs to: up to 14 days before, at least as big, closest in time
function matchPayback(p, pool){
  const t = parseYmd(p.date).getTime(); let best=null, score=Infinity;
  for(const q of pool){
    const dt = (t - parseYmd(q.date).getTime())/86400000;
    if(dt<0 || dt>14 || q.amount < p.amount-0.01 || cat(q.cat).fixed) continue;
    const s = dt + (q.amount > p.amount*8 ? 4 : 0);
    if(s<score){ score=s; best=q; }
  }
  return best;
}
function guessOutCat(it){
  const g = guessCat(it.where, it.hint||it.note);
  if(g==="other" && !it.card && it.amount>=450 && S.cats.some(c=>c.id==="rent")) return "rent";
  return g;
}
async function pdfToTx(file){
  if(!window.pdfjsLib){ await loadScript(PDFJS); window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER; }
  const doc = await window.pdfjsLib.getDocument({data: await file.arrayBuffer()}).promise;
  const lines=[];
  for(let p=1;p<=doc.numPages;p++){
    const tc = await (await doc.getPage(p)).getTextContent();
    const byY={};
    for(const it of tc.items){ if(!it.str||!it.str.trim()) continue; const y=Math.round(it.transform[5]/2)*2; (byY[y]=byY[y]||[]).push({x:it.transform[4],s:it.str}); }
    Object.keys(byY).map(Number).sort((a,b)=>b-a).forEach(y=>lines.push(byY[y].sort((a,b)=>a.x-b.x).map(o=>o.s).join(" ").replace(/\s+/g," ").trim()));
  }
  return linesToTx(lines);
}
function linesToTx(lines){
  const dateRe = /\b(\d{1,2}[-\/.]\d{1,2}[-\/.]\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}[-\/.]\d{1,2}[-\/.]\d{2})\b/;
  const amtRe = /[-+]?\s?€?\s?\d{1,3}(?:\.\d{3})*,\d{2}\b(?:\s?-)?|[-+]?\s?€?\s?\d+\.\d{2}\b/g;
  const skip = /saldo|balance|totaal|total|beginsaldo|eindsaldo|pagina|page \d|rekeningnummer|iban:|periode|period/i;
  const out=[];
  for(let i=0;i<lines.length;i++){
    let line = lines[i];
    if(skip.test(line)) continue;
    const dm = line.match(dateRe); if(!dm) continue;
    const dateAll = new RegExp(dateRe.source, "g");
    let amts = line.replace(dateAll," ").match(amtRe);
    if(!amts && lines[i+1] && !dateRe.test(lines[i+1])){ line += " "+lines[i+1]; amts=line.replace(dateAll," ").match(amtRe); }
    if(!amts) continue;
    const d = parseDateCell(dm[1]); if(!d) continue;
    const rawAmt = amts[0].replace(/\s/g,"");
    const n = parseNum(rawAmt);
    if(!isFinite(n) || n===0) continue;
    const low = " "+line.toLowerCase()+" ";
    let isOut;
    if(/^[-]|-$/.test(rawAmt)) isOut = true;
    else if(/^\+/.test(rawAmt)) isOut = false;
    else if(/\sbij\s|\scredit\s/.test(low)) isOut = false;
    else isOut = true; // statements without signs: assume spending, you can untick
    let where = line.replace(dateRe,"").replace(amtRe,"").replace(/\b(af|bij|debet|credit)\b/gi," ");
    where = cleanWhere(where) || "Unknown";
    const tm = line.replace(dm[0],"").match(/\b(\d{1,2}):(\d{2})\b/);
    out.push({date:d.date, time:tm?pad(tm[1])+":"+tm[2]:"", amount:Math.abs(n), where, note:"", out: isOut && !INCOME_HINT.test(line)});
  }
  return out;
}
let review = [];
async function handleImportFile(file){
  const name = (file.name||"").toLowerCase();
  $("impStatus").textContent = "Reading "+file.name+"…";
  let items=[];
  try{
    if(name.endsWith(".pdf") || file.type==="application/pdf"){ items = await pdfToTx(file); }
    else if(/\.xlsx?$/.test(name)){
      if(!window.XLSX) await loadScript(XLSXJS);
      const wb = window.XLSX.read(await file.arrayBuffer(), {type:"array", cellDates:true});
      const sheetName = wb.SheetNames.includes("Expenses") ? "Expenses" : wb.SheetNames[0];
      const rows = window.XLSX.utils.sheet_to_json(wb.Sheets[sheetName], {header:1, raw:true, defval:""});
      items = rowsToTx(rows.filter(r=>r.some(v=>String(v).trim()!=="")));
    }
    else { items = rowsToTx(parseCSV(await file.text())); }
  }catch(e){
    $("impStatus").innerHTML = `<span style="color:var(--danger)">Couldn't read this file. ${navigator.onLine?"":"You're offline — PDF/Excel reading needs internet the first time. "}Try the CSV export from your bank instead.</span>`;
    return;
  }
  if(!items.length){
    $("impStatus").innerHTML = `<span style="color:var(--danger)">No transactions found in this file.</span> If it's a PDF, try your bank's CSV export — it's much more reliable.`;
    return;
  }
  const have = new Set(S.tx.map(t=>t.date+"|"+t.amount.toFixed(2)+"|"+whereKey(t.where)));
  const seenNow = new Set();
  review = items.map(it=>{
    const signed = it.out ? it.amount : -it.amount;
    const k = it.date+"|"+signed.toFixed(2)+"|"+whereKey(it.where);
    const dup = !it.internal && (have.has(k) || seenNow.has(k)); if(!it.internal) seenNow.add(k);
    return {...it, catGiven: !!it.cat, cat: it.cat || (it.out ? guessOutCat(it) : "other"), dup};
  });
  // friends' paybacks: file them under the purchase they were for
  const pool = [...S.tx.filter(t=>t.amount>0).map(t=>({date:t.date, amount:t.amount, cat:t.cat, where:t.where})),
                ...review.filter(r=>r.out && !r.internal && !r.dup)];
  for(const r of review){
    if(r.out || r.internal || r.catGiven) continue;
    const g = guessCat(r.hint||"", "");
    const m = matchPayback(r, pool);
    r.cat = g!=="other" ? g : (m && r.tikkie ? m.cat : "other");
    if(m && r.tikkie) r.note = (r.note ? r.note+" · " : "")+"for "+m.where+" ("+shortDate(parseYmd(m.date))+")";
  }
  review.forEach(setDefaultTick);
  review.sort((a,b)=> (a.internal-b.internal) || b.date.localeCompare(a.date) || (b.time||"").localeCompare(a.time||""));
  $("impStatus").textContent = "";
  renderReview();
  $("review").classList.remove("hidden");
}
function setDefaultTick(r){ r.on = !r.internal && !r.dup && (r.out || !!r.tikkie); }
function reviewTotals(){
  const on = review.filter(r=>r.on);
  return {n:on.length, spent:on.filter(r=>r.out).reduce((s,r)=>s+r.amount,0), back:on.filter(r=>!r.out).reduce((s,r)=>s+r.amount,0),
    internal:review.filter(r=>r.internal).length, dups:review.filter(r=>r.dup).length,
    income:review.filter(r=>!r.out && !r.internal && !r.tikkie && !r.dup).length};
}
function renderReviewInfo(){
  const t = reviewTotals();
  $("revInfo").innerHTML = `${review.length} lines. Ticked: <b>${eur(t.spent)}</b> spent`+(t.back?` − <b>${eur(t.back)}</b> paid back`:"")+`.`+
    (t.internal?`<br>${t.internal} transfer${t.internal===1?"":"s"} between your own accounts skipped (at the bottom).`:"")+
    (t.income?`<br>${t.income} other money-in line${t.income===1?"":"s"} unticked — tick one if it was a friend paying you back.`:"")+
    (t.dups?`<br>${t.dups} already in the app (unticked).`:"");
  $("revAdd").textContent = t.n ? `Add ${t.n} item${t.n===1?"":"s"}` : "Nothing ticked";
  $("revAdd").disabled = !t.n;
}
function renderReview(){
  renderReviewInfo();
  const opts = S.cats.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}${c.fixed?" (fixed)":""}</option>`).join("");
  let html = "", shownHead = false;
  // offer "This is my own account" only where money goes BOTH ways with that account (like savings),
  // never for a landlord you only pay or parents who only pay you
  const dir = {};
  review.forEach(r=>{ if(r.cpKey && r.plain){ (dir[r.cpKey] = dir[r.cpKey] || {i:0,o:0})[r.out?"o":"i"]++; } });
  review.forEach((r,i)=>{
    if(r.internal && !shownHead){ shownHead = true; html += `<div class="dayhead"><span>Between your own accounts · skipped</span></div>`; }
    const d=parseYmd(r.date).toLocaleDateString("en-GB",{weekday:"short",day:"numeric",month:"short"});
    const tag = r.internal ? "own account" : r.dup ? "already added" : !r.out ? (r.tikkie ? "paid back by a friend" : "money in") : (cat(r.cat).fixed ? "fixed cost" : "");
    const both = r.cpKey && dir[r.cpKey] && dir[r.cpKey].i && dir[r.cpKey].o;
    const ownBtn = (r.cpKey && r.plain && (r.internal || both)) ? `<button type="button" class="link sm" data-own="${i}">${r.internal ? "Not my own account" : "This is my own account"}</button>` : "";
    html += `<div class="rv${r.dup||r.internal?" dup":""}">
      <input type="checkbox" data-ri="${i}"${r.on?" checked":""}${r.internal?" disabled":""}>
      <div style="min-width:0"><div class="w">${esc(r.where)}</div><div class="s">${esc(d)}${r.time?" · "+r.time:""}${tag?" · "+tag:""}${r.note?" · "+esc(r.note):""}</div></div>
      <div class="a${r.out?"":" in"}">${r.out?"":"+"}${eur(r.amount)}</div>
      ${r.internal ? "" : `<select data-rc="${i}">${opts}</select>`}${ownBtn?`<div class="ownrow">${ownBtn}</div>`:""}</div>`;
  });
  $("revList").innerHTML = html;
  review.forEach((r,i)=>{ const s=$("revList").querySelector(`[data-rc="${i}"]`); if(s) s.value=S.cats.some(c=>c.id===r.cat)?r.cat:"other"; });
}
function commitReview(){
  let n=0, spent=0, back=0;
  for(const r of review){ if(!r.on) continue;
    const amt = r.out ? round2(r.amount) : -round2(r.amount);
    S.tx.push({id:uid(), date:r.date, time:r.time||"", amount:amt, where:r.where, cat:r.cat, note:r.note||"", src:"import"});
    if(r.out) { remember(r.where, r.cat); spent+=r.amount; } else back+=r.amount;
    n++; }
  // remember which accounts are yours, so later imports of just one account still skip transfers
  for(const r of review){ if(r.acc && !S.ownIbans.includes(r.acc)) S.ownIbans.push(r.acc); }
  save(); $("review").classList.add("hidden"); review=[];
  refresh(); go("list");
  period="all"; document.querySelectorAll("#periodChips .chip").forEach(c=>c.classList.toggle("on",c.dataset.p==="all")); renderList();
  toast(`Added ${n} item${n===1?"":"s"} · ${eur(spent)} spent`+(back?` · ${eur(back)} paid back`:""));
}

/* ---------------- settings ---------------- */
function renderSettings(){
  $("budget").value = S.budget||"";
  $("catEdit").innerHTML = S.cats.map(c=>`<div class="catedit"><i class="dot" style="background:${c.color}"></i>
    <input value="${esc(c.name)}" data-cn="${esc(c.id)}">
    <label class="fx"><input type="checkbox" data-cf="${esc(c.id)}"${c.fixed?" checked":""}>fixed</label>
    ${c.id==="other"?`<span class="xsp"></span>`:`<button type="button" data-cdel="${esc(c.id)}" aria-label="Remove">×</button>`}</div>`).join("");
  $("ownAcc").innerHTML = S.ownIbans.length
    ? `Your own accounts (money moved between them isn't counted): ` + S.ownIbans.map(k=>`<span class="acc">…${esc(k.slice(-4))}<button type="button" data-ownrm="${esc(k)}" aria-label="Forget">×</button></span>`).join(" ")
    : `No own accounts remembered yet. They're picked up when you import a bank file.`;
  $("ver").textContent = "Spending v"+VERSION+" · "+S.tx.length+" items stored on this phone";
}
function download(name, text, type){
  const blob = new Blob([text], {type}); const a=document.createElement("a");
  a.href=URL.createObjectURL(blob); a.download=name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href), 5000);
}

/* ---------------- navigation ---------------- */
const TITLES = {overview:"Overview", list:"Spending", import:"Import", settings:"Settings"};
let view = "overview";
function go(v){
  view = v;
  for(const k of Object.keys(TITLES)) $("v-"+k).classList.toggle("hidden", k!==v);
  document.querySelectorAll(".tabs [data-go]").forEach(b=>b.classList.toggle("on", b.dataset.go===v));
  $("title").textContent = TITLES[v];
  refresh();
  window.scrollTo(0,0);
}
function refresh(){
  if(view==="overview") renderOverview();
  if(view==="list"){ renderCatFilter(); renderList(); }
  if(view==="settings") renderSettings();
}

/* ---------------- events ---------------- */
document.addEventListener("click", e=>{
  const g = e.target.closest("[data-go]"); if(g){ go(g.dataset.go); return; }
  const row = e.target.closest(".tx[data-id]"); if(row){ const t=S.tx.find(x=>x.id===row.dataset.id); if(t) openSheet(t); return; }
  const pc = e.target.closest("#periodChips .chip"); if(pc){ period=pc.dataset.p; document.querySelectorAll("#periodChips .chip").forEach(c=>c.classList.toggle("on",c===pc)); renderList(); return; }
  const fc = e.target.closest("#fCats .chip"); if(fc){ formCat=fc.dataset.c; renderFormCats(); return; }
  const fk = e.target.closest("#fKind .chip"); if(fk){ formKind=fk.dataset.k; renderFormKind(); return; }
  const orm = e.target.closest("[data-ownrm]"); if(orm){ S.ownIbans=S.ownIbans.filter(k=>k!==orm.dataset.ownrm); save(); renderSettings(); return; }
  const cd = e.target.closest("[data-cdel]"); if(cd){
    const id=cd.dataset.cdel, c=cat(id), n=S.tx.filter(t=>t.cat===id).length;
    confirmBox(`Remove "${c.name}"?`+(n?` Its ${n} purchase${n===1?"":"s"} move to Other.`:""), "Remove").then(ok=>{ if(!ok) return;
      S.tx.forEach(t=>{ if(t.cat===id) t.cat="other"; }); S.cats=S.cats.filter(x=>x.id!==id);
      for(const k in S.memory) if(S.memory[k]===id) delete S.memory[k];
      save(); renderSettings(); });
    return;
  }
});
$("fab").addEventListener("click", ()=>openSheet(null));
$("sheetClose").addEventListener("click", closeSheet);
$("sheet").addEventListener("click", e=>{ if(e.target===$("sheet")) closeSheet(); });
$("txForm").addEventListener("submit", saveForm);
$("fWhere").addEventListener("change", ()=>{ if(!editing){ const g=guessCat($("fWhere").value,""); if(g!=="other"||!S.cats.some(c=>c.id===formCat)){ formCat=g; renderFormCats(); } } });
$("fDelete").addEventListener("click", ()=>{
  const id=editing; confirmBox("Delete this purchase?").then(ok=>{ if(!ok) return; S.tx=S.tx.filter(t=>t.id!==id); save(); closeSheet(); refresh(); toast("Deleted"); });
});
$("q").addEventListener("input", renderList);
$("catFilter").addEventListener("change", renderList);

$("impBtn").addEventListener("click", ()=>{ $("impFile").value=""; $("impFile").click(); });
$("impFile").addEventListener("change", ()=>{ const f=$("impFile").files[0]; $("impFile").value=""; if(f) handleImportFile(f); });
$("revClose").addEventListener("click", ()=>$("review").classList.add("hidden"));
$("revList").addEventListener("change", e=>{
  const cb=e.target.closest("[data-ri]"); if(cb){ review[+cb.dataset.ri].on=cb.checked; renderReviewInfo(); return; }
  const sel=e.target.closest("[data-rc]"); if(sel){ review[+sel.dataset.rc].cat=sel.value; }
});
$("revList").addEventListener("click", e=>{
  const b=e.target.closest("[data-own]"); if(!b) return;
  const r=review[+b.dataset.own], key=r.cpKey, makeOwn=!r.internal;
  if(makeOwn){ if(!S.ownIbans.includes(key)) S.ownIbans.push(key); }
  else S.ownIbans = S.ownIbans.filter(k=>k!==key);
  save();
  review.forEach(x=>{ if(x.cpKey===key && x.plain){ x.internal = makeOwn; setDefaultTick(x); } });
  review.sort((a,b)=> (a.internal-b.internal) || b.date.localeCompare(a.date) || (b.time||"").localeCompare(a.time||""));
  renderReview();
  toast(makeOwn ? "Marked as your own account · those transfers are skipped" : "No longer treated as your own account");
});
$("revAll").addEventListener("click", ()=>{ review.forEach(r=>{ if(!r.internal && !r.dup && r.out) r.on=true; }); renderReview(); });
$("revNone").addEventListener("click", ()=>{ review.forEach(r=>r.on=false); renderReview(); });
$("revAdd").addEventListener("click", commitReview);

$("budget").addEventListener("change", ()=>{ S.budget = Math.max(0, parseAmount($("budget").value)||0); save(); toast("Budget set to "+eur0(S.budget)); });
$("catEdit").addEventListener("change", e=>{
  const f=e.target.closest("[data-cf]"); if(f){ const c=S.cats.find(x=>x.id===f.dataset.cf); if(c){ c.fixed=f.checked; save();
    toast(f.checked ? `"${c.name}" now left out of the weekly budget and charts` : `"${c.name}" counts in the weekly budget again`); } return; }
  const i=e.target.closest("[data-cn]"); if(!i) return; const c=S.cats.find(x=>x.id===i.dataset.cn); if(c && i.value.trim()){ c.name=i.value.trim(); save(); } });
$("addCat").addEventListener("click", ()=>{ const id="c"+Date.now().toString(36); S.cats.splice(S.cats.length-1,0,{id,name:"New category",color:COLORS[S.cats.length%COLORS.length]}); save(); renderSettings();
  const inp=$("catEdit").querySelector(`[data-cn="${id}"]`); if(inp){ inp.focus(); inp.select(); } });
$("expJson").addEventListener("click", ()=>download("spending-backup-"+ymd(new Date())+".json", JSON.stringify(S,null,1), "application/json"));
$("impJson").addEventListener("click", ()=>{ $("impJsonFile").value=""; $("impJsonFile").click(); });
$("impJsonFile").addEventListener("change", async ()=>{
  const f=$("impJsonFile").files[0]; $("impJsonFile").value=""; if(!f) return;
  try{ const p=JSON.parse(await f.text()); if(!p || !Array.isArray(p.tx)) throw 0;
    const ok = await confirmBox(`Replace everything with this backup (${p.tx.length} purchases)?`, "Restore"); if(!ok) return;
    localStorage.setItem(KEY, JSON.stringify(p)); S=load(); save(); refresh(); toast("Backup restored");
  }catch(e){ toast("That isn't a valid backup file"); }
});
$("expCsv").addEventListener("click", ()=>{
  const q = v=>`"${String(v??"").replace(/"/g,'""')}"`;
  const lines = [["Date","Time","Where","Category","Amount (EUR)","Type","Note"].map(q).join(";")]
    .concat(sorted(S.tx).reverse().map(t=>[t.date,t.time,t.where,cat(t.cat).name,t.amount.toFixed(2).replace(".",","),
      t.amount<0?"Paid back":(isFixed(t)?"Fixed":"Spent"),t.note].map(q).join(";")));
  download("spending-"+ymd(new Date())+".csv", "﻿"+lines.join("\r\n"), "text/csv");
});
$("wipe").addEventListener("click", ()=>confirmBox("Delete ALL purchases and settings on this phone? This can't be undone.","Delete all").then(ok=>{ if(!ok) return; S=blank(); save(); refresh(); toast("All data deleted"); }));

// install prompt (Android Chrome)
let deferredPrompt=null;
window.addEventListener("beforeinstallprompt", e=>{ e.preventDefault(); deferredPrompt=e; $("installBtn").classList.remove("hidden"); });
$("installBtn").addEventListener("click", async ()=>{ if(!deferredPrompt) return; deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt=null; $("installBtn").classList.add("hidden"); });
window.addEventListener("appinstalled", ()=>$("installBtn").classList.add("hidden"));

let rz; window.addEventListener("resize", ()=>{ clearTimeout(rz); rz=setTimeout(()=>{ if(view==="overview") renderOverview(); },150); });
document.addEventListener("visibilitychange", ()=>{ if(!document.hidden) refresh(); });

if("serviceWorker" in navigator && location.protocol==="https:"){ navigator.serviceWorker.register("sw.js").catch(()=>{}); }

go("overview");
