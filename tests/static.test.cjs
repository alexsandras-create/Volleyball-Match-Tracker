const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('HTML inline scripts and service worker are valid JavaScript', () => {
  const html = read('index.html');
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length, 'Expected inline application script');
  for (const [, js] of scripts) new vm.Script(js);
  new vm.Script(read('sw.js'));
});

test('manifest has valid local entry, scope and icons', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.ok(manifest.name && manifest.short_name);
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.ok(manifest.icons?.length);
  for (const icon of manifest.icons) {
    assert.ok(!icon.src.includes('://'), 'Icon must be local');
    assert.ok(fs.existsSync(path.resolve(root, icon.src)), 'Missing icon ' + icon.src);
  }
  assert.match(read('index.html'), /rel="manifest"\s+href="manifest.webmanifest"/);
});

test('service worker precaches all existing application files', () => {
  const sw = read('sw.js');
  const sandbox = {self:{addEventListener(){}}};
  vm.createContext(sandbox);
  vm.runInContext(sw, sandbox);
  const files = vm.runInContext('FILES', sandbox);
  for (const file of ['./', './index.html', './manifest.webmanifest', './icon.svg']) {
    assert.ok(files.includes(file), 'Missing precache file ' + file);
    assert.ok(fs.existsSync(path.resolve(root, file)));
  }
});
