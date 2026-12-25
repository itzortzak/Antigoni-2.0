// Runtime selection engine derived from Stage 4 tested selector.
export const DIFF=['easy','medium','hard'];
export const key=q=>q.session_exclusion_group ? 'group:'+q.session_exclusion_group : 'id:'+q.id;
const slotMatches=(q,s)=>Object.entries(s).every(([f,v])=>f==='team'||f==='round'||q[f]===v);
export const rng=seed=>{let s=seed>>>0;return ()=>((s=(Math.imul(1664525,s)+1013904223)>>>0)/4294967296)};
export function shuffle(xs,r){xs=[...xs];for(let i=xs.length-1;i>0;i--){let j=Math.floor(r()*(i+1));[xs[i],xs[j]]=[xs[j],xs[i]];}return xs;}
export function selectPool(bank,filters={}){
  return bank.filter(q=>Object.entries(filters).every(([f,values])=>!values?.length||values.includes(q[f])));
}
export const groupCount=qs=>new Set(qs.map(key)).size;
/** Maximum bipartite matching: slots -> distinct question family. */
export function plan(pool,slots,{seed=1,recent=[],missed=[],practice=false,blocked=[]}={}){
  const r=rng(seed),recentSet=new Set(recent),missedSet=new Set(missed),blockedSet=new Set(blocked);
  const preference=q=>(practice&&missedSet.has(q.id)?0:practice?2:0)+(recentSet.has(q.id)?1:0);
  const usable=pool.filter(q=>!blockedSet.has(key(q)));
  const bySlot=slots.map(s=>{
    const candidates=shuffle(usable.filter(q=>slotMatches(q,s)),r).sort((a,b)=>preference(a)-preference(b));
    const groups=new Map();
    for(const q of candidates)if(!groups.has(key(q)))groups.set(key(q),q);
    return groups;
  });
  const owner=new Map(),assign=Array(slots.length).fill(null);
  function augment(i,seen){
    for(const [g,q] of bySlot[i]){
      if(seen.has(g))continue;
      seen.add(g);
      const old=owner.get(g);
      if(old===undefined||augment(old,seen)){
        owner.set(g,i);assign[i]=q;return true;
      }
    }
    return false;
  }
  const order=slots.map((_,i)=>i).sort((a,b)=>bySlot[a].size-bySlot[b].size);
  for(const i of order)if(!augment(i,new Set()))return null;
  return assign.map((q,i)=>({slot:slots[i],question:q,group:key(q)}));
}
export function questionView(entry,seed){
  const q=entry.question, options=shuffle(q.options.map((text,originalIndex)=>({text,originalIndex})),rng(seed));
  return {id:q.id,options,correctDisplayedIndex:options.findIndex(o=>o.originalIndex===q.correct_index)};
}
export function swapCandidate(pool,entry,allGroups,seed){
  // allGroups includes delivered, outgoing, future and retired families, not just active ones.
  return plan(pool,[entry.slot],{seed,blocked:allGroups})?.[0]??null;
}
export function challengeSlots(rules,n,full){
  return full&&n===12?rules.mode.challenge.whole_bank_12_slot_template:rules.mode.challenge.difficulty_templates[n].map(difficulty=>({difficulty}));
}
export function teamSlots(rules,n,teams){
  return rules.mode.classroom.difficulty_templates[n].flatMap((difficulty,round)=>Array.from({length:teams},(_,team)=>({difficulty,team,round})));
}

/** Offer alternative difficulty distributions, not a silently applied fallback. */
export function mixedOffer(pool,rules,n,teams=0,seed=1){
  const ideal=(teams?rules.mode.classroom.difficulty_templates:rules.mode.challenge.difficulty_templates)[n];
  if(!ideal)return null;
  const target=DIFF.map(d=>ideal.filter(x=>x===d).length);
  const candidates=[];
  for(let easy=0;easy<=n;easy++)for(let medium=0;medium<=n-easy;medium++){
    const hard=n-easy-medium,counts=[easy,medium,hard];
    const distance=counts.reduce((sum,c,i)=>sum+Math.abs(c-target[i]),0);
    candidates.push({counts,distance});
  }
  candidates.sort((a,b)=>a.distance-b.distance||b.counts[0]-a.counts[0]||b.counts[1]-a.counts[1]);
  for(const candidate of candidates){
    const difficulties=DIFF.flatMap((d,i)=>Array(candidate.counts[i]).fill(d));
    const slots=teams?difficulties.flatMap((difficulty,round)=>Array.from({length:teams},(_,team)=>({difficulty,team,round}))):difficulties.map(difficulty=>({difficulty}));
    const p=plan(pool,slots,{seed});
    if(p)return {requiresExplicitConfirmation:true,difficultyCounts:Object.fromEntries(DIFF.map((d,i)=>[d,candidate.counts[i]])),slots,plan:p};
  }
  return null;
}
export function points(rules,difficulty,outcome,chorus=false){
  if(outcome!=='correct')return 0;
  return Math.round(rules.scoring.base_points[difficulty]*(chorus?rules.scoring.chorus_multiplier:1));
}

