// De spelregels van Loock & Luister, los van scherm en netwerk.
// De tv houdt de spelstand bij; telefoons sturen alleen acties.
(function (root) {
  const MAX_STERREN = 5, START_STERREN = 2, KOOPPRIJS = 3, GEEN_GOK = 20;

  // Speciale rondes. In de slinger krijgen beide teams ze direct na elkaar, zodat het eerlijk blijft.
  const SPECIAAL = {
    blind: { naam: 'Blinde Loock', uitleg: 'Alleen luisteren. Het gordijn blijft dicht.',
      eerst: ['Je hoort het lied, maar het gordijn blijft dicht.', 'Goed luisteren dus. Kiezen doe je zoals altijd.'] },
    stil: { naam: 'Stille Loock', uitleg: 'Alleen kijken. Het geluid gaat uit.',
      eerst: ['Je ziet de clip, maar je hoort niets.', 'Let op de kleding en de kapsels. Kiezen doe je zoals altijd.'] },
    sloom: { naam: 'Slome Loock', uitleg: 'De clip speelt op halve snelheid.',
      eerst: ['Het lied en de clip gaan op halve snelheid.', 'Herken je het nog? Kiezen doe je zoals altijd.'] },
    lockdown: { naam: 'Loockdown', uitleg: 'Tien tellen om te kiezen. Daarna gaat alles op slot.',
      eerst: ['Zodra de clip begint, heb je tien tellen om te kiezen.', 'Daarna telt wat er staat. Snel zijn dus.'] }
  };
  function specialVan(s) {
    const l = s.specials || []; if (!l.length) return null;
    if (s.soort !== 'slinger') return s.ronde % 3 ? null : l[(s.ronde / 3 - 1) % l.length];
    const paar = Math.floor((s.ronde - 1) / 2);
    return paar % 2 ? l[(paar - 1) / 2 % l.length] : null;
  }

  // Loot een stapel met afwisseling: eerst een decennium (kleine decennia tellen zwaarder mee), dan een jaar, dan een lied.
  function meng(sleutels, liedjes) {
    const vak = {}, uit = []; let vorige = null;
    for (const k of sleutels) (vak[Math.floor(liedjes[k].jaar / 10)] ??= []).push(k);
    while (uit.length < sleutels.length) {
      let d = Object.keys(vak).filter(x => vak[x].length); if (d.length > 1) d = d.filter(x => x !== vorige);
      let r = Math.random() * d.reduce((n, x) => n + Math.sqrt(vak[x].length), 0);
      const kies = d.find(x => (r -= Math.sqrt(vak[x].length)) < 0) ?? d[d.length - 1], v = vak[kies];
      const jaren = [...new Set(v.map(k => liedjes[k].jaar))], jaar = jaren[Math.floor(Math.random() * jaren.length)];
      const zelfde = v.filter(k => liedjes[k].jaar === jaar), lied = zelfde[Math.floor(Math.random() * zelfde.length)];
      v.splice(v.indexOf(lied), 1); uit.push(lied); vorige = kies;
    }
    return uit;
  }

  function nieuw(teamnamen) {
    return {
      soort: 'slinger', specials: [], special: null, log: [], gokkers: [], rondes: 10, winnaars: [],
      fase: 'lobby', ronde: 0, beurt: 0, doel: 10,
      teams: teamnamen.map(naam => ({ naam, kaarten: [], sterren: START_STERREN })),
      stapel: [], gespeeld: [],
      lied: null, plek: null, tegen: null, uitslag: null, melding: '', winnaar: null, pauze: false
    };
  }

  // liedjes: { sleutel: {titel, artiest, jaar} }, stapel: geschudde sleutels
  function start(s, liedjes, stapel, doel, specials = []) {
    s.soort = 'slinger'; s.specials = specials; s.geweest = []; s.log = [];
    s.doel = doel; s.stapel = stapel.slice(); s.gespeeld = [];
    s.beurt = Math.random() < .5 ? 0 : 1; s.ronde = 1; s.winnaar = null; s.melding = '';
    s.teams.forEach(t => { t.sterren = START_STERREN; t.kaarten = [pak(s)]; });
    naarKlaar(s);
  }

  function pak(s) {
    if (!s.stapel.length) return null;
    const k = s.stapel.shift(); s.gespeeld.push(k); return k;
  }
  function naarKlaar(s) {
    s.fase = 'klaar'; s.lied = null; s.plek = null; s.tegen = null; s.uitslag = null; s.pauze = false;
    s.special = specialVan(s);
    // De eerste keer in een spel krijgt een speciale ronde een grote uitleg.
    s.eerste = !!s.special && !(s.geweest || []).includes(s.special);
    if (s.eerste) s.geweest = [...(s.geweest || []), s.special];
  }

  function past(s, liedjes, team, plek, jaar) {
    if (plek === null) return false;
    const k = s.teams[team].kaarten;
    const voor = plek > 0 ? liedjes[k[plek - 1]].jaar : -Infinity;
    const na = plek < k.length ? liedjes[k[plek]].jaar : Infinity;
    return voor <= jaar && jaar <= na;
  }
  function voegToe(s, liedjes, team, sleutel) {
    const k = s.teams[team].kaarten, jaar = liedjes[sleutel].jaar;
    let i = k.findIndex(x => liedjes[x].jaar > jaar); if (i < 0) i = k.length;
    k.splice(i, 0, sleutel); return i;
  }

  /* Beide teams krijgen evenveel beurten. Een ronde is een beurt voor allebei, dus na een oneven beurt
     mag het andere team altijd nog. Daarna wint wie genoeg kaarten heeft, en de meeste. Gelijk? Dan nog een ronde. */
  const vol = s => s.teams.some(t => t.kaarten.length >= s.doel);
  function wieWint(s) {
    const [a, b] = s.teams.map(t => t.kaarten.length);
    return s.ronde % 2 || !vol(s) || a === b ? null : a > b ? 0 : 1;
  }
  const slotbeurt = s => s.soort !== 'slinger' || !['klaar', 'raden', 'uitdaging'].includes(s.fase) || !vol(s) ? null : s.ronde % 2 ? 'Extra beurt' : 'Laatste beurt';
  // Houd altijd een lied over voor het team dat nog moet.
  const over = s => s.stapel.length - s.ronde % 2;

  function onthul(s, liedjes) {
    const jaar = liedjes[s.lied].jaar, a = s.beurt, b = 1 - a;
    const goed = past(s, liedjes, a, s.plek, jaar);
    const tegenGoed = !!s.tegen && s.tegen.plek != null && past(s, liedjes, a, s.tegen.plek, jaar);
    const naar = goed ? a : tegenGoed ? b : null;
    // Voor de hoogtepunten: hoeveel jaar zat een foute gok ernaast?
    const k = s.teams[a].kaarten; let ernaast = 0;
    if (!goed && s.plek !== null) { const v = s.plek ? liedjes[k[s.plek - 1]].jaar : -Infinity, n = s.plek < k.length ? liedjes[k[s.plek]].jaar : Infinity; ernaast = jaar < v ? v - jaar : jaar - n; }
    (s.log ??= []).push({ lied: s.lied, team: a, goed, tegenGoed, ernaast, ster: false });
    s.uitslag = { goed, uitgedaagd: !!s.tegen, tegenGoed, naar, ster: false, index: null };
    // Bij een goed antwoord blijft de kaart hangen op de gekozen plek (telt bij gelijke jaren).
    if (goed) { s.teams[a].kaarten.splice(s.plek, 0, s.lied); s.uitslag.index = s.plek; }
    else if (tegenGoed) s.uitslag.index = voegToe(s, liedjes, b, s.lied);
    s.fase = 'onthulling';
    s.winnaar = wieWint(s);
  }

  function opRaken(s) { // geen liedjes meer: wie de meeste kaarten heeft wint
    const [a, b] = s.teams.map(t => t.kaarten.length * 10 + t.sterren);
    s.winnaar = a === b ? -1 : a > b ? 0 : 1; s.fase = 'einde'; s.melding = 'De liedjes zijn op.';
  }

  /* ---------- Raad het jaar ----------
     Iedereen kiest een jaartal. Elk jaar ernaast is een punt, de laagste score wint.
     Een gokker is een speler (soort 'solo') of een heel team (soort 'team', met id 't0' en 't1'). */
  function startGok(s, soort, gokkers, stapel, rondes, specials = []) {
    s.soort = soort; s.specials = specials; s.geweest = []; s.log = []; s.rondes = rondes; s.winnaars = []; s.winnaar = null;
    s.stapel = stapel.slice(); s.gespeeld = []; s.ronde = 1; s.melding = ''; s.gokkers = [];
    gokkers.forEach(g => bijGokker(s, g.id, g.naam)); naarKlaar(s); schoon(s);
  }
  const schoon = s => s.gokkers.forEach(g => { g.jaar = null; g.vast = false; g.plus = null; });
  // Wie later binnenkomt, begint op het gemiddelde van de rest.
  function bijGokker(s, id, naam) {
    const g = s.gokkers.find(g => g.id === id); if (g) { g.naam = naam; return; }
    const punten = s.log.length && s.gokkers.length ? Math.round(s.gokkers.reduce((n, g) => n + g.punten, 0) / s.gokkers.length) : 0;
    s.gokkers.push({ id, naam, punten, jaar: null, vast: false, plus: null });
  }
  // Niets gekozen kost evenveel als de slechtste gok, en minstens 20. Zo loont niets doen nooit.
  function onthulGok(s, liedjes) {
    const jaar = liedjes[s.lied].jaar, af = g => g.jaar === null ? null : Math.abs(g.jaar - jaar);
    const straf = Math.max(GEEN_GOK, ...s.gokkers.map(g => af(g) ?? 0));
    s.gokkers.forEach(g => { g.plus = af(g) ?? straf; g.punten += g.plus; });
    s.log.push({ lied: s.lied, gokken: s.gokkers.map(g => ({ id: g.id, jaar: g.jaar, plus: g.plus })) });
    s.uitslag = { best: Math.min(...s.gokkers.filter(g => g.jaar !== null).map(g => g.plus)) };
    if (!Number.isFinite(s.uitslag.best)) s.uitslag.best = null;
    s.fase = 'onthulling';
  }
  function eindGok(s) {
    const min = Math.min(...s.gokkers.map(g => g.punten));
    s.winnaars = s.gokkers.filter(g => g.punten === min).map(g => g.id); s.fase = 'einde'; s.lied = null;
  }
  // wie: id van de gokker, of null voor de tv. De tv mag voor een team kiezen (a.wie).
  function gokActie(s, liedjes, a, wie) {
    const tv = wie === null, g = s.gokkers.find(g => g.id === (tv ? a.wie : wie));
    if (!tv && !g) return false;
    switch (a.type) {
      case 'draai':
        if (s.fase !== 'klaar') return false;
        s.lied = pak(s); s.melding = ''; schoon(s);
        if (!s.lied) { s.melding = 'De liedjes zijn op.'; eindGok(s); } else s.fase = 'raden';
        return true;
      case 'kies':
        if (s.fase !== 'raden' || !g || g.vast || !Number.isInteger(a.jaar) || a.jaar < 1800 || a.jaar > 2100) return false;
        g.jaar = a.jaar; return true;
      case 'vast':
        if (s.fase !== 'raden' || !g || g.vast || g.jaar === null) return false;
        g.vast = true; return true;
      case 'los':
        if (s.fase !== 'raden' || !g || !g.vast) return false;
        g.vast = false; return true;
      case 'tijd': // de tijd is om, of iedereen staat vast
        if (s.fase !== 'raden' || !tv) return false;
        onthulGok(s, liedjes); return true;
      case 'skip': case 'defect':
        if (s.fase !== 'raden' || !tv) return false;
        s.lied = pak(s); s.pauze = false; schoon(s);
        if (!s.lied) { s.melding = 'De liedjes zijn op.'; eindGok(s); }
        return true;
      case 'volgende':
        if (s.fase !== 'onthulling') return false;
        if (s.ronde >= s.rondes) { eindGok(s); return true; }
        s.ronde++; naarKlaar(s); schoon(s); return true;
      case 'pauze':
        if (!['raden', 'onthulling'].includes(s.fase)) return false;
        s.pauze = !s.pauze; return true;
    }
    return false;
  }
  const naamVan = (s, id) => s.soort === 'team' ? s.teams[+id[1]].naam : s.gokkers.find(g => g.id === id)?.naam || '';
  // Van weinig naar veel punten, gelijke stand is dezelfde plaats.
  function ranglijst(s) {
    const r = s.gokkers.map(g => ({ ...g, naam: naamVan(s, g.id) })).sort((a, b) => a.punten - b.punten);
    r.forEach(g => { g.plaats = 1 + r.filter(x => x.punten < g.punten).length; }); return r;
  }

  /* ---------- hoogtepunten voor het slotscherm ---------- */
  const en = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' en ' + l[l.length - 1];
  function top(paren) { // [[naam, aantal]] -> de hoogste, met wie dat waren
    const m = Math.max(0, ...paren.map(p => p[1])); return m ? [en(paren.filter(p => p[1] === m).map(p => p[0])), m] : null;
  }
  const keer = n => n === 1 ? '1 keer' : n + ' keer', jaren = n => n + ' jaar';
  function hoogtepunten(s, liedjes) {
    const uit = [], log = s.log || [], lied = k => liedjes[k] ? `${liedjes[k].titel} (${liedjes[k].jaar})` : '';
    if (s.soort === 'slinger') {
      const T = [0, 1], per = f => top(T.map(i => [s.teams[i].naam, f(i)]));
      const reeks = per(i => { let n = 0, m = 0; log.forEach(r => { if (r.team === i) m = Math.max(m, n = r.goed ? n + 1 : 0); }); return m; });
      if (reeks && reeks[1] > 1) uit.push(['Langste reeks', `${reeks[0]}, ${reeks[1]} goed achter elkaar`]);
      const weg = per(i => log.filter(r => r.team !== i && r.tegenGoed && !r.goed).length);
      if (weg) uit.push(['Weggeloockt', `${weg[0]}, ${weg[1] === 1 ? '1 kaart' : weg[1] + ' kaarten'} afgepakt`]);
      const ster = per(i => log.filter(r => r.team === i && r.ster).length);
      if (ster) uit.push(['Titel en artiest goed', `${ster[0]}, ${keer(ster[1])}`]);
      const ver = log.filter(r => r.ernaast > 0).sort((a, b) => b.ernaast - a.ernaast)[0];
      if (ver) uit.push(['Verst ernaast', `${s.teams[ver.team].naam}, ${jaren(ver.ernaast)} bij ${lied(ver.lied)}`]);
    } else {
      const alle = log.flatMap(r => r.gokken.filter(g => g.jaar !== null).map(g => ({ ...g, lied: r.lied })));
      const raak = top(s.gokkers.map(g => [naamVan(s, g.id), alle.filter(x => x.id === g.id && x.plus === 0).length]));
      if (raak) uit.push(['Precies goed', `${raak[0]}, ${keer(raak[1])}`]);
      const ver = alle.slice().sort((a, b) => b.plus - a.plus)[0];
      if (ver && ver.plus > 0) uit.push(['Verst ernaast', `${naamVan(s, ver.id)}, ${jaren(ver.plus)} bij ${lied(ver.lied)}`]);
      const gem = log.filter(r => r.gokken.some(g => g.jaar !== null)).map(r => { const g = r.gokken.filter(g => g.jaar !== null); return [r.lied, g.reduce((n, x) => n + x.plus, 0) / g.length]; }).sort((a, b) => a[1] - b[1]);
      if (gem.length > 1) {
        const m = gem[gem.length - 1], l = gem[0], n = x => x === 1 ? '1 jaar' : `${Math.round(x)} jaar`;
        uit.push(['Moeilijkste lied', `${lied(m[0])}, gemiddeld ${n(m[1])} ernaast`], ['Makkelijkste lied', `${lied(l[0])}, gemiddeld ${n(l[1])} ernaast`]);
      }
    }
    return uit;
  }

  // team: 0 of 1 voor een telefoon, null voor de tv (die mag alles). Geeft true als er iets veranderde.
  function actie(s, liedjes, a, team) {
    const act = s.beurt, ander = 1 - act;
    const magActief = team === null || team === act, magAnder = team === null || team === ander;
    const T = s.teams[act], U = s.teams[ander];
    const geldig = p => Number.isInteger(p) && p >= 0 && p <= T.kaarten.length;

    switch (a.type) {
      case 'draai':
        if (s.fase !== 'klaar' || !magActief) return false;
        s.lied = pak(s); s.melding = '';
        if (!s.lied) { opRaken(s); return true; }
        s.fase = 'raden'; s.plek = null; return true;

      case 'koop':
        if (s.fase !== 'klaar' || !magActief || T.sterren < KOOPPRIJS || over(s) < 2) return false;
        { const k = pak(s);
          T.sterren -= KOOPPRIJS; voegToe(s, liedjes, act, k);
          s.melding = `Gekocht: ${liedjes[k].titel} uit ${liedjes[k].jaar}.`; }
        return true;

      case 'kies':
        if (s.fase === 'raden' && magActief && geldig(a.plek)) { s.plek = a.plek; return true; }
        if (s.fase === 'uitdaging' && s.tegen && magAnder && geldig(a.plek) && a.plek !== s.plek) { s.tegen.plek = a.plek; return true; }
        return false;

      case 'vast':
        if (s.fase === 'raden' && magActief && s.plek !== null) {
          if (U.sterren > 0) { s.fase = 'uitdaging'; s.tegen = null; } else onthul(s, liedjes);
          return true;
        }
        if (s.fase === 'uitdaging' && s.tegen && magAnder && s.tegen.plek !== null) { onthul(s, liedjes); return true; }
        return false;

      case 'tijd': // Loockdown: de tijd is om (alleen de tv)
        if (s.fase !== 'raden' || team !== null || s.special !== 'lockdown') return false;
        if (s.plek !== null) return actie(s, liedjes, { type: 'vast' }, null);
        onthul(s, liedjes); return true;

      case 'skip':
        if (s.fase !== 'raden' || !magActief || T.sterren < 1 || over(s) < 1) return false;
        T.sterren--; s.lied = pak(s); s.plek = null; s.pauze = false;
        if (!s.lied) opRaken(s);
        return true;

      case 'defect': // clip speelt niet af: gratis een ander lied (alleen de tv)
        if (s.fase !== 'raden' || team !== null) return false;
        s.lied = pak(s); s.plek = null; if (!s.lied) opRaken(s);
        return true;

      case 'tegen':
        if (s.fase !== 'uitdaging' || s.tegen || !magAnder || U.sterren < 1) return false;
        U.sterren--; s.tegen = { plek: null }; return true;

      case 'laat':
        if (s.fase !== 'uitdaging' || !magAnder) return false;
        if (s.tegen) { U.sterren++; s.tegen = null; }
        onthul(s, liedjes); return true;

      case 'ster': // de tegenpartij beslist of titel én artiest goed waren
        if (s.fase !== 'onthulling' || s.uitslag.ster || !magAnder) return false;
        s.uitslag.ster = true; if (s.log?.length) s.log[s.log.length - 1].ster = true; T.sterren = Math.min(MAX_STERREN, T.sterren + 1); return true;

      case 'volgende':
        if (s.fase !== 'onthulling') return false;
        if (s.winnaar !== null) { s.fase = 'einde'; return true; }
        s.beurt = ander; s.ronde++; s.melding = ''; naarKlaar(s);
        if (over(s) < 1) opRaken(s);
        else if (vol(s)) s.melding = s.ronde % 2 ? 'Gelijk! Beide teams krijgen nog een beurt.' : 'De laatste beurt. Daarna wint wie de meeste kaarten heeft.';
        return true;

      case 'pauze':
        if (!['raden', 'uitdaging', 'onthulling'].includes(s.fase)) return false;
        s.pauze = !s.pauze; return true;
    }
    return false;
  }

  // De uitleg van een speciale ronde die voor het eerst langskomt, anders null.
  const eersteKeer = s => s.fase === 'klaar' && s.special && s.eerste ? SPECIAAL[s.special].eerst : null;

  // Wat telefoons mogen zien: het lopende lied en de gokken van anderen zitten er pas bij de onthulling in.
  function zicht(s, liedjes, spelers, wie = null) {
    const kaart = k => { const l = liedjes[k]; return { jaar: l.jaar, titel: l.titel, artiest: l.artiest }; };
    return {
      soort: s.soort, special: s.special && ['klaar', 'raden', 'uitdaging'].includes(s.fase) ? { ...SPECIAAL[s.special], eerst: eersteKeer(s) } : null,
      slot: slotbeurt(s), fase: s.fase, beurt: s.beurt, ronde: s.ronde, doel: s.doel, plek: s.plek, tegen: s.tegen, melding: s.melding,
      winnaar: s.fase === 'einde' ? s.winnaar : null, pauze: s.pauze,
      teams: s.teams.map((t, i) => ({
        naam: t.naam, sterren: t.sterren, kaarten: t.kaarten.map(kaart),
        spelers: spelers.filter(p => p.team === i).map(p => p.naam)
      })),
      uitslag: s.fase === 'onthulling' ? { ...s.uitslag, ...kaart(s.lied) } : null,
      hoogtepunten: s.fase === 'einde' ? hoogtepunten(s, liedjes) : null,
      gok: s.soort === 'slinger' || s.fase === 'lobby' ? null : {
        rondes: s.rondes, mijn: s.gokkers.find(g => g.id === wie)?.jaar ?? null,
        stand: ranglijst(s).map(g => ({
          naam: g.naam, punten: g.punten, plaats: g.plaats, vast: g.vast, ik: g.id === wie, wint: s.winnaars.includes(g.id),
          ...(s.fase === 'onthulling' ? { jaar: g.jaar, plus: g.plus } : {})
        }))
      }
    };
  }

  root.Spel = { nieuw, start, actie, zicht, past, meng, startGok, bijGokker, gokActie, ranglijst, hoogtepunten, naamVan, en, eersteKeer, slotbeurt, SPECIAAL, KOOPPRIJS, MAX_STERREN, GEEN_GOK };
})(typeof window === 'undefined' ? module.exports : window);
