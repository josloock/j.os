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
// Tijden in tellen. WACHT: zo lang blijft de uitkomst minstens staan, ook als iemand dubbel tikt (in ms).
const TIJD_UITDAGEN = 20, TIJD_KIEZEN = 45, TIJD_GOK = 60, TIJD_LOCKDOWN = 10, TIJD_UITLEG = 15, WACHT = 2200, WACHT_GOK = 4000;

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
  const gehad = new Set(bewaar.lees('gehad', [])), alles = keuze(set);
  return [...Spel.meng(alles.filter(k => !gehad.has(k)), L), ...Spel.meng(alles.filter(k => gehad.has(k)), L)];
}

/* ---------- stand ---------- */
let s, spelers, code, opties, deadline = 0, sinds = 0, terug = [];
const STANDAARD = { soort: 'slinger', set: 'kerst', clip: 'direct', doel: 10, rondes: 10, special: 'aan' };
const isGok = () => s.soort !== 'slinger';
{
  const oud = bewaar.lees('stand', null);
  if (oud && Date.now() - oud.tijd < 12 * 3600e3) {
    ({ s, spelers, code, opties } = oud); s = { ...Spel.nieuw(s.teams.map(t => t.naam)), ...s }; opties = { ...STANDAARD, ...opties };
    if (s.fase !== 'lobby' && [...s.teams.flatMap(t => t.kaarten), ...s.stapel, s.lied].some(k => k && !L[k])) s = Spel.nieuw(s.teams.map(t => t.naam));
    spelers.forEach(p => p.aan = false);
  } else {
    s = Spel.nieuw([...NAMEN[0]]); spelers = [];
    opties = { ...STANDAARD };
    code = Array.from(crypto.getRandomValues(new Uint8Array(4)), n => 'ABCDEFGHJKLMNPRSTUVWXYZ'[n % 23]).join('');
  }
}
function opslaan() { bewaar.zet('stand', { s, spelers, code, opties, tijd: Date.now() }); }
opslaan(); // meteen: ververst iemand de tv, dan blijft de code op de telefoons kloppen

/* ---------- YouTube ---------- */
let yt = null, ytKlaar = false, ytFout = false, nu = null, open = false, clipLoopt = false, gordijnTimer = 0, startTimer = 0, wachtend = null, test = null, missers = 0, weigert = '';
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
          clearTimeout(startTimer); clipLoopt = true; speeltSinds = performance.now(); geluidBij(); if (!deadline) { klok(); if (deadline) stuurAllen(); } missers = 0; weigert = ''; bewaar.zet('kapot', [...kapot]);
          $('voordoek').classList.remove('vast'); document.querySelector('.lijst').classList.remove('hand');
          if (!open && magOpen()) { valletje(); clearTimeout(gordijnTimer); gordijnTimer = setTimeout(() => gordijn(true), 150); }
          tekenDoek();
        }
        if (e.data === YT.PlayerState.ENDED) { valletje(); yt.seekTo((L[nu]?.vanaf || 0) + DICHT); yt.playVideo(); }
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
function startShow() {
  if (intro !== 'dicht') return;
  muziek = true; zetIntro('open'); openingBij(); feest();
  if (klinkt()) yt.seekTo(OPENING.vanaf); // het refrein begint als het doek opengaat
  $('b-naar').focus({ preventScroll: true }); }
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
    const b = new Uint8Array(await (await fetch('foto.bin?v=2')).arrayBuffer());
    const basis = await crypto.subtle.importKey('raw', new TextEncoder().encode(sleutel), 'PBKDF2', false, ['deriveKey']);
    const k = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: b.slice(0, 16), iterations: 600000 }, basis, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const d = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(16, 28) }, k, b.slice(28));
    $('foto').src = URL.createObjectURL(new Blob([d], { type: 'image/jpeg' })); await $('foto').decode();
    $('foto2').src = $('foto').src; document.body.dataset.foto = 'aan'; bewaar.zet('foto', sleutel);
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
  const u = s.uitslag, [t, c] = isGok() ? (u.best === 0 ? ['Precies geloockt!', 'var(--k1)'] : dichtbij() ? ['Goed geloockt!', 'var(--k2)'] : ['Misgeloockt!', 'var(--k0)']) : u.goed ? ['Goed geloockt!', 'var(--k1)'] : u.tegenGoed ? ['Weggeloockt!', 'var(--k2)'] : ['Misgeloockt!', 'var(--k0)'];
  const d = document.createElement('div'), T = document.querySelector('.toneel');
  d.className = 'stempel'; d.innerHTML = `<b style="--c:${c}">${t}<strong>${esc(L[s.lied].jaar)}</strong></b>`; T.append(d); setTimeout(() => d.remove(), 3700);
  if (isGok() ? dichtbij() : u.goed || u.tegenGoed) feest(); else { T.classList.add('mis'); setTimeout(() => T.classList.remove('mis'), 600); }
}

