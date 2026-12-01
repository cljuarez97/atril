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
  a4: (v => Number.isInteger(v) && v >= 415 && v <= 466 ? v : 440)(store.get('a4')),
  volume: Math.min(1, Math.max(0, Number(store.get('volume', 0.8)) || 0.8)),
  key: { fifths: 0, minor: false },
  minorType: 'harmonic',
  view: 'explorar',
  tempo: T.clampTempo(store.get('tempo', 96)),
  meter: [2, 3, 4, 6].includes(store.get('meter')) ? store.get('meter') : 4,
};

/* ---------- Audio ---------- */
let ctx = null, master = null, noiseBuf = null;
const voices = new Set();
const waves = {};
const SAW = Array.from({ length: 16 }, (_, i) => 1 / (i + 1));
// h: amplitudes de los armónicos 1..n, todos múltiplos exactos de la fundamental: el timbre cambia, la altura no.
// env 'perc': ataque y caída libre; 'sus': ataque y sostenido hasta soltar. f0→f1: brillo del filtro (× frecuencia) en fT segundos.
// partials: [razón, amplitud, caída] para láminas (lira, marimba); la fundamental sigue siendo la nota exacta.
const TIMBRES = {
  piano:     { h: [1, .55, .32, .2, .13, .08, .05, .03], env: 'perc', att: .006, f0: 10, f1: 3, fT: .9 },
  guitar:    { h: [1, .75, .55, .42, .3, .22, .15, .1, .07, .05], env: 'perc', att: .004, tau: .55, f0: 14, f1: 2, fT: .5, gain: .9 },
  bass:      { h: [1, .6, .32, .16, .08, .04], env: 'perc', att: .006, tau: .8, f0: 8, f1: 2.5, fT: .6, gain: 1.1 },
  bells:     { h: [1], env: 'perc', att: .002, tau: 1.6, f0: 20, f1: 20, fT: 1, gain: .6, partials: [[2.76, .4, .35], [5.4, .25, .18], [8.93, .12, .09]] },
  marimba:   { h: [1, .04], env: 'perc', att: .003, tau: .4, f0: 20, f1: 20, fT: 1, gain: 1, partials: [[4, .3, .08], [10, .06, .03]] },
  flute:     { h: [1, .32, .1, .04, .02], env: 'sus', att: .06, sus: .85, f0: 6, f1: 6, fT: .1, noise: .05, gain: .9 },
  oboe:      { h: [.55, 1, .85, .6, .45, .32, .22, .15, .1, .07], env: 'sus', att: .035, sus: .8, f0: 8, f1: 8, fT: .1, gain: .7 },
  clarinet:  { h: [1, .02, .5, .02, .3, .02, .18, .02, .1, .02, .06], env: 'sus', att: .04, sus: .85, f0: 9, f1: 9, fT: .1, gain: .8 },
  sax:       { h: [1, .85, .7, .55, .42, .32, .24, .18, .13, .09, .06], env: 'sus', att: .035, sus: .8, f0: 3, f1: 9, fT: .07, gain: .65 },
  trumpet:   { h: [1, .9, .8, .7, .6, .5, .42, .34, .27, .21, .16, .12], env: 'sus', att: .03, sus: .8, f0: 2, f1: 10, fT: .06, gain: .55 },
  horn:      { h: [1, .6, .36, .2, .11, .06, .03], env: 'sus', att: .06, sus: .85, f0: 1.5, f1: 4.5, fT: .1, gain: .9 },
  trombone:  { h: [1, .85, .7, .55, .42, .32, .24, .17, .12, .08], env: 'sus', att: .045, sus: .8, f0: 1.5, f1: 7, fT: .08, gain: .65 },
  euphonium: { h: [1, .62, .36, .2, .1, .05, .03], env: 'sus', att: .05, sus: .85, f0: 1.5, f1: 4.5, fT: .1, gain: .9 },
  tuba:      { h: [1, .7, .45, .26, .13, .07, .04], env: 'sus', att: .06, sus: .85, f0: 1.5, f1: 4, fT: .12, gain: 1.1 },
  violin:    { h: SAW, env: 'sus', att: .08, sus: .85, f0: 7, f1: 7, fT: .1, gain: .55 },
  viola:     { h: SAW, env: 'sus', att: .09, sus: .85, f0: 5, f1: 5, fT: .1, gain: .6 },
  cello:     { h: SAW, env: 'sus', att: .1, sus: .85, f0: 5, f1: 5, fT: .1, gain: .7 },
  pure:      { h: [1, .15, .05], env: 'sus', att: .05, sus: .9, f0: 8, f1: 8, fT: .1, gain: .8 },
};
function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    master = ctx.createGain(); master.gain.value = state.volume;
    master.connect(comp); comp.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
