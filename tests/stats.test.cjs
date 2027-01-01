const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {randomUUID}=require('node:crypto');
const html=fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
const script=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).join('\n');
function app(){
 const values=new Map(),nodes=new Map();
 function node(id){
  if(!nodes.has(id))nodes.set(id,{value:'',textContent:'',innerHTML:'',style:{},classList:{add(){},remove(){},toggle(){}},setAttribute(){},addEventListener(){},showModal(){this.open=true},close(){this.open=false}});
  return nodes.get(id);
 }
 const context=vm.createContext({
  localStorage:{getItem:key=>values.get(key)??null,setItem:(key,v)=>values.set(key,v)},
  document:{getElementById:node,querySelectorAll:()=>[],querySelector:()=>null,addEventListener(){},body:node('body')},
  navigator:{},location:{protocol:'http:'},crypto:{randomUUID},
  setTimeout(){return 1},clearTimeout(){},confirm(){return true},console
 });
 const run=source=>vm.runInContext(source,context),json=source=>JSON.parse(JSON.stringify(run(source)));
 run(script);
 run(`
  db={teams:[{id:'t',name:'Testteam',players:['p1','p2','p3','p4','p5','p6'],jerseyNumbers:{}}],players:[],matches:[]};
  current='m';
  let l={'1':'p1','2':'p2','3':'p3','4':'p4','5':'p5','6':'p6'};
  let m={id:current,teamId:'t',team:'Testteam',opponent:'Testgegner',date:'2026-01-01',bestOf:5,currentSet:1,
   roster:Array.from({length:6},(_,i)=>({playerId:'p'+(i+1),name:'Test '+(i+1),number:String(i+1)})),
   sets:[{number:1,us:0,opp:0,closed:false,serve:'opp'}],lineups:{1:clone(l)},
   initialLineups:{1:clone(l)},initialServe:{1:'opp'},events:[],controls:[],substitutions:[]};
  db.matches.push(m);
  let add=(result,category,detail,playerId=null,pointOrigin=undefined)=>appendEvent(m,{id:uid(),set:1,rally:nextRally(m),playerId,category,result,detail,pointOrigin,quality:null,time:'2026-01-01T00:00:00Z'});
 `);
 return {run,json,node};
}
test('point-origin proportions count both scored sides and distinguish errors from earned opponent points',()=>{
 const {run,json,node}=app();
 run(`
  add('point','attack','Punkt','p1');
  add('point','manual','Unser Punkt',null,'ownPoint');
  add('point','manual','Gegnerfehler',null,'opponentError');
  add('point','manual','Gegnerfehler');
  add('error','manual','Eigenfehler');
  add('error','service','Fehler','p2');
  add('error','manual','Gegnerpunkt',null,'opponentPoint');
  add('error','manual','Eigenfehler',null,'ownError');
  add('positive','reception','Perfekt','p2');
  add('neutral','attack','Neutral','p1');
  renderStats();
 `);
 assert.deepEqual(json('pointBreakdown([m]).totals'),{ownPoint:2,opponentError:2,ownError:3,opponentPoint:1,unknownUs:0,unknownOpp:0,us:4,opp:4,discrepancies:0});
 assert.equal(run("pct(pointBreakdown([m]).totals.ownError,4)"),'75.0 %');
 const stats=node('statsOutput').innerHTML;
 assert.match(stats,/Eigenfehler \/ unsere Punkte<\/small><h2>75\.0 %<\/h2>/);
 assert.match(stats,/Gegnerfehler \/ unsere Punkte<\/small><h2>50\.0 %<\/h2>/);
 assert.match(stats,/Fehlerbilanz<\/small><h2>-1<\/h2>/);
});
test('unknown old score reasons and missing historical events remain unknown, not opponent points or own errors',()=>{
 const {run,json}=app();
 run(`
  add('point','manual','Sonstiges');
  add('error','manual','Altbestand');
  add('point','manual','Altbestand',null,'ownError');
  m.sets[0].us=4;m.sets[0].opp=3;
 `);
 const result=json('pointBreakdown([m]).totals');
 assert.deepEqual(result,{ownPoint:0,opponentError:0,ownError:0,opponentPoint:0,unknownUs:4,unknownOpp:3,us:4,opp:3,discrepancies:2});
 assert.equal(run("scoringOrigin({result:'positive',category:'reception',playerId:'p1'})"),null);
 assert.equal(run('pct(0,0)'),'–');
});
test('set/date/team filters apply to point origins, athlete filter only to individual metrics',()=>{
 const {run,json,node}=app();
 run(`
  add('point','attack','Punkt','p1');add('error','manual','Eigenfehler');
  m.sets.push({number:2,us:3,opp:1,closed:false,serve:null});
  m.events.push({id:'s2p',set:2,category:'manual',result:'point',detail:'Gegnerfehler',pointOrigin:'opponentError'});
  m.events.push({id:'s2o',set:2,category:'manual',result:'error',detail:'Gegnerpunkt',pointOrigin:'opponentPoint'});
 `);
 assert.equal(run('pointBreakdown([m]).totals.us'),4);
 assert.deepEqual(json('pointBreakdown([m],2).totals'),{ownPoint:0,opponentError:1,ownError:0,opponentPoint:1,unknownUs:2,unknownOpp:0,us:3,opp:1,discrepancies:1});
 node('statsSet').value='2';node('statsPlayer').value='p1';run('renderStats()');
 assert.match(node('statsOutput').innerHTML,/Teamwertung/);
 assert.match(node('statsOutput').innerHTML,/Gegnerfehler \/ unsere Punkte<\/small><h2>33\.3 %/);
 node('statsTeam').value='no-match';run('renderStats()');
 assert.match(node('statsOutput').innerHTML,/Gegnerfehler \/ unsere Punkte<\/small><h2>–/);
});
test('point-origin changes through the log do not count as athlete action and are recomputed by replay/delete',()=>{
 const {run,json,node}=app();
 run("add('point','attack','Punkt','p1','ownPoint');add('error','manual','Eigenfehler',null,'ownError')");
 const id=run('m.events[0].id');
 node('logPlayer').value='p1';node('logCategory').value='attack';node('logResult').value='point';
 node('logOrigin').value='opponentError';node('logQuality').value='3';node('logDetail').value='Gegnerfehler';
 run('saveEvent('+JSON.stringify(id)+')');
 assert.deepEqual(json('({origin:m.events[0].pointOrigin,player:m.events[0].playerId,category:m.events[0].category,quality:m.events[0].quality})'),
  {origin:'opponentError',player:null,category:'manual',quality:null});
 assert.equal(run('pointBreakdown([m]).totals.opponentError'),1);
 assert.match(run('xmlMatch(m)'),/pointOrigin="opponentError"/);
 node('logResult').value='error';node('logOrigin').value='';node('logDetail').value='Eigenfehler';node('logCategory').value='manual';
 run('saveEvent('+JSON.stringify(id)+')');
 assert.deepEqual(json('[m.sets[0].us,m.sets[0].opp,pointBreakdown([m]).totals.ownError]'),[0,2,2]);
 run('removeEvent('+JSON.stringify(id)+')');
 assert.equal(run('pointBreakdown([m]).totals.ownError'),1);
});
