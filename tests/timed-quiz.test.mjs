import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
function harness(){
 let now=0,raf=0;const nodes=new Map(),pending=new Map();
 class E {
  constructor(){this.children=[];this.textContent='';this.value='10';this.style={};this.dataset={};this.classes=new Set();this.classList={add:c=>this.classes.add(c),remove:c=>this.classes.delete(c),contains:c=>this.classes.has(c),toggle:(c,v)=>v?this.classes.add(c):this.classes.delete(c)};this.attributes={};this.hidden=false;this.inert=false;this.isConnected=true;}
  append(...n){this.children.push(...n)}replaceChildren(){this.children=[]}
  addEventListener(){}setAttribute(k,v){this.attributes[k]=v}
  querySelector(){return this.children[2]}
  focus(){doc.activeElement=this}
  closest(){return null}
  querySelectorAll(){return [doc.getElementById('quizClose'),...doc.getElementById('quizChoices').children,doc.getElementById('quizNext')].filter(b=>!b.disabled)}
 }
 const listeners={};const doc={addEventListener(type,f){listeners[type]=f},getElementById(id){if(!nodes.has(id))nodes.set(id,new E());return nodes.get(id)},createElement(){return new E()},querySelector(){return this.getElementById('flashLauncher')}};
 doc.body=new E();doc.body.children=[doc.getElementById('main'),doc.getElementById('quizOverlay'),doc.getElementById('priorInert')];doc.getElementById('priorInert').inert=true;doc.activeElement=doc.getElementById('flashLauncher');
 const ctx=vm.createContext({document:doc,window:{addEventListener(){}},performance:{now:()=>now},requestAnimationFrame:f=>(pending.set(++raf,f),raf),cancelAnimationFrame:id=>pending.delete(id)});
 vm.runInContext(script,ctx);
 return {ctx,doc,at(t){now=t},key(key,options={}){let handled=false;listeners.keydown?.({key,...options,preventDefault(){handled=true}});return handled},run(s){return vm.runInContext(s,ctx)}};
}
const words=[
 {no:1,word:'reject',meaning:'拒否する'}, {no:2,word:'refuse',meaning:'拒否する'},
 {no:3,word:'decline',meaning:'申し出を断る、拒む'}, {no:4,word:'deny',meaning:'否定する'},
 {no:5,word:'oppose',meaning:'反対する、拒絶する'}, {no:6,word:'tree',meaning:'木'},
 {no:7,word:'bicycle',meaning:'自転車'}, {no:8,word:'pencil',meaning:'鉛筆'} ];
