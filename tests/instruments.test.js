'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../assets/js/theory.js');

const nm = n => T.noteName(n.d, n.alt);
const P = T.parseNote;

test('parseNote lee la notación de los datos', () => {
  assert.deepEqual(P('C4'), { d: 28, alt: 0 });
  assert.deepEqual(P('Bb3'), { d: 27, alt: -1 });
  assert.deepEqual(P('F#6'), { d: 45, alt: 1 });
  assert.deepEqual(P('A0'), { d: 5, alt: 0 });
  assert.throws(() => P('H2'));
});

test('cada transposición coincide con su intervalo', () => {
  const tr = T.TRANSPOSITIONS;
  const sound = (id, s = 'C4') => nm(T.toSounding(P(s), tr[id]));
  assert.equal(sound('C'), 'Do4');
  assert.equal(sound('Bb'), 'Si♭3');        // trompeta, clarinete
  assert.equal(sound('Bb9'), 'Si♭2');       // saxofón tenor, barítono en Sol
  assert.equal(sound('Eb6'), 'Mi♭3');       // saxofón alto
  assert.equal(sound('Eb13'), 'Mi♭2');      // saxofón barítono
  assert.equal(sound('F5'), 'Fa3');         // corno
  assert.equal(sound('oct_down'), 'Do3');   // guitarra, contrabajo
  assert.equal(sound('oct_up'), 'Do5');     // flautín
  assert.equal(sound('two_oct_up'), 'Do6'); // lira
  for (const t of Object.values(tr)) {
    const n = P('G4'), back = T.toWritten(T.toSounding(n, t), t);
    assert.deepEqual(back, n);
  }
});

test('armadura escrita a partir de la tonalidad de concierto', () => {
  const tr = T.TRANSPOSITIONS;
  assert.equal(T.writtenFifths(-2, tr.Bb), 0);    // Si♭ mayor de concierto = Do mayor en trompeta
  assert.equal(T.writtenFifths(-3, tr.Eb6), 0);   // Mi♭ mayor = Do mayor en saxofón alto
  assert.equal(T.writtenFifths(0, tr.Bb), 2);     // Do mayor = Re mayor en clarinete
  assert.equal(T.writtenFifths(0, tr.F5), 1);     // Do mayor = Sol mayor en corno
  assert.equal(T.writtenFifths(-2, tr.Bb9), 0);   // saxofón tenor
  assert.equal(T.writtenFifths(4, tr.Eb6), -5);   // Mi mayor = Re♭ mayor (no Do♯) en saxofón alto
  assert.equal(T.writtenFifths(5, tr.oct_down), 5);
});

test('datos de los instrumentos coherentes', () => {
  const ids = new Set();
  for (const inst of T.INSTRUMENTS) {
    assert.ok(!ids.has(inst.id), inst.id); ids.add(inst.id);
    assert.ok(T.FAMILIES.includes(inst.family), inst.id);
    const [lo, hi] = inst.range.map(P);
    assert.ok(T.midiOf(lo.d, lo.alt) < T.midiOf(hi.d, hi.alt), inst.id);
    assert.ok(T.midiOf(lo.d, lo.alt) >= 21 && T.midiOf(hi.d, hi.alt) <= 108, `${inst.id} dentro del piano`);
    for (const n of inst.notations) { assert.ok(T.CLEFS[n.clef], inst.id); assert.ok(T.TRANSPOSITIONS[n.tr], inst.id); }
    for (const s of inst.strings || []) { const m = T.midiOf(P(s).d, P(s).alt); assert.ok(m >= T.midiOf(lo.d, lo.alt), `${inst.id} ${s}`); }
    if (inst.tune) { const t = P(inst.tune), m = T.midiOf(t.d, t.alt); assert.ok(m >= T.midiOf(lo.d, lo.alt) && m <= T.midiOf(hi.d, hi.alt), `${inst.id} nota de afinación`); }
  }
});

test('rangos escritos conocidos', () => {
  const written = (id, i) => { const inst = T.INSTRUMENTS.find(x => x.id === id); return nm(T.toWritten(P(inst.range[i]), T.TRANSPOSITIONS[inst.notations[0].tr])); };
  assert.equal(written('trompeta', 0), 'Fa♯3');
  assert.equal(written('trompeta', 1), 'Do6');
  assert.equal(written('clarinete', 0), 'Mi3');
  assert.equal(written('sax-alto', 0), 'Si♭3');
  assert.equal(written('sax-tenor', 1), 'Fa♯6');
  assert.equal(written('sax-baritono', 0), 'La3');
  assert.equal(written('guitarra', 0), 'Mi3');
  assert.equal(written('lira', 0), 'La3');
  assert.equal(written('flautin', 0), 'Re4');
});

test('tempo: términos y duración del pulso', () => {
  assert.equal(T.tempoName(50), 'Largo');
  assert.equal(T.tempoName(72), 'Adagio');
  assert.equal(T.tempoName(90), 'Andante');
  assert.equal(T.tempoName(112), 'Moderato');
  assert.equal(T.tempoName(132), 'Allegro');
  assert.equal(T.tempoName(180), 'Presto');
  assert.equal(T.beatSeconds(60), 1);
  assert.equal(T.beatSeconds(120), 0.5);
  assert.equal(T.clampTempo(5), T.TEMPO_MIN);
  assert.equal(T.clampTempo(999), T.TEMPO_MAX);
});

// Señales de prueba
const SR = 48000;
function signal(freq, kind = 'saw', n = 4096) {
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    if (kind === 'sine') b[i] = 0.5 * Math.sin(2 * Math.PI * freq * t);
    else { let s = 0; for (let k = 1; k <= 8; k++) if (freq * k < SR / 2) s += Math.sin(2 * Math.PI * freq * k * t) / k; b[i] = 0.3 * s; }
  }
  return b;
}

test('el afinador detecta la altura con error menor a 2 cents', () => {
  for (const [f, kind] of [[440, 'sine'], [440, 'saw'], [2093, 'saw'], [82.41, 'saw'], [41.2, 'saw'], [233.08, 'saw'], [1046.5, 'sine'], [3520, 'sine'], [29.14, 'saw']]) {
    const r = T.detectPitch(signal(f, kind), SR);
    assert.ok(r, `sin detección en ${f}`);
    const cents = 1200 * Math.log2(r.freq / f);
    assert.ok(Math.abs(cents) < 2, `${f} Hz (${kind}): ${cents.toFixed(2)} cents`);
  }
});

test('el afinador ignora el silencio y el ruido', () => {
  assert.equal(T.detectPitch(new Float32Array(4096), SR), null);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
  const noise = Float32Array.from({ length: 4096 }, rnd);
  assert.equal(T.detectPitch(noise, SR), null);
});

test('frecuencia a nota y cents', () => {
  assert.deepEqual(T.freqToNote(440), { midi: 69, cents: 0 });
  const r = T.freqToNote(445);
  assert.equal(r.midi, 69); assert.ok(Math.abs(r.cents - 19.56) < 0.01);
  assert.equal(T.freqToNote(442, 442).cents, 0);
  assert.equal(T.freqToNote(466.16).midi, 70);
});
