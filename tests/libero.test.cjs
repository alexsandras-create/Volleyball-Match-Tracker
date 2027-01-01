const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
const script=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).join('\n');
function app(){
  const nodes=new Map(),storage=new Map();
  function node(id){
    if(!nodes.has(id))nodes.set(id,{value:'',textContent:'',innerHTML:'',style:{},classList:{add(){},remove(){},toggle(){}},setAttribute(){},showModal(){this.open=true},close(){this.open=false}});
    return nodes.get(id);
  }
  const context=vm.createContext({
    localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)},
    document:{getElementById:node,querySelectorAll:()=>[],addEventListener(){},body:node('body')},
    navigator:{},location:{protocol:'http:'},crypto:{randomUUID},
    setTimeout(){return 1},clearTimeout(){},confirm(){return true},console
  });
  const run=s=>vm.runInContext(s,context);
  const json=s=>JSON.parse(JSON.stringify(run(s)));
  run(script);
  run(`
    db={teams:[{id:'t',name:'Testteam',players:[],jerseyNumbers:{}}],players:[],matches:[]};
    current='m';
    let initial={'1':'p1','2':'p2','3':'p3','4':'p4','5':'p5','6':'p6'};
    let m={id:current,teamId:'t',team:'Testteam',opponent:'Testgegner',date:'2026-01-01',bestOf:5,currentSet:1,
      roster:Array.from({length:9},(_,i)=>({playerId:'p'+(i+1),id:'p'+(i+1),name:'Test '+(i+1),number:String(i+1)})),
      sets:[{number:1,us:0,opp:0,closed:false,serve:'opp'}],
      lineups:{1:clone(initial)},initialLineups:{1:clone(initial)},initialServe:{1:'opp'},events:[],controls:[],
      substitutions:[],liberoIds:['p7','p8'],liberoActive:{}};
    db.matches.push(m);
    let add=(result,playerId)=>appendEvent(m,{id:uid(),set:1,rally:nextRally(m),playerId:playerId||null,category:playerId?'attack':'manual',result,detail:'Test',quality:null,time:'2026-01-01T00:00:00Z'});
  `);
  return {run,json,node,storage,context};
}
test('Libero overlay is separate, one Libero at a time; front and ordinary substitutions guarded',()=>{
  const {run,json,node}=app();
  assert.equal(run("commitLibero(m,'3','p7')"),false);
  assert.equal(run("commitLibero(m,'5','p9')"),false);
  assert.equal(run("commitLibero(m,'5','p7')"),true);
  assert.equal(run("lineup(m)['5']"),'p7');
  assert.equal(run("regularLineup(m)['5']"),'p5');
  assert.equal(run("commitLibero(m,'6','p8')"),false);
  node('subPosition').value='5'; node('subPlayer').value='p9';
  run('substitute()');
  assert.equal(run("lineup(m)['5']"),'p7');
  assert.equal(run("regularLineup(m)['5']"),'p5');
  assert.equal(run("commitLibero(m,'5')"),true);
  assert.equal(run("lineup(m)['5']"),'p5');
  assert.deepEqual(json('m.controls.map(c=>c.type)'),['liberoIn','liberoOut']);
  assert.deepEqual(json('m.substitutions.map(c=>[c.out,c.in])'),[['p5','p7'],['p7','p5']]);
  assert.equal(run('m.events.length'),0);
  assert.deepEqual(json('[setOf(m).us,setOf(m).opp]'),[0,0]);
});
test('Libero rotates through rear positions and returns before front-row rotation, replay equivalent',()=>{
  const {run,json}=app();
  assert.equal(run("commitLibero(m,'1','p7')"),true);
  run("add('point','p7')"); // 1 -> 6
  assert.equal(run("lineup(m)['6']"),'p7');
  assert.equal(run("m.events[0].lineupBefore['1']"),'p7');
  assert.equal(run("m.events[0].lineupAfter['6']"),'p7');
  run("add('error');add('point')"); // 6 -> 5
  assert.equal(run("lineup(m)['5']"),'p7');
  run("add('error');add('point')"); // 5 -> 4, must return
  assert.equal(run("lineup(m)['4']"),'p1');
  assert.equal(run("activeLibero(m)"),null);
  assert.equal(run("m.events.at(-1).liberoReturn.liberoId"),'p7');
  assert.equal(run("m.events.at(-1).lineupBefore['5']"),'p7');
  assert.equal(run("m.events.at(-1).lineupAfter['4']"),'p1');
  const before=json('[m.lineups,m.liberoActive,m.events.map(e=>[e.lineupBefore,e.lineupAfter,e.liberoReturn])]');
  run('replay(m)');
  assert.deepEqual(json('[m.lineups,m.liberoActive,m.events.map(e=>[e.lineupBefore,e.lineupAfter,e.liberoReturn])]'),before);
});
test('point correction and deleted Libero controls do not leave stale automatic returns',()=>{
  const {run}=app();
  run("commitLibero(m,'5','p7');add('point')");
  assert.equal(run('activeLibero(m)'),null);
  assert.equal(run("m.events[0].liberoReturn.replacedId"),'p5');
  run("m.events[0].result='neutral';replay(m,1)");
  assert.equal(run("lineup(m)['5']"),'p7');
  assert.equal(run("m.events[0].liberoReturn===undefined"),true);
  run('removeLiberoControl(m.controls[0].id,false)');
  assert.equal(run("lineup(m)['5']"),'p5');
  assert.equal(run('m.controls.length'),0);
  assert.equal(run('m.substitutions.length'),0);
});
test('events stay attributed to actual player and invalid anchored control flagged on replay',()=>{
  const {run}=app();
  run("add('error');commitLibero(m,'5','p7');add('neutral','p7')");
  assert.equal(run('m.events[1].playerId'),'p7');
  assert.equal(run("m.events[1].lineupBefore['5']"),'p7');
  run("m.events[0].result='point';replay(m,1)");
  assert.equal(run('m.controls[0].unresolved'),true);
  assert.equal(run('activeLibero(m)'),null);
  assert.equal(run('m.events[1].playerId'),'p7'); // historical action identity never changed
  assert.equal(run("lineup(m)['4']"),'p5');
});
test('manual rotation derives return; latest explicit Libero control can be undone',()=>{
  const {run}=app();
  run("commitLibero(m,'5','p7');manualRotate()");
  assert.equal(run("activeLibero(m)"),null);
  assert.equal(run("m.controls.at(-1).liberoReturn.liberoId"),'p7');
  run('replay(m,1)');
  assert.equal(run("lineup(m)['4']"),'p5');
  run("commitLibero(m,'6','p8');undo()");
  assert.equal(run("activeLibero(m)"),null);
  assert.equal(run('m.controls.length'),2);
  assert.equal(run('m.substitutions.length'),1);
});
test('legacy games migrate without inferring roles or mutating lineups',()=>{
  const {run,json}=app();
  run("delete m.liberoIds;delete m.liberoActive;m.substitutions.push({type:'libero',in:'p7',out:'p1'});migrate()");
  assert.deepEqual(json('m.liberoIds'),[]);
  assert.deepEqual(json('m.liberoActive'),{});
  assert.equal(run("lineup(m)['1']"),'p1');
  assert.equal(run("m.substitutions[0].type"),'libero');
});
