// Share decoded artwork between background preloading and the map renderer.
const imageCache = Object.create(null);
const imageLoads = new Map();
let artworkReady;
let artworkLoaded = 0;
let artworkTotal = 0;
let gameLoading = false;

function loadGameImage(file) {
  if (imageLoads.has(file)) return imageLoads.get(file);
  const image = new Image();
  imageCache[file] = image;
  const ready = new Promise(resolve => {
    image.onload = async () => {
      // Decode before revealing the game, including on browsers with a warm HTTP cache.
      try { if (image.decode) await image.decode(); } catch { /* The image can still render. */ }
      resolve(image);
    };
    // Missing artwork must never prevent a game from starting.
    image.onerror = () => resolve(image);
    image.src = 'assets/' + file;
  });
  imageLoads.set(file, ready);
  return ready;
}

function collectGameArtwork() {
  const files = new Set(['default.png', 'star_system_default.png', 'kaboom.png']);
  function visit(value, key = '') {
    if (typeof value === 'string') {
      if (/image$/i.test(key) && /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(value)) files.add(value);
    } else if (Array.isArray(value)) {
      value.forEach(item => visit(item, key));
    } else if (value && typeof value === 'object') {
      Object.entries(value).forEach(([name, item]) => visit(item, name));
    }
  }
  [shipHulls, stationTypes, galaxy, interactions, mapBackgrounds].forEach(value => visit(value));
  for (let i = 1; i <= TOTAL_ALIEN_PORTRAITS; i++) {
    files.add(`random_alien_${String(i).padStart(3, '0')}.png`);
  }
  return [...files];
}

function updateLoadingProgress() {
  const percent = artworkTotal ? Math.round(artworkLoaded / artworkTotal * 100) : 0;
  document.getElementById('loading-progress').value = percent;
  document.getElementById('loading-status').textContent = `Loading artwork ${percent}%`;
}

function preloadGameArtwork() {
  if (artworkReady) return artworkReady;
  const pending = collectGameArtwork();
  artworkTotal = pending.length;
  // Keep requests bounded so preloading does not swamp the connection.
  artworkReady = Promise.all(Array.from({ length: Math.min(4, pending.length) }, async () => {
    while (pending.length) {
      await loadGameImage(pending.shift());
      artworkLoaded++;
      updateLoadingProgress();
    }
  }));
  return artworkReady;
}

async function showGameLoading(action) {
  if (gameLoading) return;
  gameLoading = true;
  const overlay = document.getElementById('loading-screen');
  overlay.classList.remove('hidden');
  overlay.classList.add('flex');
  updateLoadingProgress();
  try {
    // Give the loading screen a chance to paint before preparing the game.
    await new Promise(resolve => setTimeout(resolve, 0));
    await preloadGameArtwork();
    action();
  } finally {
    overlay.classList.add('hidden');
    overlay.classList.remove('flex');
    gameLoading = false;
  }
}

function beginNewGame(force = false) {
  if (!force && saveStore.hasSave()) return startNewGame();
  closeNewGameModal();
  return showGameLoading(() => startNewGame(force));
}

function beginLoadGame() {
  return showGameLoading(() => loadGame());
}
