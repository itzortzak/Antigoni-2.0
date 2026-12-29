import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {validateBank,preparePlan,createSession,lockAnswer,advance,useChorus,useSwap,summarize,currentSlot,selectPool,groupCount,teamIndex,validSavedSession,normalizeSavedState,csvText} from '../src/engine.mjs';
const raw=fs.readFileSync(new URL('../data/questions.json',import.meta.url));
const rules=JSON.parse(fs.readFileSync(new URL('../data/game-rules.json',import.meta.url),'utf-8'));
const hash=createHash('sha256').update(raw).digest('hex');
const bank=validateBank(JSON.parse(raw),rules),byId=new Map(bank.questions.map(q=>[q.id,q]));
const cfg=(mode,length,extra={})=>({mode,length,teams:2,timer:0,filters:{},...extra});
const newSession=(settings)=>createSession(preparePlan(bank,rules,settings,{},100),settings,hash,100,Date.now());
test('bank exact hash, counts, 445 groups, malformed bank rejected',()=>{assert.equal(hash,rules.bank.sha256);assert.equal(groupCount(bank.questions),445);assert.throws(()=>validateBank({...bank,question_count:499},rules));});
test('all strict challenge and classroom templates over 30 seeds, unique groups and fair rounds',()=>{
  let n=0;for(let seed=1;seed<=30;seed++){
    for(const mode of ['challenge','classroom'])for(const teams of mode==='classroom'?[2,3,4]:[2])for(const length of mode==='classroom'?[4,6,8]:[6,9,12]){
      const config=cfg(mode,length,{teams}),offer=preparePlan(bank,rules,config,{},seed),entries=offer.plan;assert.equal(entries.length,mode==='classroom'?teams*length:length);assert.equal(new Set(entries.map(x=>x.group)).size,entries.length);assert.equal(offer.why,'');
      if(mode==='classroom')for(let r=0;r<length;r++)assert.equal(new Set(entries.filter(x=>x.slot.round===r).map(x=>x.question.difficulty)).size,1);n++;
    }
  }assert.equal(n,360);
});
test('limited scope fallback never expands: TS4 practice 2, ART mixed',()=>{
 const small=preparePlan(bank,rules,cfg('challenge',12,{filters:{unit_id:['TS4']}}));assert.equal(small.actualMode,'practice');assert.equal(small.plan.length,2);assert(small.plan.every(x=>x.question.unit_id==='TS4'));
 const art=preparePlan(bank,rules,cfg('challenge',6,{filters:{primary_category:['ART']}}));assert.equal(art.actualMode,'challenge');assert(art.why);assert(art.plan.every(x=>x.question.primary_category==='ART'&&x.question.difficulty!=='hard'));
});
test('correct index and locking, no double points, advancement',()=>{const s=newSession(cfg('challenge',6)),q=byId.get(currentSlot(s).id);assert.equal(new Set(currentSlot(s).order).size,4);s.selected=q.correct_index;assert(lockAnswer(s,q,rules));assert.equal(currentSlot(s).result.points,rules.scoring.base_points[q.difficulty]);assert(!lockAnswer(s,q,rules));assert(advance(s));assert.equal(s.cursor,1);assert.equal(s.selected,null);});
test('chorus preserves correct and scores at 60%; cannot combine swap',()=>{const s=newSession(cfg('challenge',6)),q=byId.get(currentSlot(s).id);assert(useChorus(s,q));assert.equal(currentSlot(s).removed.length,2);assert(!currentSlot(s).removed.includes(q.correct_index));assert(!useSwap(s,bank.questions,byId));s.selected=q.correct_index;assert(lockAnswer(s,q,rules));assert.equal(currentSlot(s).result.points,rules.scoring.base_points[q.difficulty]*.6);assert(!useChorus(s,q));});
test('swap preserves slot, all groups and original group retirement',()=>{const s=newSession(cfg('challenge',12)),old={...currentSlot(s)},q=byId.get(old.id);assert(useSwap(s,bank.questions,byId));const x=currentSlot(s);assert.notEqual(x.id,old.id);assert.equal(byId.get(x.id).difficulty,q.difficulty);assert.equal(byId.get(x.id).teaching_mode,q.teaching_mode);assert(s.retired.includes(old.group));assert.equal(new Set(s.slots.map(x=>x.group)).size,12);assert(!useChorus(s,byId.get(x.id)));});
test('expired deadline beats selected correct answer, pass works, practice no points',()=>{let s=newSession(cfg('challenge',6,{timer:30})),q=byId.get(currentSlot(s).id);s.selected=q.correct_index;assert(lockAnswer(s,q,rules,'answer',s.deadline));assert.equal(currentSlot(s).result.outcome,'timeout');assert.equal(currentSlot(s).result.points,0);s=newSession(cfg('practice',5));q=byId.get(currentSlot(s).id);assert(lockAnswer(s,q,rules,'pass'));assert.equal(summarize(s,byId,rules).pass,1);});
test('classroom lock requires explicit reveal and returns alternating team',()=>{const s=newSession(cfg('classroom',4,{teams:3})),q=byId.get(currentSlot(s).id);s.selected=q.correct_index;assert(lockAnswer(s,q,rules));assert.equal(s.phase,'locked');assert(!advance(s));s.phase='feedback';assert(advance(s));assert.equal(teamIndex(s),1);});
test('locked classroom answer is excluded from all visible scores until reveal',()=>{
 const s=newSession(cfg('classroom',4,{teams:2})),q=byId.get(currentSlot(s).id);
 s.selected=q.correct_index;assert(lockAnswer(s,q,rules));assert.equal(s.phase,'locked');assert.equal(summarize(s,byId,rules,0).points,0);assert.equal(summarize(s,byId,rules).done,0);
 s.phase='feedback';assert.equal(summarize(s,byId,rules,0).points,rules.scoring.base_points[q.difficulty]);assert.equal(summarize(s,byId,rules).done,1);
});
test('empty filtered scope returns no offer and review scope cannot expand',()=>{
 const empty=preparePlan(bank,rules,cfg('practice',10,{filters:{unit_id:['NO-SUCH-UNIT']}}));assert.equal(empty.plan,null);
 const q=bank.questions[0],limited={...bank,questions:[q]};const p=preparePlan(limited,rules,cfg('practice',5));assert.equal(p.plan.length,1);assert.equal(p.plan[0].question.id,q.id);
});


