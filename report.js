"use strict";
/* PDF report: built entirely on the phone with jsPDF (vendor/jspdf.umd.min.js).
   Shows totals, charts and breakdowns only — no account numbers, IBANs or notes. */

const REPORT_LIB = "vendor/jspdf.umd.min.js";
const RC = { // report colours (RGB)
  ink:[17,24,39], muted:[107,114,128], line:[229,231,235], soft:[243,244,246],
  accent:[15,118,110], accentSoft:[204,251,241], over:[194,65,12], prev:[182,188,198], good:[21,128,61]
};
function hexRgb(h){ const m=String(h||"").match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i); return m ? [parseInt(m[1],16),parseInt(m[2],16),parseInt(m[3],16)] : RC.muted; }
// jsPDF's built-in font only knows WinAnsi characters: tidy up spaces and minus signs
function pdfText(s){ return String(s??"").replace(/[   ]/g," ").replace(/−/g,"-").replace(/[–—]/g,"-").replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/[^\x20-\x7E¡-ÿ€·]/g,""); }
function peur(n){ return pdfText(eur(n)); }
function peur0(n){ return pdfText(eur0(n)); }
function longDate(d){ return d.toLocaleDateString("en-GB",{day:"numeric", month:"long", year:"numeric"}); }

async function buildReport(fromS, toS){
  if(!window.jspdf) await loadScript(REPORT_LIB);
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({unit:"mm", format:"a4"});
  const PW=210, PH=297, M=16, CW=PW-2*M, TOP=22, BOTTOM=PH-16;
  const from=parseYmd(fromS), to=parseYmd(toS);
  const period = `${longDate(from)} - ${longDate(to)}`;
  let y = 0, page = 1;

  const col = (c, kind="text") => kind==="fill" ? doc.setFillColor(...c) : kind==="draw" ? doc.setDrawColor(...c) : doc.setTextColor(...c);
  const font = (size, style="normal", c=RC.ink) => { doc.setFont("helvetica", style); doc.setFontSize(size); col(c); };
  const text = (s, x, yy, opt) => doc.text(pdfText(s), x, yy, opt);
  const hline = (yy, c=RC.line) => { col(c,"draw"); doc.setLineWidth(0.25); doc.line(M, yy, PW-M, yy); };
  const runningHead = () => { font(8,"normal",RC.muted); text("Spending report", M, 11); text(period, PW-M, 11, {align:"right"}); hline(13.5); };
  const newPage = () => { doc.addPage(); page++; runningHead(); y = TOP; };
  const ensure = h => { if(y + h > BOTTOM) newPage(); };
  const section = (title, sub) => {
    ensure(22); y += 4;
    font(13,"bold"); text(title, M, y); y += 2;
    if(sub){ font(8.5,"normal",RC.muted); text(sub, M, y+4.5); y += 5; }
    y += 5;
  };

  /* ---- numbers for the period ---- */
  const items = S.tx.filter(t=>t.date>=fromS && t.date<=toS);
  const variable = sumRange(fromS, toS), fixed = fixedRange(fromS, toS), back = paidBackRange(fromS, toS);
  const spentGross = items.filter(t=>t.amount>0 && !isFixed(t)).reduce((s,t)=>s+t.amount,0);
  const nBuys = items.filter(t=>t.amount>0).length;
  const days = Math.round((to-from)/86400000)+1;
  const perWeek = variable/(days/7), perMonth = variable/(days/30.44), perDay = variable/days;

  const months=[];
  for(let a=new Date(from.getFullYear(), from.getMonth(), 1); a<=to; a=new Date(a.getFullYear(), a.getMonth()+1, 1)){
    const e=new Date(a.getFullYear(), a.getMonth()+1, 0);
    const aS = ymd(a)<fromS ? fromS : ymd(a), eS = ymd(e)>toS ? toS : ymd(e);
    months.push({start:a, aS, eS, partial: aS!==ymd(a) || eS!==ymd(e),
      variable:sumRange(aS,eS), fixed:fixedRange(aS,eS), back:paidBackRange(aS,eS), n:S.tx.filter(t=>t.date>=aS && t.date<=eS && t.amount>0).length});
  }
  const weeks=[];
  for(let m=monday(from); m<=to; m=addDays(m,7)){
    const aS = ymd(m)<fromS ? fromS : ymd(m), eS = ymd(addDays(m,6))>toS ? toS : ymd(addDays(m,6));
    weeks.push({mon:m, aS, eS, partial: aS!==ymd(m) || eS!==ymd(addDays(m,6)), v:sumRange(aS,eS)});
  }
  const cats = S.cats.filter(c=>!c.fixed).map(c=>({c, v:items.filter(t=>t.cat===c.id).reduce((s,t)=>s+t.amount,0)}))
    .filter(r=>Math.abs(r.v)>0.004).sort((a,b)=>b.v-a.v);
  const places = {}; for(const t of items){ if(t.amount<=0 || isFixed(t)) continue; const k=t.where||"(no place)"; (places[k]=places[k]||{n:0,s:0}); places[k].n++; places[k].s+=t.amount; }
  const topPlaces = Object.entries(places).sort((a,b)=>b[1].s-a[1].s).slice(0,10);

  /* ---- page 1: title + summary ---- */
  col(RC.accent,"fill"); doc.rect(0,0,PW,4,"F");
  font(22,"bold"); text("Spending report", M, 22);
  font(11,"normal",RC.muted); text(period, M, 29);
  font(8.5,"normal",RC.muted); text(`Made on ${longDate(today())} · ${days} days · ${nBuys} purchases`, M, 35);
  y = 44;

  // summary tiles
  const tiles = [
    ["Day-to-day spending", peur(variable), back>0 ? `after ${peur(back)} paid back by friends` : "everything except fixed costs"],
    ["Rent & bills (fixed)", peur(fixed), "not in the averages below"],
    ["Average per week", peur(perWeek), S.budget>0 ? `goal ${peur0(S.budget)} a week` : `about ${peur(perDay)} a day`],
    ["Average per month", peur(perMonth), S.monthGoal>0 ? `goal ${peur0(S.monthGoal)} a month` : `${months.length} month${months.length===1?"":"s"} in this report`],
  ];
  const tw=(CW-6)/2, th=24;
  tiles.forEach((t,i)=>{
    const x = M + (i%2)*(tw+6), yy = y + Math.floor(i/2)*(th+5);
    col(RC.soft,"fill"); doc.roundedRect(x, yy, tw, th, 2.5, 2.5, "F");
    font(8.5,"bold",RC.muted); text(t[0].toUpperCase(), x+5, yy+7);
    font(17,"bold",RC.ink); text(t[1], x+5, yy+15.5);
    font(8,"normal",RC.muted); text(t[2], x+5, yy+20.5);
  });
  y += 2*(th+5) + 2;
  font(9,"normal",RC.ink);
  text(`In total, including rent & bills: ${peur(variable+fixed)}.` + (spentGross>variable+0.004 ? ` You paid ${peur(spentGross)} at the till; friends paid back ${peur(back)}.` : ""), M, y+3);
  y += 8;

  /* ---- chart helper ---- */
  function bars(x, yy, w, h, labels, values, goal, opts={}){
    const maxV = Math.max(1, goal||0, ...values)*1.08;
    const raw = maxV/4, p = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1,2,2.5,5,10].map(k=>k*p).find(s=>s>=raw) || 10*p, top = step*Math.ceil(maxV/step);
    const L=12, B=7, cw=w-L, chh=h-B, gw=cw/labels.length, bw=Math.min(14, gw*0.62);
    const Y = v => yy + chh - (v/top)*chh;
    font(7,"normal",RC.muted);
    for(let v=0; v<=top+0.001; v+=step){ col(RC.line,"draw"); doc.setLineWidth(0.2); doc.line(x+L, Y(v), x+w, Y(v)); text(v>=1000?(Math.round(v/100)/10)+"k":String(Math.round(v)), x+L-2, Y(v)+1.2, {align:"right"}); }
    const every = Math.ceil(labels.length / Math.max(1, Math.floor(cw/11)));
    values.forEach((v,i)=>{
      const cx = x+L+gw*i+gw/2, hh = Math.max(v>0?0.6:0, (Math.max(0,v)/top)*chh);
      col(goal>0 && v>goal ? RC.over : (opts.dim && opts.dim(i) ? RC.prev : RC.accent), "fill");
      if(hh>0) doc.rect(cx-bw/2, yy+chh-hh, bw, hh, "F");
      if(opts.values && v>0){ font(6.5,"bold",RC.ink); text(peur0(v), cx, yy+chh-hh-1.5, {align:"center"}); }
      if(i%every===0 || i===labels.length-1){ font(7,"normal",RC.muted); text(labels[i], cx, yy+h-1.5, {align:"center"}); }
    });
    if(goal>0){ col(RC.ink,"draw"); doc.setLineWidth(0.35); doc.setLineDashPattern([1.5,1.2],0); doc.line(x+L, Y(goal), x+w, Y(goal)); doc.setLineDashPattern([],0);
      font(7,"bold",RC.ink); text("goal "+peur0(goal), x+w, Y(goal)-1.3, {align:"right"}); }
  }
  function legend(yy, entries){
    let x = M; font(7.5,"normal",RC.muted);
    for(const [c,label] of entries){ col(c,"fill"); doc.rect(x, yy-2.4, 3, 3, "F"); text(label, x+4.5, yy); x += 9 + doc.getTextWidth(pdfText(label)); }
  }

  /* ---- monthly chart ---- */
  section("Spending per month", "Day-to-day spending. Rent & bills are listed separately in the table below.");
  ensure(62);
  bars(M, y, CW, 52, months.map(m=>m.start.toLocaleDateString("en-GB",{month:"short"})+(m.partial?"*":"")), months.map(m=>m.variable), S.monthGoal||0, {values:true});
  y += 56;
  legend(y, [[RC.accent,"Within goal"], [RC.over,"Over goal"]].slice(0, S.monthGoal>0?2:1));
  if(months.some(m=>m.partial)){ font(7.5,"normal",RC.muted); text("* part of the month only", PW-M, y, {align:"right"}); }
  y += 6;

  /* ---- weekly chart ---- */
  section("Spending per week", weeks.length>1 ? `Average ${peur(perWeek)} a week. Weeks start on Monday.` : "");
  ensure(56);
  bars(M, y, CW, 46, weeks.map(w=>w.mon.getDate()+"/"+(w.mon.getMonth()+1)+(w.partial?"*":"")), weeks.map(w=>w.v), S.budget||0);
  y += 50;
  legend(y, [[RC.accent,"Within goal"], [RC.over,"Over goal"]].slice(0, S.budget>0?2:1));
  if(weeks.length>1){
    const full = weeks.filter(w=>!w.partial);
    if(full.length){ const hi=full.reduce((a,b)=>b.v>a.v?b:a), lo=full.reduce((a,b)=>b.v<a.v?b:a);
      font(7.5,"normal",RC.muted); text(`Highest week ${peur(hi.v)} (${shortDate(hi.mon)}) · lowest ${peur(lo.v)} (${shortDate(lo.mon)})`, PW-M, y, {align:"right"}); }
  }
  y += 6;

  /* ---- monthly breakdown table ---- */
  section("Month by month");
  const cols = [ {t:"Month", x:M, a:"left"}, {t:"Day-to-day", x:M+68, a:"right"}, {t:"vs month before", x:M+99, a:"right"},
                 {t:"Rent & bills", x:M+126, a:"right"}, {t:"Paid back", x:M+148, a:"right"}, {t:"Total", x:PW-M, a:"right"} ];
  const tableHead = () => { font(7.5,"bold",RC.muted); cols.forEach(c=>text(c.t.toUpperCase(), c.x, y, {align:c.a})); y += 2; hline(y); y += 5; };
  ensure(20); tableHead();
  months.forEach((m,i)=>{
    if(y+8 > BOTTOM){ newPage(); tableHead(); }
    const prev = months[i-1], d = prev && !prev.partial && !m.partial ? m.variable-prev.variable : null;
    font(9.5,"bold",RC.ink); text(m.start.toLocaleDateString("en-GB",{month:"long", year:"numeric"})+(m.partial?"*":""), cols[0].x, y);
    font(9.5,"normal",RC.ink); text(peur(m.variable), cols[1].x, y, {align:"right"});
    if(d!==null){ font(9,"normal", d>0?RC.over:RC.good); text((d>0?"+":"-")+peur(Math.abs(d)).replace(/^€ ?/,"€ "), cols[2].x, y, {align:"right"}); }
    else { font(9,"normal",RC.muted); text("-", cols[2].x, y, {align:"right"}); }
    font(9.5,"normal",RC.ink); text(m.fixed>0?peur(m.fixed):"-", cols[3].x, y, {align:"right"});
    text(m.back>0?peur(m.back):"-", cols[4].x, y, {align:"right"});
    font(9.5,"bold",RC.ink); text(peur(m.variable+m.fixed), cols[5].x, y, {align:"right"});
    y += 3; hline(y, RC.soft); y += 5;
  });
  font(9.5,"bold",RC.ink); text("Whole period", cols[0].x, y);
  text(peur(variable), cols[1].x, y, {align:"right"}); text(fixed>0?peur(fixed):"-", cols[3].x, y, {align:"right"});
  text(back>0?peur(back):"-", cols[4].x, y, {align:"right"}); text(peur(variable+fixed), cols[5].x, y, {align:"right"});
  y += 4;
  if(months.some(m=>m.partial)){ font(7.5,"normal",RC.muted); text("* only part of this month falls inside the report period", M, y+3); y += 4; }
  y += 4;

  /* ---- categories ---- */
  section("Where the money went", "Day-to-day spending by category, with each category's share.");
  const cmx = Math.max(1, ...cats.map(r=>r.v));
  const catRow = (r) => {
    ensure(14);
    col(hexRgb(r.c.color),"fill"); doc.circle(M+1.6, y-1.2, 1.4, "F");
    font(9.5,"normal",RC.ink); text(r.c.name, M+5, y);
    const share = variable>0 ? Math.round(r.v/variable*100) : 0;
    font(8.5,"normal",RC.muted); text(share+"%", M+92, y, {align:"right"});
    font(9.5,"bold",RC.ink); text(peur(r.v), PW-M, y, {align:"right"});
    col(RC.soft,"fill"); doc.rect(M+96, y-2.6, 56, 3, "F");
    col(hexRgb(r.c.color),"fill"); doc.rect(M+96, y-2.6, Math.max(0,r.v)/cmx*56, 3, "F");
    // the main places behind this category
    const pl = {}; for(const t of items){ if(t.cat!==r.c.id || t.amount<=0) continue; const k=t.where||"(no name)"; pl[k]=(pl[k]||0)+t.amount; }
    const top = Object.entries(pl).sort((a,b)=>b[1]-a[1]).slice(0, r.c.id==="other"?5:3);
    if(top.length){
      y += 4.2; font(7.5,"normal",RC.muted);
      const line = top.map(([k,v])=>`${k.length>26?k.slice(0,25)+"...":k} ${peur0(v)}`).join("  ·  ");
      const lines = doc.splitTextToSize(pdfText(line), CW-6);
      lines.slice(0,2).forEach((ln,i)=>{ doc.text(ln, M+5, y+i*3.6); });
      y += (Math.min(lines.length,2)-1)*3.6;
    }
    y += 7;
  };
  if(cats.length) cats.forEach(catRow); else { font(9,"normal",RC.muted); text("No day-to-day spending in this period.", M, y); y += 7; }
  if(weeks.length>1 && cats.length){ font(8,"normal",RC.muted); y += 1; text("Per week on average: "+cats.slice(0,4).map(r=>`${r.c.name} ${peur(r.v/(days/7))}`).join(" · "), M, y); y += 6; }

  /* ---- each month: categories ---- */
  if(months.length>1){
    section("Each month by category");
    for(const m of months){
      const mc = S.cats.filter(c=>!c.fixed).map(c=>({c, v:S.tx.filter(t=>t.cat===c.id && t.date>=m.aS && t.date<=m.eS).reduce((s,t)=>s+t.amount,0)}))
        .filter(r=>Math.abs(r.v)>0.004).sort((a,b)=>b.v-a.v);
      ensure(14 + Math.min(mc.length,8)*5.2);
      font(10,"bold",RC.ink); text(m.start.toLocaleDateString("en-GB",{month:"long", year:"numeric"})+(m.partial?"*":""), M, y);
      font(9,"normal",RC.muted); text(`${peur(m.variable)} · ${m.n} purchase${m.n===1?"":"s"}`, PW-M, y, {align:"right"});
      y += 5;
      const mmx = Math.max(1, ...mc.map(r=>r.v));
      mc.slice(0,8).forEach(r=>{
        col(hexRgb(r.c.color),"fill"); doc.circle(M+1.4, y-1.1, 1.1, "F");
        font(8.5,"normal",RC.ink); text(r.c.name, M+4.5, y);
        col(RC.soft,"fill"); doc.rect(M+52, y-2.2, 90, 2.4, "F");
        col(hexRgb(r.c.color),"fill"); doc.rect(M+52, y-2.2, Math.max(0,r.v)/mmx*90, 2.4, "F");
        font(8.5,"normal",RC.ink); text(peur(r.v), PW-M, y, {align:"right"});
        y += 5.2;
      });
      if(!mc.length){ font(8.5,"normal",RC.muted); text("No day-to-day spending.", M+4.5, y); y += 5.2; }
      y += 4;
    }
  }

  /* ---- top places ---- */
  if(topPlaces.length){
    section("Top places", "Where you spent the most (rent excluded).");
    topPlaces.forEach(([k,v],i)=>{
      ensure(7);
      font(9.5,"normal",RC.muted); text(String(i+1), M+3, y, {align:"right"});
      font(9.5,"normal",RC.ink); text(k.length>48?k.slice(0,47)+"...":k, M+7, y);
      font(8.5,"normal",RC.muted); text(`${v.n}x`, M+140, y, {align:"right"});
      font(9.5,"bold",RC.ink); text(peur(v.s), PW-M, y, {align:"right"});
      y += 3; hline(y, RC.soft); y += 4;
    });
  }

  /* ---- footer on every page ---- */
  const pages = doc.getNumberOfPages();
  for(let i=1;i<=pages;i++){
    doc.setPage(i); font(7.5,"normal",RC.muted);
    text("Made with Spending · amounts in euro · no bank details included", M, PH-8);
    text(`Page ${i} of ${pages}`, PW-M, PH-8, {align:"right"});
  }
  return doc;
}

