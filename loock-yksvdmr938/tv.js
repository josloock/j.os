// Het tv-scherm: houdt de spelstand bij, speelt de clips en praat met de telefoons.
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const bewaar = {
  lees(k, d) { try { return JSON.parse(localStorage.getItem('ll-' + k)) ?? d; } catch { return d; } },
  zet(k, v) { try { localStorage.setItem('ll-' + k, JSON.stringify(v)); } catch {} }
};
const VOORVOEGSEL = 'loock-luister-';
// Teamnamen met een Loock erin. Het eerste paar is de standaard.
const NAMEN = [
  ['De Sherloocks', 'De Loockomotieven'], ['De Loockvogels', 'De Loockdowns'], ['De Knofloocken', 'De Haarloocken'],
  ['De Padloocks', 'De Dreadloocks'], ['De Kerstkloocken', 'De Loocketten'], ['De Warloocks', 'De Loockaasjes'],
  ['De Loockalen', 'De Bloockfluiten'], ['De Goudloockjes', 'De Loockrollen']
];
const TIJD_UITDAGEN = 20, TIJD_KIEZEN = 45;

/* ---------- liedjes ---------- */
let eigen = bewaar.lees('eigen', []);
let kapot = new Set(bewaar.lees('kapot', []));
let L = {};
function laadLiedjes() {
  L = {};
  for (const l of [...LIEDJES, ...eigen]) L[l.sleutel || l.artiest + ' - ' + l.titel] = l;
}
laadLiedjes();
const clipVan = k => L[k].clips.find(c => !kapot.has(c));
function keuze(set) {
  return Object.keys(L).filter(k => clipVan(k) && (set === 'mix' || L[k].set === set || L[k].set === 'eigen'));
}
function schud(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function maakStapel(set) { // wat eerder al langskwam, komt achteraan
  const gehad = new Set(bewaar.lees('gehad', [])), alles = schud(keuze(set));
  return [...alles.filter(k => !gehad.has(k)), ...alles.filter(k => gehad.has(k))];
}

/* ---------- stand ---------- */
let s, spelers, code, opties, deadline = 0;
{
  const oud = bewaar.lees('stand', null);
  if (oud && Date.now() - oud.tijd < 12 * 3600e3) {
    ({ s, spelers, code, opties } = oud);
    if (s.fase !== 'lobby' && [...s.teams.flatMap(t => t.kaarten), ...s.stapel, s.lied].some(k => k && !L[k])) s = Spel.nieuw(s.teams.map(t => t.naam));
    spelers.forEach(p => p.aan = false);
  } else {
    s = Spel.nieuw([...NAMEN[0]]); spelers = [];
    opties = { set: 'kerst', clip: 'direct', doel: 10 };
    code = Array.from(crypto.getRandomValues(new Uint8Array(4)), n => 'ABCDEFGHJKLMNPRSTUVWXYZ'[n % 23]).join('');
  }
}
function opslaan() { bewaar.zet('stand', { s, spelers, code, opties, tijd: Date.now() }); }

/* ---------- YouTube ---------- */
let yt = null, ytKlaar = false, ytFout = false, nu = null, open = false, gordijnTimer = 0, startTimer = 0, wachtend = null, test = null, missers = 0, weigert = '';
window.onYouTubeIframeAPIReady = () => {
  yt = new YT.Player('clip', {
    width: '100%', height: '100%',
    playerVars: { controls: 0, disablekb: 1, fs: 0, rel: 0, iv_load_policy: 3, playsinline: 1, origin: location.origin },
    events: {
      onReady() { ytKlaar = true; yt.getIframe().tabIndex = -1; if (wachtend) speel(wachtend); teken(); openingBij(); },
      onStateChange(e) {
        if (test) return test.stand(e.data);
        if (loopt) return openingStand(e.data);
        if (e.data === YT.PlayerState.PLAYING) {
          clearTimeout(startTimer); missers = 0; weigert = ''; bewaar.zet('kapot', [...kapot]);
          $('voordoek').classList.remove('vast'); document.querySelector('.lijst').classList.remove('hand');
          if (!open && magOpen()) { valletje(); clearTimeout(gordijnTimer); gordijnTimer = setTimeout(() => gordijn(true), 150); }
          tekenDoek();
        }
        if (e.data === YT.PlayerState.ENDED) { valletje(); yt.seekTo(0); yt.playVideo(); }
      },
      onError(e) {
        if (test) test.stand('fout');
        else if (loopt) { opening++; loopt = false; openingBij(); }
        else clipKapot(e.data);
      }
    }
  });
};
{
  const el = document.createElement('script'); el.src = 'https://www.youtube.com/iframe_api';
  el.onerror = () => { ytFout = true; teken(); };
  document.head.append(el);
}
/* ---------- openingsmuziek ---------- */
// ABC, The Look of Love, vanaf het refrein. Klopt het moment niet, pas dan `vanaf` aan (in seconden).
const OPENING = { clips: ['cNEdxZURTaI', '_WUoOGgzMos'], vanaf: 45 };
let muziek = bewaar.lees('muziek', true), loopt = false, opening = 0;
/* ---------- intro ---------- */
// '' = geen intro, 'dicht' = doek dicht, 'open' = de show loopt, 'wissel' = op weg naar het beginscherm
let intro = '';
function zetIntro(v) { intro = v; if (v) document.body.dataset.intro = v; else delete document.body.dataset.intro; }
function startShow() { if (intro !== 'dicht') return; muziek = true; bewaar.zet('muziek', true); zetIntro('open'); openingBij(); feest(); $('b-naar').focus({ preventScroll: true }); }
function eindShow() { if (intro !== 'open') return; zetIntro('wissel'); setTimeout(() => { zetIntro(''); scrollTo(0, 0); }, 750); }
// Even het doek dicht en erachter van scherm wisselen.
function achterDoek(fn) {
  if (document.body.dataset.doek) return;
  document.body.dataset.doek = 'dicht';
  setTimeout(() => { fn(); delete document.body.dataset.doek; }, 750);
}
// De foto staat versleuteld in de map. De sleutel zit in de link, na het #, en komt nooit op de server.
async function laadFoto() {
  const nieuw = location.hash.slice(1), sleutel = nieuw || bewaar.lees('foto', '');
  if (!sleutel) return;
  try {
    const b = new Uint8Array(await (await fetch('foto.bin')).arrayBuffer());
    const basis = await crypto.subtle.importKey('raw', new TextEncoder().encode(sleutel), 'PBKDF2', false, ['deriveKey']);
    const k = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: b.slice(0, 16), iterations: 600000 }, basis, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const d = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(16, 28) }, k, b.slice(28));
    $('foto').src = URL.createObjectURL(new Blob([d], { type: 'image/jpeg' })); await $('foto').decode();
    document.body.dataset.foto = 'aan'; bewaar.zet('foto', sleutel);
  } catch {}
}
function maakIntro() {
  const kl = ['#ff6f61', '#ffd978', '#9adcf2', '#5fd08d', '#c58be0'], n = 26;
  $('lampjes').innerHTML = '<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M0 0Q25 130 50 20Q75 130 100 0" vector-effect="non-scaling-stroke"/></svg>' + Array.from({ length: n }, (_, i) => {
    const t = (i + .5) / n, h = t < .5 ? t * 2 : t * 2 - 1, [a, b, c] = t < .5 ? [0, 130, 20] : [20, 130, 0];
    return `<i style="left:${(t * 100).toFixed(1)}%;top:${((1 - h) ** 2 * a + 2 * h * (1 - h) * b + h * h * c).toFixed(1)}%;--c:${kl[i % 5]};--n:${i % 4}"></i>`;
  }).join('');
  $('noten').innerHTML = Array.from({ length: 16 }, (_, i) => `<i class="noot" style="left:${(3 + i * 6.1).toFixed(1)}%;--g:${(4 + Math.random() * 5).toFixed(1)};--c:${kl[i % 5]};--d:${(7 + Math.random() * 7).toFixed(1)}s;--w:${(Math.random() * 9).toFixed(1)}s;--x:${(Math.random() * 24 - 12).toFixed(1)};--r:${Math.round(Math.random() * 90 - 45)}deg">${i % 2 ? '♪' : '♫'}</i>`).join('');
}
function stempel() {
  const u = s.uitslag, [t, c] = u.goed ? ['Goed geloockt!', 'var(--k1)'] : u.tegenGoed ? ['Weggeloockt!', 'var(--k2)'] : ['Misgeloockt!', 'var(--k0)'];
  const d = document.createElement('div'), T = document.querySelector('.toneel');
  d.className = 'stempel'; d.innerHTML = `<b style="--c:${c}">${t}<strong>${esc(L[s.lied].jaar)}</strong></b>`; T.append(d); setTimeout(() => d.remove(), 3700);
  if (u.goed || u.tegenGoed) feest(); else { T.classList.add('mis'); setTimeout(() => T.classList.remove('mis'), 600); }
}