test('all 500 references, category groups, option positions and stage-3 review status are preserved',()=>{
 const counts=[0,0,0,0], units=new Set(), difficulty={easy:0,medium:0,hard:0}, prompts=new Set();
 for(const q of bank.questions){counts[q.correct_index]++;units.add(q.unit_id);difficulty[q.difficulty]++;assert(q.source.citation&&q.source.printed_pages);assert.equal(q.review_status,'stage_3_editorial_review');assert.equal(q.teacher_review_required,true);const prompt=q.prompt.trim();assert(!prompts.has(prompt));prompts.add(prompt);}
 assert.deepEqual(counts,[125,125,125,125]);assert.equal(units.size,27);assert.deepEqual(difficulty,{easy:200,medium:200,hard:100});assert.equal(bank.validation_summary.teacher_approval,false);assert.equal(bank.validation_summary.classroom_pilot,false);
});
test('saved-state validation: real sessions for all 3 modes, including paused and locked, survive',()=>{
 for(const mode of ['practice','challenge','classroom']){const config=cfg(mode,mode==='classroom'?4:mode==='practice'?5:6,{timer:mode==='practice'?0:60});const s=newSession(config);assert(validSavedSession(s,hash,byId,rules,'active'));if(mode==='classroom'){s.paused=40000;s.deadline=null;assert(validSavedSession(s,hash,byId,rules,'active'));s.deadline=Date.now()+40000;s.paused=null;}
  while(s.phase!=='complete'){const q=byId.get(currentSlot(s).id);s.selected=q.correct_index;assert(lockAnswer(s,q,rules));assert(validSavedSession(s,hash,byId,rules,'active'));if(s.phase==='locked')s.phase='feedback';assert(advance(s));}
  assert(validSavedSession(s,hash,byId,rules,'last'));assert(!validSavedSession(s,hash,byId,rules,'active'));const old={schema:1,history:{missed:[bank.questions[0].id],recent:[],stats:{}},last:s};assert.equal(normalizeSavedState(old,hash,byId,rules).last.id,s.id);
 }
});
test('saved progress is normalized without restoring corrupt sessions or unknown IDs',()=>{
 const sid=bank.questions[0].id,s=newSession(cfg('challenge',6)),base=structuredClone(s);
 for(const mutate of [x=>x.bankHash='bad',x=>x.slots[0].order=[0,0,1,2],x=>x.slots[0].result={outcome:'correct'},x=>x.filters={unit_id:42},x=>x.aids=[],x=>x.deadline=0]){const bad=structuredClone(base);mutate(bad);assert(!validSavedSession(bad,hash,byId,rules,'active'));}
 s.slots[0].order=[0,0,1,2];const out=normalizeSavedState({schema:1,history:{missed:[sid,'unknown',sid],recent:[[sid,'unknown'],null],stats:{practice:{correct:2,attempted:1}}},active:s},hash,byId,rules);assert.equal(out.active,null);assert.deepEqual(out.history.missed,[sid]);assert.deepEqual(out.history.recent,[[sid],[]]);assert.deepEqual(out.history.stats,{});
});
test('CSV serialization includes BOM, quoting, newlines and formulas escaped',()=>{assert.equal(csvText([['app_version','role'],['1.0.0','teacher']]),'\ufeff"app_version","role"\r\n"1.0.0","teacher"');assert.equal(csvText([["Α, Β",'α"β','=1+1','  @SUM(A1)','line\nnext']]),'\ufeff"Α, Β","α""β","\'=1+1","\'  @SUM(A1)","line\nnext"');});