test('similar meanings prioritized, identical gloss excluded, four distinct answers',()=>{
 const h=harness();h.ctx.words=words;
 const res=h.run('quizOptions(quizFeatures(words[0]),words.map(quizFeatures),true,()=>0.5)');
 assert.equal(res.length,4);assert.equal(res.filter(x=>x.correct).length,1);
 assert.equal(new Set(res.map(x=>x.text)).size,4);
 assert.equal(res.filter(x=>x.text==='拒否する').length,1);
 assert.ok(res.some(x=>x.text==='反対する、拒絶する'));assert.ok(!res.some(x=>x.text==='木'));
 const rev=h.run('quizOptions(words[0],words,false,()=>0.5)');
 assert.ok(rev.some(x=>x.text==='reject'&&x.correct));assert.ok(!rev.some(x=>x.text==='refuse'));
});
test('actual Eiken books: both directions yield four distinct choices',()=>{
 for(const [key,max] of Object.entries({'eiken-pre2':1450,'eiken-2':2020,'eiken-pre1':2412,'eiken-1':2946})){
  const h=harness();h.ctx.input=readFileSync(new URL('../'+key+'.csv',import.meta.url),'utf8');h.ctx.max=max;
  const res=h.run('(()=>{const w=parseEikenCSV(input,max),f=w.map(quizFeatures);return [0,Math.floor(max/2),max-1].flatMap(i=>[true,false].map(d=>quizOptions(f[i],f,d,()=>0.5)))})()');
  for(const options of res){assert.equal(options.length,4);assert.equal(options.filter(x=>x.correct).length,1);assert.equal(new Set(options.map(x=>x.text)).size,4)}
 }
});
test('timer deadline, double tap protection, score, timeout, replay and close',()=>{
 const h=harness();h.ctx.words=words;
 h.run("allWords['1900']=words;currentWords=words.slice(0,3);currentTableBook='1900';startQuiz()");
 const correct=h.run('quizSession.questions[0].options.findIndex(o=>o.correct)');
 h.at(100);h.run('quizAnswer('+correct+');quizAnswer('+correct+')');assert.equal(h.run('quizSession.score'),1);
 assert.ok(h.doc.getElementById('quizChoices').children[correct].classList.contains('correct'));
 h.run('advanceQuiz()');const wrong=h.run('quizSession.questions[1].options.findIndex(o=>!o.correct)');
 h.run('quizAnswer('+wrong+')');assert.equal(h.run('quizSession.score'),1);assert.ok(h.doc.getElementById('quizChoices').children[wrong].classList.contains('incorrect'));
 h.run('advanceQuiz()');h.at(10300);h.run('quizTick()');assert.match(h.doc.getElementById('quizFeedback').textContent,/時間切れ/);
 assert.equal(h.run('quizSession.missed.length'),2);h.run('advanceQuiz()');assert.equal(h.doc.getElementById('quizFinalScore').textContent,'1 / 3');
 h.run('restartQuiz(true)');assert.equal(h.run('quizSession.questions.length'),2);h.run('closeQuiz()');assert.equal(h.run('quizSession'),null);
});

test('Eiken EX 2 equivalents are excluded in both directions, including scope annotations',()=>{
 const h=harness();h.ctx.input=readFileSync(new URL('../eiken-2.csv',import.meta.url),'utf8');
 const cases=h.run(`(()=>{
  const rows=parseEikenCSV(input,2020),pool=rows.map(quizFeatures);
  const pairs=[[39,805],[181,1355],[1143,1617],[8,908]];
  function rand(seed){let z=seed>>>0;return()=>{z=(Math.imul(z,1664525)+1013904223)>>>0;return z/4294967296}}
  let count=0;
  for(const [a,b] of pairs)for(const [q,d] of [[a,b],[b,a]])for(const direction of [true,false])for(let seed=1;seed<=50;seed++){
   const opts=quizOptions(pool[q-1],pool,direction,rand(seed));
   const forbidden=direction?pool[d-1].row.meaning:pool[d-1].row.word;
   if(opts?.length!==4||opts.filter(o=>o.correct).length!==1||new Set(opts.map(o=>o.text)).size!==4||opts.some(o=>!o.correct&&o.text===forbidden))return -1;
   count++;
  }return count;
 })()`);
 assert.equal(cases,800);
});
test('core meaning excludes annotated synonyms, not distinct concepts or negation',()=>{
 const h=harness();const result=h.run(`(()=>{
  const q=quizFeatures({word:'ban',meaning:'～を禁止する'});
  const synonym=quizFeatures({word:'prohibit',meaning:'〈法・規則などが〉～を禁止する'});
  const near=quizFeatures({word:'restrict',meaning:'～を制限する'});
  const negative=quizFeatures({word:'permit',meaning:'～を禁止しない'});
  return [quizEquivalent(q,synonym),quizEquivalent(q,near),quizEquivalent(q,negative)];
 })()`);
 assert.deepEqual(Array.from(result),[true,false,false]);
});