/* ---- UI on the Trends tab ---- */
function initReportCard(){
  const from=$("repFrom"), to=$("repTo");
  const setRange = k => {
    const t = today(); let d;
    if(k==="month") d = new Date(t.getFullYear(), t.getMonth(), 1);
    else if(k==="3m") d = new Date(t.getFullYear(), t.getMonth()-2, 1);
    else if(k==="year") d = new Date(t.getFullYear(), 0, 1);
    else d = firstDate() ? parseYmd(firstDate()) : new Date(t.getFullYear(), t.getMonth(), 1);
    from.value = ymd(d);
    document.querySelectorAll("#repQuick .chip").forEach(c=>c.classList.toggle("on", c.dataset.rq===k));
  };
  const showTo = () => { to.textContent = longDate(today()); from.max = ymd(today()); };
  showTo();
  if(!from.value) setRange("all");
  $("repQuick").addEventListener("click", e=>{ const c=e.target.closest("[data-rq]"); if(c) setRange(c.dataset.rq); });
  from.addEventListener("change", ()=>document.querySelectorAll("#repQuick .chip").forEach(c=>c.classList.remove("on")));
  const make = async (btn, label, share) => {
    const fromS = from.value, toS = ymd(today());
    showTo();
    if(!fromS){ toast("Pick a start date"); return; }
    if(fromS > toS){ toast("The start date is after today"); return; }
    if(!S.tx.some(t=>t.date>=fromS && t.date<=toS)){ toast("Nothing recorded in that period"); return; }
    btn.disabled=true; btn.textContent="Making your PDF…";
    try{
      const doc = await buildReport(fromS, toS);
      const name = `Spending report ${fromS} to ${toS}.pdf`;
      if(share){
        const file = new File([doc.output("blob")], name, {type:"application/pdf"});
        try{ await navigator.share({files:[file], title:"Spending report"}); }
        catch(e){ if(e && e.name!=="AbortError"){ doc.save(name); toast("PDF saved to your downloads"); } }
      } else { doc.save(name); toast("PDF saved to your downloads"); }
    }catch(e){ toast("Couldn't make the PDF. Please try again."); }
    finally{ btn.disabled=false; btn.textContent=label; }
  };
  $("repBtn").addEventListener("click", ()=>make($("repBtn"), "Download PDF", false));
  let canShareFiles = false;
  try{ canShareFiles = typeof File==="function" && !!navigator.canShare && navigator.canShare({files:[new File(["x"],"x.pdf",{type:"application/pdf"})]}); }catch(e){}
  $("repShare").classList.toggle("hidden", !canShareFiles);
  $("repShare").addEventListener("click", ()=>make($("repShare"), "Share PDF", true));
}
