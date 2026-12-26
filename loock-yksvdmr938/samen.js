// Gedeeld door de tv en de telefoon: de uitleg van het spel en het bord om een jaar te kiezen.
const Samen = (() => {
  const rij = l => `<ol>${l.map(x => `<li>${x}</li>`).join('')}</ol>`;

  function uitleg(soort) {
    const speciaal = `<h3>Speciale rondes</h3><ul>${Object.values(Spel.SPECIAAL).map(r => `<li><b>${r.naam}.</b> ${r.uitleg}</li>`).join('')}</ul>`;
    if (soort === 'slinger') return `<h2>Zo werkt de slinger</h2>${rij([
      'Elk team begint met één kaart en twee sterren.',
      'Ben je aan de beurt? Start de clip en kies waar het lied hoort: voor, na of tussen de kaarten die er al hangen. Het gaat om het jaar waarin het lied voor het eerst uitkwam.',
      'Druk op <b>Zet vast</b>. Goed? Dan is de kaart voor jullie.',
      'Weet het andere team het beter? Dan kiezen zij voor 1 ster een andere plek. Hebben zij gelijk en jullie niet, dan pakken zij de kaart.',
      'Beide teams krijgen evenveel beurten. Heeft een team genoeg kaarten, dan mag het andere team zo nodig nog één keer. Daarna wint wie de meeste kaarten heeft. Gelijk? Dan krijgen beide teams nog een beurt.'])}
      <p>Bij een gewone ronde blijft het gordijn de eerste 10 tellen dicht. In het begin van een clip staan vaak de titel en het jaar in beeld.</p>
      <h3>Sterren</h3><ul><li><b>Verdienen.</b> Noem hardop de titel én de artiest. Het andere team beslist of het goed was. Je kunt er vijf bewaren.</li>
      <li><b>1 ster.</b> Een ander lied, of het andere team uitdagen.</li><li><b>3 sterren.</b> Koop een kaart. Die hangt meteen goed.</li></ul>${speciaal}
      <p>In een speciale ronde krijgen beide teams na elkaar dezelfde opdracht.</p>`;
    return `<h2>Zo werkt Raad het jaar</h2>${rij([
      soort === 'team' ? 'Beide teams raden bij elk lied mee. Een team kiest samen één jaar. Iedereen in het team kan het op de telefoon aanpassen.' : 'Iedereen raadt bij elk lied mee op de eigen telefoon.',
      'Kies het jaar waarin het lied voor het eerst uitkwam en druk op <b>Zet vast</b>. Je hebt een minuut.',
      'Elk jaar dat je ernaast zit, is een punt. Precies goed is 0 punten.',
      'Wie aan het eind de <b>minste punten</b> heeft, wint.'])}
      <h3>Goed om te weten</h3><ul><li>Niets gekozen? Dat kost 20 punten, of meer als iemand er nog verder naast zat.</li>
      ${soort === 'solo' ? '<li>Kom je later binnen? Dan begin je op het gemiddelde van de rest.</li>' : ''}<li>Gelijk geëindigd? Dan winnen jullie samen.</li><li>Het gordijn blijft de eerste 10 tellen dicht. In het begin van een clip staan vaak de titel en het jaar in beeld.</li></ul>${speciaal}`;
  }

  // Eerst het tijdvak, dan het jaar. Met min en plus schuif je een jaar op.
  function jaarbord(jaar, vak, van, tot) {
    vak ??= jaar === null ? null : Math.floor(jaar / 10) * 10;
    let v = '', j = '';
    for (let d = Math.floor(van / 10) * 10; d <= tot; d += 10) v += `<button type="button" data-vak="${d}" aria-pressed="${d === vak}">${d < 1930 ? d : 'jaren ' + String(d).slice(2)}</button>`;
    for (let i = 0; i < 10; i++) j += vak === null ? '<button type="button" disabled>&nbsp;</button>' : `<button type="button" data-jaar="${vak + i}" aria-pressed="${vak + i === jaar}" ${vak + i > tot ? 'disabled' : ''}>${vak + i}</button>`;
    const stap = (n, t, l) => `<button type="button" data-jaar="${jaar === null ? '' : jaar + n}" aria-label="${l}" ${jaar === null || jaar + n > tot || jaar + n < van ? 'disabled' : ''}>${t}</button>`;
    return `<div class="jaarbord"><div class="keuze">${stap(-1, '−', 'Een jaar eerder')}<output>${jaar ?? '????'}</output>${stap(1, '+', 'Een jaar later')}</div><div class="vakken">${v}</div><div class="jaren">${j}</div></div>`;
  }
  return { uitleg, jaarbord };
})();
