(() => {
'use strict';
const T = window.AtrilTheory;
const { mod, NAMES, STEP, ACC_SYM, ACC_WORD, SHARP_ORDER, FLAT_ORDER, CLEFS, CLEF_ORDER, P_MIN, P_MAX,
  midiOf, octOf, sigAlts, sigPositions, keyTonic, posDesc, spell, PAT, buildScale, IVS, BASIC, badSpelling } = T;
const freqOf = m => T.freqOf(m, state.a4);
/* ---------- Teoría ---------- */
const pick = a => a[Math.floor(Math.random() * a.length)];
const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const accStr = alt => alt ? ACC_SYM[alt] : '';
const pcName = (L, alt) => NAMES[state.naming][L] + accStr(alt);
const noteName = (d, alt) => pcName(mod(d, 7), alt) + octOf(d);
const otherName = (d, alt) => NAMES[state.naming === 'es' ? 'en' : 'es'][mod(d, 7)] + accStr(alt) + octOf(d);
const noteHTML = (d, alt) => NAMES[state.naming][mod(d,7)] + (alt ? `<span class="musi">${ACC_SYM[alt]}</span>` : '') + octOf(d);
const pcWords = (L, alt) => NAMES.es[L] + (alt ? ' ' + ACC_WORD[alt] : '');
function keyName(fifths, minor) {
  const t = keyTonic(fifths, minor);
  let n = pcName(t.L, t.alt);
  if (minor && state.naming === 'en') n = n.toLowerCase();
  return n + (minor ? ' menor' : ' mayor');
}
function sigText(f) {
  if (!f) return 'sin alteraciones';
  const n = Math.abs(f);
  return `${n} ${f > 0 ? (n === 1 ? 'sostenido' : 'sostenidos') : (n === 1 ? 'bemol' : 'bemoles')}`;
}
function sigList(f) {
  const letters = f > 0 ? SHARP_ORDER.slice(0, f) : FLAT_ORDER.slice(0, -f);
  return letters.map(L => pcName(L, f > 0 ? 1 : -1)).join(', ');
}
function scalePattern() { return !state.key.minor ? PAT.major : PAT[state.minorType]; }

/* ---------- Estado ---------- */
const store = {
  get(k, def) { try { const v = localStorage.getItem('atril:' + k); return v == null ? def : JSON.parse(v); } catch { return def; } },
  set(k, v) { try { localStorage.setItem('atril:' + k, JSON.stringify(v)); } catch {} },
};
const state = {
  clef: CLEF_ORDER.includes(store.get('clef')) ? store.get('clef') : 'sol2',
  naming: store.get('naming', 'es') === 'en' ? 'en' : 'es',
  a4: [440,442,443,415,432].includes(store.get('a4')) ? store.get('a4') : 440,
  volume: Math.min(1, Math.max(0, Number(store.get('volume', 0.8)) || 0.8)),
  key: { fifths: 0, minor: false },
  minorType: 'harmonic',
  view: 'explorar',
};

/* ---------- Audio ---------- */
let ctx = null, master = null, wave = null;
const voices = new Set();
function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    master = ctx.createGain(); master.gain.value = state.volume;
    master.connect(comp); comp.connect(ctx.destination);
    // Parciales armónicos exactos: el timbre cambia, la altura no.
    const amps = [0, 1, .55, .32, .2, .13, .08, .05, .03];
    wave = ctx.createPeriodicWave(new Float32Array(amps.length), new Float32Array(amps));
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
function playMidi(m, { when = 0, dur = 1.1, vel = .75 } = {}) {
  const c = audio(), t = c.currentTime + .03 + when, fr = freqOf(m);
  const o = c.createOscillator(); o.setPeriodicWave(wave); o.frequency.setValueAtTime(fr, t);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = .4;
  lp.frequency.setValueAtTime(Math.min(fr * 10, 14000), t);
  lp.frequency.exponentialRampToValueAtTime(Math.min(Math.max(fr * 3, 900), 9000), t + .9);
  const g = c.createGain();
  const boost = 1 + Math.max(0, Math.min(.9, (64 - m) / 36));
  const peak = vel * .3 * boost;
  const tau = (.9 + (108 - m) / 88 * 1.6) / 3;
  g.gain.setValueAtTime(.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + .006);
  g.gain.setTargetAtTime(peak * .12, t + .006, tau);
  g.gain.setTargetAtTime(.0001, t + dur, .08);
  o.connect(lp).connect(g).connect(master);
  o.start(t); o.stop(t + dur + .6);
  voices.add(g);
  o.onended = () => { g.disconnect(); voices.delete(g); };
}
let seqTimers = [];
function stopAll() {
  seqTimers.forEach(clearTimeout); seqTimers = [];
  if (ctx) voices.forEach(g => { try { g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setTargetAtTime(.0001, ctx.currentTime, .03); } catch {} });
}
function playSeq(events, onStep, onEnd) {
  stopAll(); audio();
  events.forEach((ev, i) => {
    ev.midis.forEach(m => playMidi(m, { when: ev.at, dur: ev.dur, vel: ev.vel || .75 }));
    if (onStep) seqTimers.push(setTimeout(() => onStep(i), ev.at * 1000 + 30));
  });
  const end = Math.max(...events.map(e => e.at + e.dur));
  seqTimers.push(setTimeout(() => onEnd && onEnd(), end * 1000 + 60));
}

/* ---------- Grabado del pentagrama ---------- */
const S = 10, H = S / 2, PAD = 4, TOP_P = 16, BOT_P = -9;
const yOf = p => PAD + (TOP_P - p) * H;
const GL = { G:'\u{1D11E}', F:'\u{1D122}', C:'\u{1D121}', sharp:'♯', flat:'♭', natural:'♮', dsharp:'\u{1D12A}', dflat:'\u{1D12B}', whole:'\u{1D15D}' };
// Cajas de tinta en espacios (proporciones SMuFL), relativas a la línea o a la nota
const CLEF_BOX = { G:[-4.39, 2.63], F:[-1.02, 2.54], C:[-2.02, 2.02] };
const ACC_BOX = { sharp:[-1.4,1.4], natural:[-1.35,1.35], flat:[-1.76,.7], dsharp:[-.5,.5], dflat:[-1.76,.7] };
const MET = {};
function measureGlyphs() {
  const cv = document.createElement('canvas').getContext('2d');
  cv.font = '100px "Noto Music", "Apple Symbols", "Segoe UI Symbol", serif';
  for (const k in GL) {
    const m = cv.measureText(GL[k]);
    let o = { asc: m.actualBoundingBoxAscent, desc: m.actualBoundingBoxDescent, left: m.actualBoundingBoxLeft, right: m.actualBoundingBoxRight };
    if (!(o.asc + o.desc > 1) || !isFinite(o.left)) o = { asc: 70, desc: 30, left: 0, right: 60 };
    MET[k] = o;
  }
}
const r2 = n => Math.round(n * 100) / 100;
const accKey = a => ({ '-2':'dflat', '-1':'flat', '0':'natural', '1':'sharp', '2':'dsharp' })[a];
function gW(k, top, bot) { const m = MET[k]; return (m.left + m.right) * (bot - top) / (m.asc + m.desc); }
function gT(k, x, top, bot) {
  const m = MET[k], kk = (bot - top) / (m.asc + m.desc);
  return `<text class="mus" x="${r2(x + m.left * kk)}" y="${r2(top + m.asc * kk)}" font-size="${r2(100 * kk)}">${GL[k]}</text>`;
}
const wholeW = () => gW('whole', 0, S);
function accW(alt) { const k = accKey(alt), b = ACC_BOX[k]; return gW(k, b[0] * S, b[1] * S); }

/* o: { clef, fifths, notes:[{d,alt,showAcc,cls,label,label2,x,accRight}], width, fixed, final, slotW, labels, aria, clefOnly } */
function staffSVG(o) {
  const c = CLEFS[o.clef], W = o.width || 600, fifths = o.fifths || 0;
  const parts = [], x0 = 1, x1 = W - 1;
  for (let p = 0; p <= 8; p += 2) parts.push(`<line class="sl" x1="${x0}" x2="${x1}" y1="${yOf(p)}" y2="${yOf(p)}"/>`);
  let x = x0 + .6 * S;
  const cb = CLEF_BOX[c.kind], ly = yOf(c.line);
  parts.push(gT(c.kind, x, ly + cb[0] * S, ly + cb[1] * S));
  x += gW(c.kind, ly + cb[0] * S, ly + cb[1] * S) + .9 * S;
  for (const s of sigPositions(o.clef, fifths)) {
    const k = accKey(s.alt), b = ACC_BOX[k], y = yOf(s.p);
    parts.push(gT(k, x, y + b[0] * S, y + b[1] * S));
    x += gW(k, y + b[0] * S, y + b[1] * S) + .2 * S;
  }
  const noteStart = x + (fifths ? .8 * S : .3 * S);
  if (o.final) parts.push(`<rect class="bar" x="${x1 - 3.4}" y="${yOf(8)}" width="3.4" height="${8 * H}"/><rect class="bar" x="${x1 - 7}" y="${yOf(8)}" width="1.1" height="${8 * H}"/>`);
  const notes = o.notes || [];
  const accRoom = 2.1 * S;
  const slotW = o.slotW || (W - noteStart - accRoom - (o.final ? 3 * S : 1.5 * S)) / Math.max(notes.length, 1);
  const ww = wholeW();
  let pMinN = 0, pMaxN = 8;
  const noteParts = notes.map((n, i) => {
    const nx = n.x != null ? n.x : noteStart + accRoom + i * slotW + Math.max(0, (slotW - ww) / 2 - S);
    const p = n.d - c.bottom, y = yOf(p);
    pMinN = Math.min(pMinN, p); pMaxN = Math.max(pMaxN, p);
    let s = `<g class="note ${n.cls || ''}">`;
    const lx0 = nx - .45 * S, lx1 = nx + ww + .45 * S;
    for (let lp = -2; lp >= p; lp -= 2) s += `<line class="ll" x1="${r2(lx0)}" x2="${r2(lx1)}" y1="${yOf(lp)}" y2="${yOf(lp)}"/>`;
    for (let lp = 10; lp <= p; lp += 2) s += `<line class="ll" x1="${r2(lx0)}" x2="${r2(lx1)}" y1="${yOf(lp)}" y2="${yOf(lp)}"/>`;
    if (n.showAcc) {
      const k = accKey(n.alt), b = ACC_BOX[k], aw = gW(k, y + b[0] * S, y + b[1] * S);
      const right = n.accRight != null ? n.accRight : nx - .28 * S;
      s += gT(k, right - aw, y + b[0] * S, y + b[1] * S);
    }
    s += gT('whole', nx, y - .5 * S, y + .5 * S);
    n._cx = nx + ww / 2;
    return s;
  });
  // recorte vertical
  let pHi = TOP_P, pLo = BOT_P;
  if (!o.fixed) {
    pHi = Math.max(c.kind === 'G' ? c.line + 9.6 : 10.5, pMaxN + 2.4);
    pLo = Math.min(c.kind === 'G' ? c.line - 6 : -2.6, pMinN - 2.4);
  }
  const vTop = yOf(pHi), vBot = yOf(pLo);
  const lblH = o.labels ? 26 : 0;
  const labels = o.labels ? notes.map(n =>
    (n.label ? `<text class="lbl" x="${r2(n._cx)}" y="${r2(vBot + 11)}" text-anchor="middle">${n.label}</text>` : '') +
    (n.label2 ? `<text class="lbl2" x="${r2(n._cx)}" y="${r2(vBot + 22)}" text-anchor="middle">${n.label2}</text>` : '')
  ).join('') : '';
  const closed = noteParts.map(s => s + '</g>').join('');
  const extra = o.extra ? o.extra({ noteStart, accRoom, slotW, ww, c }) : '';
  return {
    svg: `<svg viewBox="0 ${r2(vTop)} ${W} ${r2(vBot - vTop + lblH)}" role="img" aria-label="${o.aria || CLEFS[o.clef].full}">${parts.join('')}${closed}${extra}${labels}</svg>`,
    noteStart, accRoom, slotW, ww, vTop, vH: vBot - vTop + lblH,
  };
}

/* ---------- Piano ---------- */
const BLACK = [1,3,6,8,10];
function createPiano(host, onPress) {
  const el = document.createElement('div'); el.className = 'piano';
  const keys = new Map(); let wi = 0;
  for (let m = 21; m <= 108; m++) {
    const black = BLACK.includes(m % 12);
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'key ' + (black ? 'black' : 'white');
    b.style.setProperty('--x', wi); if (!black) wi++;
    b.dataset.m = m;
    b.addEventListener('pointerdown', e => { if (e.button !== 0) return; e.preventDefault(); onPress(m, b); });
    b.addEventListener('click', e => { if (e.detail === 0) onPress(m, b); });
    el.appendChild(b); keys.set(m, b);
  }
  host.appendChild(el);
  const api = {
    keys,
    relabel() {
      keys.forEach((b, m) => {
        const pc = m % 12, oct = Math.floor(m / 12) - 1;
        const sh = spell(m, 1), fl = spell(m, -1);
        const nm = BLACK.includes(pc) ? `${noteName(sh.d, sh.alt)} o ${noteName(fl.d, fl.alt)}` : noteName(spell(m, 0).d, 0);
        b.setAttribute('aria-label', nm);
        b.textContent = pc === 0 ? NAMES[state.naming][0] + oct : '';
      });
    },
    flash(m, cls = 'on', ms = 320) {
      const b = keys.get(m); if (!b) return;
      b.classList.remove('on', 'good', 'wrong'); void b.offsetWidth; b.classList.add(cls);
      clearTimeout(b._t); b._t = setTimeout(() => b.classList.remove(cls), ms);
    },
    setRange(lo, hi) { keys.forEach((b, m) => b.classList.toggle('inrange', m >= lo && m <= hi)); },
    center(m) {
      const b = keys.get(m); if (!b || !host.clientWidth) return;
      const x = b.offsetLeft + b.offsetWidth / 2;
      if (x < host.scrollLeft + 40 || x > host.scrollLeft + host.clientWidth - 40) host.scrollLeft = x - host.clientWidth / 2;
    },
    centerRange(lo, hi) {
      const a = keys.get(lo), z = keys.get(hi); if (!a || !z || !host.clientWidth) return;
      host.scrollLeft = (a.offsetLeft + z.offsetLeft + z.offsetWidth) / 2 - host.clientWidth / 2;
    },
  };
  api.relabel();
  return api;
}
function clefMidiRange(ck) {
  const c = CLEFS[ck];
  return [midiOf(c.bottom + P_MIN, 0), midiOf(c.bottom + P_MAX, 0)];
}

/* ---------- Iconos ---------- */
const ICON_PLAY = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9.5-5.5z" fill="currentColor"/></svg>';
const ICON_STOP = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="3.5" width="9" height="9" rx="1.5" fill="currentColor"/></svg>';
function setPlayBtn(btn, playing, label) { btn.innerHTML = (playing ? ICON_STOP + 'Detener' : ICON_PLAY + label); btn.dataset.playing = playing ? '1' : ''; }

/* ---------- Controles comunes ---------- */
function segInit(el, value, onChange) {
  const btns = $$('button', el);
  const set = v => btns.forEach(b => b.setAttribute('aria-checked', String(b.dataset.v === String(v))));
  btns.forEach(b => {
    b.addEventListener('click', () => { set(b.dataset.v); onChange(b.dataset.v); });
    b.addEventListener('keydown', e => {
      if (!['ArrowLeft','ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      const i = btns.indexOf(b), j = mod(i + (e.key === 'ArrowRight' ? 1 : -1), btns.length);
      btns[j].focus(); btns[j].click();
    });
  });
  set(value);
  return set;
}
const announce = t => { $('#sr-live').textContent = t; };

/* ---------- Barra de claves ---------- */
function miniClef(ck, width = 70) {
  return staffSVG({ clef: ck, width, notes: [], aria: CLEFS[ck].full }).svg;
}
function renderClefBar() {
  const host = $('#clefs');
  host.innerHTML = CLEF_ORDER.map(ck => {
    const c = CLEFS[ck];
    return `<button type="button" class="clefbtn" role="radio" data-ck="${ck}" aria-checked="${ck === state.clef}" aria-label="${c.full}">${miniClef(ck, 62)}<span><b>${c.short}</b><small>${c.where}</small></span></button>`;
  }).join('');
  $$('.clefbtn', host).forEach(b => b.addEventListener('click', () => setClef(b.dataset.ck)));
}
function setClef(ck) {
  state.clef = ck; store.set('clef', ck);
  $$('.clefbtn').forEach(b => b.setAttribute('aria-checked', String(b.dataset.ck === ck)));
  stopAll();
  renderExplorer(true); renderKey(); renderInterval();
  announce(CLEFS[ck].full);
}

/* ================= EXPLORAR ================= */
const ex = { phrase: [], cursor: null, acc: 'key', sel: null, playing: -1 };
const EX_W = 640, EX_MAX = 8;
let exPiano;
function exAccFor(d) {
  if (ex.acc === 'key') return sigAlts(state.key.fifths)[mod(d, 7)];
  return Number(ex.acc);
}
function renderExplorerStaff() {
  const c = CLEFS[state.clef], ka = sigAlts(state.key.fifths);
  const visible = ex.phrase.map((n, i) => ({ ...n, i })).filter(n => { const p = n.d - c.bottom; return p >= P_MIN && p <= P_MAX; });
  const tmp = staffSVG({ clef: state.clef, fifths: state.key.fifths, width: EX_W, fixed: true, notes: [] });
  const sw = (EX_W - tmp.noteStart - tmp.accRoom - 2 * S) / EX_MAX;
  const notes = visible.map((n, k) => ({
    d: n.d, alt: n.alt, showAcc: n.alt !== ka[mod(n.d, 7)],
    cls: n.i === ex.playing ? 'playing' : (n.i === ex.sel ? 'accent' : ''),
  }));
  if (ex.cursor != null && notes.length < EX_MAX) {
    const d = c.bottom + ex.cursor, alt = exAccFor(d);
    notes.push({ d, alt, showAcc: alt !== ka[mod(d, 7)], cls: 'ghost' });
  }
  const r = staffSVG({ clef: state.clef, fifths: state.key.fifths, width: EX_W, fixed: true, notes, slotW: sw,
    aria: `${c.full}, armadura de ${keyName(state.key.fifths, false)}. Notas: ${visible.map(n => noteName(n.d, n.alt)).join(', ') || 'ninguna'}` });
  $('#ex-staff').innerHTML = r.svg;
  ex._geom = r;
  const hidden = ex.phrase.length - visible.length;
  const out = $('#ex-out');
  out.hidden = !hidden;
  if (hidden) out.textContent = `${hidden === 1 ? 'Una nota queda' : hidden + ' notas quedan'} fuera del rango de esta clave. Siguen en tu frase y vuelven a verse en otra clave.`;
}
function renderCursorHint() {
  const el = $('#ex-cursor'), c = CLEFS[state.clef];
  if (ex.cursor == null) { el.innerHTML = 'Pasa el puntero por el pentagrama para ver el nombre de cada posición.'; return; }
  const d = c.bottom + ex.cursor, alt = exAccFor(d);
  el.innerHTML = `Aquí: <b>${noteHTML(d, alt)}</b> · ${posDesc(ex.cursor)} · <span class="mono">${fmtHz(freqOf(midiOf(d, alt)))}</span>`;
}
const fmtHz = f => f.toLocaleString('es', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' Hz';
function renderInfo() {
  const el = $('#ex-info');
  const n = ex.phrase[ex.sel != null ? ex.sel : ex.phrase.length - 1];
  const c = CLEFS[state.clef];
  if (!n) {
    el.innerHTML = `<p class="eyebrow">Nota</p><p class="big">—</p><p class="sub">Escribe una nota en el pentagrama o toca el piano.</p><div class="uses"><b>${c.full}.</b> ${c.uses}</div>`;
    renderCompare(null); return;
  }
  const m = midiOf(n.d, n.alt), L = mod(n.d, 7), p = n.d - c.bottom;
  const inRange = p >= P_MIN && p <= P_MAX;
  const ka = sigAlts(state.key.fifths);
  const accNote = n.alt === ka[L] ? (n.alt ? 'por la armadura' : '') : (n.alt === 0 ? 'becuadro: anula la armadura' : 'alteración accidental');
  el.innerHTML = `
    <p class="eyebrow">Nota</p>
    <p class="big">${noteHTML(n.d, n.alt)}</p>
    <p class="sub">${pcWords(L, n.alt)} de la octava ${octOf(n.d)}${octOf(n.d) === 4 && L === 0 && n.alt === 0 ? ' · Do central' : ''}</p>
    <dl class="facts">
      <dt>Frecuencia</dt><dd class="mono">${fmtHz(freqOf(m))}</dd>
      <dt>${state.naming === 'es' ? 'En inglés' : 'En solfeo'}</dt><dd>${otherName(n.d, n.alt)}</dd>
      <dt>Posición</dt><dd>${inRange ? posDesc(p) : 'fuera del rango de esta clave'}</dd>
      ${accNote ? `<dt>Alteración</dt><dd>${accNote}</dd>` : ''}
      <dt>Tecla</dt><dd class="mono">MIDI ${m}</dd>
    </dl>
    <div class="btns" style="margin-top:14px"><button type="button" class="btn" id="ex-hear">${ICON_PLAY}Escuchar ${noteName(n.d, n.alt)}</button></div>
    <div class="uses"><b>${c.full}.</b> ${c.uses}</div>`;
  $('#ex-hear').addEventListener('click', () => { playMidi(m); exPiano.flash(m); });
  renderCompare(n);
}
function renderCompare(n) {
  const host = $('#ex-compare');
  host.innerHTML = CLEF_ORDER.map(ck => {
    const c = CLEFS[ck];
    let body;
    if (!n) body = staffSVG({ clef: ck, width: 170, notes: [], fixed: false }).svg;
    else {
      const p = n.d - c.bottom;
      if (p < P_MIN || p > P_MAX) body = `<div class="out">${noteName(n.d, n.alt)} no cabe<br>(más de tres líneas adicionales)</div>`;
      else body = staffSVG({ clef: ck, width: 170, notes: [{ d: n.d, alt: n.alt, showAcc: n.alt !== 0, cls: ck === state.clef ? 'accent' : '', x: 112 }], fixed: false }).svg;
    }
    const pos = n ? (() => { const p = n.d - c.bottom; return p >= P_MIN && p <= P_MAX ? posDesc(p) : ''; })() : c.where;
    return `<button type="button" class="cmp ${ck === state.clef ? 'cur' : ''}" data-ck="${ck}" aria-label="${c.full}${pos ? ': ' + pos : ''}">${body}<b>${c.full.replace('Clave de ', '')}</b><small>${pos}</small></button>`;
  }).join('');
  $$('.cmp', host).forEach(b => b.addEventListener('click', () => setClef(b.dataset.ck)));
}
function renderExplorer(clefChanged) {
  renderExplorerStaff(); renderCursorHint(); renderInfo();
  if (exPiano) {
    const [lo, hi] = clefMidiRange(state.clef); exPiano.setRange(lo, hi);
    if (clefChanged) exPiano.centerRange(lo, hi);
  }
  $('#ex-title').textContent = CLEFS[state.clef].full;
}
function addNote(d, alt, play = true) {
  ex.phrase.push({ d, alt });
  if (ex.phrase.length > EX_MAX) ex.phrase.shift();
  ex.sel = null;
  if (play) { const m = midiOf(d, alt); playMidi(m); exPiano.flash(m); exPiano.center(m); }
  renderExplorerStaff(); renderInfo();
  announce(`${noteName(d, alt)}, ${fmtHz(freqOf(midiOf(d, alt)))}`);
}
function pFromEvent(e) {
  const svg = $('#ex-staff svg'); if (!svg) return null;
  const r = svg.getBoundingClientRect(), g = ex._geom;
  const y = g.vTop + (e.clientY - r.top) * g.vH / r.height;
  const p = Math.round(TOP_P - (y - PAD) / H);
  return Math.max(P_MIN, Math.min(P_MAX, p));
}
function initExplorer() {
  const accSeg = $('#ex-acc');
  accSeg.innerHTML = [['key', 'Armadura'], ['-1', ACC_SYM[-1]], ['0', ACC_SYM[0]], ['1', ACC_SYM[1]], ['-2', ACC_SYM[-2]], ['2', ACC_SYM[2]]]
    .map(([v, t]) => `<button type="button" role="radio" data-v="${v}" ${v !== 'key' ? `aria-label="${ACC_WORD[v]}"` : ''}>${v === 'key' ? t : `<span class="musi">${t}</span>`}</button>`).join('');
  segInit(accSeg, ex.acc, v => { ex.acc = v; renderExplorerStaff(); renderCursorHint(); });

  const sel = $('#ex-key');
  const fillKeySelect = () => {
    sel.innerHTML = '';
    for (let f = -7; f <= 7; f++) sel.add(new Option(`${keyName(f, false)} / ${keyName(f, true)} · ${sigText(f)}`, f));
    sel.value = state.key.fifths;
  };
  fillKeySelect(); initExplorer.fillKeySelect = fillKeySelect;
  sel.addEventListener('change', () => { state.key.fifths = Number(sel.value); renderAllKeyDeps(); });

  const st = $('#ex-staff');
  st.addEventListener('pointermove', e => {
    const p = pFromEvent(e); if (p !== ex.cursor) { ex.cursor = p; renderExplorerStaff(); renderCursorHint(); }
  });
  st.addEventListener('pointerleave', () => { if (document.activeElement !== st) { ex.cursor = null; renderExplorerStaff(); renderCursorHint(); } });
  st.addEventListener('click', e => {
    const p = pFromEvent(e); if (p == null) return;
    ex.cursor = p; const d = CLEFS[state.clef].bottom + p; addNote(d, exAccFor(d)); renderCursorHint();
  });
  st.addEventListener('focus', () => { if (ex.cursor == null) { ex.cursor = 4; renderExplorerStaff(); renderCursorHint(); } });
  st.addEventListener('blur', () => { ex.cursor = null; renderExplorerStaff(); renderCursorHint(); });
  st.addEventListener('keydown', e => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      ex.cursor = Math.max(P_MIN, Math.min(P_MAX, (ex.cursor ?? 4) + (e.key === 'ArrowUp' ? 1 : -1)));
      renderExplorerStaff(); renderCursorHint();
      const d = CLEFS[state.clef].bottom + ex.cursor; announce(`${noteName(d, exAccFor(d))}, ${posDesc(ex.cursor)}`);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault(); const d = CLEFS[state.clef].bottom + (ex.cursor ?? 4); addNote(d, exAccFor(d));
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault(); ex.phrase.pop(); ex.sel = null; renderExplorerStaff(); renderInfo();
    }
  });

  const playBtn = $('#ex-play');
  setPlayBtn(playBtn, false, 'Escuchar la frase');
  playBtn.addEventListener('click', () => {
    if (playBtn.dataset.playing) { stopAll(); ex.playing = -1; setPlayBtn(playBtn, false, 'Escuchar la frase'); renderExplorerStaff(); return; }
    if (!ex.phrase.length) return;
    setPlayBtn(playBtn, true);
    playSeq(ex.phrase.map((n, i) => ({ midis: [midiOf(n.d, n.alt)], at: i * .55, dur: .6 })),
      i => { ex.playing = i; exPiano.flash(midiOf(ex.phrase[i].d, ex.phrase[i].alt)); renderExplorerStaff(); },
      () => { ex.playing = -1; setPlayBtn(playBtn, false, 'Escuchar la frase'); renderExplorerStaff(); });
  });
  $('#ex-c4').addEventListener('click', () => addNote(28, 0));
  $('#ex-undo').addEventListener('click', () => { ex.phrase.pop(); ex.sel = null; renderExplorerStaff(); renderInfo(); });
  $('#ex-clear').addEventListener('click', () => { ex.phrase = []; ex.sel = null; renderExplorerStaff(); renderInfo(); });

  exPiano = createPiano($('#ex-piano'), m => {
    const n = spell(m, state.key.fifths);
    exPiano.flash(m); playMidi(m);
    ex.phrase.push(n); if (ex.phrase.length > EX_MAX) ex.phrase.shift(); ex.sel = null;
    renderExplorerStaff(); renderInfo();
    announce(`${noteName(n.d, n.alt)}, ${fmtHz(freqOf(m))}`);
  });
  // Frase de ejemplo: arpegio de Do mayor
  ex.phrase = [{ d: 28, alt: 0 }, { d: 30, alt: 0 }, { d: 32, alt: 0 }, { d: 35, alt: 0 }];
}

/* ================= TONALIDADES ================= */
const CIRCLE = [
  { maj: 0 }, { maj: 1 }, { maj: 2 }, { maj: 3 }, { maj: 4 }, { maj: 5, alt: -7 },
  { maj: 6, alt: -6 }, { maj: -5, alt: 7 }, { maj: -4 }, { maj: -3 }, { maj: -2 }, { maj: -1 },
];
let kPlayingIdx = -1;
function ann(cx, cy, r0, r1, a0, a1) {
  const pt = (r, a) => [r2(cx + r * Math.cos(a)), r2(cy + r * Math.sin(a))];
  const [x0, y0] = pt(r1, a0), [x1, y1] = pt(r1, a1), [x2, y2] = pt(r0, a1), [x3, y3] = pt(r0, a0);
  return `M${x0} ${y0}A${r1} ${r1} 0 0 1 ${x1} ${y1}L${x2} ${y2}A${r0} ${r0} 0 0 0 ${x3} ${y3}Z`;
}
function shortKey(f, minor) {
  const t = keyTonic(f, minor); const n = pcName(t.L, t.alt);
  return minor ? n.charAt(0).toLowerCase() + n.slice(1) : n;
}
function renderCircle() {
  const cx = 170, cy = 170, R1 = 164, R2 = 112, R3 = 70;
  let s = `<svg viewBox="0 0 340 340" class="circle" role="group" aria-label="Círculo de quintas">`;
  CIRCLE.forEach((sec, i) => {
    const a0 = (i * 30 - 105) * Math.PI / 180, a1 = (i * 30 - 75) * Math.PI / 180, am = (i * 30 - 90) * Math.PI / 180;
    const has = f => state.key.fifths === f;
    const selMaj = !state.key.minor && (has(sec.maj) || has(sec.alt));
    const selMin = state.key.minor && (has(sec.maj) || has(sec.alt));
    const rm = (R1 + R2) / 2, ri = (R2 + R3) / 2;
    const tx = (r) => r2(cx + r * Math.cos(am)), ty = (r) => r2(cy + r * Math.sin(am));
    const majLbl = sec.alt != null
      ? `<text x="${tx(rm)}" y="${ty(rm) - 3}" text-anchor="middle" font-size="15">${shortKey(sec.maj, false)}</text><text x="${tx(rm)}" y="${ty(rm) + 13}" text-anchor="middle" font-size="11.5" opacity=".8">${shortKey(sec.alt, false)}</text>`
      : `<text x="${tx(rm)}" y="${ty(rm) + 6}" text-anchor="middle" font-size="17">${shortKey(sec.maj, false)}</text>`;
    const minLbl = sec.alt != null
      ? `<text x="${tx(ri)}" y="${ty(ri) - 2}" text-anchor="middle" font-size="11">${shortKey(sec.maj, true)}</text><text x="${tx(ri)}" y="${ty(ri) + 10}" text-anchor="middle" font-size="9.5" opacity=".8">${shortKey(sec.alt, true)}</text>`
      : `<text x="${tx(ri)}" y="${ty(ri) + 4}" text-anchor="middle" font-size="12">${shortKey(sec.maj, true)}</text>`;
    const lab = (minor) => keyName(sec.maj, minor) + (sec.alt != null ? ' o ' + keyName(sec.alt, minor) : '');
    s += `<g class="sector maj ${selMaj ? 'sel' : ''}" data-i="${i}" data-minor="0" tabindex="0" role="button" aria-pressed="${selMaj}" aria-label="${lab(false)}"><path d="${ann(cx, cy, R2, R1, a0, a1)}"/>${majLbl}</g>`;
    s += `<g class="sector min ${selMin ? 'sel' : ''}" data-i="${i}" data-minor="1" tabindex="0" role="button" aria-pressed="${selMin}" aria-label="${lab(true)}"><path d="${ann(cx, cy, R3, R2, a0, a1)}"/>${minLbl}</g>`;
  });
  const f = state.key.fifths;
  s += `<circle class="ctr" cx="${cx}" cy="${cy}" r="${R3 - 2}"/>`;
  s += `<text class="ctr-t" x="${cx}" y="${cy + 2}" text-anchor="middle" font-size="26">${f ? Math.abs(f) : '0'}<tspan class="musi" font-size="22" dx="2">${f > 0 ? ACC_SYM[1] : f < 0 ? ACC_SYM[-1] : ''}</tspan></text>`;
  s += `<text class="ctr-s" x="${cx}" y="${cy + 20}" text-anchor="middle">${f ? 'en la armadura' : 'sin alteraciones'}</text></svg>`;
  const host = $('#circle'); host.innerHTML = s;
  $$('.sector', host).forEach(g => {
    const act = () => {
      const sec = CIRCLE[+g.dataset.i], minor = g.dataset.minor === '1';
      const cur = state.key.minor === minor ? state.key.fifths : null;
      let f = sec.maj;
      if (sec.alt != null && cur === sec.maj) f = sec.alt;
      state.key = { fifths: f, minor };
      renderAllKeyDeps();
      $(`.sector[data-i="${g.dataset.i}"][data-minor="${g.dataset.minor}"]`).focus();
      const t = keyTonic(f, minor);
      const tm = 60 + mod(STEP[t.L] + t.alt, 12) - (mod(STEP[t.L] + t.alt, 12) > 7 ? 12 : 0);
      const third = minor ? 3 : 4;
      playSeq([{ midis: [tm, tm + third, tm + 7], at: 0, dur: 1.1, vel: .55 }]);
    };
    g.addEventListener('click', act);
    g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } });
  });
}
const DEG_ROMAN = ['I','II','III','IV','V','VI','VII','VIII'];
function degreeName(i, semisToTonic) {
  return ['Tónica','Supertónica','Mediante','Subdominante','Dominante','Superdominante', semisToTonic === 1 ? 'Sensible' : 'Subtónica', 'Tónica'][i];
}
function stepLabel(s) { return s === 1 ? ['semitono', 's'] : s === 2 ? ['tono', ''] : s === 3 ? ['tono y medio', 'a'] : [s + ' st', '']; }
function renderKey() {
  const { fifths, minor } = state.key;
  const pat = scalePattern();
  const notes = buildScale(state.clef, fifths, minor, pat);
  const ka = sigAlts(fifths);
  $('#k-eyebrow').textContent = sigText(fifths);
  $('#k-title').textContent = keyName(fifths, minor);
  $('#k-sig').innerHTML = fifths ? `Armadura: ${sigList(fifths).replace(/([♯♭])/g, '<span class="musi">$1</span>')}` : 'Armadura vacía: ninguna alteración fija.';
  $('#k-rel').textContent = `Relativa ${minor ? 'mayor' : 'menor'}: ${keyName(fifths, !minor)}. ${minor ? '' : ''}`;
  $('#k-mtype-wrap').hidden = !minor;
  const staffNotes = notes.map((n, i) => ({
    d: n.d, alt: n.alt, showAcc: n.alt !== ka[mod(n.d, 7)],
    cls: i === kPlayingIdx ? 'playing' : (i === 0 || i === 7 ? 'accent' : ''),
    label: DEG_ROMAN[i], label2: pcName(mod(n.d, 7), n.alt),
  }));
  const r = staffSVG({ clef: state.clef, fifths, width: 640, notes: staffNotes, labels: true, final: true,
    aria: `Escala de ${keyName(fifths, minor)} en ${CLEFS[state.clef].full}: ${notes.map(n => noteName(n.d, n.alt)).join(', ')}` });
  $('#k-staff').innerHTML = r.svg;
  const typeNote = !minor ? '' : state.minorType === 'harmonic' ? 'La armónica sube el VII grado medio tono: aparece la sensible y un salto de tono y medio entre VI y VII.'
    : state.minorType === 'melodic' ? 'Melódica: al subir se alteran VI y VII; al bajar se toca la menor natural (así suena al reproducirla).'
    : 'La menor natural usa exactamente las notas de su relativa mayor.';
  $('#k-note').textContent = typeNote;
  // Tabla de grados
  const tm = midiOf(notes[0].d, notes[0].alt);
  const rows = notes.map((n, i) => {
    const m = midiOf(n.d, n.alt);
    const next = notes[i + 1];
    const st = next ? midiOf(next.d, next.alt) - m : null;
    const [lab, cls] = st ? stepLabel(st) : ['', ''];
    const toT = i === 6 ? (tm + 12 - m) : null;
    return `<tr><td>${DEG_ROMAN[i]}</td><td>${noteHTML(n.d, n.alt)}</td><td>${degreeName(i, toT)}</td><td class="mono">${fmtHz(freqOf(m))}</td><td>${st ? `<span class="step ${cls}">${lab}</span>` : ''}</td></tr>`;
  }).join('');
  $('#k-deg').innerHTML = `<thead><tr><th>Grado</th><th>Nota</th><th>Función</th><th>Frecuencia</th><th>Hasta la siguiente</th></tr></thead><tbody>${rows}</tbody>`;
}
function renderAllKeyDeps() {
  $('#ex-key').value = state.key.fifths;
  kModeSet(state.key.minor ? 'minor' : 'major');
  renderCircle(); renderKey(); renderExplorerStaff(); renderCursorHint(); renderInfo();
}
let kModeSet = () => {};
function cadenceMidis() {
  const { fifths, minor } = state.key;
  const t = keyTonic(fifths, minor);
  let tm = 60 + mod(STEP[t.L] + t.alt, 12); if (tm > 66) tm -= 12;
  const pat = (minor ? PAT.harmonic : PAT.major).slice(0, 7);
  const deg = i => tm + pat[mod(i, 7)] + 12 * Math.floor(i / 7);
  return [[deg(-7), deg(0), deg(2), deg(4)], [deg(-4), deg(0), deg(3), deg(5)], [deg(-3), deg(-1), deg(1), deg(3)], [deg(-7), deg(0), deg(2), deg(4)]];
}
function initKeys() {
  kModeSet = segInit($('#k-mode'), 'major', v => { state.key.minor = v === 'minor'; renderAllKeyDeps(); });
  segInit($('#k-mtype'), state.minorType, v => { state.minorType = v; renderKey(); });
  const playBtn = $('#k-play');
  setPlayBtn(playBtn, false, 'Escuchar la escala');
  playBtn.addEventListener('click', () => {
    if (playBtn.dataset.playing) { stopAll(); kPlayingIdx = -1; setPlayBtn(playBtn, false, 'Escuchar la escala'); renderKey(); return; }
    const { fifths, minor } = state.key;
    const up = buildScale(state.clef, fifths, minor, scalePattern());
    const downPat = minor && state.minorType === 'melodic' ? PAT.natural : scalePattern();
    const down = buildScale(state.clef, fifths, minor, downPat).slice(0, 7).reverse();
    const seq = [...up.map((n, i) => ({ n, idx: i })), ...down.map((n, k) => ({ n, idx: 6 - k }))];
    setPlayBtn(playBtn, true);
    playSeq(seq.map((s, i) => ({ midis: [midiOf(s.n.d, s.n.alt)], at: i * .42, dur: i === seq.length - 1 ? 1.2 : .5 })),
      i => { kPlayingIdx = seq[i].idx; renderKey(); },
      () => { kPlayingIdx = -1; setPlayBtn(playBtn, false, 'Escuchar la escala'); renderKey(); });
  });
  $('#k-cad').addEventListener('click', () => {
    const ch = cadenceMidis();
    playSeq(ch.map((c, i) => ({ midis: c, at: i * .95, dur: i === 3 ? 1.8 : .9, vel: .5 })));
  });
  $('#k-tonic').addEventListener('click', () => { playSeq([{ midis: cadenceMidis()[0], at: 0, dur: 1.6, vel: .5 }]); });
}
function renderOrders() {
  $('#ord-sharps').innerHTML = SHARP_ORDER.map(L => `<span>${pcName(L, 1).replace('♯', '<span class="musi">♯</span>')}</span>`).join('');
  $('#ord-flats').innerHTML = FLAT_ORDER.map(L => `<span>${pcName(L, -1).replace('♭', '<span class="musi">♭</span>')}</span>`).join('');
}