function waveFor(name) {
  if (!waves[name]) {
    const amps = [0, ...TIMBRES[name].h];
    waves[name] = ctx.createPeriodicWave(new Float32Array(amps.length), new Float32Array(amps));
  }
  return waves[name];
}
function track(node, until) {
  voices.add(node);
  setTimeout(() => { try { node.disconnect(); } catch {} voices.delete(node); }, (until - ctx.currentTime) * 1000 + 300);
}
function playMidi(m, { when = 0, dur = 1.1, vel = .75, timbre = 'piano' } = {}) {
  const name = TIMBRES[timbre] ? timbre : 'piano';
  const c = audio(), tb = TIMBRES[name], t = c.currentTime + .03 + when, fr = freqOf(m);
  const cap = f => Math.min(Math.max(f, 200), 16000);
  const o = c.createOscillator(); o.setPeriodicWave(waveFor(name)); o.frequency.setValueAtTime(fr, t);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = .5;
  lp.frequency.setValueAtTime(cap(fr * tb.f0), t);
  lp.frequency.exponentialRampToValueAtTime(cap(fr * tb.f1), t + tb.fT);
  const env = c.createGain();
  const boost = 1 + Math.max(0, Math.min(.9, (64 - m) / 36));
  const peak = vel * .3 * boost * (tb.gain || 1);
  const g = env.gain;
  g.setValueAtTime(.0001, t);
  g.exponentialRampToValueAtTime(peak, t + tb.att);
  let end;
  if (tb.env === 'perc') {
    const tau = tb.tau ? Math.max(.08, tb.tau * (1 + (72 - m) / 60)) : (.9 + (108 - m) / 88 * 1.6) / 3; // los graves duran más
    g.setTargetAtTime(name === 'piano' ? peak * .12 : .0001, t + tb.att, tau);
    g.setTargetAtTime(.0001, t + dur, .08);
    end = t + dur + .6;
  } else {
    g.setTargetAtTime(peak * tb.sus, t + tb.att, .08);
    g.setTargetAtTime(.0001, t + dur, .06);
    end = t + dur + .5;
  }
  o.connect(lp).connect(env).connect(master);
  o.start(t); o.stop(end); track(env, end);
  for (const [r, a, tau] of tb.partials || []) {
    if (fr * r > 16000) continue;
    const po = c.createOscillator(), pg = c.createGain();
    po.frequency.setValueAtTime(fr * r, t);
    pg.gain.setValueAtTime(.0001, t);
    pg.gain.exponentialRampToValueAtTime(peak * a, t + .002);
    pg.gain.setTargetAtTime(.0001, t + .002, tau);
    po.connect(pg).connect(master); po.start(t); po.stop(end); track(pg, end);
  }
  if (tb.noise) { // soplo de la flauta
    const ns = c.createBufferSource(), bp = c.createBiquadFilter(), ng = c.createGain();
    ns.buffer = noiseBuf; ns.loop = true;
    bp.type = 'bandpass'; bp.frequency.value = cap(fr * 2); bp.Q.value = 1.2;
    ng.gain.setValueAtTime(.0001, t);
    ng.gain.exponentialRampToValueAtTime(peak * tb.noise * 4, t + .03);
    ng.gain.setTargetAtTime(peak * tb.noise, t + .05, .1);
    ng.gain.setTargetAtTime(.0001, t + dur, .05);
    ns.connect(bp).connect(ng).connect(master); ns.start(t); ns.stop(end); track(ng, end);
  }
}
let seqTimers = [];
function stopAll() {
  seqTimers.forEach(clearTimeout); seqTimers = [];
  if (ctx) voices.forEach(g => { try { g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setTargetAtTime(.0001, ctx.currentTime, .03); } catch {} });
}
function playSeq(events, onStep, onEnd) {
  stopAll(); audio();
  events.forEach((ev, i) => {
    ev.midis.forEach(m => playMidi(m, { when: ev.at, dur: ev.dur, vel: ev.vel || .75, timbre: ev.timbre }));
    if (onStep) seqTimers.push(setTimeout(() => onStep(i), ev.at * 1000 + 30));
  });
  const end = Math.max(...events.map(e => e.at + e.dur));
  seqTimers.push(setTimeout(() => onEnd && onEnd(), end * 1000 + 60));
}
// Duración de un pulso con el tempo elegido
const beat = () => T.beatSeconds(state.tempo);

/* ---------- Metrónomo ---------- */
const metro = { on: false, count: 0, next: 0, timer: null };
function metroClick(time, accent) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.value = accent ? 1760 : 1320;
  g.gain.setValueAtTime(.0001, time);
  g.gain.exponentialRampToValueAtTime(accent ? .5 : .32, time + .002);
  g.gain.exponentialRampToValueAtTime(.0001, time + .05);
  o.connect(g).connect(master); o.start(time); o.stop(time + .06);
}
function metroSchedule() {
  while (metro.next < ctx.currentTime + .12) {
    const n = metro.count % state.meter, at = metro.next;
    metroClick(at, n === 0);
    setTimeout(() => showBeat(n), Math.max(0, (at - ctx.currentTime) * 1000));
    metro.next += beat(); metro.count++;
  }
}
function metroToggle(on = !metro.on) {
  metro.on = on;
  clearInterval(metro.timer);
  if (on) { audio(); metro.count = 0; metro.next = ctx.currentTime + .06; metroSchedule(); metro.timer = setInterval(metroSchedule, 25); }
  else showBeat(-1);
  const b = $('#metro');
  b.setAttribute('aria-pressed', String(on));
  b.innerHTML = (on ? ICON_STOP : ICON_METRO) + (on ? 'Detener' : 'Metrónomo');
}
function showBeat(n) { $$('#beats i').forEach((el, i) => el.classList.toggle('on', i === n)); }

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
const ICON_METRO = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 1.5h4l3 13H3z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M8 11 11.5 3.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const ICON_MIC = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="1.5" width="5" height="8" rx="2.5" fill="currentColor"/><path d="M3.5 7.5a4.5 4.5 0 0 0 9 0M8 12v2.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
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
    playSeq(ex.phrase.map((n, i) => ({ midis: [midiOf(n.d, n.alt)], at: i * beat(), dur: beat() * 1.05 })),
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
    playSeq(seq.map((s, i) => ({ midis: [midiOf(s.n.d, s.n.alt)], at: i * beat(), dur: i === seq.length - 1 ? beat() * 2 : beat() * .95 })),
      i => { kPlayingIdx = seq[i].idx; renderKey(); },
      () => { kPlayingIdx = -1; setPlayBtn(playBtn, false, 'Escuchar la escala'); renderKey(); });
  });
  $('#k-cad').addEventListener('click', () => {
    const ch = cadenceMidis();
    playSeq(ch.map((c, i) => ({ midis: c, at: i * beat() * 2, dur: i === 3 ? beat() * 4 : beat() * 1.9, vel: .5 })));
  });
  $('#k-tonic').addEventListener('click', () => { playSeq([{ midis: cadenceMidis()[0], at: 0, dur: Math.max(1.2, beat() * 3), vel: .5 }]); });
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
  if (iv.mode === 'melodic') playSeq([{ midis: [v.lm], at: 0, dur: beat() }, { midis: [v.um], at: beat(), dur: beat() * 1.5 }]);
  else playSeq([{ midis: [v.lm, v.um], at: 0, dur: Math.max(1.2, beat() * 2), vel: .6 }]);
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

