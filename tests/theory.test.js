'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../assets/js/theory.js');

const name = (d, alt = 0) => T.noteName(d, alt);
const at = (ck, p) => name(T.CLEFS[ck].bottom + p);
const sig = (ck, f) => T.sigPositions(ck, f).map(s => name(T.CLEFS[ck].bottom + s.p));
const scale = (f, minor, pat, ck = 'sol2') => T.buildScale(ck, f, minor, T.PAT[pat]).map(n => name(n.d, n.alt)).join(' ');
const spelled = (m, f) => { const n = T.spell(m, f); return name(n.d, n.alt); };

test('frecuencias en temperamento igual con La4 = 440 Hz', () => {
  assert.equal(T.midiOf(28, 0), 60);
  assert.equal(T.freqOf(69), 440);
  assert.equal(T.freqOf(60).toFixed(2), '261.63');
  assert.equal(T.freqOf(21).toFixed(2), '27.50');
  assert.equal(T.freqOf(108).toFixed(2), '4186.01');
  assert.equal(T.freqOf(69, 415), 415);
  assert.equal(T.freqOf(81, 442), 884);
});

test('cada clave pone su nota en su línea', () => {
  assert.equal(at('sol2', 2), 'Sol4');
  assert.equal(at('fa4', 6), 'Fa3');
  assert.equal(at('fa3', 4), 'Fa3');
  for (const [ck, p] of [['do1', 0], ['do2', 2], ['do3', 4], ['do4', 6]]) assert.equal(at(ck, p), 'Do4', ck);
  assert.equal(at('sol2', 0), 'Mi4');
  assert.equal(at('fa4', 0), 'Sol2');
  assert.equal(at('do3', 0), 'Fa3');
  assert.equal(at('do4', 0), 'Re3');
});

test('armaduras en las claves de uso común', () => {
  assert.deepEqual(sig('sol2', 7), ['Fa5', 'Do5', 'Sol5', 'Re5', 'La4', 'Mi5', 'Si4']);
  assert.deepEqual(sig('sol2', -7), ['Si4', 'Mi5', 'La4', 'Re5', 'Sol4', 'Do5', 'Fa4']);
  assert.deepEqual(sig('fa4', 7), ['Fa3', 'Do3', 'Sol3', 'Re3', 'La2', 'Mi3', 'Si2']);
  assert.deepEqual(sig('fa4', -7), ['Si2', 'Mi3', 'La2', 'Re3', 'Sol2', 'Do3', 'Fa2']);
  assert.deepEqual(sig('do3', 7), ['Fa4', 'Do4', 'Sol4', 'Re4', 'La3', 'Mi4', 'Si3']);
  assert.deepEqual(sig('do3', -7), ['Si3', 'Mi4', 'La3', 'Re4', 'Sol3', 'Do4', 'Fa3']);
  // la clave de tenor coloca los sostenidos con su propio dibujo
  assert.deepEqual(sig('do4', 7), ['Fa3', 'Do4', 'Sol3', 'Re4', 'La3', 'Mi4', 'Si3']);
  assert.deepEqual(sig('do4', -7), ['Si3', 'Mi4', 'La3', 'Re4', 'Sol3', 'Do4', 'Fa3']);
});

test('las armaduras de todas las claves quedan dentro del pentagrama', () => {
  for (const ck of T.CLEF_ORDER) for (let f = -7; f <= 7; f++)
    for (const s of T.sigPositions(ck, f)) assert.ok(s.p >= -1 && s.p <= 9, `${ck} ${f}: ${s.p}`);
});

test('tónicas de las 15 armaduras', () => {
  const t = (f, minor) => { const k = T.keyTonic(f, minor); return T.NAMES.es[k.L] + (k.alt ? T.ACC_SYM[k.alt] : ''); };
  assert.equal(t(-7, false), 'Do♭'); assert.equal(t(-7, true), 'La♭');
  assert.equal(t(0, false), 'Do'); assert.equal(t(0, true), 'La');
  assert.equal(t(6, false), 'Fa♯'); assert.equal(t(6, true), 'Re♯');
  assert.equal(t(7, false), 'Do♯'); assert.equal(t(7, true), 'La♯');
  assert.equal(t(-3, true), 'Do');
});

test('escalas con ortografía correcta', () => {
  assert.equal(scale(6, false, 'major'), 'Fa♯4 Sol♯4 La♯4 Si4 Do♯5 Re♯5 Mi♯5 Fa♯5');
  assert.equal(scale(-6, false, 'major'), 'Sol♭4 La♭4 Si♭4 Do♭5 Re♭5 Mi♭5 Fa5 Sol♭5');
  assert.equal(scale(7, true, 'harmonic'), 'La♯4 Si♯4 Do♯5 Re♯5 Mi♯5 Fa♯5 Sol𝄪5 La♯5');
  assert.equal(scale(0, true, 'melodic'), 'La4 Si4 Do5 Re5 Mi5 Fa♯5 Sol♯5 La5');
  assert.equal(scale(0, true, 'natural', 'fa4'), 'La2 Si2 Do3 Re3 Mi3 Fa3 Sol3 La3');
});

test('una tecla del piano se nombra según la armadura', () => {
  assert.deepEqual([61, 63, 66, 68, 70].map(m => spelled(m, 0)), ['Do♯4', 'Mi♭4', 'Fa♯4', 'Sol♯4', 'Si♭4']);
  assert.equal(spelled(65, 2), 'Fa4');
  assert.equal(spelled(65, 6), 'Mi♯4');
  assert.equal(spelled(59, -6), 'Do♭4');
  assert.equal(spelled(61, -2), 'Re♭4');
  assert.equal(spelled(71, -2), 'Si4');
  for (let m = 21; m <= 108; m++) for (let f = -7; f <= 7; f++) {
    const n = T.spell(m, f); assert.equal(T.midiOf(n.d, n.alt), m, `${m} en ${f}`);
  }
});

test('posición en el pentagrama', () => {
  assert.equal(T.posDesc(0), '1ª línea');
  assert.equal(T.posDesc(5), '3º espacio');
  assert.equal(T.posDesc(-1), 'espacio bajo la 1ª línea');
  assert.equal(T.posDesc(-2), '1ª línea adicional inferior');
  assert.equal(T.posDesc(13), 'sobre la 2ª línea adicional superior');
});

test('intervalos: número por letras, calidad por semitonos', () => {
  const up = (d, alt, id) => { const v = T.IVS.find(x => x.id === id); const u = T.upperOf(d, alt, v.steps, v.semis); return name(u.d, u.alt); };
  assert.equal(up(28, 0, '3M'), 'Mi4');
  assert.equal(up(28, 0, '3m'), 'Mi♭4');
  assert.equal(up(31, 0, '4A'), 'Si4');
  assert.equal(up(34, 0, '5J'), 'Fa♯5');
  assert.equal(up(30, -1, '6M'), 'Do5');
  for (const v of T.IVS) assert.equal(T.midiOf(T.upperOf(28, 0, v.steps, v.semis).d, T.upperOf(28, 0, v.steps, v.semis).alt) - 60, v.semis);
  assert.ok(T.badSpelling(2, 1) && T.badSpelling(0, -1) && !T.badSpelling(3, 1));
});