// Een browser kan geluid weigeren tot de eerste klik. Dan speelt de clip alvast zonder geluid (gedempt).
let gedempt = false, stilTimer = 0;
const speelt = () => loopt && yt.getPlayerState() === YT.PlayerState.PLAYING;
const klinkt = () => speelt() && !gedempt;
function kijkOfHetMag() {
  clearTimeout(stilTimer);
  stilTimer = setTimeout(() => {
    if (!loopt || speelt()) return;
    if (yt.getPlayerState() === YT.PlayerState.BUFFERING) return kijkOfHetMag();
    gedempt = true; yt.mute(); yt.playVideo();
  }, 1800);
}
function metGeluid() {
  if (!loopt || klinkt()) return;
  clearTimeout(stilTimer);
  if (gedempt) { gedempt = false; yt.unMute(); yt.setVolume(50); yt.seekTo(OPENING.vanaf); }
  yt.playVideo(); setTimeout(tekenOpening, 400);
}
function openingBij() {
  const wil = ytKlaar && s.fase === 'lobby' && muziek && !test && opening < OPENING.clips.length;
  if (wil !== loopt) {
    loopt = wil;
    clearTimeout(stilTimer); gedempt = false;
    if (wil) { kijkOfHetMag(); yt.unMute(); yt.setVolume(50); yt.loadVideoById({ videoId: OPENING.clips[opening], startSeconds: OPENING.vanaf }); }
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
  if (!loopt || !muziek) openingBij(); else metGeluid();
  // Sommige browsers willen een klik op de speler zelf.
  if (muziek) setTimeout(() => { if (loopt && !klinkt()) { document.querySelector('.lijst').classList.add('hand'); gordijn(true); } }, 2500);
}

const bezig = () => ['raden', 'uitdaging'].includes(s.fase);
// In het begin van een clip staan vaak de titel en het jaar in beeld. Daarom blijft het gordijn de eerste tellen dicht.
// Een ronde waarin je meteen moet kunnen kijken, slaat dat stuk van de clip over.
const DICHT = 10;
const slaatOver = () => ['stil', 'sloom', 'lockdown'].includes(s.special);
const begin = k => (L[k].vanaf || 0) + (slaatOver() ? DICHT : 0);
let gespeeld = 0, vorigeTel = 0, speeltSinds = 0; // hoe lang de clip in deze ronde echt gespeeld heeft
const titelVoorbij = () => slaatOver() || gespeeld >= DICHT && yt.getCurrentTime() >= (L[nu].vanaf || 0) + DICHT - .5;
const gaatOpen = () => bezig() && s.special !== 'blind' && (opties.clip === 'direct' || s.special === 'stil');
const magOpen = () => !s.pauze && (s.fase === 'onthulling' || gaatOpen() && titelVoorbij());
setInterval(() => {
  const nuTijd = performance.now(), duur = Math.min(2, (nuTijd - vorigeTel) / 1000); vorigeTel = nuTijd;
  if (!nu || !clipLoopt || !bezig() || s.pauze || yt.getPlayerState() !== YT.PlayerState.PLAYING) return;
  gespeeld += duur; if (open) return;
  if (magOpen()) { if (nuTijd - speeltSinds < 5000) valletje(); gordijn(true); } else telAf();
}, 250);
function telAf() { const p = $('nogdicht'); if (p) p.textContent = clipLoopt ? `Het gordijn gaat open over ${Math.max(1, Math.ceil(DICHT - gespeeld))} ${DICHT - gespeeld <= 1 ? 'tel' : 'tellen'}` : ''; }
// Stille Loock: geen geluid. Slome Loock: halve snelheid. Bij de onthulling is alles weer gewoon.
function geluidBij() {
  if (bezig() && s.special === 'stil') yt.mute(); else { yt.unMute(); yt.setVolume(100); }
  yt.setPlaybackRate(bezig() && s.special === 'sloom' ? .5 : 1);
}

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
  nu = k; clipLoopt = false; gespeeld = 0; if (s.fase === 'raden') { clearInterval(tik); deadline = 0; }
  gordijn(false); $('voordoek').classList.remove('vast'); document.querySelector('.lijst').classList.remove('hand');
  if (!ytKlaar) { wachtend = k; return; }
  wachtend = null;
  geluidBij();
  yt.loadVideoById({ videoId: clipVan(k), startSeconds: begin(k) });
  clearTimeout(startTimer);
  startTimer = setTimeout(() => { $('voordoek').classList.add('vast'); tekenDoek(); }, 7000);
}
function stopClip() { clearTimeout(startTimer); nu = null; clipLoopt = false; gespeeld = 0; if (ytKlaar) yt.setPlaybackRate(1); wachtend = null; gordijn(false); if (ytKlaar) yt.stopVideo(); }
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
    geluidBij(); if (open && !magOpen()) gordijn(false);
    if (s.pauze) { yt.pauseVideo(); gordijn(false); }
    else {
      if (yt.getPlayerState() === YT.PlayerState.PAUSED) yt.playVideo();
      else if (!open && magOpen() && yt.getPlayerState() === YT.PlayerState.PLAYING && s.fase === 'onthulling') gordijn(true);
    }
  } else if (nu && (s.fase !== 'einde' || nu !== laatste())) stopClip();
}

