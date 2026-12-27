const $ = id => document.getElementById(id);
const v = $('v');
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('ls_' + k)) ?? d; } catch { return d; } },
  set(k, x) { try { localStorage.setItem('ls_' + k, JSON.stringify(x)); } catch {} }
};
let items = [], favs = new Set(store.get('favs', [])), onlyFavs = false, shown = 15, hls, current, hero, openGroup = '';
const say = t => $('msg').textContent = $('status').textContent = t;

function parseM3U(text) {
  const out = [];
  let meta = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('#EXTINF')) {
      const group = /group-title="([^"]*)"/.exec(line);
      const name = line.replace(/"[^"]*"/g, '""').split(',').slice(1).join(',').trim();
      const logo = /tvg-logo="([^"]*)"/.exec(line);
      meta = { name, group: group ? group[1] : '', logo: logo ? logo[1] : '' };
    } else if (line && !line.startsWith('#')) {
      if (/^https?:\/\//i.test(line))
        out.push({ name: meta?.name || line, group: meta?.group || '', logo: meta?.logo || '', url: line });
      meta = null;
    }
  }
  return out;
}

function play(item) {
  current = item;
  last = 0;
  $('player').hidden = false;
  $('title').textContent = item.name;
  if (hls) { hls.destroy(); hls = null; }
  $('quality').hidden = true;
  say('Cargando: ' + item.name);
  const isHls = /\.m3u8($|\?)/i.test(item.url);
  if (isHls && window.Hls && Hls.isSupported()) {
    hls = new Hls();
    hls.on(Hls.Events.MANIFEST_PARSED, () => {
      if (hls.levels.length > 1) {
        const s = $('quality');
        s.replaceChildren(new Option('Calidad: auto', -1),
          ...hls.levels.map((l, i) => new Option(l.height ? l.height + 'p' : 'Nivel ' + (i + 1), i)));
        s.hidden = false;
      }
      v.play().catch(() => say('Toca reproducir'));
    });
    hls.on(Hls.Events.ERROR, (e, d) => { if (d.fatal) fail(); });
    hls.loadSource(item.url);
    hls.attachMedia(v);
  } else {
    v.src = item.url;
    v.play().catch(() => {});
  }
}
function fail() {
  const http = location.protocol === 'https:' && current?.url.startsWith('http:');
  say(http ? 'El navegador bloquea enlaces http. Necesitas un enlace https.'
           : 'No se pudo reproducir. El servidor no lo permite en navegador o el formato no es compatible.');
}
v.addEventListener('error', () => { if (!hls && current) fail(); });
v.addEventListener('playing', () => say(current.name));
v.addEventListener('loadedmetadata', () => {
  const t = store.get('pos', {})[current?.url];
  if (t && isFinite(v.duration) && t < v.duration - 10) v.currentTime = t;
});
let last = 0;
v.addEventListener('timeupdate', () => {
  if (!current || !isFinite(v.duration) || Math.abs(v.currentTime - last) < 5) return;
  last = v.currentTime;
  const p = store.get('pos', {});
  p[current.url] = Math.floor(last);
  store.set('pos', p);
});

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}
function card(i) {
  const box = el('div', 'card');
  const poster = el('button', 'poster', i.name);
  poster.setAttribute('aria-label', 'Reproducir ' + i.name);
  poster.onclick = () => play(i);
  if (/^https?:/i.test(i.logo)) {
    const img = el('img');
    img.loading = 'lazy';
    img.alt = '';
    img.onerror = () => img.remove();
    img.src = i.logo;
    poster.append(img);
  }
  const star = el('button', 'fav', favs.has(i.url) ? '★' : '☆');
  star.setAttribute('aria-label', 'Favorito');
  star.onclick = () => {
    favs.has(i.url) ? favs.delete(i.url) : favs.add(i.url);
    store.set('favs', [...favs]);
    render();
  };
  box.append(poster, star, el('p', '', i.name));
  return box;
}
function section(title, list, cls, action, label) {
  const s = el('section'), h = el('h3', '', title);
  if (action) {
    const btn = el('button', '', label);
    btn.onclick = action;
    h.append(btn);
  }
  const box = el('div', cls);
  box.append(...list.map(card));
  s.append(h, box);
  return s;
}
function open_(g) { openGroup = g; $('group').value = g; shown = g ? 120 : 15; render(); scrollTo(0, 0); }