export function validateBank(bank,rules) {
  if(bank?.schema_version!==rules.bank.schema_version || bank.correct_index_base!==0 ||
     bank.question_count!==rules.bank.expected_count || bank.questions?.length!==rules.bank.expected_count) throw Error('Μη συμβατή έκδοση ή μέγεθος τράπεζας.');
  if(!Array.isArray(bank.unit_map)||new Set(bank.unit_map.map(u=>u.id)).size!==27) throw Error('Μη έγκυρος χάρτης ενότητας.');
  const units=new Set(bank.unit_map.map(u=>u.id)); const seen=new Set();
  for(const q of bank.questions){
    if(!q.id||seen.has(q.id)||!units.has(q.unit_id)||!DIFF.includes(q.difficulty)||
       !['INTRO','P','TA','TS','GENERAL'].includes(q.teaching_mode)||
       !['PLOT','DRAMA','INTERPRETATION','CHARACTER','GRAMMAR','LEXICON','INTRO','MYTH','TRANSLATION','ART','SYNTAX'].includes(q.primary_category)||
       typeof q.prompt!=='string'||!q.prompt.trim()||typeof q.explanation!=='string'||!q.explanation.trim()||
       !q.source?.citation||!Array.isArray(q.options)||q.options.length!==4||new Set(q.options).size!==4||
       q.options.some(t=>typeof t!=='string'||!t.trim())||!Number.isInteger(q.correct_index)||q.correct_index<0||q.correct_index>3) throw Error('Μη έγκυρη ερώτηση: '+(q.id||'?'));
    seen.add(q.id);
  }
  return bank;
}
export function preparePlan(bank,rules,settings,history={},seed=1) {
  const {mode,filters={},length,teams=0}=settings;
  const pool=selectPool(bank.questions,filters),cap=groupCount(pool);
  const recent=(history.recent||[]).flat(),missed=history.missed||[];
  const options={seed,recent,missed,practice:mode==='practice'};
  const offer=(p,why='',actualMode=mode)=>({plan:p,why,actualMode,capacity:cap,poolCount:pool.length,requested:length,
    count:p?.length||0,teams:actualMode==='classroom'?teams:0});
  if(!cap)return offer(null,'Δεν υπάρχουν ερωτήσεις στα επιλεγμένα φίλτρα.');
  if(mode==='practice'){
    const n=Math.min(length,cap),p=plan(pool,Array.from({length:n},()=>({})),options);
    return offer(p,n<length?'Η διαθέσιμη ύλη επιτρέπει '+n+' διακριτές ερωτήσεις.':'');
  }
  const lens=(mode==='classroom'?rules.mode.classroom.questions_per_team_options:rules.mode.challenge.length_options).filter(n=>n<=length).sort((a,b)=>b-a);
  const full=Object.values(filters).every(xs=>!xs?.length);
  for(const n of lens) {
    if(n*(mode==='classroom'?teams:1)>cap)continue;
    const slots=mode==='classroom'?teamSlots(rules,n,teams):challengeSlots(rules,n,full);
    const p=plan(pool,slots,options);
    if(p)return offer(p,n!==length?'Προτείνεται μικρότερη παρτίδα: '+n+(mode==='classroom'?' ανά ομάδα.':'.'):'');
  }
  for(const n of lens){
    if(n*(mode==='classroom'?teams:1)>cap)continue;
    const mixed=mixedOffer(pool,rules,n,mode==='classroom'?teams:0,seed);
    if(mixed)return offer(mixed.plan,'Η αυστηρή κατανομή δεν είναι εφικτή. Προτείνεται προσαρμοσμένη παρτίδα με τα ίδια φίλτρα.');
  }
  // An explicitly confirmed substitution into the practice mode, never scope expansion.
  const n=Math.min(mode==='classroom'?length:Math.min(length,20),cap);
  return offer(plan(pool,Array.from({length:n},()=>({})),{...options,practice:true}),
    'Δεν είναι εφικτός αγώνας με τα συγκεκριμένα φίλτρα. Προτείνεται Μελέτη με '+n+' ερωτήσεις.','practice');
}
export function createSession(offer,settings,bankHash,seed=1,now=Date.now()){
  const mode=offer.actualMode,teams=mode==='classroom'?offer.teams:1;
  const timer=mode==='practice'?0:Number(settings.timer||0);
  return {version:1,bankHash,id:'A-'+now.toString(36)+'-'+seed.toString(36),mode,filters:settings.filters,seed,timer,
    cursor:0, phase:'presenting',selected:null,deadline:timer?now+timer*1000:null,paused:null,
    slots:offer.plan.map((e,i)=>({id:e.question.id,group:e.group,slot:e.slot,order:questionView(e,seed+17*i).options.map(o=>o.originalIndex),removed:[],chorus:false,swapped:false,result:null})),
    aids:Array.from({length:teams},()=>({chorus:mode==='practice'?0:1,swap:mode==='challenge'?1:0})),
    retired:[],started:now,ended:null};
}
export function currentSlot(s){return s.slots[s.cursor]}
export function teamIndex(s){return currentSlot(s)?.slot.team??0}
export function currentQ(s,byId){return byId.get(currentSlot(s)?.id)}
export function lockAnswer(s,q,rules,kind='answer',now=Date.now()){
  if(s.phase!=='presenting'||s.paused!==null||currentSlot(s)?.result)return false;
  const slot=currentSlot(s);
  if(s.deadline!==null&&now>=s.deadline)kind='timeout';
  if(kind==='answer'&&(!Number.isInteger(s.selected)||!slot.order.includes(s.selected)||slot.removed.includes(s.selected)))return false;
  const outcome=kind==='answer'?(s.selected===q.correct_index?'correct':'wrong'):kind;
  if(!['correct','wrong','pass','timeout'].includes(outcome))return false;
  slot.result={outcome,selected:kind==='answer'?s.selected:null,points:s.mode==='practice'?0:points(rules,q.difficulty,outcome,slot.chorus),at:now};
  s.phase=s.mode==='classroom'?'locked':'feedback';s.deadline=null;s.paused=null;return true;
}
export function advance(s,now=Date.now()){
  if(s.phase!=='feedback'||!currentSlot(s)?.result)return false;
  if(s.cursor+1===s.slots.length){s.phase='complete';s.ended=now;s.deadline=null;return true;}
  s.cursor++;s.phase='presenting';s.selected=null;s.deadline=s.timer?now+s.timer*1000:null;s.paused=null;return true;
}
export function useChorus(s,q){
  const slot=currentSlot(s),a=s.aids[teamIndex(s)];
  if(s.phase!=='presenting'||!a?.chorus||slot.swapped||slot.chorus||s.paused!==null||(s.deadline!==null&&Date.now()>=s.deadline))return false;
  slot.removed=shuffle([0,1,2,3].filter(i=>i!==q.correct_index),rng(s.seed+s.cursor*31+573)).slice(0,2);
  slot.chorus=true;a.chorus--;if(slot.removed.includes(s.selected))s.selected=null;return true;
}
export function useSwap(s,pool,byId,now=Date.now()){
  const old=currentSlot(s),a=s.aids[teamIndex(s)];
  if(s.phase!=='presenting'||s.mode!=='challenge'||!a?.swap||old.chorus||old.swapped||s.paused!==null||(s.deadline!==null&&now>=s.deadline))return false;
  const replacement=swapCandidate(pool,{slot:old.slot,question:byId.get(old.id),group:old.group},
    [...s.slots.map(x=>x.group),...s.retired],s.seed+s.cursor+907);
  if(!replacement)return false;
  s.retired.push(old.group);old.id=replacement.question.id;old.group=replacement.group;old.order=questionView(replacement,s.seed+4321+s.cursor).options.map(o=>o.originalIndex);old.swapped=true;old.removed=[];a.swap--;s.selected=null;s.deadline=s.timer?now+s.timer*1000:null;return true;
}
export function summarize(s,byId,rules,team=null){
  const slots=s.slots.filter(x=>team===null||(x.slot.team??0)===team);
  // In classroom mode a locked response must not change visible scores before reveal.
  const done=slots.filter(x=>x.result&&!(s.mode==='classroom'&&s.phase==='locked'&&x===currentSlot(s))),correct=done.filter(x=>x.result.outcome==='correct').length,unassisted=done.filter(x=>!x.chorus);
  return {total:slots.length,done:done.length,correct,wrong:done.filter(x=>x.result.outcome==='wrong').length,pass:done.filter(x=>x.result.outcome==='pass').length,timeout:done.filter(x=>x.result.outcome==='timeout').length,
    points:done.reduce((sum,x)=>sum+x.result.points,0),max:s.mode==='practice'?0:slots.reduce((sum,x)=>sum+rules.scoring.base_points[byId.get(x.id).difficulty],0),
    accuracy:done.length?Math.round(correct/done.length*100):null,
    unassisted:unassisted.length?Math.round(unassisted.filter(x=>x.result.outcome==='correct').length/unassisted.length*100):null};
}