/* ================= TEMPO ================= */
function renderTempo() {
  $('#tempo').value = state.tempo;
  $('#tempo-num').value = state.tempo;
  $('#tempo-name').textContent = T.tempoName(state.tempo);
  $('#beats').innerHTML = Array.from({ length: state.meter }, () => '<i></i>').join('');
}
function setTempo(v) {
  state.tempo = T.clampTempo(v); store.set('tempo', state.tempo); renderTempo();
}
function initTempo() {
  const range = $('#tempo'), num = $('#tempo-num');
  range.min = num.min = T.TEMPO_MIN; range.max = num.max = T.TEMPO_MAX;
  range.addEventListener('input', () => setTempo(range.value));
  num.addEventListener('change', () => setTempo(num.value));
  $('#tempo-down').addEventListener('click', () => setTempo(state.tempo - 4));
  $('#tempo-up').addEventListener('click', () => setTempo(state.tempo + 4));
  const meter = $('#meter'); meter.value = state.meter;
  meter.addEventListener('change', () => { state.meter = Number(meter.value); store.set('meter', state.meter); renderTempo(); if (metro.on) metroToggle(true); });
  $('#metro').addEventListener('click', () => metroToggle());
  // Marcar el tempo con toques: promedio de los últimos intervalos
  let taps = [];
  $('#tap').addEventListener('click', () => {
    const now = performance.now();
    taps = taps.filter(t => now - t < 2500); taps.push(now);
    if (taps.length >= 2) {
      const gaps = taps.slice(1).map((t, i) => t - taps[i]);
      setTempo(60000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length));
      announce(`${state.tempo} pulsos por minuto, ${T.tempoName(state.tempo)}`);
    }
  });
  metroToggle(false);
  renderTempo();
}

/* ================= INSTRUMENTOS ================= */
const P = T.parseNote;
const lowerFirst = s => s.charAt(0).toLowerCase() + s.slice(1);
const midiOfN = n => midiOf(n.d, n.alt);
const ins = { id: store.get('inst', 'trompeta'), nota: 0, concert: -2, phrase: [], cursor: null, playing: -1, sel: null };
if (!T.INSTRUMENTS.some(i => i.id === ins.id)) ins.id = 'trompeta';
let inPiano;
const IN_W = 640, IN_MAX = 8;
const curInst = () => T.INSTRUMENTS.find(i => i.id === ins.id);
const curNotation = () => { const I = curInst(); return I.notations[Math.min(ins.nota, I.notations.length - 1)]; };
const curTr = () => T.TRANSPOSITIONS[curNotation().tr];
const instRangeMidi = (I = curInst()) => I.range.map(s => midiOfN(P(s)));
const writtenKey = () => T.writtenFifths(ins.concert, curTr());
const inRange = midi => { const [lo, hi] = instRangeMidi(); return midi >= lo && midi <= hi; };
const transposes = tr => tr.steps || tr.semis;
function soundingOf(w) { return T.toSounding(w, curTr()); }
function clefLabel(n) { return CLEFS[n.clef].full + (n.label ? ` (${n.label})` : ''); }