/* ================= LECTURA ================= */
const quiz = {
  clefs: (store.get('qclefs', ['sol2', 'fa4']) || []).filter(k => CLEFS[k]),
  range: store.get('qrange', 'staff') === 'ledger' ? 'ledger' : 'staff',
  acc: !!store.get('qacc', false),
  sound: store.get('qsound', true) !== false,
  q: null, locked: false, alt: 0,
  ok: 0, total: 0, streak: 0, best: Number(store.get('best', 0)) || 0, recent: [],
};
if (!quiz.clefs.length) quiz.clefs = ['sol2'];
let qPiano, qAltSet = () => {}, qTimer = null;
function newQuestion() {
  clearTimeout(qTimer);
  const ck = pick(quiz.clefs), c = CLEFS[ck];
  const [lo, hi] = quiz.range === 'staff' ? [-1, 9] : [P_MIN, P_MAX];
  let p, tries = 0;
  do { p = randInt(lo, hi); } while (quiz.q && quiz.q.ck === ck && Math.abs(quiz.q.p - p) < 1 && tries++ < 12);
  const d = c.bottom + p, L = mod(d, 7);
  let alt = 0;
  if (quiz.acc) {
    const r = Math.random(); alt = r < .3 ? 1 : r < .6 ? -1 : 0;
    if (alt === 1 && (L === 2 || L === 6)) alt = 0;
    if (alt === -1 && (L === 0 || L === 3)) alt = 0;
  }
  quiz.q = { ck, p, d, alt, L, midi: midiOf(d, alt) };
  quiz.locked = false; quiz.alt = 0; qAltSet('0');
  $('#q-feedback').textContent = ''; $('#q-feedback').className = 'feedback';
  $$('#q-answers .ans').forEach(b => b.classList.remove('good', 'wrong'));
  renderQuizStaff('');
}
function renderQuizStaff(cls) {
  const q = quiz.q;
  const r = staffSVG({ clef: q.ck, width: 300, notes: [{ d: q.d, alt: q.alt, showAcc: q.alt !== 0, cls, x: 186 }],
    aria: `${CLEFS[q.ck].full} con una nota${cls ? ': ' + noteName(q.d, q.alt) : ''}` });
  $('#q-staff').innerHTML = r.svg;
  $('#q-clefname').textContent = CLEFS[q.ck].full;
}
function renderQuizStats() {
  $('#s-ok').textContent = quiz.ok;
  $('#s-pct').textContent = quiz.total ? Math.round(quiz.ok / quiz.total * 100) + ' %' : '–';
  $('#s-streak').textContent = quiz.streak;
  $('#s-best').textContent = quiz.best;
  $('#q-streak').textContent = `Racha: ${quiz.streak}`;
  $('#s-dots').innerHTML = quiz.recent.map(ok => `<i class="${ok ? '' : 'x'}" title="${ok ? 'Acierto' : 'Fallo'}"></i>`).join('');
}
function finishQuestion(correct, msgExtra = '') {
  const q = quiz.q; quiz.locked = true;
  quiz.total++; if (correct) { quiz.ok++; quiz.streak++; } else quiz.streak = 0;
  if (quiz.streak > quiz.best) { quiz.best = quiz.streak; store.set('best', quiz.best); }
  quiz.recent.push(correct); if (quiz.recent.length > 20) quiz.recent.shift();
  renderQuizStats();
  const fb = $('#q-feedback');
  const name = noteHTML(q.d, q.alt);
  if (correct) { fb.className = 'feedback ok'; fb.innerHTML = `Correcto: ${name} · ${posDesc(q.p)}${msgExtra}`; }
  else { fb.className = 'feedback bad'; fb.innerHTML = `Era ${name} · ${posDesc(q.p)}.`; }
  $$('#q-answers .ans').forEach(b => { if (+b.dataset.l === q.L) b.classList.add('good'); });
  renderQuizStaff(correct ? 'ok' : 'bad');
  if (quiz.sound || !correct) { playMidi(q.midi); qPiano.flash(q.midi, 'good', 700); }
  qTimer = setTimeout(newQuestion, correct ? 1100 : 2400);
}
function answerLetter(L, btn) {
  if (quiz.locked) return;
  const q = quiz.q, alt = quiz.acc ? quiz.alt : 0;
  const correct = L === q.L && alt === q.alt;
  if (!correct && btn) btn.classList.add('wrong');
  finishQuestion(correct);
}
function answerPiano(m) {
  if (quiz.locked) { playMidi(m); qPiano.flash(m); return; }
  const q = quiz.q, correct = mod(m, 12) === mod(q.midi, 12);
  if (!correct) { qPiano.flash(m, 'wrong', 700); playMidi(m, { dur: .4 }); }
  finishQuestion(correct, correct && m === q.midi ? ' · ¡y en la octava exacta!' : correct ? ` · la octava escrita es ${octOf(q.d)}` : '');
}
function initQuiz() {
  $('#q-answers').innerHTML = [0,1,2,3,4,5,6].map(L => `<button type="button" class="ans" data-l="${L}"><span class="nm">${NAMES[state.naming][L]}</span><small>${L + 1}</small></button>`).join('');
  $$('#q-answers .ans').forEach(b => b.addEventListener('click', () => answerLetter(+b.dataset.l, b)));
  const altSeg = $('#q-alt');
  altSeg.innerHTML = ['-1', '0', '1'].map(v => `<button type="button" role="radio" data-v="${v}" aria-label="${ACC_WORD[v]}"><span class="musi">${ACC_SYM[v]}</span></button>`).join('');
  qAltSet = segInit(altSeg, '0', v => { quiz.alt = Number(v); });
  $('#q-altrow').hidden = !quiz.acc;

  $('#q-clefs').innerHTML = CLEF_ORDER.map(ck => `<label class="chip"><input type="checkbox" value="${ck}" ${quiz.clefs.includes(ck) ? 'checked' : ''}> ${CLEFS[ck].short} ${CLEFS[ck].where}</label>`).join('');
  $$('#q-clefs input').forEach(i => i.addEventListener('change', () => {
    const sel = $$('#q-clefs input').filter(x => x.checked).map(x => x.value);
    if (!sel.length) { i.checked = true; return; }
    quiz.clefs = sel; store.set('qclefs', sel); newQuestion();
  }));
  segInit($('#q-range'), quiz.range, v => { quiz.range = v; store.set('qrange', v); newQuestion(); });
  const acc = $('#q-acc'); acc.checked = quiz.acc;
  acc.addEventListener('change', () => { quiz.acc = acc.checked; store.set('qacc', quiz.acc); $('#q-altrow').hidden = !quiz.acc; newQuestion(); });
  const snd = $('#q-sound'); snd.checked = quiz.sound;
  snd.addEventListener('change', () => { quiz.sound = snd.checked; store.set('qsound', quiz.sound); });
  $('#q-listen').addEventListener('click', () => { playMidi(quiz.q.midi); });
  $('#q-next').addEventListener('click', newQuestion);
  $('#s-reset').addEventListener('click', () => { quiz.ok = quiz.total = quiz.streak = 0; quiz.recent = []; renderQuizStats(); });
  qPiano = createPiano($('#q-piano'), m => answerPiano(m));
  document.addEventListener('keydown', e => {
    if (state.view !== 'lectura' || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest('input,select,textarea')) return;
    if (/^[1-7]$/.test(e.key)) { e.preventDefault(); const L = +e.key - 1; answerLetter(L, $(`#q-answers .ans[data-l="${L}"]`)); }
    else if (quiz.acc && (e.key === '-' || e.key === '=' || e.key === '0')) {
      const v = e.key === '-' ? '-1' : e.key === '=' ? '1' : '0'; quiz.alt = +v; qAltSet(v);
    }
  });
  newQuestion(); renderQuizStats();
}

