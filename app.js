const $ = id => document.getElementById(id);
const v = $('v');
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('ls_' + k)) ?? d; } catch { return d; } },
  set(k, x) { try { localStorage.setItem('ls_' + k, JSON.stringify(x)); } catch {} }
};
let items = [], favs = new Set(store.get('favs', [])), onlyFavs = false, shown = 200, hls, current;
const say = t => $('msg').textContent = t;

function parseM3U(text) {
  const out = [];
  let meta = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('#EXTINF')) {
      const group = /group-title="([^"]*)"/.exec(line);
      const name = line.replace(/"[^"]*"/g, '""').split(',').slice(1).join(',').trim();
      meta = { name, group: group ? group[1] : '' };
    } else if (line && !line.startsWith('#')) {
      if (/^https?:\/\//i.test(line))
        out.push({ name: meta?.name || line, group: meta?.group || '', url: line });
      meta = null;
    }
  }
  return out;
}

function play(item) {
  current = item;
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
  scrollTo({ top: 0, behavior: 'smooth' });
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

function render() {
  const q = $('q').value.toLowerCase(), g = $('group').value;
  const list = items.filter(i => (!q || i.name.toLowerCase().includes(q)) &&
    (!g || i.group === g) && (!onlyFavs || favs.has(i.url)));
  $('list').replaceChildren(...list.slice(0, shown).map(i => {
    const li = document.createElement('li');
    const name = document.createElement('button');
    name.className = 'name';
    name.textContent = i.name;
    name.onclick = () => play(i);
    const star = document.createElement('button');
    star.textContent = favs.has(i.url) ? '★' : '☆';
    star.setAttribute('aria-label', 'Favorito');
    star.onclick = () => {
      favs.has(i.url) ? favs.delete(i.url) : favs.add(i.url);
      store.set('favs', [...favs]);
      render();
    };
    li.append(name, star);
    return li;
  }));
  $('more').hidden = list.length <= shown;
}
function setItems(list) {
  items = list;
  shown = 200;
  const groups = [...new Set(list.map(i => i.group).filter(Boolean))].sort();
  $('group').replaceChildren(new Option('Todos los grupos', ''), ...groups.map(g => new Option(g, g)));
  render();
  say(list.length ? list.length + ' elementos' : 'La lista no tiene enlaces válidos');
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
$('q').oninput = () => { shown = 200; render(); };
$('group').onchange = () => { shown = 200; render(); };
$('more').onclick = () => { shown += 200; render(); };
$('favs').onclick = () => { onlyFavs = !onlyFavs; $('favs').textContent = onlyFavs ? 'Ver todos' : 'Favoritos'; render(); };
$('forget').onclick = () => { ['url', 'favs', 'pos'].forEach(k => { try { localStorage.removeItem('ls_' + k); } catch {} }); location.reload(); };
$('back').onclick = () => v.currentTime -= 10;
$('fwd').onclick = () => v.currentTime += 10;
$('full').onclick = () => v.requestFullscreen ? v.requestFullscreen() : v.webkitEnterFullscreen?.();
$('quality').onchange = e => { if (hls) hls.currentLevel = Number(e.target.value); };

const saved = store.get('url', '');
if (saved) { $('url').value = saved; load(saved); } else setItems([]), say('');
