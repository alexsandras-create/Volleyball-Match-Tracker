const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const KEY = 'volleyball_tracker_data';
const teamId = 'team-fictional';
const ids = Array.from({length: 7}, (_, i) => 'p' + (i + 1));
const players = ids.map((id, i) => ({id, name: 'Test ' + (i + 1), number: String(i+1)}));
const startingLineup = Object.fromEntries(ids.slice(0, 6).map((id, i) => [String(i+1), id]));
const rotatedLineup = {'1':'p2','2':'p3','3':'p4','4':'p5','5':'p6','6':'p1'};
const seed = () => ({
  teams: [{id: teamId, name:'Testteam', players: ids, jerseyNumbers:{}}],
  players, matches:[]
});
const allowed = {'/':'index.html','/index.html':'index.html','/sw.js':'sw.js','/manifest.webmanifest':'manifest.webmanifest','/icon.svg':'icon.svg'};
const types = {'index.html':'text/html; charset=utf-8','sw.js':'application/javascript','manifest.webmanifest':'application/manifest+json','icon.svg':'image/svg+xml'};
let server, browser, base;
before(async () => {
  server = http.createServer(async (req,res) => {
    const file = allowed[new URL(req.url,'http://localhost').pathname];
    if (!file) { res.writeHead(404); res.end(); return; }
    try {
      res.writeHead(200, {'Content-Type':types[file]});
      res.end(await fs.readFile(path.join(root,file)));
    } catch { res.destroy(); }
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  base = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? {executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE} : {})
  });
});
after(async () => {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
});

async function session(t, viewport={width:390,height:844}, data=seed()) {
  const context = await browser.newContext({viewport, acceptDownloads:true, isMobile:viewport.width<500, hasTouch:true});
  await context.addInitScript(({key,data}) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify(data));
  }, {key:KEY,data});
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, [], 'Unexpected browser errors');
  });
  await page.goto(base);
  return {context,page};
}
const click = (p,name) => p.getByRole('button',{name,exact:true}).click();
const nav = (p,name) => p.locator('[data-page="'+name+'"]').click();
const snapshot = p => p.evaluate(key => JSON.parse(localStorage.getItem(key)),KEY);
const current = async p => (await snapshot(p)).matches.at(-1);
async function start(p, {bestOf='5',serve='opp'}={}) {
  await nav(p,'match');
  await p.locator('#matchTeam').selectOption(teamId);
  await p.locator('#opponent').fill('Testgegner');
  await p.locator('#bestOf').selectOption(bestOf);
  await click(p,'Spiel starten');
  for (const [pos,id] of Object.entries(startingLineup)) {
    await p.locator('[data-lineup="'+pos+'"]').selectOption(id);
  }
  await p.locator('#firstServe').selectOption(serve);
  await click(p,'Aufstellung speichern');
}
async function score(p,us,opp) {
  assert.equal(await p.locator('#scoreUs').textContent(),String(us));
  assert.equal(await p.locator('#scoreOpp').textContent(),String(opp));
}
const pause = () => new Promise(resolve => setTimeout(resolve,300));

test('mobile: simple and advanced live input, rotation, substitution, log correction and undo', async t => {
  const {page:p} = await session(t);
  await start(p);
  assert.equal(await p.locator('#simpleMode').getAttribute('aria-pressed'),'true');
  await p.locator('.court button').filter({hasText:'Position 1'}).click();
  await click(p,'Punkt');
  await score(p,1,0);
  let m = await current(p);
  assert.equal(m.events[0].category,'simple');
  assert.equal(m.events[0].serveBefore,'opp');
  assert.deepEqual(m.lineups[1],rotatedLineup);
  assert.match(await p.locator('#feedback').textContent(),/Rotation/);

  await p.locator('#advancedMode').click();
  await p.locator('.court button').filter({hasText:'Position 2'}).click();
  await click(p,'Annahme');
  await pause();
  await click(p,'Perfekt');
  await score(p,1,0);
  m = await current(p);
  assert.equal(m.events[1].result,'positive');
  assert.equal(m.events[1].rally,2);
  assert.deepEqual(m.lineups[1],rotatedLineup);

  await click(p,'Auswechseln');
  await p.locator('#subPosition').selectOption('1');
  await p.locator('#subPlayer').selectOption('p7');
  await click(p,'Wechsel speichern');
  assert.equal((await current(p)).lineups[1]['1'],'p7');

  await pause();
  await p.locator('.manualPoints button.red').click();
  await score(p,1,1);
  await click(p,'Letzte Aktion rückgängig');
  await score(p,1,0);
  assert.equal((await current(p)).lineups[1]['1'],'p7');

  await click(p,'Protokoll');
  await p.locator('#modalContent .item').filter({hasText:'Perfekt'}).getByRole('button',{name:'Bearbeiten'}).click();
  await p.locator('#logResult').selectOption('error');
  await p.locator('#logQuality').selectOption('0');
  await p.locator('#logDetail').fill('Fehler');
  await click(p,'Änderung speichern');
  await click(p,'Schließen');
  await score(p,1,1);
  m = await current(p);
  assert.equal(m.events.length,2);
  assert.equal(m.events[1].after.opp,1);
  assert.equal(m.lineups[1]['1'],'p7');
});