const klinkt = () => loopt && yt.getPlayerState() === YT.PlayerState.PLAYING;
function openingBij() {
  const wil = ytKlaar && s.fase === 'lobby' && muziek && intro !== 'dicht' && !test && opening < OPENING.clips.length;
  if (wil !== loopt) {
    loopt = wil;
    if (wil) { yt.unMute(); yt.setVolume(50); yt.loadVideoById({ videoId: OPENING.clips[opening], startSeconds: OPENING.vanaf }); }
    else { gordijn(false); document.querySelector('.lijst').classList.remove('hand'); if (!nu && !test) yt.stopVideo(); }
  }
  tekenOpening();
}
function openingStand(st) {
  if (st === YT.PlayerState.PLAYING) { document.querySelector('.lijst').classList.remove('hand'); gordijn(true); }
  if (st === YT.PlayerState.ENDED) { yt.seekTo(OPENING.vanaf); yt.playVideo(); }
  tekenOpening();
}
function tekenOpening() {
  document.body.dataset.opening = ytFout || opening >= OPENING.clips.length ? 'uit' : 'aan';
  $('b-muziek').textContent = ytKlaar && klinkt() ? 'Muziek uit' : 'Muziek aan';
}
function muziekKnop() {
  if (!ytKlaar) return;
  muziek = !klinkt(); bewaar.zet('muziek', muziek);
  if (!loopt || !muziek) openingBij(); else yt.playVideo();
  // Sommige browsers willen een klik op de speler zelf.
  if (muziek) setTimeout(() => { if (loopt && !klinkt()) { document.querySelector('.lijst').classList.add('hand'); gordijn(true); } }, 2500);
}

