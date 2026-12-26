// De telefoon: toont de stand die de tv stuurt en stuurt acties terug.
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const lees = k => { try { return localStorage.getItem('llm-' + k); } catch { return null; } };
const zet = (k, v) => { try { localStorage.setItem('llm-' + k, v); } catch {} };
let pid = lees('pid'); if (!pid) { pid = Array.from(crypto.getRandomValues(new Uint8Array(12)), n => n.toString(36)).join(''); zet('pid', pid); }
let code = location.hash.slice(1).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
let naam = lees('naam') || '', team = null, wil = false;
let peer = null, lijn = null, klokje = 0, gemist = 0, poging = 0, sinds = 0, tik = null, nummer = 0, z = null, eind = 0, vorige = '';

$('m-naam').value = naam; $('codeveld').hidden = code.length === 4; $('m-code').value = code;

/* ---------- verbinding ---------- */
function status(t) { $('lijnstatus').hidden = !t; if ($('lijnstatus').textContent !== t) $('lijnstatus').textContent = t; }
// De balk komt pas als het echt even duurt, en blijft dan rustig staan tot de tv er weer is.
function balk() {
  if (!wil || lijn?.open) sinds = Date.now();
  const duur = Date.now() - sinds;
  status(duur > 20000 ? 'Geen verbinding met de tv. Zit je telefoon op dezelfde wifi? Op de tv kun je gewoon doorspelen.' : duur > 3000 ? 'Even geen verbinding met de tv. We zoeken hem weer op…' : '');
}
setInterval(balk, 500);
function plan(ms) { clearTimeout(klokje); klokje = setTimeout(verbind, ms); }
function verbind() {
  const oud = peer; peer = null; lijn = null; gemist = 0; // eerst loslaten, dan pas sluiten: anders start het sluiten zelf weer een nieuwe poging
  try { oud?.destroy(); } catch {}
  const p = peer = new Peer(window.PEER_OPTIES || {});
  plan(10000);
  p.on('open', () => {
    if (p !== peer) return;
    const c = p.connect('loock-luister-' + code, { reliable: true, serialization: 'json' });
    c.on('open', () => { if (p !== peer) return; clearTimeout(klokje); lijn = c; gemist = poging = 0; balk(); c.send(wil ? { t: 'hallo', pid, naam, team } : { t: 'wie' }); });
    c.on('data', d => {
      if (p !== peer) return;
      gemist = 0;
      if (d.t === 'pong' && d.n && d.n === tik?.n) tik = null;
      if (d.t === 'namen') document.querySelectorAll('.keus button').forEach((b, i) => { b.textContent = d.namen[i]; });
      if (d.t !== 'stand') return;
      z = d.z; team = d.team; naam = d.naam; eind = d.over ? Date.now() + d.over : 0; teken();
      if (tik && tik.lijn !== c) { const { a, toen } = tik; tik = null; if (Date.now() - toen < 8000) stuur(a); }
    });
    c.on('close', () => { if (p === peer) kwijt(); });
  });
  p.on('error', e => {
    // De verbindingsdienst is alleen nodig om de tv te vinden. Staat de lijn, dan maakt een storing daar niet uit.
    if (p !== peer || lijn?.open) return;
    if (e.type === 'peer-unavailable' && !z) {
      clearTimeout(klokje); wil = false; peer = null; p.destroy(); balk();
      $('aanmelden').hidden = false; $('spel').hidden = true; $('codeveld').hidden = false;
      $('m-fout').textContent = 'Geen spel gevonden met deze code. Kijk of het spel op de tv openstaat en controleer de code.';
    } else kwijt();
  });
}
function kwijt() { lijn = null; if (wil) plan(Math.min(5000, 700 + 600 * poging++)); else clearTimeout(klokje); }
// Drie keer geen antwoord: dan is de lijn echt weg.
setInterval(() => { if (!lijn?.open) return; if (++gemist > 3) verbind(); else lijn.send({ t: 'ping' }); }, 4000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !wil) return;
  wakker(); if (!lijn?.open) return verbind();
  gemist = 1; const c = lijn; c.send({ t: 'ping' }); // leeft de lijn nog? Dan niets doen.
  setTimeout(() => { if (c === lijn && gemist) verbind(); }, 2500);
});
function wakker() { navigator.wakeLock?.request('screen').catch(() => {}); }
// Een tik die onderweg verloren gaat, sturen we na het herstellen nog een keer.
function stuur(a) {
  const t = tik = { a, n: ++nummer, toen: Date.now(), lijn };
  if (!lijn?.open) return;
  lijn.send({ t: 'actie', a }); lijn.send({ t: 'ping', n: t.n });
  setTimeout(() => { if (tik === t && t.lijn === lijn) verbind(); }, 2500);
}

