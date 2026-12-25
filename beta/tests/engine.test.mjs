import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {validateBank,preparePlan,createSession,lockAnswer,advance,useChorus,useSwap,summarize,currentSlot,selectPool,groupCount,teamIndex} from '../src/engine.mjs';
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