/* ================= INTERVALOS ================= */
const iv = { mode: 'melodic', level: 'basic', ear: false, cur: null, locked: false, ok: 0, total: 0, streak: 0 };
let ivTimer = null;
function newInterval() {
  clearTimeout(ivTimer);
  const pool = IVS.filter(v => iv.level === 'all' || BASIC.includes(v.id));
  const c = CLEFS[state.clef];
  for (let t = 0; t < 80; t++) {
    const v = pick(pool), p = randInt(-2, 10 - v.steps), d = c.bottom + p;
    let la = iv.level === 'all' && Math.random() < .3 ? pick([-1, 1]) : 0;
    if (badSpelling(mod(d, 7), la)) la = 0;
    const lm = midiOf(d, la), ud = d + v.steps, um = lm + v.semis, ua = um - midiOf(ud, 0);
    if (badSpelling(mod(ud, 7), ua)) continue;
    if (iv.cur && iv.cur.id === v.id && iv.cur.d === d && t < 60) continue;
    iv.cur = { ...v, d, la, lm, ud, ua, um }; break;
  }
  iv.locked = false;
  $('#i-feedback').textContent = ''; $('#i-feedback').className = 'feedback';
  $$('#i-answers .ans').forEach(b => b.classList.remove('good', 'wrong'));
  renderInterval(false);
  playInterval();
}
function renderInterval(reveal = iv.locked) {
  if (!iv.cur) return;
  const v = iv.cur, c = CLEFS[state.clef];
  // Si cambió la clave y la nota inferior queda fuera, generar otra
  const pl = v.d - c.bottom, pu = v.ud - c.bottom;
  if (pl < -2 || pu > 10) { newIntervalCore(); return; }
  const show = !iv.ear || reveal;
  const cls = reveal ? (iv.lastOk ? 'ok' : 'bad') : '';
  let notes = [];
  if (show) {
    const lo = { d: v.d, alt: v.la, showAcc: v.la !== 0, cls }, hi = { d: v.ud, alt: v.ua, showAcc: v.ua !== 0, cls };
    if (iv.mode === 'melodic') { lo.x = 150; hi.x = 222; }
    else {
      const bx = 186, ww = wholeW();
      lo.x = bx; hi.x = v.steps === 1 ? bx + ww - .5 : bx;
      hi.accRight = bx - .28 * S;
      if (hi.showAcc && lo.showAcc && v.steps <= 5) lo.accRight = bx - .28 * S - accW(v.ua) - .25 * S;
      else lo.accRight = bx - .28 * S;
    }
    notes = [lo, hi];
  }
  const r = staffSVG({ clef: state.clef, width: 300, notes,
    aria: show ? `Intervalo entre ${noteName(v.d, v.la)} y ${noteName(v.ud, v.ua)}` : 'Intervalo oculto: escúchalo' });
  $('#i-staff').innerHTML = r.svg;
  $('#i-score').textContent = `${iv.ok} / ${iv.total}`;
  $('#i-streak').textContent = `Racha: ${iv.streak}`;
}
function newIntervalCore() {
  const pool = IVS.filter(v => iv.level === 'all' || BASIC.includes(v.id));
  const c = CLEFS[state.clef];
  for (let t = 0; t < 80; t++) {
    const v = pick(pool), p = randInt(-2, 10 - v.steps), d = c.bottom + p;
    const lm = midiOf(d, 0), ud = d + v.steps, um = lm + v.semis, ua = um - midiOf(ud, 0);
    if (badSpelling(mod(ud, 7), ua)) continue;
    iv.cur = { ...v, d, la: 0, lm, ud, ua, um }; break;
  }
  iv.locked = false; renderInterval(false);
}
function playInterval() {
  const v = iv.cur; if (!v) return;
  if (iv.mode === 'melodic') playSeq([{ midis: [v.lm], at: 0, dur: .8 }, { midis: [v.um], at: .8, dur: 1.1 }]);
  else playSeq([{ midis: [v.lm, v.um], at: 0, dur: 1.6, vel: .6 }]);
}
function answerInterval(id, btn) {
  if (iv.locked) return;
  const v = iv.cur, ok = id === v.id;
  iv.locked = true; iv.lastOk = ok; iv.total++;
  if (ok) { iv.ok++; iv.streak++; } else { iv.streak = 0; btn.classList.add('wrong'); }
  $$('#i-answers .ans').forEach(b => { if (b.dataset.id === v.id) b.classList.add('good'); });
  const fb = $('#i-feedback');
  fb.className = 'feedback ' + (ok ? 'ok' : 'bad');
  fb.innerHTML = `${ok ? 'Correcto' : 'Era'}: ${noteHTML(v.d, v.la)} → ${noteHTML(v.ud, v.ua)} · ${v.name}${v.sub ? ' (' + v.sub + ')' : ''} · ${v.semis} ${v.semis === 1 ? 'semitono' : 'semitonos'}`;
  renderInterval(true);
  ivTimer = setTimeout(newInterval, ok ? 1900 : 3200);
}
function initIntervals() {
  $('#i-answers').innerHTML = IVS.map(v => `<button type="button" class="ans" data-id="${v.id}">${v.name}${v.sub ? `<small>${v.sub}</small>` : ''}</button>`).join('');
  const refresh = () => $$('#i-answers .ans').forEach(b => b.hidden = iv.level === 'basic' && !BASIC.includes(b.dataset.id));
  $$('#i-answers .ans').forEach(b => b.addEventListener('click', () => answerInterval(b.dataset.id, b)));
  refresh();
  segInit($('#i-mode'), iv.mode, v => { iv.mode = v; renderInterval(); playInterval(); });
  segInit($('#i-level'), iv.level, v => { iv.level = v; refresh(); newInterval(); });
  const ear = $('#i-ear'); ear.addEventListener('change', () => { iv.ear = ear.checked; renderInterval(); });
  const lb = $('#i-listen'); lb.innerHTML = ICON_PLAY + 'Escuchar otra vez';
  lb.addEventListener('click', playInterval);
  $('#i-next').addEventListener('click', newInterval);
  $('#i-help').innerHTML = '<b>Cómo contar.</b> El número sale de contar las notas por nombre, incluidas las dos (Do–Mi: Do, Re, Mi = 3ª). La calidad (mayor, menor, justa, aumentada) depende de los semitonos.';
  newIntervalCore();
}

