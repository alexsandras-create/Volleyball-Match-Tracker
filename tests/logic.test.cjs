const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {randomUUID}=require('node:crypto');
const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
const script=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).join('\n');
const KEY='volleyball_tracker_data';

// Minimal browser interfaces solely to exercise the actual inline application
// logic, not a simulator of layout, real input interactions or service workers.
function app() {
  const values=new Map(),nodes=new Map();
  function node(id) {
    if(!nodes.has(id)) nodes.set(id,{value:'',textContent:'',innerHTML:'',style:{},classList:{add(){},remove(){},toggle(){}},setAttribute(){},showModal(){this.open=true},close(){this.open=false}});
    return nodes.get(id);
  }
  const context=vm.createContext({
    localStorage:{getItem:key=>values.get(key)??null,setItem:(key,v)=>values.set(key,v)},
    document:{getElementById:node,querySelectorAll:()=>[],addEventListener(){},body:node('body')},
    navigator:{},location:{protocol:'http:'},crypto:{randomUUID},
    setTimeout(){return 1},clearTimeout(){},confirm(){return true},console
  });
  const run=source=>vm.runInContext(source,context);
  // Expose return values as ordinary JSON to avoid VM realm prototype differences.
  const json=source=>JSON.parse(JSON.stringify(run(source)));
  run(script);
  run(`
    db={teams:[{id:'t',name:'Testteam',players:['p1','p2','p3','p4','p5','p6','p7'],jerseyNumbers:{}}],players:[],matches:[]};
    current='m';
    let fixtureLineup={'1':'p1','2':'p2','3':'p3','4':'p4','5':'p5','6':'p6'};
    let m={id:current,teamId:'t',team:'Testteam',opponent:'Testgegner',date:'2026-01-01',bestOf:5,currentSet:1,
      roster:Array.from({length:7},(_,i)=>({playerId:'p'+(i+1),name:'Test '+(i+1),number:String(i+1)})),
      sets:[{number:1,us:0,opp:0,closed:false,serve:'opp'}],lineups:{1:clone(fixtureLineup)},
      initialLineups:{1:clone(fixtureLineup)},initialServe:{1:'opp'},events:[],controls:[],substitutions:[]};
    db.matches.push(m);
    let add=(result,category='manual',playerId=null,quality=null)=>appendEvent(m,{id:uid(),set:m.currentSet,rally:nextRally(m),playerId,category,result,detail:'Test',quality,time:'2026-01-01T00:00:00Z'});
  `);
  return {run,json,node,values,context};
}
test('rallies, score and clockwise rotation after service-right change',()=>{
  const {run,json}=app();
  run("add('positive','reception','p1',3); add('neutral','attack','p2',2)");
  assert.deepEqual(json('m.events.map(e=>e.rally)'),[1,1]);
  assert.deepEqual(json('[setOf(m).us,setOf(m).opp]'),[0,0]);
  assert.equal(run("add('point','attack','p2',3)"),true);
  assert.deepEqual(json('m.lineups[1]'),{'1':'p2','2':'p3','3':'p4','4':'p5','5':'p6','6':'p1'});
  assert.equal(run("add('point')"),false);
  assert.equal(run("add('error')"),false);
  assert.deepEqual(json('m.events.map(e=>e.rally)'),[1,1,1,2,3]);
  assert.deepEqual(json('[setOf(m).us,setOf(m).opp,setOf(m).serve]'),[2,1,'opp']);
});
test('replay after event correction and removal preserves control ordering',()=>{
  const {run,json}=app();
  run(`
    add('point'); add('error');
    m.controls.push({id:'c',set:1,at:2,type:'substitution',position:'1',in:'p7'});
    m.substitutions.push({id:'c',set:1,at:2,position:'1',in:'p7'});
    replay(m);add('point');
    m.events[0].result='neutral';replay(m,1);
  `);
  assert.deepEqual(json('[setOf(m).us,setOf(m).opp]'),[1,1]);
  assert.equal(run("m.events[2].lineupBefore['1']"),'p7');
  assert.equal(run("m.events[2].lineupAfter['6']"),'p7');
  run('removeEvent(m.events[0].id)');
  assert.equal(run('m.controls[0].at'),1);
  assert.equal(run('m.substitutions[0].at'),1);
  assert.deepEqual(json('m.events.map(e=>e.rally)'),[1,2]);
  assert.deepEqual(json('[setOf(m).us,setOf(m).opp]'),[1,1]);
});
test('ordinary and deciding sets require two-point lead; aborted set does not count',()=>{
  const {run}=app();
  for(const [number,us,opp,closed] of [[1,24,24,false],[1,25,24,false],[1,26,24,true],[5,15,14,false],[5,16,14,true]]){
    assert.equal(run(`(()=>{const s={number:${number},us:${us},opp:${opp}};checkSet(m,s);return s.closed})()`),closed);
  }
  run("m.sets=[{number:1,us:25,opp:23,closed:true},{number:2,us:25,opp:23,closed:true,abortedAt:'test'},{number:3,us:25,opp:23,closed:true}]");
  assert.equal(run('matchStatus(m)'),'Offen');
  run("m.sets.push({number:4,us:25,opp:23,closed:true})");
  assert.equal(run('matchStatus(m)'),'Beendet');
});
test('unknown initial serve does not rotate and legacy replay keeps unresolvable lineup',()=>{
  const {run,json}=app();
  run("setOf(m).serve=null;m.initialServe[1]=null;add('point')");
  assert.deepEqual(json('m.lineups[1]'),json('fixtureLineup'));
  run("delete m.initialLineups;delete m.legacyRotationSets;migrate();replay(m);");
  assert.deepEqual(json('m.legacyRotationSets'),[1]);
  assert.deepEqual(json('m.lineups[1]'),json('fixtureLineup'));
});
test('statistics denominators and undefined metric; simple and manual input stay distinct',()=>{
  const {run,node}=app();
  run(`
   add('point','attack','p1',3); add('error','attack','p1',0);add('neutral','attack','p1',2);
   add('point','service','p1',3);add('error','service','p1',0);
   add('positive','reception','p1',3);add('neutral','reception','p1',2);
   add('point','simple','p1',3);add('point'); renderStats();
  `);
  const result=node('statsOutput').innerHTML;
  assert.match(result,/Angriffspunktquote: 33\.3 %/);
  assert.match(result,/Angriffseffizienz: 0\.0 %/);
  assert.match(result,/Perfekte Annahme: 50\.0 %/);
  assert.match(result,/Assquote: 50\.0 %/);
  assert.match(result,/Aufschlagfehlerquote: 50\.0 %/);
  assert.equal(run('pct(0,0)'),'–');
});
test('successful persistence and visible feedback on write failure',()=>{
  const {run,json,node,values,context}=app();
  run("add('point');add('error')");
  const saved=JSON.parse(values.get(KEY));
  assert.equal(saved.currentMatch,'m');
  assert.equal(saved.matches[0].events.length,2);
  run('db={teams:[],players:[],matches:[]};current=null;load()');
  assert.deepEqual(json('[game().sets[0].us,game().sets[0].opp]'),[1,1]);
  context.localStorage.setItem=()=>{throw new Error('test quota');};
  assert.equal(run('save()'),false);
  assert.equal(node('saveState').textContent,'Speicherfehler');
});