/* ---------- spelverloop ---------- */
let tik = 0;
const laatste = () => s.log[s.log.length - 1]?.lied;
// Wie een actie doet: het team bij de slinger, de speler of het team bij Raad het jaar.
function doe(a, team, pid = null) {
  const vorige = s.fase, wie = team === null ? null : s.soort === 'team' ? 't' + team : pid;
  if (a.type === 'volgende' && nogWachten() > 0) return;
  if (a.type === 'draai' && a.type && s.fase === 'klaar' && !ytKlaar && ytFout) return;
  // Kapotte clips onderaan de stapel laten liggen.
  s.stapel = s.stapel.filter(k => L[k] && clipVan(k));
  // In een Stille Loock moet er iets te zien zijn: stilstaande clips komen later aan de beurt.
  if (s.special === 'stil' && ['draai', 'skip', 'defect'].includes(a.type)) { const i = s.stapel.findIndex(k => !STILSTAAND.has(clipVan(k))); if (i > 0) s.stapel.unshift(...s.stapel.splice(i, 1)); }
  const foto = JSON.stringify(s);
  if (!(isGok() ? Spel.gokActie(s, L, a, wie) : Spel.actie(s, L, a, team))) return;
  // Zet terug: bij Raad het jaar alleen de grote stappen, anders elke zet.
  if (isGok() ? s.fase !== vorige && a.type !== 'draai' : !['kies', 'pauze', 'defect'].includes(a.type)) terug = [...terug, foto].slice(-20);
  if (s.fase !== vorige) { sinds = Date.now(); if ($('d-jaar').open) $('d-jaar').close(); }
  if (s.fase !== vorige || a.type === 'tegen') klok();
  if (s.fase === 'onthulling' && vorige !== 'onthulling') {
    geluid(isGok() ? dichtbij() : s.uitslag.naar !== null); stempel(); valletje(false);
    bewaar.zet('gehad', [...bewaar.lees('gehad', []).filter(k => k !== s.lied), s.lied].slice(-150));
  }
  if (s.fase === 'onthulling') setTimeout(() => { if (s.fase !== 'lobby') tekenTekst(); }, nogWachten() + 50);
  if (s.fase === 'einde' && vorige !== 'einde') { geluid(true); [0, 2500, 5000].forEach(t => setTimeout(() => s.fase === 'einde' && feest(), t)); }
  bij(); if (a.type === 'vast') iedereenVast();
}
const nogWachten = () => s.fase === 'onthulling' ? sinds + (isGok() ? WACHT_GOK : WACHT) - Date.now() : 0;
const dichtbij = () => s.uitslag.best !== null && s.uitslag.best <= 3;
// Staat iedereen vast die er nog is? Dan hoeven we niet op de klok te wachten.
function gokkersNu() { return s.gokkers.filter(g => s.soort === 'team' || spelers.some(p => p.pid === g.id && p.aan)); }
function iedereenVast() {
  if (!isGok() || s.fase !== 'raden') return;
  const wie = gokkersNu(); if (wie.length && wie.every(g => g.vast)) doe({ type: 'tijd' }, null);
}
function zetTerug() {
  while (terug.length) {
    const oud = JSON.parse(terug.pop());
    if (oud.lied && !clipVan(oud.lied)) continue;
    // Wie intussen is binnengekomen, blijft meedoen.
    const nieuw = s.gokkers.filter(g => !oud.gokkers.some(o => o.id === g.id));
    oud.teams.forEach((t, i) => { t.naam = s.teams[i].naam; });
    s = oud; s.pauze = false; if (s.soort === 'solo') nieuw.forEach(g => Spel.bijGokker(s, g.id, g.naam));
    if (s.soort !== 'slinger' && s.fase === 'raden') s.gokkers.forEach(g => { g.vast = false; });
    sinds = Date.now(); klok(); return bij();
  }
  teken();
}
// Hoe lang heeft iedereen? null: geen klok. In een clipronde loopt de klok pas als de clip speelt.
function tijd() {
  if (s.fase === 'uitdaging') return s.tegen ? TIJD_KIEZEN : TIJD_UITDAGEN;
  if (isGok() && s.fase === 'klaar') return Spel.eersteKeer(s) ? TIJD_UITLEG : s.special ? 7 : 4;
  if (s.fase === 'raden' && clipLoopt) return s.special === 'lockdown' ? TIJD_LOCKDOWN : isGok() ? TIJD_GOK : null;
  return null;
}
function klok() {
  clearInterval(tik); deadline = 0;
  const duur = tijd(); if (duur === null) return;
  deadline = Date.now() + duur * 1000; let vorige = duur;
  tik = setInterval(() => {
    if (s.pauze) { deadline += 500; return; }
    tekenTekst();
    const over = Math.ceil((deadline - Date.now()) / 1000);
    if (s.fase === 'raden' && over < vorige && over > 0 && over <= 5) piep(); vorige = over;
    if (Date.now() < deadline) return;
    if (s.fase !== 'uitdaging') return doe({ type: s.fase === 'klaar' ? 'draai' : 'tijd' }, null);
    doe({ type: s.tegen && s.tegen.plek !== null ? 'vast' : 'laat' }, null);
  }, 500);
}
function bij() { opslaan(); openingBij(); clipBij(); teken(); stuurAllen(); }