function renderInstPicker() {
  $('#in-pick').innerHTML = T.FAMILIES.map(f => `
    <div class="fam"><h3 class="eyebrow">${f}</h3><div class="chips">${
      T.INSTRUMENTS.filter(i => i.family === f).map(i => `<button type="button" class="chip inst" data-id="${i.id}" aria-pressed="${i.id === ins.id}">${i.name}</button>`).join('')
    }</div></div>`).join('');
  $$('#in-pick .inst').forEach(b => b.addEventListener('click', () => selectInstrument(b.dataset.id)));
}
function selectInstrument(id) {
  if (!T.INSTRUMENTS.some(i => i.id === id)) return;
  ins.id = id; ins.nota = 0; ins.phrase = []; ins.sel = null; store.set('inst', id);
  stopAll();
  $$('#in-pick .inst').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
  $('#t-inst').value = id;
  renderInstrument(true); renderTuner();
  playSampleNote();
}
function playSampleNote() {
  const I = curInst(), m = I.tune ? midiOfN(P(I.tune)) : Math.round(instRangeMidi().reduce((a, b) => a + b) / 2);
  playMidi(m, { timbre: I.timbre, dur: 1 }); inPiano.flash(m);
}
function rangeStaff(n, label) {
  // Escribe el extremo en la clave del instrumento que pida menos líneas adicionales
  const I = curInst();
  let best = null;
  I.notations.forEach(nt => {
    const w = T.toWritten(n, T.TRANSPOSITIONS[nt.tr]), p = w.d - CLEFS[nt.clef].bottom, cost = Math.max(0, -p, p - 8);
    if (!best || cost < best.cost) best = { nt, w, cost };
  });
  const svg = staffSVG({ clef: best.nt.clef, width: 200, notes: [{ d: best.w.d, alt: best.w.alt, showAcc: best.w.alt !== 0, cls: 'accent', x: 118 }],
    aria: `${label}: escrita ${noteName(best.w.d, best.w.alt)}, suena ${noteName(n.d, n.alt)}` }).svg;
  return `<figure class="rng"><figcaption class="eyebrow">${label}</figcaption>${svg}<p>Escrita <b>${noteHTML(best.w.d, best.w.alt)}</b> · suena <b>${noteHTML(n.d, n.alt)}</b><br><span class="mono">${fmtHz(freqOf(midiOfN(n)))}</span></p></figure>`;
}
function renderInstDetail() {
  const I = curInst(), nt = curNotation(), tr = curTr();
  const [lo, hi] = I.range.map(P);
  const wLo = T.toWritten(lo, tr), wHi = T.toWritten(hi, tr);
  const tune = I.tune ? P(I.tune) : null;
  const tuneW = tune ? T.toWritten(tune, tr) : null;
  $('#in-family').textContent = I.family;
  $('#in-name').textContent = I.name;
  $('#in-tr').textContent = tr.text;
  $('#in-facts').innerHTML = `
    <dt>Se escribe en</dt><dd>${I.notations.map(clefLabel).join('; ')}</dd>
    <dt>Afinación</dt><dd>${transposes(tr) ? `en ${tr.key}` : 'en Do (no transpositor)'}</dd>
    <dt>Rango real</dt><dd>${noteHTML(lo.d, lo.alt)} – ${noteHTML(hi.d, hi.alt)} <span class="mono muted">(${fmtHz(freqOf(midiOfN(lo)))} – ${fmtHz(freqOf(midiOfN(hi)))})</span></dd>
    ${transposes(tr) ? `<dt>Rango escrito</dt><dd>${noteHTML(wLo.d, wLo.alt)} – ${noteHTML(wHi.d, wHi.alt)}</dd>` : ''}
    ${tune ? `<dt>Nota de afinación</dt><dd>${noteHTML(tune.d, tune.alt)} de concierto${transposes(tr) ? ` = ${noteHTML(tuneW.d, tuneW.alt)} escrito` : ''}</dd>` : ''}
    ${I.strings ? `<dt>Cuerdas al aire</dt><dd>${I.strings.map(s => { const n = P(s); return noteHTML(n.d, n.alt); }).join(' · ')}</dd>` : ''}`;
  $('#in-note').textContent = I.note || '';
  $('#in-note').hidden = !I.note;
  const wrap = $('#in-nota-wrap');
  wrap.hidden = I.notations.length < 2;
  $('#in-nota').innerHTML = I.notations.map((n, i) => `<button type="button" role="radio" data-v="${i}" aria-checked="${i === ins.nota}">${CLEFS[n.clef].short} ${CLEFS[n.clef].where}${n.tr !== 'C' ? ' · ' + T.TRANSPOSITIONS[n.tr].key : ''}</button>`).join('');
  segInit($('#in-nota'), String(ins.nota), v => { ins.nota = Number(v); ins.phrase = []; ins.sel = null; renderInstrument(false); });
  $('#in-ranges').innerHTML = rangeStaff(lo, 'Nota más grave') + rangeStaff(hi, 'Nota más aguda');
  $('#in-tune').innerHTML = ICON_PLAY + (I.strings ? 'Cuerdas al aire' : I.tune ? 'Nota de afinación' : 'Escuchar el instrumento');
}
function renderInstKeyText() {
  const I = curInst(), tr = curTr(), wf = writtenKey();
  $('#in-keytext').innerHTML = transposes(tr) && (tr.steps % 7 || tr.semis % 12)
    ? `${keyName(ins.concert, false)} de concierto se escribe en <b>${keyName(wf, false)}</b> (${sigText(wf)}) para ${lowerFirst(I.name)}.`
    : `Se escribe en la misma tonalidad: <b>${keyName(wf, false)}</b> (${sigText(wf)}).`;
}
function renderInstStaff() {
  const nt = curNotation(), c = CLEFS[nt.clef], wf = writtenKey(), ka = sigAlts(wf);
  const visible = ins.phrase.map((n, i) => ({ ...n, i })).filter(n => { const p = n.d - c.bottom; return p >= P_MIN - 2 && p <= P_MAX + 2; });
  const tmp = staffSVG({ clef: nt.clef, fifths: wf, width: IN_W, fixed: true, notes: [] });
  const sw = (IN_W - tmp.noteStart - tmp.accRoom - 2 * S) / IN_MAX;
  const notes = visible.map(n => ({
    d: n.d, alt: n.alt, showAcc: n.alt !== ka[mod(n.d, 7)],
    cls: n.i === ins.playing ? 'playing' : !inRange(midiOfN(soundingOf(n))) ? 'bad' : (n.i === ins.sel ? 'accent' : ''),
  }));
  if (ins.cursor != null && notes.length < IN_MAX) {
    const d = c.bottom + ins.cursor, alt = ka[mod(d, 7)];
    notes.push({ d, alt, showAcc: false, cls: 'ghost' });
  }
  const r = staffSVG({ clef: nt.clef, fifths: wf, width: IN_W, fixed: true, notes, slotW: sw,
    aria: `Parte escrita para ${curInst().name}: ${visible.map(n => noteName(n.d, n.alt)).join(', ') || 'sin notas'}` });
  $('#in-staff').innerHTML = r.svg;
  ins._geom = r;
}
function renderInstCursor() {
  const el = $('#in-cursor'), c = CLEFS[curNotation().clef];
  if (ins.cursor == null) { el.textContent = 'Escribe en la clave del instrumento; abajo ves cómo suena.'; return; }
  const d = c.bottom + ins.cursor, w = { d, alt: sigAlts(writtenKey())[mod(d, 7)] }, s = soundingOf(w);
  el.innerHTML = `Escrita <b>${noteHTML(w.d, w.alt)}</b> (${posDesc(ins.cursor)}) · suena <b>${noteHTML(s.d, s.alt)}</b>${inRange(midiOfN(s)) ? '' : ' · <span class="warn">fuera del rango</span>'}`;
}
function renderInstInfo() {
  const el = $('#in-info'), I = curInst();
  const w = ins.phrase[ins.sel != null ? ins.sel : ins.phrase.length - 1];
  if (!w) {
    el.innerHTML = `<p class="eyebrow">${I.name}</p><p class="big">—</p><p class="sub">Escribe una nota o toca el piano para ver lo escrito y lo que suena.</p>`;
    return;
  }
  const s = soundingOf(w), m = midiOfN(s), ok = inRange(m), tr = curTr();
  el.innerHTML = `
    <p class="eyebrow">Escrita para ${lowerFirst(I.name)}</p>
    <p class="big">${noteHTML(w.d, w.alt)}</p>
    <p class="sub">${transposes(tr) ? `Suena <b>${noteHTML(s.d, s.alt)}</b> de concierto` : 'Suena tal como está escrita'}</p>
    <dl class="facts">
      <dt>Frecuencia</dt><dd class="mono">${fmtHz(freqOf(m))}</dd>
      <dt>En el piano</dt><dd>${noteName(s.d, s.alt)} <span class="mono muted">· MIDI ${m}</span></dd>
      <dt>Posición</dt><dd>${posDesc(w.d - CLEFS[curNotation().clef].bottom)}</dd>
    </dl>
    ${ok ? '' : `<p class="notice">${I.name} no llega a esta nota: su rango real es ${I.range.map(x => { const n = P(x); return noteName(n.d, n.alt); }).join(' – ')}.</p>`}`;
}
function renderInstrument(center) {
  renderInstDetail(); renderInstKeyText(); renderInstStaff(); renderInstCursor(); renderInstInfo();
  $('#in-title').textContent = `Escribe para ${lowerFirst(curInst().name)}`;
  if (inPiano) { const [lo, hi] = instRangeMidi(); inPiano.setRange(lo, hi); if (center) inPiano.centerRange(lo, hi); }
}
function instAdd(w, play = true) {
  ins.phrase.push(w); if (ins.phrase.length > IN_MAX) ins.phrase.shift(); ins.sel = null;
  const s = soundingOf(w), m = midiOfN(s);
  if (play) {
    if (inRange(m)) { playMidi(m, { timbre: curInst().timbre, dur: Math.max(.6, beat()) }); inPiano.flash(m); inPiano.center(m); }
    else inPiano.flash(m, 'wrong', 600);
  }
  renderInstStaff(); renderInstInfo();
  announce(`Escrita ${noteName(w.d, w.alt)}, suena ${noteName(s.d, s.alt)}${inRange(m) ? '' : ', fuera del rango'}`);
}
function instPFromEvent(e) {
  const svg = $('#in-staff svg'); if (!svg) return null;
  const r = svg.getBoundingClientRect(), g = ins._geom;
  const y = g.vTop + (e.clientY - r.top) * g.vH / r.height;
  return Math.max(P_MIN, Math.min(P_MAX, Math.round(TOP_P - (y - PAD) / H)));
}
function instPlayPhrase(btn, label) {
  if (btn.dataset.playing) { stopAll(); ins.playing = -1; setPlayBtn(btn, false, label); renderInstStaff(); return; }
  const list = ins.phrase.map((w, i) => ({ i, m: midiOfN(soundingOf(w)) })).filter(x => inRange(x.m));
  if (!list.length) return;
  setPlayBtn(btn, true);
  playSeq(list.map((x, k) => ({ midis: [x.m], at: k * beat(), dur: beat() * .95, timbre: curInst().timbre })),
    k => { ins.playing = list[k].i; inPiano.flash(list[k].m); renderInstStaff(); },
    () => { ins.playing = -1; setPlayBtn(btn, false, label); renderInstStaff(); });
}
function instScale() {
  // Escala mayor escrita en la tonalidad del instrumento, en una octava que el instrumento alcance
  const nt = curNotation(), c = CLEFS[nt.clef], wf = writtenKey(), t = keyTonic(wf, false);
  const fits = d0 => { const m0 = midiOf(d0, t.alt); return PAT.major.every(st => inRange(m0 + st + curTr().semis)); };
  let best = null, bestP = 0;
  for (let p = -6; p <= 7; p++) {
    const d0 = c.bottom + p;
    if (mod(d0, 7) !== t.L || !fits(d0)) continue;
    if (best == null || Math.abs(p - 1) < Math.abs(bestP - 1)) { best = d0; bestP = p; }
  }
  if (best == null) return null;
  const m0 = midiOf(best, t.alt);
  return PAT.major.map((st, i) => { const d = best + i; return { d, alt: m0 + st - midiOf(d, 0) }; });
}
function initInstruments() {
  renderInstPicker();
  const sel = $('#in-concert');
  const fill = () => {
    sel.innerHTML = '';
    for (let f = -7; f <= 7; f++) sel.add(new Option(`${keyName(f, false)} · ${sigText(f)}`, f));
    sel.value = ins.concert;
  };
  fill(); initInstruments.fill = fill;
  sel.addEventListener('change', () => { ins.concert = Number(sel.value); ins.phrase = []; renderInstrument(false); });

  const st = $('#in-staff');
  st.addEventListener('pointermove', e => { const p = instPFromEvent(e); if (p !== ins.cursor) { ins.cursor = p; renderInstStaff(); renderInstCursor(); } });
  st.addEventListener('pointerleave', () => { if (document.activeElement !== st) { ins.cursor = null; renderInstStaff(); renderInstCursor(); } });
  st.addEventListener('click', e => {
    const p = instPFromEvent(e); if (p == null) return;
    const d = CLEFS[curNotation().clef].bottom + p; ins.cursor = p;
    instAdd({ d, alt: sigAlts(writtenKey())[mod(d, 7)] }); renderInstCursor();
  });
  st.addEventListener('focus', () => { if (ins.cursor == null) { ins.cursor = 4; renderInstStaff(); renderInstCursor(); } });
  st.addEventListener('blur', () => { ins.cursor = null; renderInstStaff(); renderInstCursor(); });
  st.addEventListener('keydown', e => {
    const c = CLEFS[curNotation().clef];
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      ins.cursor = Math.max(P_MIN, Math.min(P_MAX, (ins.cursor ?? 4) + (e.key === 'ArrowUp' ? 1 : -1)));
      renderInstStaff(); renderInstCursor();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault(); const d = c.bottom + (ins.cursor ?? 4); instAdd({ d, alt: sigAlts(writtenKey())[mod(d, 7)] });
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault(); ins.phrase.pop(); renderInstStaff(); renderInstInfo();
    }
  });

  const playBtn = $('#in-play');
  setPlayBtn(playBtn, false, 'Escuchar la frase');
  playBtn.addEventListener('click', () => instPlayPhrase(playBtn, 'Escuchar la frase'));
  $('#in-scale').addEventListener('click', () => {
    const sc = instScale();
    if (!sc) { announce('La escala no cabe en el rango del instrumento'); return; }
    ins.phrase = sc; ins.sel = null; renderInstStaff(); renderInstInfo();
    if (playBtn.dataset.playing) setPlayBtn(playBtn, false, 'Escuchar la frase');
    instPlayPhrase(playBtn, 'Escuchar la frase');
  });
  $('#in-tune').addEventListener('click', () => {
    const I = curInst(), tr = curTr();
    const notes = I.strings ? I.strings.map(P) : I.tune ? [P(I.tune)] : [];
    if (!notes.length) { playSampleNote(); return; }
    ins.phrase = notes.map(n => T.toWritten(n, tr)); ins.sel = null; renderInstStaff(); renderInstInfo();
    playSeq(notes.map((n, k) => ({ midis: [midiOfN(n)], at: k * beat() * 1.5, dur: beat() * 1.4, timbre: I.timbre })),
      k => { ins.playing = k; inPiano.flash(midiOfN(notes[k])); renderInstStaff(); },
      () => { ins.playing = -1; renderInstStaff(); });
  });
  $('#in-clear').addEventListener('click', () => { ins.phrase = []; ins.sel = null; renderInstStaff(); renderInstInfo(); });

  inPiano = createPiano($('#in-piano'), m => {
    const s = spell(m, ins.concert), w = T.toWritten(s, curTr());
    instAdd(w);
  });
  renderInstrument(false);
}

