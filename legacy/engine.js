// Scheduling engine: section parsing, timetable solving, plan validation, auto-planning.
const season = t => t[0];
const termName = t => ({F:'Fall 20',W:'Winter 20',S:'Summer 20'})[t[0]]+t.slice(1);
function parseMeet(s){
  const out=[]; if(!s) return out;
  for(let part of s.split(';')){
    const alt=part.endsWith('~'); if(alt) part=part.slice(0,-1);
    const m=part.match(/^([MTWRF]+) (\d\d):(\d\d)-(\d\d):(\d\d)$/); if(!m) continue;
    for(const d of m[1]) out.push({d,s:+m[2]*60+ +m[3],e:+m[4]*60+ +m[5],alt});
  }
  return out;
}
const _opt={};
// All lecture+lab combinations for a course in a season.
function options(code,se){
  const k=code+se; if(_opt[k]) return _opt[k];
  const sc=SCHED[code]&&SCHED[code][se]; if(!sc) return _opt[k]=null;
  const L=sc.L.map(x=>{const p=x.split('|');return {sec:p[0],crn:p[1],prof:p[2],raw:p[3],m:parseMeet(p[3])}});
  const B=(sc.B||[]).map(x=>{const p=x.split('|');return {sec:p[0],crn:p[1],raw:p[2],m:parseMeet(p[2])}});
  const out=[];
  for(const l of L){ if(B.length) for(const b of B) out.push({code,lec:l,lab:b,m:l.m.concat(b.m)}); else out.push({code,lec:l,lab:null,m:l.m}); }
  return _opt[k]=out.filter(o=>!selfClash(o.m));
}
function selfClash(m){for(let i=0;i<m.length;i++)for(let j=i+1;j<m.length;j++)if(hit(m[i],m[j]))return true;return false}
const hit=(a,b)=>a.d===b.d&&a.s<b.e&&b.s<a.e;
const clash=(A,B)=>A.some(a=>B.some(b=>hit(a,b)));
// Find one clash-free choice of sections for the courses, or null.
function solveTerm(codes,se,pin){
  const list=codes.map(c=>{let o=options(c,se); const p=pin&&pin[c]; if(o&&p){const f=o.filter(x=>x.lec.sec===p[0]&&(!p[1]||!x.lab||x.lab.sec===p[1])); if(f.length) o=f;} return o;}).filter(Boolean).sort((a,b)=>a.length-b.length);
  const pick=[];
  (function go(i){
    if(i===list.length) return true;
    for(const o of list[i]){ if(pick.every(p=>!clash(p.m,o.m))){pick.push(o); if(go(i+1)) return true; pick.pop();} }
    return false;
  })(0);
  if(pick.length!==list.length) return null;
  const res={}; pick.forEach(p=>res[p.code]=p); return res;
}
// Pairs of courses that can never share a term.
function clashPairs(codes,se,pin){
  const out=[];
  for(let i=0;i<codes.length;i++)for(let j=i+1;j<codes.length;j++) if(options(codes[i],se)&&options(codes[j],se)&&!solveTerm([codes[i],codes[j]],se,pin)) out.push([codes[i],codes[j]]);
  return out;
}
function active(st){ return Object.keys(COURSES).filter(c=>COURSES[c].g!=='te'||st.te.includes(c)); }
function inTerm(st,t){ return active(st).filter(c=>st.at[c]===t); }
const ti = t => t==='done'?-1:TERMS.indexOf(t);
function chBefore(st,t){ return active(st).filter(c=>st.at[c]&&ti(st.at[c])<ti(t)).reduce((s,c)=>s+COURSES[c].ch,0); }
function offered(code,se){ const c=COURSES[code]; if(c.flex||c.g==='y1'||se==='S') return true; return !!(SCHED[code]&&SCHED[code][se]); }
// Problems with one course sitting in term t.
function courseIssues(st,code,t){
  const c=COURSES[code], out=[];
  if(!offered(code,season(t))) out.push('is not offered in '+(season(t)==='F'?'Fall':'Winter')+' on the 2026-27 schedule');
  for(const p of c.pre||[]){ const a=st.at[p]; if(!a||ti(a)>=ti(t)) out.push('needs '+p+' first'); }
  for(const p of c.co||[]){ const a=st.at[p]; if(!a||ti(a)>ti(t)) out.push('needs '+p+' before or with it'); }
  if(c.minCH&&chBefore(st,t)<c.minCH) out.push('needs '+c.minCH+' credit hours earned first');
  return out;
}
function termReport(st,t){
  const codes=inTerm(st,t), se=season(t), pin=(st.pin||{})[t];
  const ch=codes.reduce((s,c)=>s+COURSES[c].ch,0);
  const issues=[]; codes.forEach(c=>courseIssues(st,c,t).forEach(m=>issues.push(c+' '+m)));
  const timed=codes.filter(c=>options(c,se));
  let sol=solveTerm(timed,se,pin);
  if(!sol){
    const pairs=clashPairs(timed,se,pin);
    if(pairs.length) pairs.forEach(p=>issues.push(p[0]+' and '+p[1]+' overlap in every section'));
    else issues.push('No clash-free combination of sections for these courses');
    // show what we can: drop courses until solvable
    const keep=timed.slice(); while(keep.length&&!(sol=solveTerm(keep,se,pin))) keep.pop();
  }
  return {codes,ch,issues,sol:sol||{}};
}
// Longest remaining prerequisite chain hanging off each course (bigger = more urgent).
function heights(st){
  const act=active(st), dep={}; act.forEach(c=>dep[c]=[]);
  act.forEach(c=>(COURSES[c].pre||[]).concat(COURSES[c].co||[]).forEach(p=>{if(dep[p])dep[p].push(c)}));
  const h={}; const f=c=>h[c]!==undefined?h[c]:(h[c]=1+Math.max(0,...dep[c].map(f)));
  act.forEach(f); return h;
}
// One greedy pass: fill terms in order, most urgent courses first (with random jitter).
function greedy(st,maxCH,from,h,rnd){
  const pr={}; const j=rnd()*3; active(st).forEach(c=>{const s=SCHED[c]; pr[c]=h[c]+rnd()*j+(s&&!(s.F&&s.W)?1:0)-(COURSES[c].g==='comp'?0.5:0);});
  for(let i=TERMS.indexOf(from);i<TERMS.length;i++){
    const t=TERMS[i], se=season(t); if(se==='S') continue; const pin=(st.pin||{})[t];
    const left=active(st).filter(c=>!st.at[c]); if(!left.length) break;
    left.sort((a,b)=>pr[b]-pr[a]);
    let changed=true;
    while(changed){ changed=false;
      for(const c of left){ if(st.at[c]) continue;
        const cur=inTerm(st,t), ch=cur.reduce((s,x)=>s+COURSES[x].ch,0);
        if(ch+COURSES[c].ch>maxCH) continue;
        st.at[c]=t;
        if(courseIssues(st,c,t).length||!solveTerm(cur.concat(c).filter(x=>options(x,se)),se,pin)){ delete st.at[c]; continue; }
        changed=true;
      }
    }
  }
  return st;
}
function score(st,from){
  const act=active(st); let last=-1, un=0;
  act.forEach(c=>{ if(!st.at[c]) un++; else last=Math.max(last,ti(st.at[c])); });
  let s=un*1000+last*100;
  const cap=st.at['MECH 4860']; if(cap&&REG.indexOf(TERMS[last])-REG.indexOf(cap)>1) s+=250; // capstone belongs in the final year
  for(let i=TERMS.indexOf(from);i<=last;i++){ if(TERMS[i][0]==='S') continue; const ch=inTerm(st,TERMS[i]).reduce((a,c)=>a+COURSES[c].ch,0); s+=ch*ch/400; }
  return s;
}
const _feas=new Map();
function feasible(codes,t,pin){
  const se=season(t); if(se==='S') return true;
  const timed=codes.filter(c=>options(c,se)).sort(); const k=(pin?t:se)+'|'+timed.join(',');
  if(!_feas.has(k)) _feas.set(k,!!solveTerm(timed,se,pin)); return _feas.get(k);
}
// Cost of a whole plan: rule breaks dominate, then finishing term, then evenness of load.
function cost(st,from,maxCH){
  let bad=0,last=-1; const act=active(st), by={};
  for(const c of act){ const t=st.at[c]; if(!t){bad+=3;continue;} if(t==='done') continue; (by[t]=by[t]||[]).push(c); last=Math.max(last,ti(t)); bad+=courseIssues(st,c,t).length; }
  let s=0;
  for(const t in by){ if(t[0]==='S') continue; const ch=by[t].reduce((a,c)=>a+COURSES[c].ch,0); if(ch>maxCH) bad+=Math.ceil((ch-maxCH)/3); if(!feasible(by[t],t,(st.pin||{})[t])) bad++; if(ti(t)>=ti(from)) s+=ch*ch/400; }
  const cap=st.at['MECH 4860']; if(cap&&cap!=='done'&&REG.indexOf(TERMS[last])-REG.indexOf(cap)>1) bad++;
  return bad*1000+REG.indexOf(TERMS[last])*100+s;
}
// Place every unplaced course: greedy start, then simulated annealing over course-to-term moves.
// Courses already sitting in a term stay where they are.
function autoPlan(st,maxCH,from,iters){
  from=from||'W27'; const h=heights(st); let seed=7;
  const rnd=()=>{seed=(seed*1103515245+12345)&0x7fffffff;return seed/0x7fffffff};
  const free=active(st).filter(c=>!st.at[c]);
  let best=null,bs=1e9;
  for(let k=0;k<40;k++){ const c={at:Object.assign({},st.at),te:st.te,max:st.max,pin:st.pin}; greedy(c,maxCH,from,h,k?rnd:()=>0.5); const sc=cost(c,from,maxCH); if(sc<bs){bs=sc;best=c;} }
  const terms=REG.slice(REG.indexOf(from)); let cur=best, cs=bs; best={at:Object.assign({},cur.at)};
  const N=iters||12000;
  for(let k=0;k<N&&free.length;k++){
    const T=60*(1-k/N)+0.5, c=free[Math.floor(rnd()*free.length)], old=cur.at[c];
    let c2=null, old2;
    if(rnd()<0.3){ c2=free[Math.floor(rnd()*free.length)]; old2=cur.at[c2]; if(c2===c||old2===old){c2=null;} }
    if(c2){ cur.at[c]=old2; cur.at[c2]=old; } else { const li=Math.min(terms.length,REG.indexOf(TERMS[Math.max(...free.map(x=>ti(cur.at[x]||'W31')))])-REG.indexOf(from)+1); cur.at[c]=terms[Math.floor(rnd()*li)]; }
    const ns=cost(cur,from,maxCH);
    if(ns<=cs||rnd()<Math.exp((cs-ns)/T)){ cs=ns; if(cs<bs){bs=cs;best={at:Object.assign({},cur.at)};} }
    else { cur.at[c]=old; if(c2) cur.at[c2]=old2; }
  }
  st.at=best.at; return st;
}
// Try to finish by term `end`: anneal with every free course confined to terms up to `end`. Returns true if a clean plan was found.
function tighten(st,maxCH,from,end,free,N,seed){
  const terms=REG.slice(REG.indexOf(from),REG.indexOf(end)+1); if(!terms.length) return false;
  const rnd=()=>{seed=(seed*1103515245+12345)&0x7fffffff;return seed/0x7fffffff};
  const at=Object.assign({},st.at), w={at,te:st.te,max:st.max,pin:st.pin};
  free.forEach(c=>{ if(!at[c]||ti(at[c])>ti(end)) at[c]=terms[Math.floor(rnd()*terms.length)]; });
  let cs=cost(w,from,maxCH);
  for(let k=0;k<N&&cs>=1000;k++){
    const T=700*(1-k/N)+40, c=free[Math.floor(rnd()*free.length)], old=at[c]; let c2=null,old2;
    if(rnd()<0.35){ c2=free[Math.floor(rnd()*free.length)]; old2=at[c2]; if(c2===c||old2===old) c2=null; }
    if(c2){ at[c]=old2; at[c2]=old; } else at[c]=terms[Math.floor(rnd()*terms.length)];
    const ns=cost(w,from,maxCH);
    if(ns<=cs||rnd()<Math.exp((cs-ns)/T)) cs=ns; else { at[c]=old; if(c2) at[c2]=old2; }
  }
  if(cs>=1000) return false;
  // polish the load balance without breaking anything
  for(let k=0;k<3000;k++){ const c=free[Math.floor(rnd()*free.length)], old=at[c]; at[c]=terms[Math.floor(rnd()*terms.length)]; const ns=cost(w,from,maxCH); if(ns<cs) cs=ns; else at[c]=old; }
  st.at=at; return true;
}
// Full planner: get any clean plan, then keep pulling the finish line one term earlier while a clean plan exists.
function planBest(st,maxCH,from,effort){
  from=from||'W27'; const free=active(st).filter(c=>!st.at[c]); if(!free.length) return st;
  autoPlan(st,maxCH,from,4000);
  for(let guard=0;guard<4;guard++){
    const g=gradTerm(st); if(!g) break; const prev=REG[REG.indexOf(g)-1]; if(!prev||REG.indexOf(prev)<REG.indexOf(from)) break;
    let ok=false; for(let s=1;s<=(effort||2)&&!ok;s++) ok=tighten(st,maxCH,from,prev,free,30000,s*977+guard);
    if(!ok) break;
  }
  return st;
}
function fresh(){ const st={at:{},te:DEFAULT_TE.slice(),max:18,pin:JSON.parse(JSON.stringify(MINE.pin))};
  MINE.done.forEach(c=>st.at[c]='done'); MINE.F26.forEach(c=>st.at[c]='F26'); MINE.W27.forEach(c=>st.at[c]='W27'); return st; }
// Official model program, laid over the regular terms from Fall 2026 as if every first-year course were finished.
function loadPreset(st,key){
  const n={at:{},te:st.te,max:st.max,pin:{}}; Y1.forEach(c=>n.at[c]='done');
  PRESETS[key].forEach((row,i)=>row.forEach(c=>{ if(c!=='TE') n.at[c]=REG[i]; }));
  return n;
}
function gradTerm(st){ let m=-1; active(st).forEach(c=>{ if(!st.at[c]) m=99; else m=Math.max(m,ti(st.at[c])); }); return m===99?null:TERMS[m]; }
if(typeof module!=='undefined') module.exports={};