test('quiz modal retains score and deadline; traps focus and returns it on close',()=>{
 const h=harness();h.ctx.words=words;
 const launcher=h.doc.getElementById('flashLauncher'),main=h.doc.getElementById('main'),prior=h.doc.getElementById('priorInert');
 h.doc.getElementById('flashMode').value='quiz';
 h.run("allWords['1900']=words;currentWords=words.slice(0,3);currentTableBook='1900';openFlash()");
 assert.equal(h.doc.activeElement,h.doc.getElementById('quizPrompt'));
 assert.equal(main.inert,true);assert.equal(prior.inert,true);
 assert.equal(h.key('Tab'),true);assert.equal(h.doc.activeElement,h.doc.getElementById('quizClose'));
 assert.equal(h.key('Tab',{shiftKey:true}),true);assert.equal(h.doc.activeElement,h.doc.getElementById('quizChoices').children[3]);
 h.doc.getElementById('quizPrompt').focus();
 const correct=h.run('quizSession.questions[0].options.findIndex(o=>o.correct)');
 assert.equal(h.key(String(correct+1)),true);
 assert.equal(h.doc.activeElement,h.doc.getElementById('quizNext'));
 assert.equal(h.key('Enter'),true);
 assert.equal(h.doc.activeElement,h.doc.getElementById('quizPrompt'));
 assert.equal(h.run('quizSession.index'),1);assert.equal(h.run('quizSession.score'),1);
 const deadline=h.run('quizSession.deadline');
 h.at(200);h.key('Enter');h.run('openFlash();startQuiz()');
 assert.equal(h.run('quizSession.index'),1);assert.equal(h.run('quizSession.score'),1);assert.equal(h.run('quizSession.deadline'),deadline);
 assert.equal(h.key('Escape'),true);
 assert.equal(h.doc.activeElement,launcher);assert.equal(main.inert,false);assert.equal(prior.inert,true);assert.equal(h.run('quizSession'),null);
});

test('austerity and near-duplicate meanings: every option is the same inferred POS and pairwise distinct',()=>{
 const h=harness();h.ctx.input=readFileSync(new URL('../eiken-1.csv',import.meta.url),'utf8');
 const result=h.run(`(()=>{
  const pool=parseEikenCSV(input,2946).map(quizFeatures),q=pool.find(f=>f.row.word==='austerity');
  const stringent=pool.find(f=>f.row.word==='stringent'),rigorous=pool.find(f=>f.row.word==='rigorous');
  const checks=[q.pos,stringent.pos,rigorous.pos,quizTooClose(q,stringent),quizTooClose(q,rigorous),quizTooClose(stringent,rigorous),pool.find(f=>f.row.word==='stagnant').pos];
  for(const f of [q,stringent,rigorous])for(const dir of [true,false])for(let seed=0;seed<20;seed++){
    let z=seed+1;const rng=()=>{z=(Math.imul(z,1664525)+1013904223)>>>0;return z/4294967296};
    const opts=quizOptions(f,pool,dir,rng);if(!opts||opts.length!==4||opts.filter(o=>o.correct).length!==1)return ['invalid choices'];
    const selected=opts.map(o=>pool.find(p=>(dir?p.row.meaning:p.row.word)===o.text&&p.pos===f.pos));
    if(selected.some(p=>!p)||selected.some((p,i)=>selected.slice(i+1).some(other=>quizTooClose(p,other))))return ['mixed POS or ambiguous choices'];
  }return checks;
 })()`);
 assert.deepEqual(Array.from(result),['noun','adjective','adjective',true,true,true,'adjective']);
});

test('distractors are mutually distinct, not just distinct from the correct answer',()=>{
 const h=harness();h.ctx.set=[{word:'policy',meaning:'政策'},{word:'severity',meaning:'厳格さ、厳しさ'},{word:'strictness',meaning:'規律の厳格さ、厳しさ'},{word:'influence',meaning:'影響力'},{word:'reform',meaning:'改革'},{word:'tax',meaning:'税金'},{word:'strict',meaning:'厳しい、厳格な'}];
 const result=h.run('quizOptions(set[0],set,true,()=>0.5)');
 assert.equal(result.length,4); assert.ok(!result.some(x=>x.text==='厳しい、厳格な'));
 assert.ok(result.filter(x=>x.text.includes('厳しさ')).length<=1);
});