/* ================= AFINADOR ================= */
const SEG_CENTS = 2.5, SEGS = 20; // 41 segmentos de −50 a +50 cents
const tun = {
  stream: null, analyser: null, buf: null, raf: 0, last: 0, hist: [], lostAt: 0, spoken: '', spokenAt: 0, drone: false,
  target: null, disp: 0, reading: null, trace: [], strobe: 0, lastFrame: 0, level: 0,
};
const tunerReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function setA4(v) {
  state.a4 = Math.min(466, Math.max(415, Math.round(v)));
  store.set('a4', state.a4);
  const sel = $('#tuning');
  if (![...sel.options].some(o => Number(o.value) === state.a4)) sel.add(new Option(`${state.a4} Hz · personalizado`, state.a4));
  sel.value = String(state.a4);
  $('#t-cal').textContent = state.a4;
  renderExplorer(false); renderKey(); renderInstrument(false); renderTuner();
}
function tunerTargetText(midi) {
  const tr = curTr(), s = spell(midi, 0);
  if (!transposes(tr) || !(tr.steps % 7 || tr.semis % 12)) return { concert: s, written: null };
  return { concert: s, written: spell(midi - tr.semis, T.writtenFifths(0, tr)) };
}
function renderTuner() {
  const I = curInst(), tr = curTr();
  const transp = transposes(tr) && (tr.steps % 7 || tr.semis % 12);
  $('#t-inst-note').textContent = transp
    ? `${I.name}: verás la nota real y, debajo, la nota escrita para tu instrumento.`
    : `${I.name}: no transpone; la nota real y la escrita coinciden.`;
  $('#t-dev-inst').textContent = I.name;
  const targets = I.strings ? I.strings : I.tune ? [I.tune] : ['A4'];
  $('#t-targets-label').textContent = I.strings ? 'Cuerdas al aire' : 'Nota de afinación';
  $('#t-targets').innerHTML = targets.map(s => {
    const n = P(s), m = midiOfN(n);
    return `<button type="button" class="chip" data-m="${m}" aria-pressed="false"><span>${noteHTML(n.d, n.alt)}</span><small class="mono">${fmtHz(freqOf(m))}</small></button>`;
  }).join('');
  $$('#t-targets .chip').forEach(b => b.addEventListener('click', () => droneToggle(Number(b.dataset.m), b)));
  $('#t-cal').textContent = state.a4;
  $('#t-cal-top').textContent = state.a4;
}
function droneToggle(m, btn) {
  const was = tun.drone === m;
  stopAll(); tun.drone = false;
  $$('#t-targets .chip').forEach(b => b.setAttribute('aria-pressed', 'false'));
  if (was) return;
  tun.drone = m; btn.setAttribute('aria-pressed', 'true');
  playMidi(m, { timbre: 'pure', dur: 20, vel: .6 });
  seqTimers.push(setTimeout(() => { tun.drone = false; btn.setAttribute('aria-pressed', 'false'); }, 20000));
}
async function tunerStart() {
  const status = $('#t-status');
  if (!navigator.mediaDevices?.getUserMedia) { status.textContent = 'Este navegador no permite usar el micrófono aquí. Abre la app desde https://cljuarez97.github.io/atril/ en Chrome, Edge, Firefox o Safari.'; return; }
  try {
    audio();
    tun.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch (err) {
    status.textContent = err && err.name === 'NotAllowedError'
      ? 'El navegador no dio permiso para usar el micrófono. Permítelo en el ícono junto a la dirección y vuelve a intentarlo.'
      : 'No se encontró un micrófono disponible.';
    return;
  }
  const src = ctx.createMediaStreamSource(tun.stream);
  tun.analyser = ctx.createAnalyser(); tun.analyser.fftSize = 4096;
  src.connect(tun.analyser);
  tun.buf = new Float32Array(tun.analyser.fftSize);
  tun.hist = []; tun.trace = []; tun.reading = null;
  $('#t-mic').innerHTML = ICON_STOP + 'Detener';
  $('#t-mic').setAttribute('aria-pressed', 'true');
  $('#t-device').classList.add('live');
  status.textContent = 'Escuchando. Toca una nota larga y estable.';
  tun.lastFrame = performance.now();
  tunerLoop();
}
function tunerStop() {
  cancelAnimationFrame(tun.raf);
  if (tun.stream) tun.stream.getTracks().forEach(t => t.stop());
  tun.stream = null; tun.analyser = null; tun.reading = null; tun.level = 0;
  const b = $('#t-mic'); if (!b) return;
  b.innerHTML = ICON_MIC + 'Activar micrófono'; b.setAttribute('aria-pressed', 'false');
  $('#t-device').classList.remove('live');
  showReading(null); drawLevel(0); drawTrace();
  $('#t-status').textContent = 'El sonido se analiza en tu dispositivo: no se graba ni se envía.';
}
function tunerLoop() {
  tun.raf = requestAnimationFrame(tunerLoop);
  const now = performance.now(), dt = Math.min(.1, (now - tun.lastFrame) / 1000);
  tun.lastFrame = now;
  if (now - tun.last >= 50) {
    tun.last = now;
    tun.analyser.getFloatTimeDomainData(tun.buf);
    const r = T.detectPitch(tun.buf, ctx.sampleRate, { minRms: 0.008 });
    let rms = 0; for (let i = 0; i < tun.buf.length; i += 4) rms += tun.buf[i] * tun.buf[i];
    drawLevel(Math.sqrt(rms / (tun.buf.length / 4)));
    if (r && r.clarity > .85) {
      const prev = tun.hist[tun.hist.length - 1];
      if (prev && Math.abs(1200 * Math.log2(r.freq / prev)) > 60) tun.hist = []; // cambió de nota: no mezclar
      tun.hist.push(r.freq); if (tun.hist.length > 5) tun.hist.shift();
      const f = [...tun.hist].sort((a, b) => a - b)[Math.floor(tun.hist.length / 2)];
      tun.lostAt = now;
      showReading(f);
      tun.trace.push({ t: now, c: tun.reading.cents });
    } else {
      // Un fallo suelto (ataque, ruido) no corta la lectura; solo un silencio sostenido
      if (now - tun.lostAt > 250) { tun.trace.push({ t: now, c: null }); $('#t-device').classList.add('hold'); }
      if (now - tun.lostAt > 900) showReading(null);
    }
    tun.trace = tun.trace.filter(p => now - p.t < 6000);
    drawTrace();
  }
  // aguja suave y estroboscopio
  const goal = tun.reading ? Math.max(-50, Math.min(50, tun.reading.cents)) : 0;
  tun.disp += (goal - tun.disp) * Math.min(1, dt * 14);
  renderMeter(tun.reading ? tun.disp : null);
  if (tun.reading && !tunerReduced()) {
    tun.strobe = (tun.strobe + tun.reading.cents * dt * 2.4) % 40;
    $('#t-strobe').style.backgroundPositionX = `${tun.strobe}px`;
  }
}
function segClass(i, c) {
  if (c == null) return '';
  const lit = Math.round(c / SEG_CENTS);
  const on = i === 0 ? Math.abs(c) <= 5 : (lit > 0 ? i > 0 && i <= lit : i < 0 && i >= lit);
  if (!on) return '';
  const a = Math.abs(i * SEG_CENTS);
  return a <= 5 ? 'on ok' : a <= 20 ? 'on near' : 'on far';
}
function renderMeter(c) {
  const segs = tun.segEls;
  for (let k = 0; k < segs.length; k++) {
    const cls = segClass(k - SEGS, c);
    if (segs[k]._c !== cls) { segs[k].className = 'seg ' + cls; segs[k]._c = cls; }
  }
  const inTune = c != null && Math.abs(tun.reading.cents) <= 5;
  $('#t-flat').classList.toggle('on', c != null && !inTune && tun.reading.cents < 0);
  $('#t-sharp').classList.toggle('on', c != null && !inTune && tun.reading.cents > 0);
  $('#t-ok').classList.toggle('on', inTune);
  $('#t-marker').style.left = c == null ? '50%' : `${50 + c}%`;
  $('#t-marker').hidden = c == null;
}
function showReading(f) {
  const dev = $('#t-device');
  dev.classList.remove('hold');
  if (f == null) {
    tun.reading = null;
    dev.classList.add('idle');
    $('#t-letter').textContent = ''; $('#t-acc').textContent = ''; $('#t-oct').textContent = '';
    $('#t-written').innerHTML = '&nbsp;';
    $('#t-freq').textContent = '—'; $('#t-goal').textContent = '—'; $('#t-dev').textContent = '—';
    $('#t-state').textContent = tun.stream ? 'Esperando sonido' : 'Micrófono apagado';
    renderMeter(null); return;
  }
  dev.classList.remove('idle');
  const { midi, cents } = T.freqToNote(f, state.a4);
  tun.reading = { f, midi, cents };
  const { concert, written } = tunerTargetText(midi);
  $('#t-letter').textContent = NAMES[state.naming][mod(concert.d, 7)];
  $('#t-acc').textContent = concert.alt ? ACC_SYM[concert.alt] : '';
  $('#t-oct').textContent = octOf(concert.d);
  $('#t-written').innerHTML = written ? `Escrita para ${lowerFirst(curInst().name)}: <b>${noteHTML(written.d, written.alt)}</b>` : '&nbsp;';
  const c = Math.round(cents * 10) / 10;
  $('#t-freq').textContent = fmtHz(f);
  $('#t-goal').textContent = fmtHz(freqOf(midi));
  $('#t-dev').textContent = `${c > 0 ? '+' : c < 0 ? '−' : '±'}${Math.abs(c).toLocaleString('es', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ¢`;
  const inTune = Math.abs(cents) <= 5;
  const word = inTune ? 'Afinado' : cents < 0 ? (cents < -20 ? 'Bajo · sube' : 'Un poco bajo') : (cents > 20 ? 'Alto · baja' : 'Un poco alto');
  const st = $('#t-state'); st.textContent = word;
  dev.dataset.state = inTune ? 'ok' : Math.abs(cents) > 20 ? 'far' : 'near';
  const now = performance.now(), key = noteName(concert.d, concert.alt) + word;
  if (key !== tun.spoken && now - tun.spokenAt > 1500) { tun.spoken = key; tun.spokenAt = now; announce(`${noteName(concert.d, concert.alt)}, ${word}`); }
}
function drawLevel(rms) {
  tun.level = Math.max(rms, tun.level * .85);
  const db = 20 * Math.log10(Math.max(tun.level, 1e-5));
  $('#t-level').style.setProperty('--lvl', `${Math.max(0, Math.min(100, (db + 60) / 60 * 100))}%`);
}
function drawTrace() {
  const cv = $('#t-trace'); if (!cv) return;
  const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (!w) return;
  if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const css = getComputedStyle(cv), col = n => css.getPropertyValue(n).trim();
  const y = c => h / 2 - Math.max(-50, Math.min(50, c)) / 50 * (h / 2 - 3);
  g.fillStyle = col('--trace-band'); g.fillRect(0, y(5), w, y(-5) - y(5));
  g.strokeStyle = col('--trace-grid'); g.lineWidth = 1;
  [-25, 0, 25].forEach(c => { g.beginPath(); g.moveTo(0, Math.round(y(c)) + .5); g.lineTo(w, Math.round(y(c)) + .5); g.stroke(); });
  const now = performance.now();
  g.strokeStyle = col('--trace-line'); g.lineWidth = 2; g.lineJoin = 'round';
  g.beginPath(); let pen = false;
  for (const p of tun.trace) {
    const x = w - (now - p.t) / 6000 * w;
    if (p.c == null) { pen = false; continue; }
    if (!pen) { g.moveTo(x, y(p.c)); pen = true; } else g.lineTo(x, y(p.c));
  }
  g.stroke();
}
function initTuner() {
  const sel = $('#t-inst');
  sel.innerHTML = T.FAMILIES.map(f => `<optgroup label="${f}">${T.INSTRUMENTS.filter(i => i.family === f).map(i => `<option value="${i.id}">${i.name}</option>`).join('')}</optgroup>`).join('');
  sel.value = ins.id;
  sel.addEventListener('change', () => selectInstrument(sel.value));
  $('#t-mic').addEventListener('click', () => tun.stream ? tunerStop() : tunerStart());
  $('#t-cal-down').addEventListener('click', () => setA4(state.a4 - 1));
  $('#t-cal-up').addEventListener('click', () => setA4(state.a4 + 1));
  const meter = $('#t-meter');
  meter.innerHTML = Array.from({ length: SEGS * 2 + 1 }, (_, k) => `<i class="seg"${k === SEGS ? ' data-center' : ''}></i>`).join('');
  tun.segEls = [...meter.children];
  $('#t-scale').innerHTML = [-50, -25, -10, 0, 10, 25, 50].map(c => `<span style="left:${50 + c}%">${c > 0 ? '+' + c : c < 0 ? '−' + -c : '0'}</span>`).join('');
  window.addEventListener('resize', drawTrace);
  tunerStop();
  renderTuner();
}

/* ================= Navegación y preferencias ================= */
const VIEWS = ['explorar', 'tonalidades', 'lectura', 'intervalos', 'instrumentos', 'afinador'];
function route() {
  const h = location.hash.slice(1);
  const v = VIEWS.includes(h) ? h : 'explorar';
  state.view = v; stopAll();
  $$('.panel').forEach(p => p.hidden = p.dataset.view !== v);
  $$('.tab').forEach(a => { if (a.getAttribute('href') === '#' + v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  $('#clefbar').hidden = ['lectura', 'instrumentos', 'afinador'].includes(v);
  if (v !== 'afinador') tunerStop();
  if (v === 'instrumentos') requestAnimationFrame(() => { const [lo, hi] = instRangeMidi(); inPiano.centerRange(lo, hi); });
  if (v === 'explorar') { const [lo, hi] = clefMidiRange(state.clef); requestAnimationFrame(() => exPiano.centerRange(lo, hi)); }
  if (v === 'lectura') requestAnimationFrame(() => qPiano.centerRange(48, 84));
}
function rerenderNames() {
  initExplorer.fillKeySelect();
  exPiano.relabel(); qPiano.relabel();
  $$('#q-answers .ans .nm').forEach((s, L) => s.textContent = NAMES[state.naming][L]);
  renderOrders(); renderCircle(); renderKey(); renderExplorer(false); renderInterval();
  inPiano.relabel(); initInstruments.fill(); renderInstrument(false); renderTuner();
}
function initPrefs() {
  segInit($('#naming'), state.naming, v => { state.naming = v; store.set('naming', v); rerenderNames(); });
  const t = $('#tuning'); t.value = String(state.a4);
  if (![...t.options].some(o => Number(o.value) === state.a4)) t.add(new Option(`${state.a4} Hz · personalizado`, state.a4));
  t.value = String(state.a4);
  t.addEventListener('change', () => { setA4(Number(t.value)); playMidi(69, { dur: 1.4 }); announce(`La4 = ${state.a4} Hz`); });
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
  initExplorer(); initKeys(); initQuiz(); initIntervals(); initTempo(); initInstruments(); initTuner();
  renderOrders(); renderCircle(); renderKey(); renderExplorer(true);
  window.addEventListener('hashchange', route);
  route();
}
boot();
})();
