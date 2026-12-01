/* Atril · teoría musical pura (sin DOM). La usan la app y los tests. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AtrilTheory = api;
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';
const mod = (a, n) => ((a % n) + n) % n;

const NAMES = { es: ['Do','Re','Mi','Fa','Sol','La','Si'], en: ['C','D','E','F','G','A','B'] };
const STEP = [0,2,4,5,7,9,11];
const ACC_SYM = { '-2':'\u{1D12B}', '-1':'♭', '0':'♮', '1':'♯', '2':'\u{1D12A}' };
const ACC_WORD = { '-2':'doble bemol', '-1':'bemol', '0':'natural', '1':'sostenido', '2':'doble sostenido' };
const SHARP_ORDER = [3,0,4,1,5,2,6]; // Fa Do Sol Re La Mi Si
const FLAT_ORDER  = [6,2,5,1,4,0,3]; // Si Mi La Re Sol Do Fa

// bottom = paso diatónico de la 1ª línea (octava*7 + letra; Do4 = 28)
// sharpLo / flatLo = primera posición de la ventana de 7 donde se colocan las alteraciones de la armadura
const CLEFS = {
  sol2: { kind:'G', line:2, bottom:30, sharpLo:3, flatLo:1,  short:'Sol', where:'2ª línea', full:'Clave de Sol en 2ª línea',
          uses:'Violín, flauta, oboe, clarinete, trompeta, mano derecha del piano y voces agudas. La guitarra también la usa, aunque suena una octava más grave de lo escrito.' },
  fa4:  { kind:'F', line:6, bottom:18, sharpLo:1, flatLo:-1, short:'Fa', where:'4ª línea', full:'Clave de Fa en 4ª línea',
          uses:'Mano izquierda del piano, violonchelo, fagot, trombón, tuba y voces graves. El contrabajo la usa sonando una octava más grave.' },
  do3:  { kind:'C', line:4, bottom:24, sharpLo:2, flatLo:0,  short:'Do', where:'3ª línea', full:'Clave de Do en 3ª línea',
          uses:'Es la clave propia de la viola. También la usaba la voz de contralto en la música antigua.' },
  do4:  { kind:'C', line:6, bottom:22, sharpLo:2, flatLo:2,  short:'Do', where:'4ª línea', full:'Clave de Do en 4ª línea',
          uses:'Registro agudo del violonchelo, el fagot y el trombón tenor: evita muchas líneas adicionales.' },
  do1:  { kind:'C', line:0, bottom:28, sharpLo:2, flatLo:0,  short:'Do', where:'1ª línea', full:'Clave de Do en 1ª línea',
          uses:'Voz de soprano en partituras antiguas y en ediciones corales históricas.' },
  do2:  { kind:'C', line:2, bottom:26, sharpLo:1, flatLo:2,  short:'Do', where:'2ª línea', full:'Clave de Do en 2ª línea',
          uses:'Voz de mezzosoprano en la música vocal antigua.' },
  fa3:  { kind:'F', line:4, bottom:20, sharpLo:2, flatLo:1,  short:'Fa', where:'3ª línea', full:'Clave de Fa en 3ª línea',
          uses:'Voz de barítono en la música vocal antigua.' },
};
const CLEF_ORDER = ['sol2','fa4','do3','do4','do1','do2','fa3'];
const P_MIN = -6, P_MAX = 14; // hasta tres líneas adicionales

const midiOf = (d, alt) => 12 * (Math.floor(d / 7) + 1) + STEP[mod(d, 7)] + alt;
const freqOf = (m, a4 = 440) => a4 * Math.pow(2, (m - 69) / 12);
const octOf = d => Math.floor(d / 7);

function sigAlts(fifths) {
  const a = [0,0,0,0,0,0,0];
  if (fifths > 0) SHARP_ORDER.slice(0, fifths).forEach(L => a[L] = 1);
  if (fifths < 0) FLAT_ORDER.slice(0, -fifths).forEach(L => a[L] = -1);
  return a;
}
function sigPositions(ck, fifths) {
  const c = CLEFS[ck];
  const letters = fifths > 0 ? SHARP_ORDER.slice(0, fifths) : FLAT_ORDER.slice(0, -fifths);
  const lo = fifths > 0 ? c.sharpLo : c.flatLo;
  return letters.map(L => {
    for (let p = lo; p < lo + 7; p++) if (mod(c.bottom + p, 7) === L) return { p, alt: fifths > 0 ? 1 : -1 };
  });
}
function keyTonic(fifths, minor) {
  const f = minor ? fifths + 3 : fifths;
  const L = mod(f * 4, 7), pc = mod(f * 7, 12);
  let alt = pc - STEP[L]; if (alt > 6) alt -= 12; if (alt < -6) alt += 12;
  return { L, alt };
}

function posDesc(p) {
  if (p >= 0 && p <= 8) return p % 2 === 0 ? `${p/2 + 1}ª línea` : `${(p+1)/2}º espacio`;
  if (p === -1) return 'espacio bajo la 1ª línea';
  if (p === 9) return 'espacio sobre la 5ª línea';
  if (p < 0) return p % 2 === 0 ? `${-p/2}ª línea adicional inferior` : `bajo la ${(-p-1)/2}ª línea adicional inferior`;
  return p % 2 === 0 ? `${(p-8)/2}ª línea adicional superior` : `sobre la ${(p-9)/2}ª línea adicional superior`;
}
// Ortografía de una tecla según la armadura
function spell(midi, fifths) {
  const pc = mod(midi, 12), ka = sigAlts(fifths);
  let best = null, bestScore = Infinity;
  for (let L = 0; L < 7; L++) for (let a = -2; a <= 2; a++) {
    if (mod(STEP[L] + a, 12) !== pc) continue;
    let s;
    if (a === ka[L]) s = 0;
    else {
      const raised = a > ka[L];
      let prefRaise = fifths > 0 ? true : fifths < 0 ? false : [1, 6, 8].includes(pc);
      s = Math.abs(a - ka[L]) * 10 + Math.abs(a) * 6 + (raised !== prefRaise ? 5 : 0);
    }
    if (s < bestScore) { bestScore = s; best = { L, alt: a }; }
  }
  const oct = (midi - STEP[best.L] - best.alt) / 12 - 1;
  return { d: oct * 7 + best.L, alt: best.alt };
}

const PAT = {
  major:    [0,2,4,5,7,9,11,12],
  natural:  [0,2,3,5,7,8,10,12],
  harmonic: [0,2,3,5,7,8,11,12],
  melodic:  [0,2,3,5,7,9,11,12],
};

function buildScale(ck, fifths, minor, pat) {
  const t = keyTonic(fifths, minor), c = CLEFS[ck];
  let p0 = -1; for (let p = -1; p <= 5; p++) if (mod(c.bottom + p, 7) === t.L) { p0 = p; break; }
  const d0 = c.bottom + p0, m0 = midiOf(d0, t.alt);
  return pat.map((s, i) => { const d = d0 + i; return { d, alt: m0 + s - midiOf(d, 0) }; });
}

const IVS = [
  { id:'2m', name:'2ª menor', steps:1, semis:1 }, { id:'2M', name:'2ª mayor', steps:1, semis:2 },
  { id:'3m', name:'3ª menor', steps:2, semis:3 }, { id:'3M', name:'3ª mayor', steps:2, semis:4 },
  { id:'4J', name:'4ª justa', steps:3, semis:5 }, { id:'4A', name:'4ª aumentada', sub:'tritono', steps:3, semis:6 },
  { id:'5J', name:'5ª justa', steps:4, semis:7 }, { id:'6m', name:'6ª menor', steps:5, semis:8 },
  { id:'6M', name:'6ª mayor', steps:5, semis:9 }, { id:'7m', name:'7ª menor', steps:6, semis:10 },
  { id:'7M', name:'7ª mayor', steps:6, semis:11 }, { id:'8J', name:'8ª justa', steps:7, semis:12 },
];
const BASIC = ['2M','3m','3M','4J','5J','8J'];

const badSpelling = (L, a) => (a === 1 && (L === 2 || L === 6)) || (a === -1 && (L === 0 || L === 3)) || Math.abs(a) > 1;

// Nombre con octava en índice científico (Do4 = Do central)
const noteName = (d, alt, naming = 'es') => NAMES[naming][mod(d, 7)] + (alt ? ACC_SYM[alt] : '') + octOf(d);
// Nota superior de un intervalo con la ortografía correcta: letra por pasos, alteración por semitonos
function upperOf(d, alt, steps, semis) {
  const ud = d + steps;
  return { d: ud, alt: midiOf(d, alt) + semis - midiOf(ud, 0) };
}

return { mod, NAMES, STEP, ACC_SYM, ACC_WORD, SHARP_ORDER, FLAT_ORDER, CLEFS, CLEF_ORDER, P_MIN, P_MAX,
  midiOf, freqOf, octOf, sigAlts, sigPositions, keyTonic, posDesc, spell, PAT, buildScale,
  IVS, BASIC, badSpelling, noteName, upperOf };
});
