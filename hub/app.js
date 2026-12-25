const GAMES = {
  pool: {
    id: 'pool',
    title: 'BREAKPOINT 3D — Billiards',
    url: './games/pool/',
  },
  'vs-racing': {
    id: 'vs-racing',
    title: 'APEX VS. 2 — Arcade Racing',
    url: './games/vs-racing/',
  },
  'word-search': {
    id: 'word-search',
    title: 'LexiGrid — Word Search',
    url: './games/word-search/',
  },
  maze: {
    id: 'maze',
    title: 'CLASSIC MAZE — Original Black & White Maze',
    url: './games/maze/?v=4',
  },
};

const STORAGE_LAST_KEY = 'juegos_hub_last_game';

const menuView = document.getElementById('menu-view');
const playerView = document.getElementById('player-view');
const gameFrame = document.getElementById('game-frame');
const hubBar = document.getElementById('hub-bar');
const showBarPill = document.getElementById('show-bar-pill');
const backToHubBtn = document.getElementById('back-to-hub-btn');
const reloadGameBtn = document.getElementById('reload-game-btn');
const hubFsBtn = document.getElementById('hub-fs-btn');
const collapseBarBtn = document.getElementById('collapse-bar-btn');

const gameCards = Array.from(document.querySelectorAll('.game-card'));
const switchTabs = Array.from(document.querySelectorAll('.bar-tab'));

let activeGameId = null;

function refreshLastPlayedBadge() {
  const last = localStorage.getItem(STORAGE_LAST_KEY);
  for (const card of gameCards) {
    const badge = card.querySelector('.last-played-badge');
    if (badge) {
      badge.hidden = card.dataset.game !== last;
    }
  }
  if (last && GAMES[last]) {
    document.body.dataset.accent = last;
  }
}

function launchGame(gameId, updateHash = true) {
  const game = GAMES[gameId];
  if (!game) return;

  activeGameId = gameId;
  document.body.dataset.accent = gameId;
  localStorage.setItem(STORAGE_LAST_KEY, gameId);
  refreshLastPlayedBadge();

  menuView.hidden = true;
  playerView.hidden = false;
  document.title = `${game.title} · JUEGOS`;

  for (const tab of switchTabs) {
    tab.classList.toggle('is-active', tab.dataset.switch === gameId);
  }

  gameFrame.src = game.url;
  gameFrame.title = game.title;

  if (updateHash && window.location.hash !== `#${gameId}`) {
    window.history.pushState(null, '', `#${gameId}`);
  }

  gameFrame.addEventListener(
    'load',
    () => {
      try {
        gameFrame.contentWindow?.focus();
      } catch {
        // Ignore cross-origin focus issues
      }
    },
    { once: true },
  );
}

function returnToHub(updateHash = true) {
  activeGameId = null;
  playerView.hidden = true;
  menuView.hidden = false;
  hubBar.hidden = false;
  showBarPill.hidden = true;
  gameFrame.src = 'about:blank';
  document.title = 'JUEGOS — Arcade Game Hub';

  if (updateHash && window.location.hash) {
    window.history.pushState(null, '', window.location.pathname);
  }
}

// Card hover accent shifts + click/keyboard launch
for (const card of gameCards) {
  const id = card.dataset.game;
  card.addEventListener('mouseenter', () => {
    document.body.dataset.accent = id;
  });
  card.addEventListener('focus', () => {
    document.body.dataset.accent = id;
  });
  card.addEventListener('click', () => {
    launchGame(id);
  });
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      launchGame(id);
    }
  });
}

for (const tab of switchTabs) {
  tab.addEventListener('click', () => {
    const id = tab.dataset.switch;
    if (id && id !== activeGameId) {
      launchGame(id);
    }
  });
}

backToHubBtn.addEventListener('click', () => returnToHub());

reloadGameBtn.addEventListener('click', () => {
  if (!activeGameId) return;
  const game = GAMES[activeGameId];
  gameFrame.src = game.url;
});

hubFsBtn.addEventListener('click', () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
});

collapseBarBtn.addEventListener('click', () => {
  hubBar.hidden = true;
  showBarPill.hidden = false;
});

showBarPill.addEventListener('click', () => {
  hubBar.hidden = false;
  showBarPill.hidden = true;
});

// Keyboard shortcuts: 1/2/3/4 on home screen launch games; Alt+M returns to hub!
window.addEventListener('keydown', (e) => {
  if (e.altKey && (e.key === 'm' || e.key === 'M')) {
    e.preventDefault();
    if (activeGameId) returnToHub();
    return;
  }

  if (activeGameId) return;
  if (e.key === '1') launchGame('pool');
  else if (e.key === '2') launchGame('vs-racing');
  else if (e.key === '3') launchGame('word-search');
  else if (e.key === '4') launchGame('maze');
});

// Sync with browser Back/Forward & deep-link hashes (#pool, #vs-racing, #word-search)
function syncFromHash() {
  const hashId = window.location.hash.replace(/^#/, '');
  if (hashId && GAMES[hashId]) {
    if (activeGameId !== hashId) launchGame(hashId, false);
  } else if (activeGameId !== null) {
    returnToHub(false);
  }
}

window.addEventListener('hashchange', syncFromHash);
refreshLastPlayedBadge();
syncFromHash();