let audio;
const piep = () => geluid(true, [880]);
function geluid(goed, tonen = goed ? [784, 988, 1175, 1568] : [330, 262, 208]) {
  try {
    audio ??= new AudioContext();
    tonen.forEach((f, i) => {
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
  hang(el.querySelector('.lijn'));
}
// Laat de slinger doorhangen: in het midden lager dan aan de uiteinden.
function hang(lijn) {
  const alle = [...lijn.children];
  alle.forEach((c, i) => { const x = alle.length > 1 ? i / (alle.length - 1) : .5; c.style.setProperty('--y', (4 * x * (1 - x)).toFixed(3)); c.style.setProperty('--r', ((x - .5) * -5).toFixed(2) + 'deg'); });
  const svg = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0Q50 200 100 0" vector-effect="non-scaling-stroke"/></svg>`;
  lijn.insertAdjacentHTML('afterbegin', svg);
}

const punten = n => n === 1 ? '1 punt' : n + ' punten';
const ernaast = n => n === 0 ? 'Precies goed!' : n === 1 ? '1 jaar ernaast' : n + ' jaar ernaast';
const rang = (l, van = 0, tot = 99) => `<ol class="rang">${l.slice(van, tot).map(g => `<li class="${s.soort === 'solo' && !spelers.some(p => p.pid === g.id && p.aan) ? 'weg' : ''}"><i>${g.plaats}</i><span>${esc(g.naam)}</span><b>${g.punten}</b></li>`).join('')}</ol>`;
// Ieder voor zich: links de tussenstand, rechts de ronde.
function tekenSolo() {
  const r = Spel.ranglijst(s), vast = gokkersNu().filter(g => g.vast).length;
  $('team0').className = $('team1').className = 'team solo beurt';
  $('team0').innerHTML = `<h2>Tussenstand</h2>${rang(r, 0, 8)}<p>Minste punten wint</p>`;
  $('team1').innerHTML = `<h2>Ronde</h2><p class="stand"><b>${s.ronde}</b> van ${s.rondes}</p>${s.fase === 'raden' ? `<p>${vast} van ${gokkersNu().length} staan vast</p>` : ''}${r.length > 8 ? rang(r, 8, 14) : ''}${r.length > 14 ? `<p>En nog ${r.length - 14}</p>` : ''}`;
}
// De gokken als kaarten aan de slinger. Pas bij de onthulling zie je wat iedereen koos.
function gokSlinger(el) {
  const klaar = s.fase === 'onthulling', l = klaar ? Spel.ranglijst(s).sort((a, b) => (a.plus ?? 999) - (b.plus ?? 999)) : s.gokkers.map(g => ({ ...g, naam: Spel.naamVan(s, g.id) }));
  const kaart = g => {
    const i = s.gokkers.findIndex(x => x.id === g.id), kl = s.soort === 'team' ? 'vraag t' + i : 'k' + i % 5;
    const [b, t] = klaar ? g.plus === null ? ['', 'doet nu mee'] : [g.jaar ?? 'Geen', g.jaar === null ? 'niets gekozen, ' + punten(g.plus) : ernaast(g.plus)]
      : s.fase === 'raden' ? g.vast ? ['✓', 'staat vast'] : ['?', g.jaar === null ? 'denkt na' : 'twijfelt nog'] : [g.punten, g.punten === 1 ? 'punt' : 'punten'];
    return `<article class="kaart gok ${kl} ${klaar && g.jaar !== null && g.plus === s.uitslag.best ? 'nieuw' : ''}"><b>${b}</b><span>${esc(g.naam)}</span><small>${t}</small></article>`;
  };
  el.className = 'slinger groot gokken'; el.style.setProperty('--n', l.length);
  el.innerHTML = `<div class="lijn">${l.map(kaart).join('')}</div>`; hang(el.querySelector('.lijn'));
}

function tekenTeam(i) {
  if (s.soort === 'team') {
    const g = s.gokkers[i];
    $('team' + i).className = `team t${i} beurt`;
    $('team' + i).innerHTML = `<h2>${esc(s.teams[i].naam)}</h2><p class="stand"><b>${g.punten}</b> ${g.punten === 1 ? 'punt' : 'punten'}</p>
      <ul>${spelers.filter(p => p.team === i).map(p => `<li class="${p.aan ? '' : 'weg'}">${esc(p.naam)}</li>`).join('')}</ul>`;
    return;
  }
  const T = s.teams[i], wie = spelers.filter(p => p.team === i);
  $('team' + i).className = `team t${i} ${s.beurt === i ? 'beurt' : ''}`;
  $('team' + i).innerHTML = `<h2>${esc(T.naam)}</h2><p class="stand"><b>${T.kaarten.length}</b> van ${s.doel}</p>${sterren(T.sterren)}
    <ul>${wie.map(p => `<li class="${p.aan ? '' : 'weg'}">${esc(p.naam)}</li>`).join('')}</ul>`;
}

// Komt een speciale ronde voor het eerst langs, dan hangt de uitleg groot voor het gordijn.
function tekenUitlegkaart() {
  const regels = Spel.eersteKeer(s), k = $('nieuwronde');
  const h = regels ? `<div><p>Nieuw: een speciale ronde</p><strong>${Spel.SPECIAAL[s.special].naam}</strong>${regels.map(r => `<p>${r}</p>`).join('')}</div>` : '';
  if (k.dataset.h !== h) { k.innerHTML = h; k.dataset.h = h; }
  k.hidden = !regels;
}

function tekenDoek() {
  const T = s.teams[s.beurt], vast = $('voordoek').classList.contains('vast');
  let h = '';
  if (weigert) h = `<p>YouTube weigert de clips (code ${esc(weigert)}).</p><p>Controleer het internet of open het spel in een andere browser.</p><button id="b-weer" class="hoofd">Probeer opnieuw</button>`;
  else if (test) h = `<p>Clips testen</p><strong>${test.i} van ${test.n}</strong>`;
  else if (ytFout) h = `<p>YouTube is niet bereikbaar.</p><p>Controleer het internet en ververs deze pagina.</p>`;
  else if (s.fase === 'lobby') h = `<button id="b-muziek2">Zet de muziek aan</button>`;
  else if (s.fase === 'klaar') {
    const r = isGok() ? `Ronde ${s.ronde} van ${s.rondes}` : `Ronde ${s.ronde}`, sp = Spel.SPECIAAL[s.special];
    if (sp) h = `<p>${r}, speciaal</p><strong>${sp.naam}</strong><p>${sp.uitleg}</p>${isGok() ? '' : `<p>${esc(s.melding) || `${esc(T.naam)} zijn aan de beurt.`}</p>`}`;
    else h = isGok() ? `<p>${r}</p><strong>${s.ronde === 1 ? 'Pak je telefoon' : 'Volgende lied'}</strong><p>${s.ronde === 1 ? 'Raad het jaar. Elk jaar ernaast is een punt.' : 'Daar gaan we'}</p>` : `<p>${r}</p><strong>${esc(T.naam)}</strong><p>${esc(s.melding) || 'Jullie zijn aan de beurt'}</p>`;
  }
  else if (s.fase === 'einde') h = `<strong>Einde</strong>`;
  else if (s.pauze) h = `<strong>Pauze</strong>`;
  else if (vast) h = `<p>De clip start niet vanzelf.</p><button id="b-speel" class="hoofd">Start de clip</button><button id="b-defect">Ander lied</button>`;
  else if (bezig() && !magOpen()) h = `<div class="noten"><i></i><i></i><i></i><i></i><i></i></div><p>Luister goed</p>${gaatOpen() ? '<p id="nogdicht"></p>' : ''}`;
  else h = `<p>Het gordijn gaat zo open</p>`;
  if ($('voordoek').dataset.h !== h) { $('voordoek').innerHTML = h; $('voordoek').dataset.h = h; }
  telAf();
}

const knop = (type, tekst, hoofd) => `<button data-actie="${type}" class="${hoofd ? 'hoofd' : ''}" ${type === 'volgende' && nogWachten() > 0 ? 'disabled' : ''}>${tekst}</button>`;
const slot = () => { const t = Spel.slotbeurt(s); return t ? `<em class="chip slot">${t}</em> ` : ''; };
const chip = () => slot() + (bezig() && s.special ? `<em class="chip">${Spel.SPECIAAL[s.special].naam}</em> ` : '');
function gokTekst(over) {
  if (s.fase === 'klaar') return [`${Spel.eersteKeer(s) ? 'Lees even mee' : `Ronde ${s.ronde} van ${s.rondes}`}. De clip start over ${over} ${over === 1 ? 'tel' : 'tellen'}.`, knop('draai', 'Start nu', 1)];
  if (s.fase === 'raden') {
    const zonder = s.soort === 'team' ? s.gokkers.filter((g, i) => !g.vast && !spelers.some(p => p.team === i && p.aan)) : [];
    return [`${chip()}Uit welk jaar komt dit? ${s.soort === 'team' ? 'Overleg zachtjes.' : 'Kies op je telefoon.'} ${deadline ? `<b>Nog ${over} tellen.</b>` : ''}`,
      knop('pauze', s.pauze ? 'Verder' : 'Pauze') + knop('skip', 'Ander lied') + zonder.map(g => `<button data-kies="${g.id}" class="hoofd">${esc(Spel.naamVan(s, g.id))} kiezen</button>`).join('') + (zonder.length ? '' : knop('tijd', 'Laat het jaar zien'))];
  }
  const l = L[s.lied], b = s.uitslag.best, wie = s.gokkers.filter(g => g.jaar !== null && g.plus === b).map(g => esc(Spel.naamVan(s, g.id)));
  const t = b === null ? 'Niemand heeft gekozen' : b === 0 ? `Precies goed: ${Spel.en(wie)}` : `Het dichtst bij: ${wie.length > 4 ? wie.length + ' spelers' : Spel.en(wie)}, ${ernaast(b)}`;
  return [`<strong>${esc(l.jaar)}</strong> <span class="lied"><b>${esc(l.titel)}</b> <small>${esc(l.artiest)}</small> <em class="${b === null ? 'k0' : b === 0 ? 'k1' : 'k2'}">${t}</em></span>`,
    knop('volgende', s.ronde >= s.rondes ? 'Naar de uitslag' : 'Volgende lied', 1)];
}
function tekenTekst() {
  const a = s.beurt, A = esc(s.teams[a].naam), B = esc(s.teams[1 - a].naam);
  const over = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  let t = '', k = '';
  if (s.fase === 'einde') return;
  if (isGok()) [t, k] = gokTekst(over);
  else if (s.fase === 'klaar') {
    t = slot() + (Spel.eersteKeer(s) ? `Lees even mee. <b>${A}</b>, start de clip als iedereen het snapt.` : `<b>${A}</b>, start de clip op je telefoon.`);
    k = (s.teams[a].sterren >= Spel.KOOPPRIJS ? knop('koop', 'Koop een kaart, 3 sterren') : '') + knop('draai', 'Start de clip', 1);
  } else if (s.fase === 'raden') {
    t = chip() + (deadline ? `<b>Nog ${over} tellen.</b> ` : '') + (s.plek === null ? `<b>${A}</b>, uit welk jaar komt dit? Kies een lampje in de slinger.` : `<b>${A}</b>, zeker weten? Noem ook titel en artiest voor een ster.`);
    k = knop('pauze', s.pauze ? 'Verder' : 'Pauze') + (s.teams[a].sterren ? knop('skip', 'Ander lied, 1 ster') : '') + (s.plek === null ? '' : knop('vast', 'Zet vast', 1));
  } else if (s.fase === 'uitdaging' && !s.tegen) {
    t = slot() + `<b>${B}</b>, weten jullie het beter? Nog ${over} tellen.`;
    k = knop('laat', 'Nee, laat zien') + knop('tegen', 'Wij weten het beter, 1 ster', 1);
  } else if (s.fase === 'uitdaging') {
    t = `<b>${B}</b>, kies een andere plek. Nog ${over} tellen.`;
    k = knop('laat', 'Toch niet') + (s.tegen.plek === null ? '' : knop('vast', 'Zet vast', 1));
  } else if (s.fase === 'onthulling') {
    const u = s.uitslag, l = L[s.lied];
    t = `<strong>${esc(l.jaar)}</strong> <span class="lied"><b>${esc(l.titel)}</b> <small>${esc(l.artiest)}</small> ` + (u.goed ? `<em class="k1">Goed! De kaart is voor ${A}</em>` : u.tegenGoed ? `<em class="k2">${B} wisten het beter en pakken de kaart</em>` : '<em class="k0">Niemand krijgt de kaart</em>') + '</span>';
    k = (u.ster ? '' : knop('ster', `Titel en artiest goed: ster voor ${A}`)) + knop('volgende', s.winnaar === null ? 'Volgende beurt' : 'Naar de uitslag', 1);
  }
  if ($('tekst').innerHTML !== t) $('tekst').innerHTML = t;
  if ($('knoppen').dataset.h !== k) { $('knoppen').innerHTML = k; $('knoppen').dataset.h = k; }
}

function tekenFinale() {
  const gok = isGok(), r = gok ? Spel.ranglijst(s) : [], solo = s.soort === 'solo';
  const wint = gok ? r.filter(g => s.winnaars.includes(g.id)).map(g => g.naam) : s.winnaar === -1 ? [] : [s.teams[s.winnaar].naam];
  const gelijk = gok ? !solo && wint.length > 1 : !wint.length, naam = gelijk ? 'Gelijkspel' : wint.length > 4 ? wint.length + ' winnaars' : Spel.en(wint);
  const stand = solo ? rang(r, 0, 8) + (r.length > 8 ? `<p>En nog ${r.length - 8}.</p>` : '')
    : `<div class="eindstand">${s.teams.map((t, i) => { const n = gok ? s.gokkers[i].punten : t.kaarten.length; return `<p class="t${i}"><span>${esc(t.naam)}</span><b>${n}</b> ${gok ? n === 1 ? 'punt' : 'punten' : n === 1 ? 'kaart' : 'kaarten'}</p>`; }).join('')}</div>`;
  const h = `<p class="kop">${gelijk ? esc(s.melding) || 'Niemand hoeft af te wassen' : solo ? wint.length > 1 ? 'Samen de beste Loock van kerst' : 'De beste Loock van kerst' : 'De winnaar van kerst'}</p>
    <h2 style="--l:${naam.length < 19 ? naam.length : Math.max(18, naam.length > 28 ? Math.ceil(naam.length / 2) + 4 : 0, ...naam.split(' ').map(w => w.length))};--t:${solo || gelijk ? 'var(--lamp)' : `var(--t${gok ? +s.winnaars[0][1] : s.winnaar})`}">${esc(naam)}</h2>${stand}
    <dl>${Spel.hoogtepunten(s, L).map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>
    <button id="b-opnieuw" class="hoofd">Nog een keer</button>`;
  if ($('uitslag').dataset.h !== h) { $('uitslag').innerHTML = h; $('uitslag').dataset.h = h; }
}

function teken() {
  document.body.dataset.fase = s.fase; document.body.dataset.soort = s.soort; document.body.dataset.clip = nu ? 'aan' : 'uit';
  if (s.fase === 'lobby') {
    for (const i of [0, 1]) {
      if (document.activeElement !== $('naam' + i)) $('naam' + i).value = s.teams[i].naam;
      const wie = spelers.filter(p => p.team === i);
      $('spelers' + i).innerHTML = wie.map(p => `<li class="${p.aan ? '' : 'weg'}">${esc(p.naam)}</li>`).join('') || '<li class="leeg">Nog niemand</li>';
    }
    for (const n of Object.keys(STANDAARD)) { const r = document.querySelector(`[name=${n}][value="${opties[n]}"]`); if (r) r.checked = true; }
    const solo = s.soort === 'solo', leeg = solo && !spelers.some(p => p.aan);
    $('uitleg').innerHTML = isGok() ? `Kijk naar de clip en raad uit welk jaar het lied komt. Elk jaar dat ${solo ? 'je' : 'jullie'} ernaast ${solo ? 'zit' : 'zitten'}, is een punt. Wie de minste punten heeft, wint.` : `Kijk naar de clip, luister mee en hang het lied op de goede plek in jullie slinger. Wie het eerst <b>${esc(opties.doel)}</b> kaarten heeft, wint. Beide teams krijgen evenveel beurten.`;
    $('f-doel').hidden = isGok(); $('f-rondes').hidden = !isGok();
    $('iedereen').innerHTML = spelers.map(p => `<li class="${p.aan ? '' : 'weg'}">${esc(p.naam)}</li>`).join('') || '<li class="leeg">Nog niemand</li>';
    $('b-start').textContent = ytFout ? 'YouTube is niet bereikbaar' : !ytKlaar ? 'YouTube wordt geladen…' : leeg ? 'Meld eerst een telefoon aan' : 'Begin het spel';
    $('b-start').disabled = !ytKlaar || !!test || leeg;
  } else if (s.fase === 'einde') tekenFinale();
  else {
    if (s.soort === 'solo') tekenSolo(); else { tekenTeam(0); tekenTeam(1); }
    tekenTekst();
    if (isGok()) { gokSlinger($('slinger-a')); $('slinger-b').innerHTML = ''; }
    else { slinger($('slinger-a'), s.beurt, true); slinger($('slinger-b'), 1 - s.beurt, false); }
  }
  if (s.fase !== 'onthulling') document.querySelectorAll('.stempel').forEach(d => d.remove()); // het oude jaartal mag niet over de nieuwe ronde heen
  tekenDoek(); tekenUitlegkaart(); tekenOpening();
  $('b-stop').hidden = $('b-qr').hidden = $('b-terug').hidden = s.fase === 'lobby'; $('b-terug').disabled = !terug.length;
  $('b-liedjes').hidden = $('b-intro').hidden = $('b-reset').hidden = s.fase !== 'lobby';
}

/* ---------- knoppen ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  // Een dubbele tik mag niet meteen de volgende knop raken.
  if ((b.dataset.actie || b.dataset.plek) && Date.now() - sinds < 400) return;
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
  else if (b.id === 'b-intro') { muziek = true; zetIntro('dicht'); openingBij(); }
  else if (b.id === 'b-muziek' || b.id === 'b-muziek2') muziekKnop();
  else if (b.id === 'b-opnieuw') naarLobby();
  else if (b.id === 'b-terug') zetTerug();
  else if (b.id === 'b-uitleg') { $('uitlegtekst').innerHTML = Samen.uitleg(s.soort); $('d-uitleg').showModal(); $('d-uitleg').scrollTop = 0; }
  else if (b.dataset.kies) { kiest = { id: b.dataset.kies, jaar: null, vak: null }; tekenKiezer(); $('d-jaar').showModal(); }
  else if (b.dataset.vak) { kiest.vak = +b.dataset.vak; tekenKiezer(); }
  else if (b.dataset.jaar) { kiest.jaar = +b.dataset.jaar; kiest.vak = null; tekenKiezer(); }
  else if (b.id === 'b-jaarvast') { const { id, jaar } = kiest; $('d-jaar').close(); doe({ type: 'kies', wie: id, jaar }, null); doe({ type: 'vast', wie: id }, null); }
  else if (b.id === 'b-namen') {
    const nu = NAMEN.findIndex(n => n[0] === s.teams[0].naam);
    NAMEN[(nu + 1) % NAMEN.length].forEach((n, i) => { s.teams[i].naam = n; });
    opslaan(); teken(); stuurAllen();
    document.querySelectorAll('.ploeg').forEach(p => { p.classList.remove('wissel'); void p.offsetWidth; p.classList.add('wissel'); });
  }
  else if (b.id === 'b-start') achterDoek(() => {
    if (s.fase !== 'lobby') return;
    const speciaal = opties.special === 'aan' ? schud(Object.keys(Spel.SPECIAAL)).filter(x => x !== 'blind' || opties.clip === 'direct') : [];
    const stapel = maakStapel(opties.set);
    if (s.soort === 'slinger') Spel.start(s, L, stapel, +opties.doel, speciaal);
    else {
      const wie = s.soort === 'team' ? s.teams.map((t, i) => ({ id: 't' + i, naam: t.naam })) : spelers.filter(p => p.aan).map(p => ({ id: p.pid, naam: p.naam }));
      if (!wie.length) return;
      Spel.startGok(s, s.soort, wie, stapel, +opties.rondes, speciaal);
    }
    terug = []; sinds = Date.now(); klok(); geluid(true); bij();
  });
  else if (b.classList.contains('vol')) { b.blur(); document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.().catch(() => {}); }
  else if (b.id === 'b-qr') $('d-qr').showModal();
  else if (b.id === 'b-liedjes') { tekenLiedjes(); $('d-liedjes').showModal(); }
  else if (b.id === 'b-reset' || b.id === 'b-reset2') { if ($('d-stop').open) $('d-stop').close(); $('d-reset').returnValue = ''; $('d-reset').showModal(); }
  else if (b.id === 'b-stop') { $('d-stop').returnValue = ''; $('d-stop').showModal(); }
  else if (b.id === 'b-test') testClips();
  else if (b.dataset.weg) { eigen = eigen.filter(l => l.sleutel !== b.dataset.weg); bewaar.zet('eigen', eigen); laadLiedjes(); tekenLiedjes(); }
});
// Een browser laat pas geluid horen na een klik: de eerste klik start dan alsnog de muziek.
for (const soort of ['pointerdown', 'click', 'keydown']) document.addEventListener(soort, e => { if (loopt && !e.target.closest?.('#b-muziek,#b-muziek2')) metGeluid(); });
document.addEventListener('keydown', e => { if (e.key !== 'Enter' || !intro || e.target.closest?.('button,dialog')) return; e.preventDefault(); intro === 'dicht' ? startShow() : eindShow(); });
const volKnoppen = () => document.querySelectorAll('.vol').forEach(b => { b.hidden = !document.fullscreenEnabled; b.textContent = document.fullscreenElement ? 'Volledig scherm uit' : 'Volledig scherm'; });
document.addEventListener('fullscreenchange', volKnoppen); volKnoppen();
$('d-stop').addEventListener('close', () => { if ($('d-stop').returnValue === 'ja') naarLobby(); });
$('d-reset').addEventListener('close', () => { if ($('d-reset').returnValue === 'ja') resetAlles(); });
// Terug naar het allerbegin. Eigen liedjes en de foto blijven.
function resetAlles() {
  for (const [c] of lijnen) { if (c.open) c.send({ t: 'opnieuw' }); gasten.add(c); }
  lijnen.clear(); spelers = []; opties = { ...STANDAARD }; bewaar.zet('gehad', []);
  s.teams.forEach((t, i) => { t.naam = NAMEN[0][i]; });
  document.activeElement?.blur(); muziek = true; bewaar.zet('muziek', true); zetIntro('dicht'); naarLobby(); scrollTo(0, 0);
}
function naarLobby() { weigert = ''; missers = 0; opening = 0; s = Spel.nieuw(s.teams.map(t => t.naam)); s.soort = opties.soort; terug = []; klok(); stopClip(); bij(); }
// Een team zonder telefoon kiest het jaar op dit scherm.
let kiest = null;
function tekenKiezer() {
  $('jaarwie').textContent = `${Spel.naamVan(s, kiest.id)}, welk jaar?`;
  $('jaarkeuze').innerHTML = Samen.jaarbord(kiest.jaar, kiest.vak, ...bereik()); $('b-jaarvast').disabled = kiest.jaar === null;
}
// De jaren waaruit je kunt kiezen, op tien naar beneden afgerond.
function bereik() { const j = keuze(opties.set).map(k => L[k].jaar), nu = new Date().getFullYear(); return j.length ? [Math.floor(Math.min(...j) / 10) * 10, Math.max(nu, ...j)] : [1940, nu]; }
$('opties').addEventListener('change', e => { opties[e.target.name] = e.target.value; s.soort = opties.soort; opslaan(); teken(); stuurAllen(); });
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
  if (d.t === 'wie') { gasten.add(c); return c.send({ t: 'namen', namen: s.teams.map(t => t.naam), soort: s.soort }); }
  if (d.t === 'hallo') {
    const pid = String(d.pid || '').slice(0, 40), naam = String(d.naam || '').replace(/\s+/g, ' ').trim().slice(0, 16);
    if (!pid || !naam) return;
    for (const [x, id] of lijnen) if (id === pid && x !== c) { lijnen.delete(x); x.close(); }
    lijnen.set(c, pid); gasten.delete(c);
    let p = spelers.find(p => p.pid === pid);
    if (!p) { if (spelers.length >= 40) return; spelers.push(p = { pid }); }
    p.naam = naam; p.aan = true; if (d.team === 0 || d.team === 1) p.team = d.team;
    p.team ??= spelers.filter(x => x.team === 0).length <= spelers.filter(x => x.team === 1).length ? 0 : 1;
    if (s.soort === 'solo' && !['lobby', 'einde'].includes(s.fase)) Spel.bijGokker(s, pid, naam);
    opslaan(); teken(); stuurAllen(); return;
  }
  const p = spelers.find(p => p.pid === lijnen.get(c));
  if (p && d.t === 'actie' && d.a && typeof d.a.type === 'string' && d.a.type !== 'defect') doe({ type: d.a.type, plek: d.a.plek, jaar: d.a.jaar }, p.team, p.pid);
}
function weg(c) {
  gasten.delete(c);
  const p = spelers.find(p => p.pid === lijnen.get(c));
  if (!lijnen.delete(c) || !p) return;
  if (s.fase === 'lobby') spelers = spelers.filter(x => x !== p || (p.aan = false, true));
  p.aan = false; opslaan(); teken(); stuurAllen();
  setTimeout(iedereenVast, 6000); // komt de telefoon niet terug, dan wachten we er niet op
}
function stuurAllen() {
  for (const c of gasten) if (c.open) c.send({ t: 'namen', namen: s.teams.map(t => t.naam), soort: s.soort });
  if (!lijnen.size) return;
  const jaren = bereik(), wacht = Math.max(0, nogWachten()), over = deadline ? Math.max(0, deadline - Date.now()) : 0;
  for (const [c, pid] of lijnen) { const p = spelers.find(p => p.pid === pid); if (c.open && p) c.send({ t: 'stand', z: Spel.zicht(s, L, spelers, s.soort === 'team' ? 't' + p.team : pid), over, wacht, jaren, team: p.team, naam: p.naam }); }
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
if (s.fase === 'lobby') s.soort = opties.soort;
if (s.fase === 'lobby' && !spelers.length) { muziek = true; zetIntro('dicht'); }
klok(); teken();
if (location.protocol === 'file:') net('Dit spel werkt alleen vanaf een webadres, niet als los bestand.'); else verbind();
// Na verversen midden in een clip: eerst een tik nodig, anders weigert de browser het geluid.
if (['raden', 'uitdaging', 'onthulling'].includes(s.fase)) clipBij();
navigator.wakeLock?.request('screen').catch(() => {});
}
