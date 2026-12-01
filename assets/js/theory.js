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

/* ---------- Tempo ---------- */
const TEMPO_MIN = 30, TEMPO_MAX = 240;
// Indicaciones de tempo con su rango habitual en BPM (orientativo: varía según época y autor)
const TEMPO_TERMS = [[0, 'Grave'], [40, 'Largo'], [60, 'Larghetto'], [66, 'Adagio'], [76, 'Andante'], [108, 'Moderato'], [120, 'Allegro'], [168, 'Presto'], [200, 'Prestissimo']];
function tempoName(bpm) {
  let name = TEMPO_TERMS[0][1];
  for (const [min, n] of TEMPO_TERMS) if (bpm >= min) name = n;
  return name;
}
const clampTempo = bpm => Math.min(TEMPO_MAX, Math.max(TEMPO_MIN, Math.round(Number(bpm) || 100)));
const beatSeconds = bpm => 60 / clampTempo(bpm);

/* ---------- Instrumentos ---------- */
// Notación compacta para los datos: "Bb3", "F#6", "C4" (índice científico)
function parseNote(s) {
  const m = /^([A-G])(bb|b|##|#)?(-?\d)$/.exec(s);
  if (!m) throw new Error('Nota no válida: ' + s);
  const alt = { bb: -2, b: -1, '#': 1, '##': 2 }[m[2]] || 0;
  return { d: Number(m[3]) * 7 + 'CDEFGAB'.indexOf(m[1]), alt };
}
// steps/semis: cuánto suena respecto de lo escrito (negativo = más grave)
const TRANSPOSITIONS = {
  C:          { steps: 0,   semis: 0,   key: 'Do',  text: 'Suena como está escrito.' },
  Bb:         { steps: -1,  semis: -2,  key: 'Si♭', text: 'Suena una 2ª mayor más grave de lo escrito.' },
  Bb9:        { steps: -8,  semis: -14, key: 'Si♭', text: 'Suena una 9ª mayor más grave de lo escrito (una octava y un tono).' },
  Eb6:        { steps: -5,  semis: -9,  key: 'Mi♭', text: 'Suena una 6ª mayor más grave de lo escrito.' },
  Eb13:       { steps: -12, semis: -21, key: 'Mi♭', text: 'Suena una octava y una 6ª mayor más grave de lo escrito.' },
  F5:         { steps: -4,  semis: -7,  key: 'Fa',  text: 'Suena una 5ª justa más grave de lo escrito.' },
  oct_down:   { steps: -7,  semis: -12, key: 'Do',  text: 'Suena una octava más grave de lo escrito.' },
  oct_up:     { steps: 7,   semis: 12,  key: 'Do',  text: 'Suena una octava más aguda de lo escrito.' },
  two_oct_up: { steps: 14,  semis: 24,  key: 'Do',  text: 'Suena dos octavas más aguda de lo escrito.' },
};
const FAMILIES = ['Viento madera', 'Viento metal', 'Cuerda', 'Percusión', 'Teclado'];
// range: rango real (lo que suena). notations: claves en que se escribe, con su transposición.
const INSTRUMENTS = [
  { id: 'flautin', name: 'Flautín', family: 'Viento madera', timbre: 'flute', range: ['D5', 'C8'], tune: 'A5',
    notations: [{ clef: 'sol2', tr: 'oct_up' }], note: 'Se escribe una octava más grave de lo que suena para no llenar el pentagrama de líneas adicionales.' },
  { id: 'flauta', name: 'Flauta', family: 'Viento madera', timbre: 'flute', range: ['C4', 'C7'], tune: 'A4',
    notations: [{ clef: 'sol2', tr: 'C' }] },
  { id: 'oboe', name: 'Oboe', family: 'Viento madera', timbre: 'oboe', range: ['Bb3', 'A6'], tune: 'A4',
    notations: [{ clef: 'sol2', tr: 'C' }], note: 'En la orquesta da el La4 con el que afinan los demás.' },
  { id: 'clarinete', name: 'Clarinete en Si♭', family: 'Viento madera', timbre: 'clarinet', range: ['D3', 'Bb6'], tune: 'Bb3',
    notations: [{ clef: 'sol2', tr: 'Bb' }] },
  { id: 'sax-alto', name: 'Saxofón alto en Mi♭', family: 'Viento madera', timbre: 'sax', range: ['Db3', 'A5'], tune: 'Bb3',
    notations: [{ clef: 'sol2', tr: 'Eb6' }] },
  { id: 'sax-tenor', name: 'Saxofón tenor en Si♭', family: 'Viento madera', timbre: 'sax', range: ['Ab2', 'E5'], tune: 'Bb2',
    notations: [{ clef: 'sol2', tr: 'Bb9' }] },
  { id: 'sax-baritono', name: 'Saxofón barítono en Mi♭', family: 'Viento madera', timbre: 'sax', range: ['C2', 'A4'], tune: 'Bb2',
    notations: [{ clef: 'sol2', tr: 'Eb13' }] },
  { id: 'trompeta', name: 'Trompeta en Si♭', family: 'Viento metal', timbre: 'trumpet', range: ['E3', 'Bb5'], tune: 'Bb3',
    notations: [{ clef: 'sol2', tr: 'Bb' }] },
  { id: 'corno', name: 'Corno francés en Fa', family: 'Viento metal', timbre: 'horn', range: ['B2', 'F5'], tune: 'Bb3',
    notations: [{ clef: 'sol2', tr: 'F5' }] },
  { id: 'trombon', name: 'Trombón tenor', family: 'Viento metal', timbre: 'trombone', range: ['E2', 'F5'], tune: 'Bb2',
    notations: [{ clef: 'fa4', tr: 'C' }, { clef: 'do4', tr: 'C', label: 'registro agudo' }] },
  { id: 'baritono', name: 'Barítono (bombardino)', family: 'Viento metal', timbre: 'euphonium', range: ['E2', 'Bb4'], tune: 'Bb2',
    notations: [{ clef: 'fa4', tr: 'C', label: 'en Do' }, { clef: 'sol2', tr: 'Bb9', label: 'en Si♭, como en muchas bandas' }] },
  { id: 'tuba', name: 'Tuba', family: 'Viento metal', timbre: 'tuba', range: ['D1', 'F4'], tune: 'Bb1',
    notations: [{ clef: 'fa4', tr: 'C' }], note: 'Aunque el tubo esté en Si♭, Do o Mi♭, en la orquesta y en la mayoría de bandas se escribe en Do.' },
  { id: 'violin', name: 'Violín', family: 'Cuerda', timbre: 'violin', range: ['G3', 'E7'], strings: ['G3', 'D4', 'A4', 'E5'],
    notations: [{ clef: 'sol2', tr: 'C' }] },
  { id: 'viola', name: 'Viola', family: 'Cuerda', timbre: 'viola', range: ['C3', 'E6'], strings: ['C3', 'G3', 'D4', 'A4'],
    notations: [{ clef: 'do3', tr: 'C' }, { clef: 'sol2', tr: 'C', label: 'registro agudo' }] },
  { id: 'violonchelo', name: 'Violonchelo', family: 'Cuerda', timbre: 'cello', range: ['C2', 'A5'], strings: ['C2', 'G2', 'D3', 'A3'],
    notations: [{ clef: 'fa4', tr: 'C' }, { clef: 'do4', tr: 'C', label: 'registro medio' }, { clef: 'sol2', tr: 'C', label: 'registro agudo' }] },
  { id: 'contrabajo', name: 'Contrabajo', family: 'Cuerda', timbre: 'cello', range: ['E1', 'G3'], strings: ['E1', 'A1', 'D2', 'G2'],
    notations: [{ clef: 'fa4', tr: 'oct_down' }] },
  { id: 'guitarra', name: 'Guitarra', family: 'Cuerda', timbre: 'guitar', range: ['E2', 'B5'], strings: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
    notations: [{ clef: 'sol2', tr: 'oct_down' }], note: 'Rango de una guitarra de 19 trastes.' },
  { id: 'bajo', name: 'Bajo eléctrico', family: 'Cuerda', timbre: 'bass', range: ['E1', 'Eb4'], strings: ['E1', 'A1', 'D2', 'G2'],
    notations: [{ clef: 'fa4', tr: 'oct_down' }], note: 'Rango de un bajo de 4 cuerdas y 20 trastes.' },
  { id: 'lira', name: 'Lira', family: 'Percusión', timbre: 'bells', range: ['A5', 'A7'],
    notations: [{ clef: 'sol2', tr: 'two_oct_up' }], note: 'Es un glockenspiel portátil de las bandas de marcha; este rango es el de una lira de 25 láminas.' },
  { id: 'marimba', name: 'Marimba', family: 'Percusión', timbre: 'marimba', range: ['A2', 'C7'],
    notations: [{ clef: 'sol2', tr: 'C' }, { clef: 'fa4', tr: 'C' }], note: 'Rango de una marimba de concierto de 4⅓ octavas. La marimba es símbolo patrio de Guatemala.' },
  { id: 'piano', name: 'Piano', family: 'Teclado', timbre: 'piano', range: ['A0', 'C8'],
    notations: [{ clef: 'sol2', tr: 'C', label: 'mano derecha' }, { clef: 'fa4', tr: 'C', label: 'mano izquierda' }] },
];
const toSounding = (n, tr) => { const d = n.d + tr.steps; return { d, alt: midiOf(n.d, n.alt) + tr.semis - midiOf(d, 0) }; };
const toWritten = (n, tr) => { const d = n.d - tr.steps; return { d, alt: midiOf(n.d, n.alt) - tr.semis - midiOf(d, 0) }; };
// Armadura escrita para una tonalidad de concierto (ej. Si♭ mayor de concierto = Do mayor en trompeta en Si♭)
function writtenFifths(concertFifths, tr) {
  const s = mod(-tr.semis, 12), st = mod(-tr.steps, 7);
  if (!s && !st) return concertFifths;
  let shift = 0;
  for (let f = -6; f <= 6; f++) if (mod(7 * f, 12) === s && mod(4 * f, 7) === st) { shift = f; break; }
  let w = concertFifths + shift;
  if (w > 6) w -= 12;
  if (w < -6) w += 12;
  return w;
}

/* ---------- Afinador ---------- */
// Detección de altura con YIN (de Cheveigné y Kawahara, 2002) e interpolación parabólica.
function detectPitch(buf, sampleRate, { threshold = 0.12, minFreq = 27, maxFreq = 4500, minRms = 0.01 } = {}) {
  const n = buf.length;
  let rms = 0;
  for (let i = 0; i < n; i++) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / n);
  if (rms < minRms) return null;
  const maxTau = Math.min(Math.floor(sampleRate / minFreq), Math.floor(n / 2) - 1);
  const minTau = Math.max(2, Math.floor(sampleRate / maxFreq));
  const W = n - maxTau - 1;
  const cmnd = new Float32Array(maxTau + 2), diff = new Float32Array(maxTau + 2);
  cmnd[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= maxTau + 1; tau++) {
    let s = 0;
    for (let i = 0; i < W; i++) { const x = buf[i] - buf[i + tau]; s += x * x; }
    running += s;
    diff[tau] = s;
    cmnd[tau] = running ? s * tau / running : 1;
  }
  let tau = -1;
  for (let t = minTau; t <= maxTau; t++) {
    if (cmnd[t] < threshold) {
      while (t + 1 <= maxTau && cmnd[t + 1] < cmnd[t]) t++;
      tau = t; break;
    }
  }
  if (tau < 0) return null;
  // La interpolación sobre la diferencia sin normalizar es más precisa en periodos cortos (notas agudas)
  const s0 = diff[tau - 1], s1 = diff[tau], s2 = diff[tau + 1];
  const den = s0 + s2 - 2 * s1;
  let refined = den > 0 ? tau + (s0 - s2) / (2 * den) : tau;
  // En periodos cortos la parábola no basta: se busca el mínimo con la señal interpolada (Catmull-Rom).
  if (tau < 160) refined = refinePeriod(buf, W, Math.max(1, refined - 0.6), refined + 0.6);
  return { freq: sampleRate / refined, clarity: 1 - cmnd[tau], rms };
}
function sampleAt(buf, x) {
  const i = Math.floor(x), t = x - i;
  const p0 = buf[i - 1] ?? buf[i], p1 = buf[i], p2 = buf[i + 1] ?? p1, p3 = buf[i + 2] ?? p2;
  return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
}
function refinePeriod(buf, W, a, b) {
  const d = tau => { let s = 0; for (let i = 1; i < W; i++) { const x = buf[i] - sampleAt(buf, i + tau); s += x * x; } return s; };
  const g = (Math.sqrt(5) - 1) / 2;
  let c = b - g * (b - a), e = a + g * (b - a), fc = d(c), fe = d(e);
  for (let k = 0; k < 24; k++) {
    if (fc < fe) { b = e; e = c; fe = fc; c = b - g * (b - a); fc = d(c); }
    else { a = c; c = e; fc = fe; e = a + g * (b - a); fe = d(e); }
  }
  return (a + b) / 2;
}
// Nota más cercana y desviación en cents (100 cents = un semitono)
function freqToNote(freq, a4 = 440) {
  const exact = 69 + 12 * Math.log2(freq / a4);
  const midi = Math.round(exact);
  return { midi, cents: (exact - midi) * 100 };
}

return { mod, NAMES, STEP, ACC_SYM, ACC_WORD, SHARP_ORDER, FLAT_ORDER, CLEFS, CLEF_ORDER, P_MIN, P_MAX,
  midiOf, freqOf, octOf, sigAlts, sigPositions, keyTonic, posDesc, spell, PAT, buildScale,
  IVS, BASIC, badSpelling, noteName, upperOf,
  TEMPO_MIN, TEMPO_MAX, TEMPO_TERMS, tempoName, clampTempo, beatSeconds,
  parseNote, TRANSPOSITIONS, FAMILIES, INSTRUMENTS, toSounding, toWritten, writtenFifths,
  detectPitch, freqToNote };
});