const magOpen = () => !s.pauze && (opties.clip === 'direct' ? ['raden', 'uitdaging', 'onthulling'] : ['onthulling']).includes(s.fase);

function gordijn(aan) {
  clearTimeout(gordijnTimer); open = aan;
  $('gordijn').classList.toggle('open', aan); tekenDoek();
}
// YouTube zet de eerste tellen de titel bovenin. Het valletje hangt er dan voor, zodat het gordijn meteen open kan.
let valTimer = 0;
function valletje(laag = s.fase !== 'onthulling') {
  clearTimeout(valTimer); document.querySelector('.lijst').classList.toggle('laag', laag);
  if (laag) valTimer = setTimeout(() => valletje(false), 5000);
}
function speel(k) {
  nu = k; gordijn(false); $('voordoek').classList.remove('vast'); document.querySelector('.lijst').classList.remove('hand');
  if (!ytKlaar) { wachtend = k; return; }
  wachtend = null;
  yt.unMute(); yt.setVolume(100);
  yt.loadVideoById({ videoId: clipVan(k), startSeconds: L[k].vanaf || 0 });
  clearTimeout(startTimer);
  startTimer = setTimeout(() => { $('voordoek').classList.add('vast'); tekenDoek(); }, 7000);
}
function stopClip() { clearTimeout(startTimer); nu = null; wachtend = null; gordijn(false); if (ytKlaar) yt.stopVideo(); }
// Pas bewaren zodra er weer een clip speelt: weigert YouTube alles, dan ligt het niet aan de clips.
function markeer(clip) { kapot.add(clip); }
function clipKapot(nr) {
  if (!nu) return;
  const k = nu; clearTimeout(startTimer);
  if (++missers >= 5 || ![2, 5, 100, 101, 150].includes(nr)) { kapot = new Set(bewaar.lees('kapot', [])); weigert = nr; tekenDoek(); return; }
  markeer(clipVan(k));
  if (clipVan(k)) return speel(k);
  if (s.fase === 'raden') doe({ type: 'defect' }, null);
}
// Na elke verandering: klopt wat er speelt nog met de stand?
function clipBij() {
  if (['raden', 'uitdaging', 'onthulling'].includes(s.fase) && s.lied) {
    if (nu !== s.lied) return speel(s.lied);
    if (!ytKlaar) return;
    if (s.pauze) { yt.pauseVideo(); gordijn(false); }
    else {
      if (yt.getPlayerState() === YT.PlayerState.PAUSED) yt.playVideo();
      else if (!open && magOpen() && yt.getPlayerState() === YT.PlayerState.PLAYING && s.fase === 'onthulling') gordijn(true);
    }
  } else if (s.fase !== 'einde' && nu) stopClip();
}

/* ---------- spelverloop ---------- */
let tik = 0;
function doe(a, team) {
  const vorige = s.fase;
  if (a.type === 'draai' && a.type && s.fase === 'klaar' && !ytKlaar && ytFout) return;
  // Kapotte clips onderaan de stapel laten liggen.
  s.stapel = s.stapel.filter(k => L[k] && clipVan(k));
  if (!Spel.actie(s, L, a, team)) return;
  if (s.fase !== vorige || a.type === 'tegen') klok(a);
  if (s.fase === 'onthulling' && vorige !== 'onthulling') {
    geluid(s.uitslag.naar !== null); stempel(); valletje(false);
    bewaar.zet('gehad', [...bewaar.lees('gehad', []).filter(k => k !== s.lied), s.lied].slice(-150));
  }
  if (s.fase === 'einde' && vorige !== 'einde') { geluid(true); feest(); }
  bij();
}
function klok() {
  clearInterval(tik); deadline = 0;
  if (s.fase !== 'uitdaging') return;
  deadline = Date.now() + (s.tegen ? TIJD_KIEZEN : TIJD_UITDAGEN) * 1000;
  tik = setInterval(() => {
    if (s.pauze) { deadline += 500; return; }
    tekenTekst();
    if (Date.now() < deadline) return;
    doe({ type: s.tegen && s.tegen.plek !== null ? 'vast' : 'laat' }, null);
  }, 500);
}
function bij() { opslaan(); openingBij(); clipBij(); teken(); stuurAllen(); }