test('content revision and school-terminology corrections',()=>{
 assert.equal(bank.content_version,'1.1.8');assert.equal(rules.bank.content_version,'1.1.8');assert.throws(()=>validateBank({...bank,content_version:'1.1.0'},rules));
 const answer=id=>{const q=byId.get(id);return q.options[q.correct_index]};
 assert.equal(answer('ANT-P1-030'),'Που απειλούν');assert.equal(answer('ANT-P5-020'),'Χωρίς κτερίσματα (νεκρικά δώρα)');
 assert.equal(answer('ANT-P3-005'),'Τους άγραφους και απαρασάλευτους νόμους των θεών');
 assert(bank.questions.every(q=>new Set(q.options).size===4));
});
test('bank revision preserves history but does not restore old-bank sessions',()=>{
 const s=newSession(cfg('challenge',6));s.bankHash='db5043b36c72c2ae4d971c0364bba5b747dfbc3a9ad6cefa769850599445a41f';const sid=bank.questions[0].id;
 const migrated=normalizeSavedState({schema:1,history:{missed:[sid],recent:[[sid]],stats:{}},active:s},hash,byId,rules);assert.equal(migrated.active,null);assert.deepEqual(migrated.history.missed,[sid]);assert.deepEqual(migrated.history.recent,[[sid]]);
});

test('second school-language review: speakers and lexical precision',()=>{
 const answer=id=>{const q=byId.get(id);return q.options[q.correct_index]};
 assert.equal(answer('ANT-P2-001'),'Τον κορυφαίο του Χορού');
 assert.match(byId.get('ANT-P2-013').explanation,/κορυφαίο του Χορού/);
 assert.match(byId.get('ANT-P2-023').explanation,/συναίρεση/);
 assert.equal(answer('ANT-P3-020'),'Ότι έκανες');
});

test('third school-language review: Haemon and Teiresias',()=>{
 const answer=id=>{const q=byId.get(id);return q.options[q.correct_index]};
 assert.match(byId.get('ANT-P4-014').explanation,/ίδιου του Χορού/);
 assert.equal(answer('ANT-P5-002'),'Είναι ένα από τα παιδιά του');
 assert.equal(answer('ANT-P5-020'),'Χωρίς κτερίσματα (νεκρικά δώρα)');
});