/* ---------- aanmelden ---------- */
$('f-aan').addEventListener('submit', e => {
  e.preventDefault();
  const oud = code; naam = $('m-naam').value.replace(/\s+/g, ' ').trim(); code = $('m-code').value.toUpperCase().trim();
  if (code.length !== 4) { $('m-fout').textContent = 'Vul de vier letters in die op de tv staan.'; $('m-code').focus(); return; }
  if (!naam) { $('m-fout').textContent = 'Vul eerst je naam in.'; $('m-naam').focus(); return; }
  $('m-fout').textContent = ''; team = +(e.submitter?.value || 0); zet('naam', naam);
  wil = true; sinds = Date.now(); $('aanmelden').hidden = true; $('spel').hidden = false;
  $('spel').innerHTML = '<p class="groot">Even verbinden…</p>'; vorige = '';
  wakker();
  if (lijn?.open && code === oud) lijn.send({ t: 'hallo', pid, naam, team }); else verbind();
});

if (code.length === 4) verbind(); // alvast verbinden, dan staan de echte teamnamen op de knoppen

/* ---------- tekenen ---------- */
const kleur = l => 'k' + (Math.floor(l.jaar / 10) % 5);
const knop = (type, tekst, kl = '') => `<button data-actie="${type}" class="${kl}">${tekst}</button>`;
const sterren = n => `<span class="sterren" aria-label="${n} sterren">${Array.from({ length: 5 }, (_, i) => `<i class="${i < n ? 'aan' : ''}"></i>`).join('')}</span>`;

function plekNaam(k, i) {
  if (!k.length) return 'Hier';
  if (i === 0) return `Voor ${k[0].jaar}`;
  if (i === k.length) return `Na ${k[i - 1].jaar}`;
  return k[i - 1].jaar === k[i].jaar ? `Ook ${k[i].jaar}` : `Tussen ${k[i - 1].jaar} en ${k[i].jaar}`;
}
// De slinger van het team dat aan de beurt is, van boven (oud) naar beneden (nieuw).
function slinger(kies, mijn) {
  const k = z.teams[z.beurt].kaarten; let h = '';
  for (let i = 0; i <= k.length; i++) {
    const hunne = z.plek === i, onze = z.tegen?.plek === i, dicht = mijn === 'tegen' && hunne;
    const wie = hunne ? 't' + z.beurt : onze ? 't' + (1 - z.beurt) : '';
    h += `<li><button data-plek="${i}" class="plek ${wie}" ${kies && !dicht ? '' : 'disabled'} aria-pressed="${hunne || onze}"><i class="lamp ${wie ? 'gekozen' : ''}"></i>${hunne ? esc(z.teams[z.beurt].naam) + ': ' : onze ? esc(z.teams[1 - z.beurt].naam) + ': ' : ''}${plekNaam(k, i)}</button></li>`;
    if (i < k.length) h += `<li class="kaart ${kleur(k[i])}"><b>${esc(k[i].jaar)}</b><span>${esc(k[i].titel)}<small>${esc(k[i].artiest)}</small></span></li>`;
  }
  return `<ol class="ladder">${h}</ol>`;
}