let audio;
function geluid(goed) {
  try {
    audio ??= new AudioContext();
    (goed ? [784, 988, 1175, 1568] : [330, 262, 208]).forEach((f, i) => {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * (goed ? .11 : .2);
      o.type = goed ? 'triangle' : 'sawtooth'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(goed ? .3 : .12, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + .7);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + .75);
    });
  } catch {}
}
function feest() {
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const d = document.createElement('div'); d.className = 'feest';
  d.innerHTML = Array.from({ length: 70 }, (_, i) => `<i style="left:${Math.random() * 100}%;animation-delay:${(Math.random() * 2.5).toFixed(2)}s;background:var(--k${i % 5})"></i>`).join('');
  document.body.append(d); setTimeout(() => d.remove(), 8000);
}

/* ---------- tekenen ---------- */
const kleur = l => 'k' + (Math.floor(l.jaar / 10) % 5);
const kaartje = (l, extra = '') => `<article class="kaart ${kleur(l)} ${extra}"><b>${esc(l.jaar)}</b><span>${esc(l.titel)}</span><small>${esc(l.artiest)}</small></article>`;
const sterren = n => `<span class="sterren" aria-label="${n} sterren">${Array.from({ length: Spel.MAX_STERREN }, (_, i) => `<i class="${i < n ? 'aan' : ''}"></i>`).join('')}</span>`;

function slinger(el, team, groot) {
  const T = s.teams[team], n = T.kaarten.length;
  const raadt = groot && ['raden', 'uitdaging'].includes(s.fase);
  const klik = raadt && (s.fase === 'raden' || s.tegen);
  const vraag = (t, i) => `<article class="kaart vraag t${t}" data-i="${i}"><b>?</b><span>${esc(s.teams[t].naam)}</span></article>`;
  const uit = s.fase === 'onthulling' ? s.uitslag : null;
  // Mis: laat zien waar het lied wel had moeten hangen.
  const mis = uit && groot && !uit.goed; let hoort = -1;
  if (mis) { hoort = T.kaarten.findIndex(k => L[k].jaar > L[s.lied].jaar); if (hoort < 0) hoort = n; }
  let h = '';
  for (let i = 0; i <= n; i++) {
    if (raadt) {
      h += `<button class="lamp ${s.plek === i ? 'gekozen' : ''}" data-plek="${i}" ${klik ? '' : 'disabled'} aria-label="Plek ${i + 1}"></button>`;
      if (s.plek === i) h += vraag(team, i);
      if (s.tegen && s.tegen.plek === i) h += vraag(1 - team, i);
    } else h += `<button class="lamp ${mis && s.plek === i ? 'fout' : ''}" disabled></button>`;
    if (hoort === i) h += kaartje(L[s.lied], 'mis');
    if (i < n) h += kaartje(L[T.kaarten[i]], uit && uit.naar === team && uit.index === i ? 'nieuw' : '');
  }
  el.className = `slinger t${team} ${groot ? 'groot' : 'smal'} ${klik ? 'kies' : ''}`;
  el.style.setProperty('--n', n + (raadt ? 1 : 0) + (raadt && s.tegen ? 1 : 0) + (mis ? 1 : 0));
  el.innerHTML = `<h2>${esc(T.naam)}</h2><div class="lijn">${h}</div>`;
  // Laat de slinger doorhangen: in het midden lager dan aan de uiteinden.
  const lijn = el.querySelector('.lijn'), alle = [...lijn.children];
  alle.forEach((c, i) => { const x = alle.length > 1 ? i / (alle.length - 1) : .5; c.style.setProperty('--y', (4 * x * (1 - x)).toFixed(3)); c.style.setProperty('--r', ((x - .5) * -5).toFixed(2) + 'deg'); });
  const svg = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0Q50 200 100 0" vector-effect="non-scaling-stroke"/></svg>`;
  lijn.insertAdjacentHTML('afterbegin', svg);
}

