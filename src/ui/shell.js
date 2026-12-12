// Grown-up parts of the screen: start card, the hidden parent corner and its menu.
// The baby never sees a button. The parent menu opens only after holding the
// top-left corner for 3 seconds; a short touch there is just a normal tap.

const KEY = 'dsi_';
const store = {
  get(k, d) { try { return localStorage.getItem(KEY + k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(KEY + k, v); } catch {} },
};

export const DEFAULTS = { len: '10', daily: '2', vol: '0.85', music: 'on', quality: 'auto', fps: 'off' };
export function setting(k) { return store.get(k, DEFAULTS[k]); }

const TIPS = [
  '아기가 누른 꽃의 색깔을 말해 주세요. "노란 꽃이네!"',
  '오리가 나오면 같이 "꽥꽥" 흉내 내 보세요.',
  '덤불에서 누가 나올까? 까꿍 하기 전에 같이 기다려 보세요.',
  '두 아기가 같이 누르면 친구들이 춤을 춰요. "같이 하니까 더 신난다!"',
  '내 자리의 동물 친구를 손가락으로 가리켜 주세요.',
];

function today() { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }
function playsToday() {
  try { const o = JSON.parse(store.get('plays', '{}')); return o.date === today() ? o.n : 0; } catch { return 0; }
}
function addPlay() { store.set('plays', JSON.stringify({ date: today(), n: playsToday() + 1 })); }

const HOLD_MS = 3000;

export function createShell({ onStart, onRestart, onSettings, onCornerTap }) {
  const root = document.createElement('div');
  root.innerHTML = `
  <div class="overlay show" id="start" role="dialog" aria-modal="true" aria-labelledby="st-title">
    <div class="card">
      <div class="col">
      <h1 id="st-title">둥실섬</h1>
      <p class="lead">구름 위 작은 섬을 아기들이 함께 두드리며 깨워요. 어른이 옆에서 말을 걸어 주세요.</p>
      <ol>
        <li>태블릿을 바닥에 눕히고, 제어 센터에서 <b>화면 회전 잠금</b>을 켜 주세요.</li>
        <li class="opt">아기마다 가까운 화면 가장자리의 색과 동물 친구가 정해져요.</li>
      </ol>
      </div>
      <div class="col">
      <div class="lock">
        <p class="lock-title">아기가 앱 밖으로 나가지 않게 잠가 주세요</p>
        <ol>
          <li>아이폰·아이패드 <b>설정 › 손쉬운 사용 › 사용법 유도된 접근</b>을 켜요.</li>
          <li>이 화면에서 <b>측면(또는 홈) 버튼을 세 번</b> 누르고, 오른쪽 위 <b>시작</b>을 눌러요.</li>
          <li>끝낼 때도 버튼을 세 번 누르고 암호를 넣으면 풀려요. (안드로이드는 <b>앱 고정</b>)</li>
        </ol>
      </div>
      <p class="tip" id="st-tip"></p>
      <p class="limit" id="st-limit"></p>
      <div class="row">
        <button class="primary" id="st-go" type="button">시작하기</button>
        <button id="st-settings" type="button">설정</button>
      </div>
      <p class="small">설정은 놀이 중에도 화면 왼쪽 위 모서리를 한 손가락으로 3초 누른 뒤, 가운데 위에 뜨는 <b>열기</b>를 누르면 열려요.</p>
      </div>
    </div>
  </div>
  <div class="overlay" id="menu" role="dialog" aria-modal="true" aria-labelledby="mn-title">
    <div class="card">
      <h2 id="mn-title">보호자 설정</h2>
      <label>한 판 길이<select id="s-len"><option value="5">5분</option><option value="10">10분</option><option value="15">15분</option><option value="1">1분 (확인용)</option></select></label>
      <label>하루 최대 판 수<select id="s-daily"><option value="1">1판</option><option value="2">2판</option><option value="3">3판</option><option value="0">제한 없음</option></select></label>
      <label>음량<select id="s-vol"><option value="0.5">작게</option><option value="0.85">중간</option><option value="1.15">크게</option></select></label>
      <label>배경 음악<select id="s-music"><option value="on">켜기</option><option value="off">끄기</option></select></label>
      <label>화질<select id="s-quality"><option value="auto">자동</option><option value="high">높게</option><option value="low">낮게 (배터리 절약)</option></select></label>
      <label>프레임 표시<select id="s-fps"><option value="off">끄기</option><option value="on">켜기</option></select></label>
      <p class="small" id="mn-count"></p>
      <div class="row">
        <button class="primary" id="mn-close" type="button">닫기</button>
        <button id="mn-new" type="button">새 판 시작</button>
      </div>
    </div>
  </div>
  <div id="confirm" role="dialog" aria-label="보호자 메뉴 확인"><span>보호자 메뉴를 열까요?</span><button type="button" id="cf-open">열기</button></div>
  <div id="corner" aria-label="보호자 설정: 3초 동안 누르세요"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="15" fill="none" stroke="currentColor" stroke-width="2" opacity=".25"/><circle class="prog" cx="20" cy="20" r="15" fill="none" stroke="currentColor" stroke-width="4" stroke-dasharray="94.25" stroke-dashoffset="94.25" transform="rotate(-90 20 20)"/></svg></div>`;
  document.body.appendChild(root);
  const $ = (id) => root.querySelector('#' + id);
  const start = $('start'), menu = $('menu'), corner = $('corner'), confirm = $('confirm');

  // settings
  const fields = ['len', 'daily', 'vol', 'music', 'quality', 'fps'];
  for (const k of fields) {
    const el = $('s-' + k);
    el.value = setting(k);
    if (!el.value) el.value = DEFAULTS[k];
    el.addEventListener('change', () => { store.set(k, el.value); onSettings(k, el.value); });
  }

  function refreshStart() {
    const limit = Number(setting('daily'));
    const n = playsToday();
    const over = limit > 0 && n >= limit;
    $('st-tip').textContent = `오늘의 말 걸기 · ${TIPS[Math.floor(Math.random() * TIPS.length)]}`;
    $('st-limit').textContent = over ? `오늘은 ${n}판을 다 놀았어요. 섬도 쉬어야 해요. 내일 또 만나요.` : limit > 0 ? `오늘 ${n}/${limit}판` : '';
    $('st-go').hidden = over;
    $('mn-count').textContent = limit > 0 ? `오늘 ${n}/${limit}판 놀았어요.` : `오늘 ${n}판 놀았어요.`;
  }
  refreshStart();

  function fullscreen() {
    const d = document.documentElement;
    const fn = d.requestFullscreen || d.webkitRequestFullscreen;
    if (fn && !document.fullscreenElement && !document.webkitFullscreenElement) {
      try { const p = fn.call(d, { navigationUI: 'hide' }); if (p && p.catch) p.catch(() => {}); } catch {}
    }
  }

  // Back gesture (iOS left-edge swipe, Android back): keep one extra history
  // entry while playing, and put it back whenever it is used up.
  let trapped = false;
  function trapBack() {
    if (trapped) return;
    trapped = true;
    try { history.pushState({ dsi: 1 }, ''); } catch {}
    window.addEventListener('popstate', () => {
      try { history.pushState({ dsi: 1 }, ''); } catch {}
    });
  }

  function begin() {
    trapBack();
    addPlay();
    start.classList.remove('show');
    menu.classList.remove('show');
    fullscreen();
    onStart();
  }
  $('st-go').addEventListener('click', begin);
  $('st-settings').addEventListener('click', () => openMenu());

  let pausedByMenu = false;
  function openMenu() {
    refreshStart();
    menu.classList.add('show');
    pausedByMenu = true;
    onSettings('menu', true);
  }
  function closeMenu() {
    menu.classList.remove('show');
    if (pausedByMenu) { pausedByMenu = false; onSettings('menu', false); }
    refreshStart();
  }
  $('mn-close').addEventListener('click', closeMenu);
  menu.addEventListener('pointerdown', (e) => { if (e.target === menu) closeMenu(); });
  $('mn-new').addEventListener('click', () => {
    addPlay();
    closeMenu();
    start.classList.remove('show');
    trapBack();
    fullscreen();
    onRestart();
  });

  // hidden corner: one finger held 3 s, then a second tap on "열기" in the top
  // middle. A palm resting on the corner (3+ touches within 3 cm) never starts
  // the ring; a short touch there is just a normal tap.
  const PALM_R = 3 * 37.8;
  const touches = new Map(); // pointerId -> {x, y}, every finger on the screen
  window.addEventListener('pointerdown', (e) => { touches.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() }); }, true);
  const lift = (e) => touches.delete(e.pointerId);
  window.addEventListener('pointerup', lift, true);
  window.addEventListener('pointercancel', lift, true);
  // fingers near p (a lost pointerup must not count forever: forget after 10 s)
  const near = (p) => {
    const now = performance.now();
    for (const [id, q] of touches) if (now - q.t > 10000) touches.delete(id);
    return [...touches.values()].filter((q) => Math.hypot(q.x - p.x, q.y - p.y) < PALM_R).length;
  };

  let holdT = 0, downAt = null, cfT = 0;
  function hideConfirm() { confirm.classList.remove('show'); clearTimeout(cfT); }
  function cancelHold() { clearTimeout(holdT); holdT = 0; corner.classList.remove('hold'); }
  corner.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    downAt = { x: e.clientX, y: e.clientY, id: e.pointerId };
    if (holdT || near(downAt) >= 3) { cancelHold(); return; } // a palm, or a second finger on the corner
    corner.classList.add('hold');
    holdT = setTimeout(() => {
      holdT = 0; corner.classList.remove('hold');
      confirm.classList.add('show');
      clearTimeout(cfT); cfT = setTimeout(hideConfirm, 6000);
    }, HOLD_MS);
  });
  // more fingers landing around the corner while holding = a palm, not a grown-up
  window.addEventListener('pointerdown', (e) => { if (holdT && downAt && e.pointerId !== downAt.id && near(downAt) >= 3) cancelHold(); }, true);
  const release = () => {
    const wasHolding = !!holdT;
    cancelHold();
    if (wasHolding && downAt && !start.classList.contains('show')) onCornerTap(downAt.x, downAt.y);
    downAt = null;
  };
  corner.addEventListener('pointerup', release);
  corner.addEventListener('pointercancel', release);
  corner.addEventListener('pointerleave', release);
  corner.addEventListener('contextmenu', (e) => e.preventDefault());
  // "열기" counts only as a single-finger tap, after the corner finger is lifted
  $('cf-open').addEventListener('click', () => {
    if (downAt) return;
    hideConfirm();
    openMenu();
  });
  confirm.addEventListener('pointerdown', (e) => e.stopPropagation());

  return {
    showStart() { refreshStart(); start.classList.add('show'); },
    get open() { return start.classList.contains('show') || menu.classList.contains('show'); },
  };
}