/* ================= Navegación y preferencias ================= */
const VIEWS = ['explorar', 'tonalidades', 'lectura', 'intervalos'];
function route() {
  const h = location.hash.slice(1);
  const v = VIEWS.includes(h) ? h : 'explorar';
  state.view = v; stopAll();
  $$('.panel').forEach(p => p.hidden = p.dataset.view !== v);
  $$('.tab').forEach(a => { if (a.getAttribute('href') === '#' + v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  $('#clefbar').hidden = v === 'lectura';
  if (v === 'explorar') { const [lo, hi] = clefMidiRange(state.clef); requestAnimationFrame(() => exPiano.centerRange(lo, hi)); }
  if (v === 'lectura') requestAnimationFrame(() => qPiano.centerRange(48, 84));
}
function rerenderNames() {
  initExplorer.fillKeySelect();
  exPiano.relabel(); qPiano.relabel();
  $$('#q-answers .ans .nm').forEach((s, L) => s.textContent = NAMES[state.naming][L]);
  renderOrders(); renderCircle(); renderKey(); renderExplorer(false); renderInterval();
  if (quiz.locked) { /* mantiene feedback */ }
}
function initPrefs() {
  segInit($('#naming'), state.naming, v => { state.naming = v; store.set('naming', v); rerenderNames(); });
  const t = $('#tuning'); t.value = String(state.a4);
  t.addEventListener('change', () => { state.a4 = Number(t.value); store.set('a4', state.a4); renderExplorer(false); renderKey(); playMidi(69, { dur: 1.4 }); announce(`La4 = ${state.a4} Hz`); });
  const v = $('#volume'); v.value = state.volume;
  v.addEventListener('input', () => { state.volume = Number(v.value); store.set('volume', state.volume); if (master) master.gain.setTargetAtTime(state.volume, ctx.currentTime, .02); });
}
function brandMark() {
  // Clave de Sol sobre cinco líneas, ajustada con la misma métrica del pentagrama
  const svg = $('#brand-mark');
  const m = MET.G, top = 2, bot = 36, k = (bot - top) / (m.asc + m.desc);
  svg.innerHTML = `<text class="mus" x="${r2(15 - (m.left + m.right) * k / 2 + m.left * k)}" y="${r2(top + m.asc * k)}" font-size="${r2(100 * k)}" fill="currentColor">${GL.G}</text>`;
}

async function boot() {
  try {
    await Promise.race([
      document.fonts.load('100px "Noto Music"', Object.values(GL).join('')),
      new Promise(r => setTimeout(r, 2500)),
    ]);
  } catch {}
  measureGlyphs();
  brandMark();
  initPrefs();
  renderClefBar();
  initExplorer(); initKeys(); initQuiz(); initIntervals();
  renderOrders(); renderCircle(); renderKey(); renderExplorer(true);
  window.addEventListener('hashchange', route);
  route();
}
boot();
})();