function tekenTeam(i) {
  const T = s.teams[i], wie = spelers.filter(p => p.team === i);
  $('team' + i).className = `team t${i} ${(s.fase === 'einde' ? s.winnaar : s.beurt) === i ? 'beurt' : ''}`;
  $('team' + i).innerHTML = `<h2>${esc(T.naam)}</h2><p class="stand"><b>${T.kaarten.length}</b> van ${s.doel}</p>${sterren(T.sterren)}
    <ul>${wie.map(p => `<li class="${p.aan ? '' : 'weg'}">${esc(p.naam)}</li>`).join('')}</ul>`;
}

function tekenDoek() {
  const T = s.teams[s.beurt], vast = $('voordoek').classList.contains('vast');
  let h = '';
  if (weigert) h = `<p>YouTube weigert de clips (code ${esc(weigert)}).</p><p>Controleer het internet of open het spel in een andere browser.</p><button id="b-weer" class="hoofd">Probeer opnieuw</button>`;
  else if (test) h = `<p>Clips testen</p><strong>${test.i} van ${test.n}</strong>`;
  else if (ytFout) h = `<p>YouTube is niet bereikbaar.</p><p>Controleer het internet en ververs deze pagina.</p>`;
  else if (s.fase === 'lobby') h = `<button id="b-muziek2">Zet de muziek aan</button>`;
  else if (s.fase === 'klaar') h = `<p>Ronde ${s.ronde}</p><strong>${esc(T.naam)}</strong><p>${esc(s.melding) || 'Jullie zijn aan de beurt'}</p>`;
  else if (s.fase === 'einde') h = `<p>${s.winnaar === -1 ? esc(s.melding) : 'De winnaar van kerst'}</p><strong>${s.winnaar === -1 ? 'Gelijkspel' : esc(s.teams[s.winnaar].naam)}</strong>`;
  else if (s.pauze) h = `<strong>Pauze</strong>`;
  else if (vast) h = `<p>De clip start niet vanzelf.</p><button id="b-speel" class="hoofd">Start de clip</button><button id="b-defect">Ander lied</button>`;
  else if (opties.clip === 'later' && s.fase !== 'onthulling') h = `<div class="noten"><i></i><i></i><i></i><i></i><i></i></div><p>Luister goed</p>`;
  else h = `<p>Het gordijn gaat zo open</p>`;
  if ($('voordoek').dataset.h !== h) { $('voordoek').innerHTML = h; $('voordoek').dataset.h = h; }
}

const knop = (type, tekst, hoofd) => `<button data-actie="${type}" class="${hoofd ? 'hoofd' : ''}">${tekst}</button>`;
function tekenTekst() {
  const a = s.beurt, A = esc(s.teams[a].naam), B = esc(s.teams[1 - a].naam);
  const over = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  let t = '', k = '';
  if (s.fase === 'klaar') {
    t = `<b>${A}</b>, start de clip op je telefoon.`;
    k = (s.teams[a].sterren >= Spel.KOOPPRIJS ? knop('koop', 'Koop een kaart, 3 sterren') : '') + knop('draai', 'Start de clip', 1);
  } else if (s.fase === 'raden') {
    t = s.plek === null ? `<b>${A}</b>, uit welk jaar komt dit? Kies een lampje in de slinger.` : `<b>${A}</b>, zeker weten? Noem ook titel en artiest voor een ster.`;
    k = knop('pauze', s.pauze ? 'Verder' : 'Pauze') + (s.teams[a].sterren ? knop('skip', 'Ander lied, 1 ster') : '') + (s.plek === null ? '' : knop('vast', 'Zet vast', 1));
  } else if (s.fase === 'uitdaging' && !s.tegen) {
    t = `<b>${B}</b>, weten jullie het beter? Nog ${over} tellen.`;
    k = knop('laat', 'Nee, laat zien') + knop('tegen', 'Wij weten het beter, 1 ster', 1);
  } else if (s.fase === 'uitdaging') {
    t = `<b>${B}</b>, kies een andere plek. Nog ${over} tellen.`;
    k = knop('laat', 'Toch niet') + (s.tegen.plek === null ? '' : knop('vast', 'Zet vast', 1));
  } else if (s.fase === 'onthulling') {
    const u = s.uitslag, l = L[s.lied];
    t = `<strong>${esc(l.jaar)}</strong> <span class="lied"><b>${esc(l.titel)}</b> <small>${esc(l.artiest)}</small> ` + (u.goed ? `<em class="k1">Goed! De kaart is voor ${A}</em>` : u.tegenGoed ? `<em class="k2">${B} wisten het beter en pakken de kaart</em>` : '<em class="k0">Niemand krijgt de kaart</em>') + '</span>';
    k = (u.ster ? '' : knop('ster', `Titel en artiest goed: ster voor ${A}`)) + knop('volgende', s.winnaar === null ? 'Volgende beurt' : 'Naar de uitslag', 1);
  } else if (s.fase === 'einde') {
    t = s.winnaar === -1 ? 'Jullie eindigen gelijk.' : `<b>${esc(s.teams[s.winnaar].naam)}</b> hebben gewonnen met ${s.teams[s.winnaar].kaarten.length} kaarten.`;
    k = '<button id="b-opnieuw" class="hoofd">Nog een keer</button>';
  }
  if ($('tekst').innerHTML !== t) $('tekst').innerHTML = t;
  if ($('knoppen').dataset.h !== k) { $('knoppen').innerHTML = k; $('knoppen').dataset.h = k; }
}

