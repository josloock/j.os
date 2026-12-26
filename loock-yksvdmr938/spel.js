// De spelregels van Loock & Luister, los van scherm en netwerk.
// De tv houdt de spelstand bij; telefoons sturen alleen acties.
(function (root) {
  const MAX_STERREN = 5, START_STERREN = 2, KOOPPRIJS = 3;

  function nieuw(teamnamen) {
    return {
      fase: 'lobby', ronde: 0, beurt: 0, doel: 10,
      teams: teamnamen.map(naam => ({ naam, kaarten: [], sterren: START_STERREN })),
      stapel: [], gespeeld: [],
      lied: null, plek: null, tegen: null, uitslag: null, melding: '', winnaar: null, pauze: false
    };
  }

  // liedjes: { sleutel: {titel, artiest, jaar} }, stapel: geschudde sleutels
  function start(s, liedjes, stapel, doel) {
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
  }

  function past(s, liedjes, team, plek, jaar) {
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

  function onthul(s, liedjes) {
    const jaar = liedjes[s.lied].jaar, a = s.beurt, b = 1 - a;
    const goed = past(s, liedjes, a, s.plek, jaar);
    const tegenGoed = !!s.tegen && s.tegen.plek != null && past(s, liedjes, a, s.tegen.plek, jaar);
    const naar = goed ? a : tegenGoed ? b : null;
    s.uitslag = { goed, uitgedaagd: !!s.tegen, tegenGoed, naar, ster: false, index: null };
    // Bij een goed antwoord blijft de kaart hangen op de gekozen plek (telt bij gelijke jaren).
    if (goed) { s.teams[a].kaarten.splice(s.plek, 0, s.lied); s.uitslag.index = s.plek; }
    else if (tegenGoed) s.uitslag.index = voegToe(s, liedjes, b, s.lied);
    s.fase = 'onthulling';
    s.winnaar = s.teams.findIndex(t => t.kaarten.length >= s.doel);
    if (s.winnaar < 0) s.winnaar = null;
  }

  function opRaken(s) { // geen liedjes meer: wie de meeste kaarten heeft wint
    const [a, b] = s.teams.map(t => t.kaarten.length * 10 + t.sterren);
    s.winnaar = a === b ? -1 : a > b ? 0 : 1; s.fase = 'einde'; s.melding = 'De liedjes zijn op.';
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
        if (s.fase !== 'klaar' || !magActief || T.sterren < KOOPPRIJS) return false;
        { const k = pak(s); if (!k) { opRaken(s); return true; }
          T.sterren -= KOOPPRIJS; voegToe(s, liedjes, act, k);
          s.melding = `Gekocht: ${liedjes[k].titel} uit ${liedjes[k].jaar}.`;
          if (T.kaarten.length >= s.doel) { s.winnaar = act; s.fase = 'einde'; } }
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

      case 'skip':
        if (s.fase !== 'raden' || !magActief || T.sterren < 1) return false;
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
        s.uitslag.ster = true; T.sterren = Math.min(MAX_STERREN, T.sterren + 1); return true;

      case 'volgende':
        if (s.fase !== 'onthulling') return false;
        if (s.winnaar !== null) { s.fase = 'einde'; return true; }
        s.beurt = ander; s.ronde++; s.melding = ''; naarKlaar(s); return true;

      case 'pauze':
        if (!['raden', 'uitdaging', 'onthulling'].includes(s.fase)) return false;
        s.pauze = !s.pauze; return true;
    }
    return false;
  }

  // Wat telefoons mogen zien: het lopende lied zit er pas bij de onthulling in.
  function zicht(s, liedjes, spelers) {
    const kaart = k => { const l = liedjes[k]; return { jaar: l.jaar, titel: l.titel, artiest: l.artiest }; };
    return {
      fase: s.fase, beurt: s.beurt, ronde: s.ronde, doel: s.doel, plek: s.plek, tegen: s.tegen, melding: s.melding,
      winnaar: s.fase === 'einde' ? s.winnaar : null, pauze: s.pauze,
      teams: s.teams.map((t, i) => ({
        naam: t.naam, sterren: t.sterren, kaarten: t.kaarten.map(kaart),
        spelers: spelers.filter(p => p.team === i).map(p => p.naam)
      })),
      uitslag: s.fase === 'onthulling' ? { ...s.uitslag, ...kaart(s.lied) } : null
    };
  }

  root.Spel = { nieuw, start, actie, zicht, past, KOOPPRIJS, MAX_STERREN };
})(typeof window === 'undefined' ? module.exports : window);