test('best-of-five: full synthetic five-set game, deuce and 15-point deciding set', async t => {
  const {page:p} = await session(t,{width:1024,height:768});
  await start(p);
  // Direct application logic calls: deliberately not presented as UI-click coverage.
  const result = await p.evaluate(({lineupFixture}) => {
    const m=game();
    const endings=[[25,23],[24,26],[26,24],[19,25],[17,15]];
    const snapshots=[];
    for (let i=0;i<endings.length;i++) {
      const s=setOf(m);
      m.initialLineups[s.number]=clone(lineupFixture);
      m.lineups[s.number]=clone(lineupFixture);
      s.serve='opp'; m.initialServe[s.number]='opp';
      const [us,opp]=endings[i];
      const add = result => appendEvent(m,{id:uid(),set:s.number,rally:nextRally(m),playerId:null,category:'manual',result,detail:'Test',quality:null,time:'2026-01-01T00:00:00Z'});
      // Alternate all but the final two winning points; then the winner closes by two.
      const winner = us>opp ? 'point':'error';
      const a=us-(winner==='point'?2:0),b=opp-(winner==='error'?2:0);
      for(let j=0;j<Math.max(a,b);j++){if(j<a)add('point');if(j<b)add('error');}
      const wasOpen=!s.closed;
      add(winner);const beforeEnd=!s.closed;
      add(winner);
      snapshots.push({us:s.us,opp:s.opp,wasOpen,beforeEnd,closed:s.closed});
      if(i<endings.length-1){nextSet();closeModal();}
    }
    const before=JSON.stringify(m.sets);
    replay(m); const identical=before===JSON.stringify(m.sets);
    return {snapshots,identical,status:matchStatus(m)};
  },{lineupFixture:startingLineup});
  assert.deepEqual(result.snapshots.map(s=>[s.us,s.opp]),[[25,23],[24,26],[26,24],[19,25],[17,15]]);
  assert.ok(result.snapshots.every(s=>s.wasOpen&&s.beforeEnd&&s.closed));
  assert.equal(result.status,'Beendet');
  assert.equal(result.identical,true);
});

test('statistics: known denominators, manual points and technical categories', async t => {
  const {page:p} = await session(t,{width:1280,height:800});
  await start(p);
  await p.evaluate(() => {
    const m=game();
    const add=(category,result,quality,playerId='p1')=>appendEvent(m,{id:uid(),set:1,rally:nextRally(m),playerId,category,result,quality,detail:'Test',time:'2026-01-01T00:00:00Z'});
    add('attack','point',3); add('attack','error',0); add('attack','neutral',2);
    add('service','point',3); add('service','error',0);
    add('reception','positive',3); add('reception','neutral',2);
    add('simple','point',3); add('manual','point',null,null);
  });
  await nav(p,'stats');
  const htmlText=await p.locator('#statsOutput').innerText();
  assert.match(htmlText,/Angriffspunktquote: 33\.3 %/);
  assert.match(htmlText,/Angriffseffizienz: 0\.0 %/);
  assert.match(htmlText,/Perfekte Annahme: 50\.0 %/);
  assert.match(htmlText,/Assquote: 50\.0 %/);
  assert.match(htmlText,/Aufschlagfehlerquote: 50\.0 %/);
  assert.match(htmlText,/Side-out:/);
  assert.equal(await p.evaluate(()=>pct(0,0)),'–');
});

test('offline reload after activation and JSON backup/restore preserve the current match', async t => {
  const {context,page:p} = await session(t);
  await start(p);
  await p.locator('.manualPoints button.green').click();
  await score(p,1,0);
  await p.waitForFunction(()=>navigator.serviceWorker?.controller !== null && Boolean(navigator.serviceWorker?.controller),null,{timeout:15000});
  await context.setOffline(true);
  await p.reload();
  await nav(p,'live');
  await score(p,1,0);
  assert.equal((await current(p)).events.length,1);
  await context.setOffline(false);
  await nav(p,'history');
  const pending=p.waitForEvent('download');
  await click(p,'JSON-Datensicherung');
  const download=await pending;
  const bytes=await fs.readFile(await download.path());
  const backup=JSON.parse(bytes);
  assert.equal(backup.matches[0].sets[0].us,1);
  assert.equal(backup.matches[0].events.length,1);
  await nav(p,'live');
  await p.locator('.manualPoints button.red').click();
  await score(p,1,1);
  await nav(p,'history');
  p.once('dialog', d=>d.accept());
  await p.locator('input[type=file]').setInputFiles({name:'fictional-backup.json',mimeType:'application/json',buffer:bytes});
  await p.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).matches[0].sets[0].opp===0,KEY);
  await nav(p,'live');
  await score(p,1,0);
  assert.equal((await current(p)).events.length,1);
});

test('unknown initial serve does not rotate; closed and aborted sets retain data', async t => {
  const {page:p}=await session(t);
  await start(p,{bestOf:'3',serve:''});
  await p.locator('.manualPoints button.green').click();
  assert.deepEqual((await current(p)).lineups[1],startingLineup);
  p.once('dialog',d=>d.accept());
  await p.evaluate(()=>abortSet());
  assert.equal((await current(p)).sets[0].closed,true);
  assert.ok((await current(p)).sets[0].abortedAt);
  assert.equal((await current(p)).sets[0].us,1);
  assert.equal(await p.locator('.manualPoints button.green').isDisabled(),true);
  assert.equal(await p.locator('#setScore').textContent(),'0 : 0');
});