function teken() {
  document.body.dataset.fase = s.fase;
  if (s.fase === 'lobby') {
    for (const i of [0, 1]) {
      if (document.activeElement !== $('naam' + i)) $('naam' + i).value = s.teams[i].naam;
      const wie = spelers.filter(p => p.team === i);
      $('spelers' + i).innerHTML = wie.map(p => `<li class="${p.aan ? '' : 'weg'}">${esc(p.naam)}</li>`).join('') || '<li class="leeg">Nog niemand</li>';
    }
    for (const n of ['set', 'clip', 'doel']) { const r = document.querySelector(`[name=${n}][value="${opties[n]}"]`); if (r) r.checked = true; }
    $('doel-tekst').textContent = opties.doel;
    $('b-start').textContent = ytFout ? 'YouTube is niet bereikbaar' : ytKlaar ? 'Begin het spel' : 'YouTube wordt geladen…';
    $('b-start').disabled = !ytKlaar || !!test;
  } else {
    tekenTeam(0); tekenTeam(1); tekenTekst();
    const actief = s.fase === 'einde' && s.winnaar >= 0 ? s.winnaar : s.beurt;
    slinger($('slinger-a'), actief, true); slinger($('slinger-b'), 1 - actief, false);
  }
  tekenDoek(); tekenOpening();
  $('b-stop').hidden = $('b-qr').hidden = s.fase === 'lobby';
  $('b-liedjes').hidden = $('b-intro').hidden = s.fase !== 'lobby';
}

