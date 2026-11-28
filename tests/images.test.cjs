const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { harness } = require('./harness.cjs');

test('artwork discovery includes random portraits and authored images without duplicate requests', () => {
  const h = harness();
  h.run(`interactions.testArtwork = { image: ['extra-one.png', 'extra-two.png'], dialogue: {start: {nodeImage: 'override.png'}} };`);
  const files = Array.from(h.run('collectGameArtwork()'));
  assert.equal(new Set(files).size, files.length);
  for (const file of ['random_alien_001.png', 'random_alien_024.png', 'extra-one.png', 'extra-two.png', 'override.png', 'ship_weescow.png', 'star_system_default.png']) {
    assert.ok(files.includes(file), file);
  }
  assert.ok(!files.includes('random'));
  for (const file of files.filter(file => !['extra-one.png', 'extra-two.png', 'override.png'].includes(file))) {
    assert.ok(fs.existsSync(path.join(__dirname, '..', 'assets', file)), file);
  }
});

test('New and Continue wait for bounded preloading, reuse images, and tolerate image failures', async () => {
  const requests = [];
  let active = 0, peak = 0, decoded = 0;
  class TestImage {
    set src(url) {
      this.url = url;
      requests.push(url);
      peak = Math.max(peak, ++active);
      setImmediate(() => {
        active--;
        this.complete = true;
        this.naturalWidth = url.endsWith('/kaboom.png') ? 0 : 16;
        if (this.naturalWidth) this.onload();
        else this.onerror();
      });
    }
    async decode() {
      decoded++;
      if (this.url.endsWith('/default.png')) throw Error('Decode unavailable');
    }
  }
  const h = harness(new Map(), { Image: TestImage, setTimeout });
  const overlay = h.run("document.getElementById('loading-screen')");
  let visible = false;
  overlay.classList.remove = name => { if (name === 'hidden') visible = true; };
  overlay.classList.add = name => { if (name === 'hidden') visible = false; };
  const starting = h.run('beginNewGame()');
  assert.equal(visible, true);
  assert.equal(h.saved.size, 0);
  // Repeated clicks must not start a second game while artwork is loading.
  await h.run('beginNewGame()');
  assert.equal(h.saved.size, 0);
  await starting;
  assert.equal(visible, false);
  assert.equal(h.run('player.credits'), 50);
  assert.equal(h.elements.get('start-screen').style.display, 'none');
  assert.equal(h.elements.get('loading-progress').value, 100);
  assert.ok(peak <= 4);
  assert.equal(new Set(requests).size, requests.length);
  assert.equal(decoded, requests.length - 1);
  const count = requests.length;
  h.run('player.credits = 999');
  const loading = h.run('beginLoadGame()');
  assert.equal(visible, true);
  await loading;
  assert.equal(visible, false);
  assert.equal(h.run('player.credits'), 50);
  assert.equal(requests.length, count);
  assert.deepEqual(h.alerts, []);
});