function teken() {
  if (!z || !wil) return;
  const ik = team, aan = z.beurt === ik, A = esc(z.teams[z.beurt].naam), B = esc(z.teams[1 - z.beurt].naam), T = z.teams[ik];
  document.body.dataset.team = ik;
  let h = '', voet = '';
  const kop = `<header class="t${ik}"><b>${esc(T.naam)}</b><span>${T.kaarten.length} van ${z.doel}</span>${sterren(T.sterren)}</header>`;

  if (z.fase === 'lobby') {
    h = `<h1>Hoi ${esc(naam)}!</h1><p class="groot">Je zit bij <b>${esc(T.naam)}</b>. Het spel begint zodra iemand op de tv op Begin drukt.</p>
      <ul class="maten">${T.spelers.map(n => `<li>${esc(n)}</li>`).join('')}</ul>
      <button id="wissel">Toch liever bij ${esc(z.teams[1 - ik].naam)}</button>`;
  } else if (z.fase === 'klaar') {
    if (aan) { h = `<h1>Jullie zijn!</h1><p class="groot">${esc(z.melding) || 'Ogen op de tv.'}</p>${knop('draai', 'Start de clip', 'reus')}${T.sterren >= 3 ? knop('koop', 'Koop een kaart voor 3 sterren') : ''}`; }
    else h = `<h1>${A} zijn aan de beurt</h1><p class="groot">${esc(z.melding) || 'Kijk goed mee. Weten jullie het straks beter, dan pak je hun kaart af.'}</p>`;
  } else if (z.fase === 'raden') {
    h = aan ? `<h1>Waar hoort dit lied?</h1><p>Tik op een lampje. Noem ook hardop titel en artiest, dat is een ster waard.</p>` : `<h1>${A} denken na</h1><p>Zoek vast uit of jullie het beter weten.</p>`;
    h += slinger(aan);
    if (aan) voet = knop('pauze', z.pauze ? 'Verder' : 'Pauze') + (T.sterren ? knop('skip', 'Ander lied<small>kost 1 ster</small>') : '') + `<button data-actie="vast" class="hoofd" ${z.plek === null ? 'disabled' : ''}>Zet vast</button>`;
  } else if (z.fase === 'uitdaging') {
    const klok = '<b class="klok" id="klok"></b>';
    if (aan) h = `<h1>Staat vast</h1><p>${z.tegen ? `${B} denken het beter te weten.` : `Durven ${B} jullie uit te dagen?`} ${klok}</p>` + slinger(false);
    else if (!z.tegen) { h = `<h1>Klopt dit volgens jullie?</h1><p>Weet je het beter, dan pak je de kaart af. ${klok}</p>` + slinger(false); voet = knop('laat', 'Laat maar zien') + knop('tegen', 'Wij weten het beter<small>kost 1 ster</small>', 'hoofd'); }
    else { h = `<h1>Waar hoort het dan?</h1><p>Kies een andere plek. ${klok}</p>` + slinger(true, 'tegen'); voet = knop('laat', 'Toch niet') + `<button data-actie="vast" class="hoofd" ${z.tegen.plek === null ? 'disabled' : ''}>Zet vast</button>`; }
  } else if (z.fase === 'onthulling') {
    const u = z.uitslag, voorOns = u.naar === ik;
    h = `<h1>${voorOns ? 'De kaart is voor jullie!' : u.naar === null ? 'Niemand had het goed' : `De kaart gaat naar ${esc(z.teams[u.naar].naam)}`}</h1>
      <div class="kaart reuze ${kleur(u)}"><b>${esc(u.jaar)}</b><span>${esc(u.titel)}<small>${esc(u.artiest)}</small></span></div>`;
    if (u.ster) h += `<p class="groot">Ster voor ${A}: titel en artiest waren goed.</p>`;
    else if (!aan) h += `<p>Hadden ${A} de titel én de artiest goed?</p>${knop('ster', 'Ja, geef ze een ster')}`;
    else h += `<p>Titel én artiest goed? Dan geven ${B} jullie een ster.</p>`;
    voet = knop('volgende', 'Volgende beurt', 'hoofd');
  } else if (z.fase === 'einde') {
    h = `<h1>${z.winnaar === ik ? 'Gewonnen!' : z.winnaar === -1 ? 'Gelijkspel' : `${esc(z.teams[z.winnaar].naam)} winnen`}</h1><p class="groot">${z.winnaar === ik ? 'Jullie mogen de afwas overslaan.' : 'Revanche? Start op de tv een nieuw spel.'}</p>`;
  }

  const plek = `${z.fase}-${z.ronde}-${!!z.tegen}`;
  const y = plek === vorige ? scrollY : 0;
  $('spel').innerHTML = kop + `<div class="inhoud">${h}</div>` + (voet ? `<footer>${voet}</footer>` : '');
  scrollTo(0, y);
  if (plek !== vorige && ((z.fase === 'klaar' && aan) || (z.fase === 'uitdaging' && !aan))) navigator.vibrate?.(120);
  vorige = plek; tikklok();
}
function tikklok() { const k = $('klok'); if (k) k.textContent = eind ? `Nog ${Math.max(0, Math.ceil((eind - Date.now()) / 1000))} tellen.` : ''; }
setInterval(tikklok, 500);

$('spel').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'wissel') { team = 1 - team; lijn?.open && lijn.send({ t: 'hallo', pid, naam, team }); }
  else if (b.dataset.plek) stuur({ type: 'kies', plek: +b.dataset.plek });
  else if (b.dataset.actie) stuur({ type: b.dataset.actie });
});
}