/* ---------- knoppen ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.actie) doe({ type: b.dataset.actie }, null);
  else if (b.dataset.plek) doe({ type: 'kies', plek: +b.dataset.plek }, null);
  else if (b.id === 'b-speel') {
    yt.playVideo();
    // Sommige browsers willen een klik op de speler zelf: gordijn open en de speler aanklikbaar.
    setTimeout(() => { if (yt.getPlayerState() !== YT.PlayerState.PLAYING) { document.querySelector('.lijst').classList.add('hand'); gordijn(true); } }, 1500);
  }
  else if (b.id === 'b-weer') { missers = 0; weigert = ''; if (nu) speel(nu); else tekenDoek(); }
  else if (b.id === 'b-defect') { markeer(clipVan(nu)); $('voordoek').classList.remove('vast'); s.fase === 'raden' ? doe({ type: 'defect' }, null) : tekenDoek(); }
  else if (b.id === 'b-show') startShow();
  else if (b.id === 'b-naar') eindShow();
  else if (b.id === 'b-intro') { zetIntro('dicht'); openingBij(); }
  else if (b.id === 'b-muziek' || b.id === 'b-muziek2') muziekKnop();
  else if (b.id === 'b-opnieuw') naarLobby();
  else if (b.id === 'b-namen') {
    const nu = NAMEN.findIndex(n => n[0] === s.teams[0].naam);
    NAMEN[(nu + 1) % NAMEN.length].forEach((n, i) => { s.teams[i].naam = n; });
    opslaan(); teken(); stuurAllen();
    document.querySelectorAll('.ploeg').forEach(p => { p.classList.remove('wissel'); void p.offsetWidth; p.classList.add('wissel'); });
  }
  else if (b.id === 'b-start') achterDoek(() => {
    if (s.fase !== 'lobby') return;
    Spel.start(s, L, maakStapel(opties.set), +opties.doel); geluid(true); bij();
  });
  else if (b.classList.contains('vol')) { b.blur(); document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {}); }
  else if (b.id === 'b-qr') $('d-qr').showModal();
  else if (b.id === 'b-liedjes') { tekenLiedjes(); $('d-liedjes').showModal(); }
  else if (b.id === 'b-stop') { $('d-stop').returnValue = ''; $('d-stop').showModal(); }
  else if (b.id === 'b-test') testClips();
  else if (b.dataset.weg) { eigen = eigen.filter(l => l.sleutel !== b.dataset.weg); bewaar.zet('eigen', eigen); laadLiedjes(); tekenLiedjes(); }
});
// Een browser laat pas geluid horen na een klik: de eerste klik start dan alsnog de muziek.
document.addEventListener('click', e => { if (loopt && !e.target.closest('#b-muziek,#b-muziek2') && !klinkt()) yt.playVideo(); });
document.addEventListener('keydown', e => { if (e.key !== 'Enter' || !intro || e.target.closest?.('button,dialog')) return; e.preventDefault(); intro === 'dicht' ? startShow() : eindShow(); });
const volKnoppen = () => document.querySelectorAll('.vol').forEach(b => { b.hidden = !document.fullscreenEnabled; b.textContent = document.fullscreenElement ? 'Volledig scherm uit' : 'Volledig scherm'; });
document.addEventListener('fullscreenchange', volKnoppen); volKnoppen();
$('d-stop').addEventListener('close', () => { if ($('d-stop').returnValue === 'ja') naarLobby(); });
function naarLobby() { weigert = ''; missers = 0; opening = 0; s = Spel.nieuw(s.teams.map(t => t.naam)); klok(); stopClip(); bij(); }
$('opties').addEventListener('change', e => { opties[e.target.name] = e.target.value; opslaan(); teken(); });
for (const i of [0, 1]) $('naam' + i).addEventListener('input', e => { s.teams[i].naam = e.target.value.trim() || NAMEN[0][i]; opslaan(); stuurAllen(); });

/* ---------- liedjesbeheer ---------- */
function tekenLiedjes() {
  const alle = Object.values(L), n = t => alle.filter(l => l.set === t).length;
  const stuk = Object.keys(L).filter(k => !clipVan(k)).length;
  $('telling').textContent = `${n('kerst')} kerstliedjes en ${n('hits')} hits` + (eigen.length ? `, plus ${eigen.length} van jullie zelf` : '') + '.' + (stuk ? ` ${stuk} ${stuk === 1 ? 'clip werkt' : 'clips werken'} niet en ${stuk === 1 ? 'wordt' : 'worden'} overgeslagen.` : '');
  $('eigen').innerHTML = eigen.map(l => `<li><span>${esc(l.jaar)} ${esc(l.titel)}, ${esc(l.artiest)}</span><button type="button" data-weg="${esc(l.sleutel)}">Haal weg</button></li>`).join('');
}
$('f-lied').addEventListener('submit', e => {
  e.preventDefault();
  const m = $('l-link').value.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/) || $('l-link').value.trim().match(/^([\w-]{11})$/);
  if (!m) { $('l-fout').textContent = 'Dit is geen YouTube-link. Kopieer de link uit de adresbalk of via Delen.'; return; }
  $('l-fout').textContent = '';
  eigen.push({ sleutel: 'eigen-' + m[1], titel: $('l-titel').value.trim(), artiest: $('l-artiest').value.trim(), jaar: +$('l-jaar').value, set: 'eigen', clips: [m[1]] });
  eigen = eigen.filter((l, i) => eigen.findLastIndex(x => x.sleutel === l.sleutel) === i);
  kapot.delete(m[1]); bewaar.zet('kapot', [...kapot]);
  bewaar.zet('eigen', eigen); laadLiedjes(); e.target.reset(); tekenLiedjes();
});
async function testClips() {
  if (!ytKlaar || test) return;
  const clips = [...new Set(Object.values(L).flatMap(l => l.clips))]; let stil = 0;
  kapot = new Set(); $('b-test').disabled = true;
  test = { i: 0, n: clips.length, stand() {} }; openingBij(); yt.mute();
  for (const c of clips) {
    test.i++; $('teststand').textContent = `${test.i} van ${test.n}`; tekenDoek();
    const r = await new Promise(ok => {
      const t = setTimeout(() => ok('stil'), 9000);
      test.stand = x => { if (x === 'fout' || x === YT.PlayerState.PLAYING) { clearTimeout(t); ok(x); } };
      yt.loadVideoById(c);
    });
    if (r === 'fout') markeer(c); if (r === 'stil') stil++;
  }
  test = null; yt.stopVideo(); yt.unMute(); $('b-test').disabled = false; openingBij();
  if (kapot.size + stil > clips.length * .6) {
    kapot = new Set(bewaar.lees('kapot', [])); teken();
    $('teststand').textContent = 'YouTube weigert bijna alles. Dat ligt aan de verbinding of de browser, niet aan de clips. Er is niets aangepast.'; return;
  }
  bewaar.zet('kapot', [...kapot]);
  $('teststand').textContent = `Klaar. ${clips.length - kapot.size - stil} werken, ${kapot.size} niet${stil ? `, ${stil} reageerden niet op tijd` : ''}.`;
  tekenLiedjes(); teken();
}

/* ---------- telefoons ---------- */
const lijnen = new Map(); // DataConnection -> speler-id
const gasten = new Set(); // telefoons die nog op het aanmeldscherm staan
let poging = 0;
const net = t => { $('netstatus').textContent = t; };