function render() {
  const q = $('q').value.trim().toLowerCase();
  const list = items.filter(i => (!q || i.name.toLowerCase().includes(q)) && (!onlyFavs || favs.has(i.url)));
  const home = !q && !onlyFavs && !openGroup;
  const out = [];
  let more = false;
  $('hero').hidden = !home || !hero;
  if (home) {
    const pos = store.get('pos', {});
    const started = items.filter(i => pos[i.url]).slice(0, 20);
    if (started.length) out.push(section('Seguir viendo', started, 'strip'));
    const mine = items.filter(i => favs.has(i.url)).slice(0, 30);
    if (mine.length) out.push(section('Mi lista', mine, 'strip'));
    const groups = new Map();
    for (const i of list) {
      const g = i.group || 'Otros';
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(i);
    }
    const all = [...groups];
    for (const [g, l] of all.slice(0, shown))
      out.push(section(g, l.slice(0, 20), 'strip', () => open_(g), 'Ver todo (' + l.length + ')'));
    more = all.length > shown;
  } else {
    const found = openGroup ? list.filter(i => (i.group || 'Otros') === openGroup) : list;
    const title = openGroup || (onlyFavs ? 'Mi lista' : 'Resultados');
    out.push(section(title + ' (' + found.length + ')', found.slice(0, shown), 'grid',
      openGroup ? () => open_('') : null, 'Volver'));
    more = found.length > shown;
  }
  $('rows').replaceChildren(...out);
  $('more').hidden = !more;
}
function setItems(list) {
  items = list;
  openGroup = '';
  shown = 15;
  onlyFavs = false;
  $('favs').textContent = 'Favoritos';
  $('q').value = '';
  const groups = [...new Set(list.map(i => i.group || 'Otros'))].sort();
  $('group').replaceChildren(new Option('Todas las categorías', ''), ...groups.map(g => new Option(g, g)));
  $('group').hidden = !list.length;
  const withArt = list.filter(i => /^https?:/i.test(i.logo));
  const pool = withArt.length ? withArt : list;
  hero = pool[Math.floor(Math.random() * pool.length)];
  if (hero) {
    $('heroName').textContent = hero.name;
    $('heroGroup').textContent = hero.group;
    $('hero').style.backgroundImage = /^https?:/i.test(hero.logo) ? 'url("' + encodeURI(hero.logo) + '")' : '';
  }
  $('panel').hidden = list.length > 0;
  render();
  say(list.length ? '' : 'La lista no tiene enlaces válidos');
}

async function load(url) {
  url = url.trim();
  if (!/^https?:\/\//i.test(url)) return say('Pega un enlace que empiece con https://');
  if (/\.(mp4|webm)($|\?)/i.test(url)) return play({ name: 'Video', url });
  say('Cargando...');
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(r.status);
    const text = await r.text();
    // Un .m3u8 de video (no una lista de canales) se reproduce directo
    if (/#EXT-X-(STREAM-INF|TARGETDURATION)/.test(text)) return play({ name: 'Video', url });
    setItems(parseM3U(text));
    store.set('url', url);
  } catch {
    say('No se pudo abrir la lista. El servidor puede bloquear navegadores; descarga el archivo .m3u y súbelo.');
  }
}

$('load').onclick = () => load($('url').value);
$('file').onchange = async e => { const f = e.target.files[0]; if (f) setItems(parseM3U(await f.text())); };
$('xtream').onclick = () => {
  const s = $('server').value.trim().replace(/\/+$/, '');
  const q = new URLSearchParams({ username: $('user').value, password: $('pass').value, type: 'm3u_plus', output: 'm3u8' });
  load(s + '/get.php?' + q);
};
$('q').oninput = () => { openGroup = ''; $('group').value = ''; shown = $('q').value ? 120 : 15; render(); };
$('group').onchange = () => open_($('group').value);
$('more').onclick = () => { shown += openGroup || onlyFavs || $('q').value ? 120 : 15; render(); };
$('favs').onclick = () => {
  onlyFavs = !onlyFavs;
  openGroup = ''; $('group').value = '';
  shown = onlyFavs ? 120 : 15;
  $('favs').textContent = onlyFavs ? 'Inicio' : 'Favoritos';
  render();
};
$('add').onclick = () => { $('panel').hidden = !$('panel').hidden; scrollTo(0, 0); };
$('heroPlay').onclick = () => play(hero);
$('close').onclick = () => {
  current = null;
  if (hls) { hls.destroy(); hls = null; }
  v.pause(); v.removeAttribute('src'); v.load();
  $('player').hidden = true;
  say('');
  render();
};
$('forget').onclick = () => { ['url', 'favs', 'pos'].forEach(k => { try { localStorage.removeItem('ls_' + k); } catch {} }); location.reload(); };
$('back').onclick = () => v.currentTime -= 10;
$('fwd').onclick = () => v.currentTime += 10;
$('full').onclick = () => v.requestFullscreen ? v.requestFullscreen() : v.webkitEnterFullscreen?.();
$('quality').onchange = e => { if (hls) hls.currentLevel = Number(e.target.value); };

const saved = store.get('url', '');
if (saved) { $('url').value = saved; load(saved); }
