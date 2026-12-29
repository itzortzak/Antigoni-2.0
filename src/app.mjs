import {DIFF,key,selectPool,groupCount,validateBank,preparePlan,createSession,currentSlot,teamIndex,currentQ,lockAnswer,advance,useChorus,useSwap,summarize,normalizeSavedState,csvText} from './engine.mjs';
const APP_VERSION='1.0.2-rc.4',STORAGE='antigoni2:release:v1.0.2-rc.4',LEGACY_STORAGE='antigoni2:release:v1.0.1',EARLY_STORAGE='antigoni2:release:v1',ALPHA_STORAGE='antigoni2:alpha:v1';
const cats={INTRO:'Εισαγωγή',PLOT:'Πλοκή και γεγονότα',DRAMA:'Τραγωδία και δραματική δομή',CHARACTER:'Πρόσωπα και ήθος',INTERPRETATION:'Ερμηνεία',LEXICON:'Λεξιλόγιο',GRAMMAR:'Γραμματική',SYNTAX:'Σύνταξη',TRANSLATION:'Μετάφραση',MYTH:'Μύθος',ART:'Τέχνη και πρόσληψη'};
const modes={INTRO:'Εισαγωγή',P:'Πρωτότυπο',TA:'Αναλυτική μετάφραση',TS:'Συνοπτική μετάφραση',GENERAL:'Συνθετική επανάληψη'};
const diffs={easy:'Εύκολη',medium:'Μέτρια',hard:'Δύσκολη'},outcomes={correct:'Ορθή',wrong:'Λανθασμένη',pass:'Παράλειψη',timeout:'Λήξη χρόνου'};
const PREFS='antigoni2:display:v1';
let display={large:false,contrast:false};
const names=['Ομάδα Α','Ομάδα Β','Ομάδα Γ','Ομάδα Δ'],letters=['Α','Β','Γ','Δ'];
const labels={practice:'Μελέτη',challenge:'Αγώνας γνώσεων',classroom:'Ομάδες στην ορχήστρα'};
const main=document.querySelector('#main'),modal=document.querySelector('#modal'),modalBody=document.querySelector('#modal-body'),toastEl=document.querySelector('#toast');
let bank,rules,byId,hash,screen='loading',settings,offer,active=null,state={schema:1,history:{recent:[],missed:[],stats:{}},active:null,last:null},storageOK=true,conflict=false,toastTimer,modalCallback,pilot=false,loadError='';
const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const btn=(label,action,style='secondary',extra='')=>'<button class="btn '+style+'" data-action="'+action+'" '+extra+'>'+label+'</button>';
const selected=(a,b)=>a===b?' selected':'';
const disabled=flag=>flag?' disabled':'';
const num=n=>Number(n).toLocaleString('el-GR');
const seed=()=>crypto.getRandomValues(new Uint32Array(1))[0];
const pct=n=>n===null?'—':n+'%';
const b64text=id=>{const el=document.getElementById(id);if(!el)return null;return new TextDecoder().decode(Uint8Array.from(atob(el.textContent.trim()),c=>c.charCodeAt(0)));};
async function digest(text){if(!crypto.subtle)throw Error('Το περιβάλλον δεν υποστηρίζει έλεγχο ακεραιότητας. Άνοιξε το αρχείο σε σύγχρονο πρόγραμμα περιήγησης ή μέσω HTTPS.');return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(b=>b.toString(16).padStart(2,'0')).join('')}
function applyDisplay(){document.documentElement.classList.toggle('large-text',display.large);document.documentElement.classList.toggle('high-contrast',display.contrast);}
function restoreDisplay(){try{const v=JSON.parse(localStorage.getItem(PREFS));if(v)display={large:v.large===true,contrast:v.contrast===true};}catch{}applyDisplay()}
function changeDisplay(){display={large:document.getElementById('large-text')?.checked===true,contrast:document.getElementById('high-contrast')?.checked===true};applyDisplay();try{localStorage.setItem(PREFS,JSON.stringify(display))}catch{}}
function note(text){clearTimeout(toastTimer);toastEl.textContent=text;toastEl.hidden=false;toastTimer=setTimeout(()=>toastEl.hidden=true,4500)}
function show(html,name,focus=true){const initialHome=screen==='loading'&&name==='home';screen=name;main.innerHTML=html;if(focus&&!initialHome){window.scrollTo(0,0);main.focus({preventScroll:true})}}
function confirmModal(title,body,ok,fn,cancel='Ακύρωση'){modalCallback=fn;modalBody.innerHTML='<h2 id="modal-title">'+esc(title)+'</h2><p>'+esc(body)+'</p><div class="buttons">'+btn(cancel,'modal-cancel')+btn(ok,'modal-confirm','primary')+'</div>';if(!modal.open)modal.showModal()}
function dismiss(){modalCallback=null;if(modal.open)modal.close()}
function write(){
  state.active=active&&active.phase!=='complete'?active:null;
  if(conflict)return;
  try{localStorage.setItem(STORAGE,JSON.stringify(state))}catch{if(storageOK){storageOK=false;note('Η αποθήκευση δεν είναι διαθέσιμη. Η πρόοδος διατηρείται μόνο στην τρέχουσα καρτέλα.');}}
}
function restore(){
  try{
    const current=localStorage.getItem(STORAGE),legacy=current===null?(localStorage.getItem(LEGACY_STORAGE)??localStorage.getItem(EARLY_STORAGE)??localStorage.getItem(ALPHA_STORAGE)):null,raw=current??legacy;
    let old=null;if(raw){try{old=JSON.parse(raw)}catch{note('Δεν ήταν δυνατή η ανάγνωση της παλιάς προόδου. Ξεκίνησε νέα παρτίδα.')}}
    state=normalizeSavedState(old,hash,byId,rules);active=state.active;
    if(old?.active&&!active)note('Η προηγούμενη παρτίδα δεν είναι συμβατή ή έχει αλλοιωθεί. Το έγκυρο ιστορικό διατηρήθηκε.');
    if(current===null){localStorage.setItem(STORAGE,JSON.stringify(state));if(legacy!==null&&old?.schema===1)note('Η διαθέσιμη παλιά πρόοδος μεταφέρθηκε στην έκδοση 1.0.2-rc.4.');}
  }catch{storageOK=false;note('Τοπική αποθήκευση μη διαθέσιμη. Η εφαρμογή παραμένει λειτουργική.')}
}
async function loadBank(text){
  const check=await digest(text);if(check!==rules.bank.sha256)throw Error('Ο έλεγχος SHA-256 απέτυχε. Χρησιμοποίησε το JSON της τράπεζας 1.1.9 που συνοδεύει την παρούσα έκδοση.');
  const result=validateBank(JSON.parse(text),rules);bank=result;hash=check;byId=new Map(bank.questions.map(q=>[q.id,q]));restore();restoreDisplay();home();
}
async function bootstrap(){
  try{
    const r=b64text('embedded-rules');rules=r?JSON.parse(r):await fetch('./data/game-rules.json').then(res=>{if(!res.ok)throw Error('Δεν βρέθηκε το αρχείο κανόνων.');return res.json()});
    const raw=b64text('embedded-bank');
    if(raw){await loadBank(raw);return}
    const res=await fetch('./data/questions.json');if(!res.ok)throw Error('Η τράπεζα δεν περιλαμβάνεται στον κώδικα του αποθετηρίου.');
    await loadBank(await res.text());
  }catch(e){loadError=e.message;showImport();}
}
function showImport(){
  show('<section class="hero"><div class="hero-content"><div class="eyebrow">Σοφοκλέους Αντιγόνη</div><h1>Η γνώση γίνεται αγώνας.</h1><p>Δεν φορτώθηκε αυτόματα η αναθεωρημένη τράπεζα. Μπορείς να την εισαγάγεις τοπικά σε μορφή JSON.</p></div></section><section class="card empty" style="margin-top:20px"><h2>Φόρτωση τράπεζας</h2><p class="muted">'+esc(loadError)+'</p><label for="bank-file">Επίλεξε το Antigoni_2.0_Stadio_3_500_Questions.json</label><input id="bank-file" type="file" accept=".json,application/json"><p class="advice">Το αρχείο ελέγχεται τοπικά και δεν αποστέλλεται σε διακομιστή.</p></section>','import')
}
function home(){
  if(!bank){showImport();return}
  show('<section class="hero"><div class="hero-content"><div class="eyebrow">Σοφοκλέους Αντιγόνη · Εκπαιδευτικό παιχνίδι</div><h1>Η γνώση γίνεται<br>αγώνας.</h1><p>Ανακάλυψε την τραγωδία μέσα από ερωτήσεις, ερμηνευτικές αναζητήσεις και ανατροφοδότηση από το κείμενο.</p><div class="hero-meta"><span><strong>'+num(bank.questions.length)+'</strong> ερωτήσεις</span><span><strong>'+num(bank.unit_map.length)+'</strong> ενότητες</span><span><strong>3</strong> τρόποι παιχνιδιού</span></div></div></section>'+
  (active?'<div class="card resume"><div><h3>Συνέχισε την παρτίδα</h3><p class="muted">'+esc(labels[active.mode])+' · '+active.slots.filter(x=>x.result).length+'/'+active.slots.length+' απαντήσεις</p></div>'+btn('Συνέχεια →','resume','primary')+'</div>':'')+
  '<div class="section-head"><h2>Επίλεξε τρόπο παιχνιδιού</h2></div><div class="mode-grid">'+
  [['practice','◉','Μελέτη','Εξάσκηση με άμεση ανατροφοδότηση και επανάληψη λαθών.'],['challenge','✦','Αγώνας γνώσεων','Κλιμάκωση δυσκολίας, πόντοι και δύο βοήθειες.'],['classroom','◐','Ομάδες στην ορχήστρα','2–4 ομάδες, ισότιμοι γύροι, μία κοινή οθόνη.']].map(([m,i,title,desc])=>'<button class="mode-card" data-action="setup" data-mode="'+m+'"><span class="mode-icon" aria-hidden="true">'+i+'</span><h3>'+title+'</h3><p>'+desc+'</p><span class="go">Έναρξη →</span></button>').join('')+
  '</div><div class="section-head"><h2>Η πρόοδός σου</h2></div><div class="card resume" style="margin-top:0"><div><h3>'+num(state.history.missed.length)+' ερωτήσεις προς επανάληψη</h3><p class="muted">Τοπικό ιστορικό σε αυτή τη συσκευή.</p></div><div class="buttons">'+btn('Επανάληψη λαθών','review','secondary',disabled(!state.history.missed.length))+(state.last?btn('Τελευταία αποτελέσματα','last'):'')+'</div></div><div class="card pilot-card"><div><h3>Υλικό για την τάξη</h3><p class="muted">Οδηγίες διδασκαλίας, πηγές και προαιρετική αξιολόγηση ευχρηστίας.</p></div><div class="buttons">'+btn('Οδηγός εκπαιδευτικού','teacher')+btn('Σύντομο ερωτηματολόγιο','survey')+'</div></div><p class="notice" style="margin-top:18px">Έκδοση 1.0.2-rc.4 · Τράπεζα 1.1.9 · Σχολικό έτος 2026–2027. Για διαμορφωτική χρήση με επιλογή της διδαγμένης ύλης από τον εκπαιδευτικό· όχι για εξετάσεις. Η εμπειρική αξιολόγηση στην τάξη εκκρεμεί.</p>','home')
}
function startSettings(mode,review=false){
  if(!bank)return;
  settings={mode,length:mode==='practice'?10:mode==='challenge'?12:6,teams:2,timer:0,filters:{unit_id:[],primary_category:[],teaching_mode:[],difficulty:[]},review};
  offer=null;renderSetup();
}
function filterBox(field,title,items){
  const vals=settings.filters[field]||[];
  return '<details class="filter"><summary>'+esc(title)+'<span class="filter-count" data-count="'+field+'">'+(vals.length?vals.length+' επιλεγμένα':'Όλα')+'</span></summary><div class="checklist"><button class="btn ghost" data-action="clear-filter" data-field="'+field+'">Όλα / εκκαθάριση</button>'+
  items.map(([id,label])=>'<label class="checkitem"><input type="checkbox" data-field="'+field+'" value="'+esc(id)+'" '+(vals.includes(id)?'checked':'')+'><span>'+esc(label)+'</span></label>').join('')+'</div></details>';
}
function selectField(id,title,items,value){return '<div class="field"><label for="'+id+'">'+title+'</label><select id="'+id+'" data-setting="'+id+'">'+items.map(([v,t])=>'<option value="'+esc(v)+'"'+selected(Number(v),Number(value))+'>'+esc(t)+'</option>').join('')+'</select></div>'}
function renderSetup(){
  const m=settings.mode,mc=rules.mode[m],lens=m==='classroom'?mc.questions_per_team_options:mc.length_options;
  show('<button class="back" data-action="home">← Αρχική</button><div class="page-heading"><div><div class="eyebrow">Ρύθμιση παρτίδας</div><h1>'+esc(labels[m])+'</h1><p class="muted">'+(settings.review?'Προτεραιότητα στις προηγουμένως λανθασμένες ή παραλειφθείσες ερωτήσεις.':'Επίλεξε την ύλη και τη μορφή του παιχνιδιού.')+'</p></div></div><div class="setup-grid"><section class="card"><h2 style="margin-bottom:20px">Ρυθμίσεις</h2><div class="field-row">'+selectField('length',m==='classroom'?'Ερωτήσεις ανά ομάδα':'Αριθμός ερωτήσεων',lens.map(n=>[n,n+' ερωτήσεις']),settings.length)+(m==='classroom'?selectField('teams','Αριθμός ομάδων',[2,3,4].map(n=>[n,n+' ομάδες']),settings.teams):'')+(m!=='practice'?selectField('timer','Χρόνος ανά ερώτηση',[0,30,45,60,90].map(t=>[t,t?t+' δευτερόλεπτα':'Χωρίς χρόνο']),settings.timer):'')+
  '</div><h3 style="margin:15px 0 12px">Διδακτέα ύλη</h3>'+filterBox('teaching_mode','Είδος διδασκαλίας',Object.entries(modes))+filterBox('unit_id','Διδακτικές ενότητες',bank.unit_map.map(u=>[u.id,u.name+(u.verse_scope&&u.verse_scope!=='Σύνολο έργου'?' · στ. '+u.verse_scope:'')]))+filterBox('primary_category','Θεματικές κατηγορίες',Object.entries(cats))+filterBox('difficulty','Βαθμίδα δυσκολίας',Object.entries(diffs))+
  '<label class="checkitem notice" style="margin-top:14px"><input type="checkbox" id="pilot" '+(pilot?'checked':'')+'><span>Κατανοώ ότι η τράπεζα προορίζεται για διαμορφωτική εξάσκηση και δεν αποτελεί εξεταστικό υλικό.</span></label></section><aside class="card summary-card"><h2>Διαθέσιμη ύλη</h2><div id="availability"></div>'+btn('Έλεγχος και προεπισκόπηση','preview','primary','id="preview"')+'<div id="offer"></div></aside></div>','setup');availability();
}
function syncSetup(){if(screen!=='setup')return;for(const f of Object.keys(settings.filters)){settings.filters[f]=[...document.querySelectorAll('input[data-field="'+f+'"]:checked')].map(e=>e.value);const c=document.querySelector('[data-count="'+f+'"]');if(c)c.textContent=settings.filters[f].length?settings.filters[f].length+' επιλεγμένα':'Όλα';}for(const e of document.querySelectorAll('[data-setting]'))settings[e.dataset.setting]=Number(e.value);pilot=document.getElementById('pilot')?.checked??false;offer=null;document.getElementById('offer').innerHTML='';availability();}
function scopedPool(){let p=selectPool(bank.questions,settings.filters);if(settings.review){const missed=new Set(state.history.missed);p=p.filter(q=>missed.has(q.id));}return p}
function availability(){
  const p=scopedPool(),cap=groupCount(p);document.getElementById('availability').innerHTML='<div class="metric-line"><span>Ερωτήσεις</span><strong>'+num(p.length)+'</strong></div><div class="metric-line"><span>Διακριτές ομάδες</span><strong>'+num(cap)+'</strong></div><div class="difficulty-bars">'+DIFF.map(d=>{const n=p.filter(q=>q.difficulty===d).length;return '<div class="bar-line"><span>'+diffs[d]+'</span><div class="track"><span style="width:'+(p.length?n/p.length*100:0)+'%"></span></div><strong>'+n+'</strong></div>'}).join('')+'</div><p class="advice muted">Δεν επαναλαμβάνονται ερωτήσεις της ίδιας ομάδας μέσα σε μία παρτίδα.</p>';
}
function preview(){
  syncSetup();if(!pilot){note('Επιβεβαίωσε πρώτα τον σκοπό της διαμορφωτικής χρήσης.');document.getElementById('pilot').focus();return}
  const scoped={...bank,questions:scopedPool()};const localSeed=seed();
  offer=preparePlan(scoped,rules,settings,state.history,localSeed);offer.seed=localSeed;
  const el=document.getElementById('offer');if(!offer.plan){el.innerHTML='<p class="notice">'+esc(offer.why)+'</p>';return;}
  const sample=offer.actualMode==='classroom'?offer.plan.filter(x=>x.slot.team===0):offer.plan;
  const count=sample.reduce((o,e)=>(o[e.question.difficulty]++,o),{easy:0,medium:0,hard:0});
  const max=offer.actualMode==='practice'?null:sample.reduce((s,e)=>s+rules.scoring.base_points[e.question.difficulty],0);
  el.innerHTML='<hr style="border:0;border-top:1px solid var(--line);margin:18px 0"><h3>Προεπισκόπηση</h3>'+(offer.why?'<p class="notice">'+esc(offer.why)+'</p>':'')+
  '<div class="metric-line"><span>Λειτουργία</span><strong>'+esc(labels[offer.actualMode])+'</strong></div><div class="metric-line"><span>Ερωτήσεις'+(offer.teams?' / ομάδα':'')+'</span><strong>'+sample.length+'</strong></div><div class="metric-line"><span>Ε / Μ / Δ</span><strong>'+count.easy+' / '+count.medium+' / '+count.hard+'</strong></div>'+
  (max!==null?'<div class="metric-line"><span>Μέγιστοι πόντοι</span><strong>'+num(max)+'</strong></div>':'')+btn('Επιβεβαίωση και έναρξη →','begin','primary block');
}
function begin(){
  if(!offer?.plan||!pilot)return;
  const launch=()=>{active=createSession(offer,settings,hash,offer.seed);write();quiz(true)};
  if(active)confirmModal('Νέα παρτίδα','Η εκκρεμής παρτίδα θα αντικατασταθεί. Να συνεχίσεις;','Νέα παρτίδα',launch);else launch();
}
function scoreTeam(i){return summarize(active,byId,rules,i)}
function sidePanel(){
  const s=active,slot=currentSlot(s),idx=teamIndex(s),a=s.aids[idx],sm=summarize(s,byId,rules,s.mode==='classroom'?idx:null);
  let html='<aside class="side-stack">';
  if(s.mode==='classroom')html+='<section class="card side-card"><h3>Ομάδες</h3><div class="team-list">'+s.aids.map((_,i)=>'<div class="team-row '+(i===idx?'active':'')+'"><strong>'+names[i]+(i===idx?' · σειρά':'')+'</strong><span>'+num(scoreTeam(i).points)+' π.</span></div>').join('')+'</div></section>';
  else html+='<section class="card side-card"><h3>'+(s.mode==='practice'?'Ορθές απαντήσεις':'Πόντοι')+'</h3><div class="score">'+num(s.mode==='practice'?sm.correct:sm.points)+'</div><p class="helpdesc">'+(s.mode==='practice'?sm.done+' ολοκληρωμένες': 'από '+num(sm.max)+' μέγιστους')+'</p></section>';
  if(s.phase==='locked')html+='<p class="notice">Η βαθμολογία ενημερώνεται μετά την αποκάλυψη της λύσης.</p>';
  if(s.mode!=='practice')html+='<section class="card side-card"><h3>Βοήθειες</h3>'+btn('Χορός · '+a.chorus,'chorus','secondary',disabled(!a.chorus||slot.swapped||s.phase!=='presenting'||s.paused!==null))+'<p class="helpdesc">Αφαιρεί 2 επιλογές · 60% πόντων</p>'+
  (s.mode==='challenge'?btn('Αλλαγή · '+a.swap,'swap','secondary',disabled(!a.swap||slot.chorus||s.phase!=='presenting'))+'<p class="helpdesc">Ίδια δυσκολία και φίλτρα</p>':'')+'</section>';
  return html+'</aside>';
}
function renderFeedback(s,q,sl){
  if(s.phase==='locked')return '<div class="feedback" tabindex="-1" aria-live="polite"><h2>Η απάντηση κλειδώθηκε</h2><p>Ο εκπαιδευτικός μπορεί να ζητήσει αιτιολόγηση πριν αποκαλύψει τη λύση.</p></div>';
  if(s.phase!=='feedback')return '';const r=sl.result,good=r.outcome==='correct';
  const suffix=s.mode==='practice'?'': ' · +'+r.points+' πόντοι';
  const source=q.source;
  return '<div class="feedback '+(good?'good':'bad')+'" tabindex="-1" role="status" aria-live="polite"><h2>'+(good?'✓ Ορθή απάντηση':'↳ '+outcomes[r.outcome])+suffix+'</h2><p><strong>Σωστό:</strong> '+esc(q.options[q.correct_index])+'</p><p>'+esc(q.explanation)+'</p><div class="source"><strong>Τεκμηρίωση:</strong> '+esc(source.citation)+(source.verse_reference?' · στ. '+esc(source.verse_reference):'')+'<div class="question-id">Κωδικός ερώτησης: '+esc(q.id)+'</div>'+
  ((source.supplementary_refs||[]).length?'<details><summary>Συμπληρωματικές αναφορές</summary>'+source.supplementary_refs.map(x=>'<div>'+esc(x.source_id)+' · '+esc(x.printed_pages||'')+' · '+esc(x.kind==='verified_excerpt'?'Στοχευμένη αντιπαραβολή':x.kind==='summary_locator'?'Εντοπισμός περίληψης':'Εντοπισμός ενότητας')+'</div>').join('')+'</details>':'')+'</div></div>';
}
function quiz(focus=false){
  const s=active;if(!s){home();return}if(s.phase==='complete'){results(s);return}
  const sl=currentSlot(s),q=currentQ(s,byId);if(!q){note('Μη έγκυρη ερώτηση.');home();return}
  const isFeedback=s.phase==='feedback',lock=s.phase==='locked',present=s.phase==='presenting';
  const done=s.slots.filter(x=>x.result).length;
  const heading=s.mode==='classroom'?names[teamIndex(s)]+' · Γύρος '+(sl.slot.round+1):labels[s.mode];
  show('<div class="quiz-head"><button class="back" data-action="exit">← Αρχική</button><div class="quiz-label">'+esc(heading)+' <span class="pill '+q.difficulty+'">'+diffs[q.difficulty]+'</span></div>'+(s.timer&&present?'<div class="timer-strip"><span>Χρόνος</span><span class="timer" id="clock" aria-label="Χρόνος που απομένει">—</span>'+(s.mode==='classroom'?btn(s.paused!==null?'Συνέχεια':'Παύση','pause'):'')+'</div>':'')+'</div><div class="progress-wrap"><span>Ερώτηση '+(s.cursor+1)+' / '+s.slots.length+'</span><div class="track" role="progressbar" aria-label="Ολοκληρωμένες ερωτήσεις" aria-valuenow="'+done+'" aria-valuemax="'+s.slots.length+'" aria-valuemin="0"><span style="width:'+(done/s.slots.length*100)+'%"></span></div><span>'+Math.round(done/s.slots.length*100)+'%</span></div><div class="quiz-layout"><section class="card question-card"><div class="quiz-label"><span>'+esc(q.unit_name)+'</span><span>·</span><span>'+esc(cats[q.primary_category])+'</span></div><h1 id="question-title">'+esc(q.prompt)+'</h1><div class="options" role="group" aria-labelledby="question-title">'+sl.order.map((orig,i)=>{
    const rm=sl.removed.includes(orig),correct=isFeedback&&orig===q.correct_index,wrong=isFeedback&&sl.result?.selected===orig&&orig!==q.correct_index;
    const picked=s.selected===orig&&!isFeedback;const cl='option'+(rm?' removed':'')+(correct?' correct':'')+(wrong?' incorrect':'')+(picked?' selected':'');
    return '<button class="'+cl+'" data-action="choose" data-index="'+orig+'" aria-pressed="'+(s.selected===orig)+'" '+disabled(!present||rm||s.paused!==null)+'><span class="option-letter">'+letters[i]+'</span><span>'+esc(rm?'Αφαιρέθηκε από τον Χορό':q.options[orig])+(correct?' <strong>✓</strong>':wrong?' <strong>✗</strong>':'')+'</span></button>';
  }).join('')+'</div>'+renderFeedback(s,q,sl)+(s.paused!==null?'<p class="notice" style="margin-top:16px">Ο χρόνος είναι σε παύση. Πάτησε «Συνέχεια» για να απαντήσεις.</p>':'')+'<div class="quiz-actions">'+
  (present?btn('Παράλειψη','pass','ghost',disabled(s.paused!==null))+btn('Οριστική απάντηση','lock','primary',disabled(s.selected===null||s.paused!==null)):lock?'<span></span>'+btn('Αποκάλυψη και ανατροφοδότηση','reveal','primary'): '<span></span>'+btn(s.cursor===s.slots.length-1?'Αποτελέσματα →':'Επόμενη →','next','primary'))+
  '</div></section>'+sidePanel()+'</div>','quiz',focus);updateClock();if(focus){const target=document.querySelector('.feedback')||document.getElementById('question-title');if(target){target.setAttribute('tabindex','-1');target.focus({preventScroll:true});if(s.phase==='locked'||s.phase==='feedback')target.scrollIntoView({block:'nearest'});}}
}
function choose(index,focusLock=false){
  if(!active||active.phase!=='presenting'||active.paused!==null||!currentSlot(active).order.includes(index)||currentSlot(active).removed.includes(index))return;
  active.selected=index;write();quiz();document.querySelector(focusLock?'[data-action="lock"]':'[data-action="choose"][data-index="'+index+'"]')?.focus({preventScroll:true});
}
function finishAnswer(kind='answer'){
  const s=active;if(!s||conflict)return;const q=currentQ(s,byId);if(!q)return;
  if(lockAnswer(s,q,rules,kind)){if(kind==='timeout'&&modal.open)dismiss();write();quiz(true);}
}
function record(s){
  if(s.recorded)return;
  const history=state.history,missed=new Set(history.missed);
  const scope=history.stats[s.mode]||(history.stats[s.mode]={correct:0,attempted:0});
  for(const x of s.slots.filter(x=>x.result)){scope.attempted++;if(x.result.outcome==='correct'){scope.correct++;if(s.mode!=='classroom')missed.delete(x.id)}else if(s.mode!=='classroom')missed.add(x.id);}
  history.missed=[...missed];history.recent=[s.slots.filter(x=>x.result).map(x=>x.id),...history.recent].slice(0,2);s.recorded=true;state.last=s;
}
function next(){
  if(!active||conflict)return;
  if(advance(active)){if(active.phase==='complete'){const s=active;record(s);active=null;write();results(s)}else{write();quiz(true)}}
}
function updateClock(){
  const s=active;if(!s||screen!=='quiz'||!s.timer||s.phase!=='presenting')return;
  const el=document.querySelector('#clock');if(!el)return;
  const remain=s.paused!==null?s.paused:Math.max(0,(s.deadline??Date.now())-Date.now());
  const sec=Math.ceil(remain/1000);el.textContent=Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');el.classList.toggle('urgent',sec<=10);if(remain<=0&&s.paused===null)finishAnswer('timeout');
}
setInterval(updateClock,200);
function pause(){
  const s=active;if(!s||s.mode!=='classroom'||!s.timer||s.phase!=='presenting')return;
  if(s.paused===null&&s.deadline<=Date.now()){finishAnswer('timeout');return}
  if(s.paused!==null){s.deadline=Date.now()+s.paused;s.paused=null}else{s.paused=Math.max(0,s.deadline-Date.now());s.deadline=null}write();quiz();
}
let resultSession=null;
function results(s){
  resultSession=s;const sum=summarize(s,byId,rules),isTeam=s.mode==='classroom',review=s.slots.filter(x=>x.result&&x.result.outcome!=='correct');
  const difficultyBreakdown=Object.fromEntries(DIFF.map(d=>[d,{n:0,c:0}]));
  const breakdown={};for(const x of s.slots.filter(x=>x.result)){const q=byId.get(x.id),k=q.primary_category,g=breakdown[k]||(breakdown[k]={n:0,c:0});g.n++;g.c+=x.result.outcome==='correct'?1:0;const d=difficultyBreakdown[q.difficulty];d.n++;d.c+=x.result.outcome==='correct'?1:0}
  const teams=isTeam?s.aids.map((_,i)=>({i,...summarize(s,byId,rules,i)})).sort((a,b)=>b.points-a.points):[];
  const stat=(l,v,sub='')=>'<div class="stat">'+l+'<strong>'+v+'</strong>'+esc(sub)+'</div>';
  show('<section class="summary-hero"><div class="eyebrow">'+esc(labels[s.mode])+'</div><h1>'+(s.phase==='complete'?(s.mode==='practice'?'Η μελέτη ολοκληρώθηκε.':'Ο αγώνας ολοκληρώθηκε.'):'Αποτελέσματα παρτίδας')+'</h1><p>Η αξία της γνώσης βρίσκεται και στην επανεξέταση των λαθών.</p></section>'+
  '<div class="stat-grid">'+stat('Ορθές',sum.correct+' / '+sum.done)+stat('Ακρίβεια',pct(sum.accuracy))+stat('Χωρίς Χορό',pct(sum.unassisted))+stat(s.mode==='practice'?'Προς επανάληψη':'Πόντοι',s.mode==='practice'?review.length:num(sum.points)+' / '+num(sum.max))+'</div>'+
  (isTeam?'<section class="card" style="margin-bottom:18px"><h2>Αποτελέσματα ομάδων</h2><table class="table"><thead><tr><th>Θέση</th><th>Ομάδα</th><th>Ορθές</th><th>Πόντοι</th></tr></thead><tbody>'+teams.map((t,i)=>'<tr><td>'+ (i===0?1:teams.findIndex(x=>x.points===t.points)+1)+'</td><td>'+names[t.i]+'</td><td>'+t.correct+'/'+t.done+'</td><td>'+num(t.points)+'</td></tr>').join('')+'</tbody></table></section>':'')+
  '<div class="result-grid"><section class="card"><h2>Ανά θεματική κατηγορία</h2><table class="table"><thead><tr><th>Κατηγορία</th><th>Ορθές / σύνολο</th></tr></thead><tbody>'+Object.entries(breakdown).map(([k,g])=>'<tr><td>'+esc(cats[k])+'</td><td>'+g.c+' / '+g.n+'</td></tr>').join('')+'</tbody></table><h3 class="difficulty-heading">Ανά βαθμίδα δυσκολίας</h3><table class="table"><thead><tr><th>Δυσκολία</th><th>Ορθές / σύνολο</th></tr></thead><tbody>'+DIFF.map(d=>'<tr><td>'+diffs[d]+'</td><td>'+(difficultyBreakdown[d].n?difficultyBreakdown[d].c+' / '+difficultyBreakdown[d].n:'—')+'</td></tr>').join('')+'</tbody></table><p class="advice muted">Λάθη '+sum.wrong+' · Παραλείψεις '+sum.pass+' · Λήξη χρόνου '+sum.timeout+'</p></section><section class="card"><h2>Ανατροφοδότηση</h2><div class="result-list">'+(review.length?review.map(x=>{const q=byId.get(x.id);return '<details><summary><span class="outcome">'+esc(outcomes[x.result.outcome])+'</span> · '+esc(q.prompt)+'</summary><p><strong>Επιλογή:</strong> '+esc(x.result.selected===null?'—':q.options[x.result.selected])+'</p><p><strong>Σωστό:</strong> '+esc(q.options[q.correct_index])+'</p><p>'+esc(q.explanation)+'</p><p class="source">'+esc(q.source.citation)+(q.source.verse_reference?' · στ. '+esc(q.source.verse_reference):'')+'<br>Κωδικός: '+esc(q.id)+'</p></details>'}).join(''):'<p style="margin-top:18px">Δεν υπάρχουν λανθασμένες ή παραλειφθείσες απαντήσεις.</p>')+'</div></section></div>'+
  '<div class="buttons" style="margin-top:20px">'+btn('Μελέτη λαθών','review','primary',disabled(!state.history.missed.length))+btn('Εξαγωγή αποτελεσμάτων CSV','export')+btn('Αξιολόγηση εφαρμογής','survey')+btn('Αρχική','home')+'</div><p class="notice" style="margin-top:18px">Οι πόντοι αποτελούν ένδειξη παιχνιδιού, όχι σχολική βαθμολογία ή μέτρηση ικανότητας.</p>','results')
}
function downloadCSV(rows,filename){
  const blob=new Blob([csvText(rows)],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function exportCSV(){
  const s=resultSession;if(!s)return;
  const rows=[['session','mode','question_id','team','unit','category','difficulty','result','chorus','swap','points','export_app_version','bank_version']];
  for(const x of s.slots.filter(x=>x.result)){const q=byId.get(x.id);rows.push([s.id,s.mode,x.id,s.mode==='classroom'?names[x.slot.team]:'',q.unit_id,q.primary_category,q.difficulty,x.result.outcome,x.chorus,x.swapped,x.result.points,APP_VERSION,bank.content_version??bank.schema_version]);}
  downloadCSV(rows,'Antigoni_2.0_'+s.id+'_results.csv');
}
const surveyQuestions=[['navigation','Κατάλαβα εύκολα πώς να ξεκινήσω και να κινηθώ στο παιχνίδι.'],['readability','Μπόρεσα να διαβάσω άνετα τις ερωτήσεις και τις επιλογές.'],['feedback','Η ανατροφοδότηση με βοήθησε να κατανοήσω τη σωστή απάντηση.'],['controls','Τα χειριστήρια και η διαδικασία επιλογής απάντησης ήταν σαφή.'],['reuse','Θα ήθελα να χρησιμοποιήσω ξανά την εφαρμογή για επανάληψη.']];
let surveyReturn='home';
function survey(){
  surveyReturn=screen==='results'?'results':screen==='teacher'?'teacher':'home';
  show('<button class="back" data-action="survey-back">← Επιστροφή</button><div class="page-heading"><div><div class="eyebrow">Προαιρετική αξιολόγηση ευχρηστίας</div><h1>Πώς ήταν η εμπειρία σου;</h1><p>Αξιολόγησε τη χρήση, όχι τις γνώσεις σου. Οι απαντήσεις δεν αποστέλλονται ούτε αποθηκεύονται στην εφαρμογή. Μπορείς να εξαγάγεις ένα ανώνυμο CSV και να το δώσεις προαιρετικά στον εκπαιδευτικό.</p></div></div><form id="pilot-survey" class="card survey-form"><div class="field-row"><div class="field"><label for="survey-role">Ρόλος</label><select required id="survey-role" name="role"><option value="">Επίλεξε</option><option value="student">Μαθητής/μαθήτρια</option><option value="teacher">Εκπαιδευτικός</option></select></div><div class="field"><label for="survey-mode">Λειτουργία που δοκίμασες</label><select required id="survey-mode" name="mode"><option value="">Επίλεξε</option>'+Object.entries(labels).map(([v,t])=>'<option value="'+v+'">'+t+'</option>').join('')+'</select></div></div><p class="muted survey-scale">1: Διαφωνώ απόλυτα · 2: Διαφωνώ · 3: Ούτε συμφωνώ ούτε διαφωνώ · 4: Συμφωνώ · 5: Συμφωνώ απόλυτα · Δ/Ε: Δεν εφαρμόζεται</p>'+surveyQuestions.map(([id,label])=>'<fieldset><legend>'+esc(label)+'</legend><div class="rating-row">'+[1,2,3,4,5,'NA'].map(v=>'<label class="rating"><input required type="radio" name="'+id+'" value="'+v+'"><span>'+(v==='NA'?'Δ/Ε':v)+'</span></label>').join('')+'</div></fieldset>').join('')+'<div class="field"><label for="survey-issue">Σημαντικότερο πρόβλημα (προαιρετικό)</label><select id="survey-issue" name="issue"><option value="none">Κανένα / δεν επιθυμώ να δηλώσω</option><option value="navigation">Πλοήγηση</option><option value="readability">Αναγνωσιμότητα</option><option value="question">Διατύπωση ή τεκμηρίωση ερώτησης</option><option value="technical">Τεχνική λειτουργία</option><option value="other">Άλλο</option></select></div><button class="btn primary" type="submit">Εξαγωγή ανώνυμου CSV</button><p class="advice muted">Δεν ζητούνται ονόματα, τάξη, σχολείο, αναγνωριστικά, βαθμοί ή άλλα προσωπικά στοιχεία. Η συμπλήρωση είναι προαιρετική.</p></form>','survey');
}
function surveyBack(){if(surveyReturn==='results'&&resultSession)results(resultSession);else if(surveyReturn==='teacher')teacherGuide();else home()}
document.addEventListener('submit',e=>{if(e.target.id!=='pilot-survey')return;e.preventDefault();const f=new FormData(e.target);const columns=['app_version','role','mode',...surveyQuestions.map(q=>q[0]),'issue'];downloadCSV([columns,[APP_VERSION,...columns.slice(1).map(k=>f.get(k))]],'Antigoni_2.0_anonymi_axiologisi.csv');note('Δημιουργήθηκε το αρχείο CSV. Δεν έγινε αποστολή.');});
function teacherGuide(){
  const refs=bank&&bank.sources?Object.values(bank.sources).map(x=>'<li>'+esc(x.reference)+'</li>').join(''):'';
  show('<button class="back" data-action="home">← Αρχική</button><div class="page-heading"><div><div class="eyebrow">Β΄ Λυκείου · Εκπαιδευτικός</div><h1>Οδηγός για την τάξη</h1><p>Διαμορφωτική αξιολόγηση και τεκμηριωμένη συζήτηση του κειμένου της Αντιγόνης.</p></div></div><div class="guide-grid"><section class="card guide-card"><h2>Πρόταση 45 λεπτών</h2><ol class="guide-steps"><li><strong>5΄ · Προετοιμασία:</strong> επιλέξτε μόνο τη διδαγμένη ύλη και εξηγήστε τους κανόνες.</li><li><strong>10΄ · Μελέτη:</strong> πέντε ερωτήσεις, ατομικά ή σε ζεύγη.</li><li><strong>15΄ · Ομάδες:</strong> δύο έως τέσσερις ομάδες, ισότιμοι γύροι. Αιτιολόγηση πριν από την αποκάλυψη της λύσης.</li><li><strong>8΄ · Αναστοχασμός:</strong> επιστροφή στο κείμενο, αντιπαραβολή σωστής και εσφαλμένων επιλογών.</li><li><strong>7΄ · Αξιολόγηση:</strong> προαιρετικό ανώνυμο ερωτηματολόγιο, χωρίς βαθμούς ή προσωπικά στοιχεία.</li></ol><p>Οι χρόνοι είναι ενδεικτικοί. Αν χρειάζεται, συνεχίστε τους ισότιμους γύρους στην επόμενη ώρα.</p>'+btn('Έναρξη ομαδικής δραστηριότητας','setup','primary','data-mode="classroom"')+'</section><section class="card guide-card"><h2>Ανατροφοδότηση και έλεγχος</h2><p>Αξιοποιήστε την παραπομπή στο σχολικό βιβλίο και τον κωδικό ερώτησης για να εντοπίσετε το χωρίο. Η επιτυχία σε ένα παιχνίδι δεν αποδεικνύει αυτομάτως μαθησιακή βελτίωση.</p><p>Δεν συλλέγονται στοιχεία μαθητών. Το ιστορικό και οι εξαγωγές παραμένουν στη συσκευή. Σε κοινόχρηστο υπολογιστή, διαγράψτε την πρόοδο με ενημέρωση των χρηστών.</p><p class="notice">Η τράπεζα έχει περάσει φιλολογική επιμέλεια, αλλά η εκπαιδευτική επικύρωση και η πιλοτική εφαρμογή στην τάξη εκκρεμούν. Οι βαθμίδες δυσκολίας είναι ενδεικτικές.</p>'+btn('Ανώνυμη αξιολόγηση','survey')+'</section><section class="card guide-card guide-sources"><h2>Πηγές της τράπεζας</h2><p>Βιβλιογραφικές αναφορές με βάση τα μεταδεδομένα του Σταδίου 3. Η ανατροφοδότηση παραπέμπει στις αντίστοιχες σελίδες και, όπου υπάρχουν, στους στίχους.</p><ul>'+refs+'</ul></section></div>','teacher');
}
function about(){
  modalCallback=null;modalBody.innerHTML='<h2 id="modal-title">Οδηγίες και ρυθμίσεις</h2><p><strong>Antigoni 2.0 v1.0.2-rc.4</strong><br>Τράπεζα 1.1.9 · 500 ερωτήσεις. Η εφαρμογή λειτουργεί τοπικά, χωρίς λογαριασμούς ή αποστολή αποτελεσμάτων.</p><p>Επίλεξε με τα πλήκτρα 1–4 και πάτησε Enter για οριστικοποίηση· μπορείς επίσης να χρησιμοποιήσεις Tab και τα κουμπιά επιλογής. Η ομαδική λειτουργία χρησιμοποιεί μία κοινή συσκευή.</p><p>Για διαμορφωτική εξάσκηση, όχι για επίσημες εξετάσεις. Οι απαντήσεις είναι διαθέσιμες στον κώδικα· η εμπειρική αξιολόγηση στην τάξη εκκρεμεί.</p><h3>Εμφάνιση και προσβασιμότητα</h3><label class="checkitem"><input id="large-text" type="checkbox" '+(display.large?'checked':'')+'><span>Μεγαλύτερο κείμενο (προβολή στην τάξη)</span></label><label class="checkitem"><input id="high-contrast" type="checkbox" '+(display.contrast?'checked':'')+'><span>Υψηλή αντίθεση</span></label><div class="buttons">'+btn('Διαγραφή τοπικής προόδου','reset','secondary')+btn('Κλείσιμο','modal-cancel','primary')+'</div>';if(!modal.open)modal.showModal()
}
document.addEventListener('change',async e=>{
  if(['large-text','high-contrast'].includes(e.target.id)){changeDisplay();return;}
  if(e.target.id==='bank-file'){try{const file=e.target.files[0];if(file){await loadBank(await file.text());note('Η τράπεζα επαληθεύτηκε: 500 ερωτήσεις.')}}catch(err){loadError=err.message;showImport()}return;}
  if(screen==='setup'&&(e.target.dataset.field||e.target.dataset.setting||e.target.id==='pilot'))syncSetup();
});
document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-action]');if(!b||b.disabled)return;
  const action=b.dataset.action;if(conflict&&!['home','about','modal-cancel','fullscreen'].includes(action)){note('Η πρόοδος άλλαξε σε άλλη καρτέλα. Αναφόρτωσε τη σελίδα.');return}
  switch(action){
    case 'home':case 'exit':if(active&&screen==='quiz'){confirmModal('Επιστροφή στην αρχική','Η παρτίδα αποθηκεύεται. Αν ο χρόνος είναι ενεργός, συνεχίζεται μέχρι τη λήξη του.','Αρχική',home)}else home();break;
    case 'setup':startSettings(b.dataset.mode);break;
    case 'resume':quiz(true);break;
    case 'review':startSettings('practice',true);break;
    case 'last':if(state.last)results(state.last);break;
    case 'clear-filter':document.querySelectorAll('input[data-field="'+b.dataset.field+'"]').forEach(x=>x.checked=false);syncSetup();break;
    case 'preview':preview();break;
    case 'begin':begin();break;
    case 'choose':choose(Number(b.dataset.index));break;
    case 'lock':finishAnswer();break;
    case 'pass':confirmModal('Παράλειψη ερώτησης','Η παράλειψη καταγράφεται χωρίς πόντους.','Παράλειψη',()=>finishAnswer('pass'));break;
    case 'chorus':confirmModal('Βοήθεια Χορός','Δύο λανθασμένες επιλογές αφαιρούνται. Η ορθή απάντηση αξίζει το 60% των πόντων.','Χρήση βοήθειας',()=>{if(useChorus(active,currentQ(active,byId))){write();quiz()}else note('Η βοήθεια δεν είναι διαθέσιμη.')});break;
    case 'swap':confirmModal('Αλλαγή ερώτησης','Η νέα ερώτηση έχει ίδια δυσκολία και φίλτρα. Η παλιά δεν θα εμφανιστεί ξανά.','Αλλαγή',()=>{if(useSwap(active,selectPool(bank.questions,active.filters),byId)){write();quiz(true)}else note('Δεν υπάρχει κατάλληλη αντικατάσταση. Η βοήθεια διατηρήθηκε.')});break;
    case 'reveal':if(active?.phase==='locked'){active.phase='feedback';write();quiz(true)}break;
    case 'next':next();break;
    case 'pause':pause();break;
    case 'export':exportCSV();break;
    case 'survey':survey();break;
    case 'teacher':teacherGuide();break;
    case 'survey-back':surveyBack();break;
    case 'about':about();break;
    case 'reset':confirmModal('Διαγραφή προόδου','Θα διαγραφούν η ενεργή παρτίδα και το τοπικό ιστορικό από αυτή τη συσκευή.','Διαγραφή',()=>{active=null;state={schema:1,active:null,last:null,history:{recent:[],missed:[],stats:{}}};pilot=false;write();home();note('Η τοπική πρόοδος διαγράφηκε.')});break;
    case 'fullscreen':if(document.fullscreenElement)document.exitFullscreen?.();else document.documentElement.requestFullscreen?.().catch(()=>note('Η πλήρης οθόνη δεν υποστηρίζεται εδώ.'));break;
    case 'modal-cancel':dismiss();break;
    case 'modal-confirm':{const fn=modalCallback;dismiss();fn?.();break;}
  }
});
document.addEventListener('keydown',e=>{
  if(screen!=='quiz'||modal.open||conflict||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)||e.ctrlKey||e.altKey||e.metaKey)return;
  if(/^[1-4]$/.test(e.key)){const sl=currentSlot(active);if(active.phase==='presenting'){e.preventDefault();choose(sl.order[Number(e.key)-1],true);}}
  if(e.key==='Enter'&&e.target.tagName!=='BUTTON'&&e.target.tagName!=='SUMMARY'&&active){if(active.phase==='presenting'&&active.selected!==null){e.preventDefault();finishAnswer()}else if(active.phase==='feedback'){e.preventDefault();next()}}
});
window.addEventListener('storage',e=>{if(e.key===STORAGE&&e.newValue!==JSON.stringify(state)){conflict=true;note('Άλλη καρτέλα τροποποίησε την πρόοδο. Αναφόρτωσε τη σελίδα πριν συνεχίσεις.')}});
bootstrap();