function verbind() {
  const p = new Peer(VOORVOEGSEL + code, window.PEER_OPTIES || {}); let ooit = false;
  p.on('open', () => { ooit = true; poging = 0; net(''); });
  p.on('connection', c => {
    c.on('data', d => ontvang(c, d));
    c.on('close', () => weg(c)); c.on('error', () => weg(c));
    c.gezien = Date.now();
  });
  // Valt de verbindingsdienst weg, dan blijven aangemelde telefoons gewoon werken. Rustig opnieuw aanmelden, niets afbreken.
  p.on('disconnected', () => {
    if (!ooit) return;
    if (++poging > 4) net('Nieuwe telefoons kunnen nu even niet meedoen.');
    setTimeout(() => { if (!p.destroyed && p.disconnected) p.reconnect(); }, Math.min(10000, 1500 * poging));
  });
  p.on('error', e => {
    // Na verversen houdt de verbindingsdienst de code nog even bezet.
    if (ooit || !['unavailable-id', 'network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) return;
    net(++poging > 3 ? 'Telefoons kunnen nu niet verbinden. Speel door met de knoppen op dit scherm.' : 'Verbinding met telefoons maken…');
    p.destroy(); setTimeout(verbind, Math.min(10000, 2000 * poging));
  });
}
function ontvang(c, d) {
  c.gezien = Date.now();
  if (!d || typeof d !== 'object') return;
  if (d.t === 'ping') return c.send({ t: 'pong', n: d.n });
  if (d.t === 'wie') { gasten.add(c); return c.send({ t: 'namen', namen: s.teams.map(t => t.naam) }); }
  if (d.t === 'hallo') {
    const pid = String(d.pid || '').slice(0, 40), naam = String(d.naam || '').replace(/\s+/g, ' ').trim().slice(0, 16);
    if (!pid || !naam) return;
    for (const [x, id] of lijnen) if (id === pid && x !== c) { lijnen.delete(x); x.close(); }
    lijnen.set(c, pid); gasten.delete(c);
    let p = spelers.find(p => p.pid === pid);
    if (!p) { if (spelers.length >= 40) return; spelers.push(p = { pid }); }
    p.naam = naam; p.aan = true; if (d.team === 0 || d.team === 1) p.team = d.team; p.team ??= 0;
    opslaan(); teken(); stuurAllen(); return;
  }
  const p = spelers.find(p => p.pid === lijnen.get(c));
  if (p && d.t === 'actie' && d.a && typeof d.a.type === 'string' && d.a.type !== 'defect') doe({ type: d.a.type, plek: d.a.plek }, p.team);
}
function weg(c) {
  gasten.delete(c);
  const p = spelers.find(p => p.pid === lijnen.get(c));
  if (!lijnen.delete(c) || !p) return;
  if (s.fase === 'lobby') spelers = spelers.filter(x => x !== p || (p.aan = false, true));
  p.aan = false; opslaan(); teken(); stuurAllen();
}
function stuurAllen() {
  for (const c of gasten) if (c.open) c.send({ t: 'namen', namen: s.teams.map(t => t.naam) });
  if (!lijnen.size) return;
  const z = Spel.zicht(s, L, spelers), over = deadline ? Math.max(0, deadline - Date.now()) : 0;
  for (const [c, pid] of lijnen) { const p = spelers.find(p => p.pid === pid); if (c.open && p) c.send({ t: 'stand', z, over, team: p.team, naam: p.naam }); }
}
setInterval(() => { for (const c of [...lijnen.keys(), ...gasten]) if (Date.now() - c.gezien > 20000) { weg(c); c.close(); } }, 5000);

/* ---------- begin ---------- */
{
  const url = new URL('mobiel.html', location.href); url.search = ''; url.hash = code;
  const q = qrcode(0, 'M'); q.addData(url.href); q.make();
  const svg = q.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
  $('qr').innerHTML = $('qr2').innerHTML = svg; $('code').textContent = $('code2').textContent = code;
  document.querySelector('.sneeuw').innerHTML = Array.from({ length: 36 }, () => { const z = (2 + Math.random() * 5).toFixed(1); return `<i style="left:${(Math.random() * 100).toFixed(1)}%;width:${z}px;height:${z}px;animation-duration:${(9 + Math.random() * 12).toFixed(1)}s;animation-delay:-${(Math.random() * 20).toFixed(1)}s"></i>`; }).join('');
}
maakIntro(); laadFoto();
if (s.fase === 'lobby' && !spelers.length) zetIntro('dicht');
klok(); teken();
if (location.protocol === 'file:') net('Dit spel werkt alleen vanaf een webadres, niet als los bestand.'); else verbind();
// Na verversen midden in een clip: eerst een tik nodig, anders weigert de browser het geluid.
if (['raden', 'uitdaging', 'onthulling'].includes(s.fase)) clipBij();
navigator.wakeLock?.request('screen').catch(() => {});
}