test('complete five-set synthetic game and replay produce the same final scores',()=>{
  const {run,json}=app();
  run(`
    const endings=[[25,23],[24,26],[26,24],[19,25],[17,15]];
    let transitions=[];
    for (let i=0;i<endings.length;i++) {
      const s=setOf(m);
      m.initialLineups[s.number]=clone(fixtureLineup);m.lineups[s.number]=clone(fixtureLineup);
      s.serve='opp';m.initialServe[s.number]='opp';
      const [us,opp]=endings[i];
      const winner=us>opp?'point':'error';
      const a=us-(winner==='point'?2:0),b=opp-(winner==='error'?2:0);
      for(let j=0;j<Math.max(a,b);j++){if(j<a)add('point');if(j<b)add('error');}
      const wasOpen=!s.closed;add(winner);const beforeEnd=!s.closed;add(winner);
      transitions.push({us:s.us,opp:s.opp,wasOpen,beforeEnd,closed:s.closed});
      if(i<endings.length-1)nextSet();
    }
  `);
  const transitions=json('transitions');
  assert.deepEqual(transitions.map(s=>[s.us,s.opp]),[[25,23],[24,26],[26,24],[19,25],[17,15]]);
  assert.ok(transitions.every(s=>s.wasOpen&&s.beforeEnd&&s.closed));
  assert.equal(run('matchStatus(m)'),'Beendet');
  const before=json('m.sets');run('replay(m)');assert.deepEqual(json('m.sets'),before);
});

test('bad backup and unsafe imported ids are rejected without replacing the active game', async()=>{
  const {run,json,node,values,context}=app();
  run("add('point')");
  const before=values.get(KEY);
  context.input={files:[{text:async()=>JSON.stringify({teams:[{id:"invalid' id"}],players:[],matches:[]})}],value:'bad.json'};
  await run('restore({target:input})');
  assert.equal(values.get(KEY),before);
  assert.equal(json('game().sets[0].us'),1);
  assert.match(node('toast').textContent,/Bisherige Daten bleiben erhalten/);
});
test('failed write on restore restores in-memory state and keeps prior storage', async()=>{
  const {run,json,node,values,context}=app();
  run("add('point')");
  const before=values.get(KEY);
  context.input={files:[{text:async()=>JSON.stringify({teams:[],players:[],matches:[]})}],value:'backup.json'};
  context.localStorage.setItem=()=>{throw new Error('test quota');};
  await run('restore({target:input})');
  assert.equal(values.get(KEY),before);
  assert.equal(json('game().sets[0].us'),1);
  assert.match(node('toast').textContent,/Bisherige Daten bleiben erhalten/);
});
test('corrupt local database is not silently overwritten',()=>{
  const {run,values,node}=app();
  values.set(KEY,'{unreadable');
  run('load()');
  assert.equal(run('save()'),false);
  assert.equal(values.get(KEY),'{unreadable');
  assert.equal(node('saveState').textContent,'Speicherfehler');
});
test('failed action write cannot show misleading saved feedback',()=>{
  const {run,node,context}=app();
  context.localStorage.setItem=()=>{throw new Error('test quota');};
  run("save();feedback('Punkt gespeichert')");
  assert.match(node('feedback').textContent,/Nicht gespeichert/);
});
test('CSV cells preserve numeric data but neutralize user-controlled spreadsheet formulas',()=>{
  const {run}=app();
  assert.equal(run("csvCell('=1+1')"),"'=1+1");
  assert.equal(run("csvCell('  @test')"),"'  @test");
  assert.equal(run('csvCell(-5)'),'-5');
  assert.equal(run("csvCell('Testteam')"),'Testteam');
});

test('empty set arrays and malicious Libero control identifiers cannot be imported',()=>{
 const {run}=app();
 assert.throws(()=>run('m.sets=[];validateBackup(db)'),/Ungültige Sicherungsstruktur/);
 run("m.sets=[{number:1,us:0,opp:0,closed:false,serve:'opp'}]");
 assert.throws(()=>run(`m.controls=[{id:"bad' id",set:1,at:0,type:'liberoIn',liberoId:'p7',replacedId:'p5',position:'5'}];validateBackup(db)`),/Ungültige Sicherungsstruktur/);
});
