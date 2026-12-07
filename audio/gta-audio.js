/* GLX-GTAAUD1 — GlenTheftAuto city and car sound (v1.2.253).
   Everything here is synthesised in Web Audio at run time: no recorded or copied audio, no new files to download.
   - City: distant traffic hum, wind between buildings, Clyde water lapping and gulls near the river, far sirens,
     car horns, passing cars, bus air brakes, footsteps that follow the ground (road, pavement, grass, gravel, water).
   - Car: an engine whose pitch and load follow the speed, throttle and the HUD gear (dips on gear changes),
     idle rumble, starter and engine catch, tyre and road roar, wind rush, tyre squeal on slides and hard braking,
     door open and close. The city is muffled while you sit in the car.
   - Jetpack thrust roar.
   Phone budget: shares the game's one AudioContext, about 30 live nodes, 2 s noise buffers, updated 15 times a second
   (not every frame), and every source is stopped when GlenTheftAuto is not running, is paused, the tab is hidden or
   the sound volume is 0.
   Off switches (old code is untouched):
     everything:  window.__noGtaAudio = 1, ?nogtaaudio, or localStorage.__noGtaAudio = '1'
     city only:   window.__noGtaCity = 1,  ?nogtacity,  or localStorage.__noGtaCity = '1'
     car only:    window.__noGtaEngine = 1, ?nogtaengine, or localStorage.__noGtaEngine = '1'
     footsteps:   window.__noGtaSteps = 1, ?nogtasteps,  or localStorage.__noGtaSteps = '1'
   With the car part off, the old v1.2.205 speed buzz (G._wind) comes back. */
(function (W) {
  'use strict';
  const Q = (W.location && W.location.search) || '';
  function ls(k) { try { return W.localStorage && W.localStorage.getItem(k) === '1'; } catch (_) { return false; } }
  function off(name, param) { return !!(W[name] || new RegExp('[?&]' + param + '(=|&|$)').test(Q) || ls(name)); }
  const OFF = { all: off('__noGtaAudio', 'nogtaaudio'), city: off('__noGtaCity', 'nogtacity'), car: off('__noGtaEngine', 'nogtaengine'), steps: off('__noGtaSteps', 'nogtasteps') };
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  function rng(seed) { let a = seed >>> 0 || 1; return function () { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // ---------------------------------------------------------------- engine (pure: works on AudioContext or OfflineAudioContext)
  function Engine(ctx, out, opt) {
    opt = opt || {};
    const R = rng(opt.seed || 1241), SR = ctx.sampleRate, LOW = !!opt.low;
    const E = { ctx, nodes: 0, srcs: [], car: null, city: null, jet: null, t: 0 };
    const sec = LOW ? 1.5 : 2;
    function mkBuf(kind) {
      const n = Math.floor(SR * sec), b = ctx.createBuffer(2, n, SR);
      for (let ch = 0; ch < 2; ch++) { // two decorrelated channels, so one source gives a wide stereo bed
      const d = b.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, br = 0, pk = 0;
      for (let i = 0; i < n; i++) {
        const w = R() * 2 - 1;
        if (kind === 'pink') { b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527; d[i] = b0 + b1 + b2 + w * 0.1848; }
        else { br = (br + w * 0.02) * 0.997; d[i] = br; }
        pk = Math.max(pk, Math.abs(d[i]));
      }
      // seamless loop: crossfade the last 40 ms into the start
      const xf = Math.floor(SR * 0.04);
      for (let i = 0; i < xf; i++) { const k = i / xf; d[i] = d[i] * k + d[n - xf + i] * (1 - k); }
      for (let i = 0; i < n; i++) d[i] /= pk || 1;
      }
      return b;
    }
    const PINK = mkBuf('pink'), BROWN = mkBuf('brown');
    // one engine "turn": 16 firing pulses of a four-cylinder at 1500 rpm (50 Hz), each a little different
    const F0 = 50, PER = Math.round(SR / F0), NC = 16, ENG = ctx.createBuffer(1, PER * NC, SR);
    {
      const d = ENG.getChannelData(0); let lp = 0, pk = 0;
      for (let c = 0; c < NC; c++) {
        const a = 1 + (R() - 0.5) * 0.3 + (c % 2 ? -0.12 : 0.12) + (c % 4 === 3 ? -0.08 : 0), ph = R() * 6.28;
        for (let n = 0; n < PER; n++) {
          const t = n / SR, e1 = Math.exp(-t * 70), e2 = Math.exp(-t * 380);
          let v = a * (e1 * (0.62 * Math.sin(6.283 * 155 * t + ph) + 0.28 * Math.sin(6.283 * 310 * t)) + e2 * 0.5 * (R() * 2 - 1) + 0.35 * e1 * Math.sin(6.283 * F0 * t));
          lp += (v - lp) * 0.42; // tame the top so fast playback does not alias
          d[c * PER + n] = lp;
        }
      }
      let m = 0; for (let i = 0; i < d.length; i++) m += d[i]; m /= d.length;
      for (let i = 0; i < d.length; i++) { d[i] = Math.tanh((d[i] - m) * 1.6); pk = Math.max(pk, Math.abs(d[i])); }
      for (let i = 0; i < d.length; i++) d[i] /= pk || 1;
    }
    E.bufs = { PINK, BROWN, ENG };

    function G(v) { const g = ctx.createGain(); g.gain.value = v == null ? 0 : v; E.nodes++; return g; }
    function F(type, f, q) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q != null) b.Q.value = q; E.nodes++; return b; }
    function S(buf, rate, list) { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate || 1; s.start(0, R() * buf.duration * 0.9); (list || E.srcs).push(s); E.nodes++; return s; }
    function P(v) { if (!ctx.createStereoPanner) return G(1); const p = ctx.createStereoPanner(); p.pan.value = v || 0; E.nodes++; return p; }
    const tc = (prm, v, t, k) => { try { prm.setTargetAtTime(v, t, k); } catch (_) {} };
    E.tc = tc;

    // ---------------- buses
    E.bus = G(1); E.hp = F('highpass', 32, 0.6); E.bus.connect(E.hp); E.hp.connect(out); // nothing below 32 Hz: no wasted headroom
    // ---------------- city
    E.buildCity = function () {
      if (E.city) return E.city;
      const C = { srcs: [] };
      C.out = G(0); C.muffle = F('lowpass', 16000, 0.5); C.bus = G(1);
      C.bus.connect(C.muffle); C.muffle.connect(C.out); C.out.connect(E.bus);
      // street echo (one short slap off the buildings, shared by every one-shot)
      C.echoIn = G(1); C.dl = ctx.createDelay(0.5); C.dl.delayTime.value = 0.12; E.nodes++; C.eLP = F('lowpass', 2200, 0.5); C.fb = G(0.32); C.eOut = G(0.0);
      C.echoIn.connect(C.dl); C.dl.connect(C.eLP); C.eLP.connect(C.fb); C.fb.connect(C.dl); C.eLP.connect(C.eOut); C.eOut.connect(C.bus);
      // traffic hum (brown noise, low), a far-off city drone
      C.hum = S(BROWN, 1, C.srcs); C.humLP = F('lowpass', 420, 0.6); C.humG = G(0); C.hum.connect(C.humLP); C.humLP.connect(C.humG); C.humG.connect(C.bus);
      C.hiss = S(PINK, 0.5, C.srcs); C.hissBP = F('bandpass', 850, 0.45); C.hissG = G(0); C.hiss.connect(C.hissBP); C.hissBP.connect(C.hissG); C.hissG.connect(C.bus);
      // wind between buildings
      C.wind = S(PINK, 1, C.srcs); C.windBP = F('bandpass', 500, 0.9); C.windG = G(0); C.windP = P(0); C.wind.connect(C.windBP); C.windBP.connect(C.windG); C.windG.connect(C.windP); C.windP.connect(C.bus);
      C.gust = 0.3; C.gustT = 0; C.waterT = 0; C.next = {};
      E.city = C; return C;
    };
    E.waterOn = function (on) {
      const C = E.city; if (!C) return;
      if (on && !C.water) {
        const w = { src: S(PINK, 0.62, C.srcs) }; w.bp = F('bandpass', 700, 0.7); w.g = G(0); w.hp = F('highpass', 1800, 0.5); w.hg = G(0); w.p = P(0);
        w.src.connect(w.bp); w.bp.connect(w.g); w.g.connect(w.p); w.src.connect(w.hp); w.hp.connect(w.hg); w.hg.connect(w.p); w.p.connect(C.bus);
        C.water = w;
      } else if (!on && C.water) {
        const w = C.water; C.water = null; try { w.src.stop(ctx.currentTime + 0.05); } catch (_) {}
        setTimeout(() => { try { w.p.disconnect(); } catch (_) {} }, 200);
      }
    };
    E.stopCity = function () {
      const C = E.city; if (!C) return; E.city = null;
      const t = ctx.currentTime; tc(C.out.gain, 0, t, 0.08);
      C.srcs.forEach(s => { try { s.stop(t + 0.4); } catch (_) {} });
      setTimeout(() => { try { C.out.disconnect(); } catch (_) {} }, 600);
    };

    // one-shot helpers --------------------------------------------------
    function oneShotOut(t, dur, pan, vol, echo) {
      const C = E.city; if (!C) return null;
      const g = G(0), p = P(pan); g.connect(p); p.connect(C.bus);
      if (echo && C.echoIn) { const s = G(echo); p.connect(s); s.connect(C.echoIn); }
      setTimeout(() => { try { p.disconnect(); g.disconnect(); } catch (_) {} }, (t - ctx.currentTime + dur + 1.5) * 1000);
      g.__pan = p.pan || null;
      return g;
    }
    function noiseShot(buf, t, dur, rate) { const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate || 1; s.start(t, R() * (buf.duration - dur - 0.1 > 0 ? buf.duration - dur - 0.1 : 0), dur + 0.05); E.nodes++; return s; }

    // far siren: UK wail or two-tone, passing a few streets away
    E.siren = function (t, dist, pan) {
      dist = dist || 0.7; const dur = 7 + R() * 7, lvl = 0.05 * (1.2 - dist);
      const g = oneShotOut(t, dur, pan || (R() - 0.5) * 1.4, 0, 0.6); if (!g) return;
      const o = ctx.createOscillator(); o.type = 'triangle'; E.nodes++;
      const lp = F('lowpass', 2400 - dist * 1400, 0.7);
      const two = R() < 0.45, base = 640 + R() * 60, top = two ? base * 1.22 : 1350 + R() * 120, per = two ? 0.62 : 2.4 + R() * 1.4;
      for (let k = 0, x = t; x < t + dur; k++, x += per) {
        if (two) { o.frequency.setValueAtTime(k % 2 ? top : base, x); }
        else { o.frequency.setValueAtTime(base, x); o.frequency.linearRampToValueAtTime(top, x + per * 0.55); o.frequency.linearRampToValueAtTime(base, x + per); }
      }
      o.connect(lp);
      o.detune.setValueAtTime(40, t); o.detune.linearRampToValueAtTime(-60, t + dur);
      lp.connect(g);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(lvl, t + dur * 0.45); g.gain.linearRampToValueAtTime(lvl * 0.8, t + dur * 0.6); g.gain.linearRampToValueAtTime(0, t + dur);
      o.start(t); o.stop(t + dur + 0.1);
    };
    // car horn: dual-tone, single, double or a long lean on it
    E.horn = function (t, dist, pan) {
      dist = dist || 0.5; const kind = R(), lvl = 0.05 * (1.15 - dist);
      const pat = kind < 0.5 ? [[0, 0.28]] : kind < 0.85 ? [[0, 0.16], [0.24, 0.2]] : [[0, 1.1 + R() * 0.6]];
      const dur = pat[pat.length - 1][0] + pat[pat.length - 1][1] + 0.1;
      const g = oneShotOut(t, dur, pan || (R() - 0.5) * 1.6, 0, 0.5); if (!g) return;
      const f1 = 370 + R() * 80, bp = F('bandpass', 900, 0.9), lp = F('lowpass', 3200 - dist * 2200, 0.6);
      [f1, f1 * 1.26].forEach(f => { const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = f; E.nodes++; o.connect(bp); o.start(t); o.stop(t + dur); });
      bp.connect(lp); lp.connect(g); g.gain.setValueAtTime(0, t);
      pat.forEach(p => { g.gain.setValueAtTime(0, t + p[0]); g.gain.linearRampToValueAtTime(lvl, t + p[0] + 0.015); g.gain.setValueAtTime(lvl, t + p[0] + p[1] - 0.02); g.gain.linearRampToValueAtTime(0, t + p[0] + p[1]); });
    };
    // a car passing on a nearby street: tyre swish + engine note with a doppler drop
    E.passBy = function (t, dist, dir) {
      dist = dist || 0.5; const dur = 3 + R() * 2.5, lvl = 0.07 * (1.1 - dist), pk = t + dur * (0.4 + R() * 0.2);
      dir = dir || (R() < 0.5 ? -1 : 1);
      const g = oneShotOut(t, dur, 0, 0, 0.25); if (!g) return;
      const pn = g.__p;
      const s = noiseShot(PINK, t, dur), bp = F('bandpass', 500, 0.6); s.connect(bp); bp.connect(g);
      bp.frequency.setValueAtTime(380, t); bp.frequency.exponentialRampToValueAtTime(1300 - dist * 500, pk); bp.frequency.exponentialRampToValueAtTime(350, t + dur);
      const o = ctx.createOscillator(); o.type = 'sawtooth'; E.nodes++; const ol = F('lowpass', 420, 0.8), og = G(0.35);
      const f = 70 + R() * 50; o.frequency.setValueAtTime(f * 1.06, t); o.frequency.setValueAtTime(f * 1.06, pk - 0.25); o.frequency.exponentialRampToValueAtTime(f * 0.92, pk + 0.3);
      o.connect(ol); ol.connect(og); og.connect(g); o.start(t); o.stop(t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(lvl, pk); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      if (g.__pan) { g.__pan.setValueAtTime(-0.85 * dir, t); g.__pan.linearRampToValueAtTime(0.85 * dir, t + dur); }
    };
    // bus / lorry air brake: a short hiss
    E.airBrake = function (t, dist, pan) {
      dist = dist || 0.5; const g = oneShotOut(t, 1.2, pan || (R() - 0.5) * 1.4, 0, 0.4); if (!g) return;
      const s = noiseShot(PINK, t, 1.0), hp = F('highpass', 2600, 0.7), lp = F('lowpass', 7000 - dist * 4000, 0.5); s.connect(hp); hp.connect(lp); lp.connect(g);
      const lvl = 0.05 * (1.1 - dist);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(lvl, t + 0.03); g.gain.exponentialRampToValueAtTime(lvl * 0.4, t + 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
    };
    // herring gull: a few falling "kyow" calls, sometimes the long laugh
    E.gull = function (t, dist, pan) {
      dist = dist || 0.5; const n = 1 + Math.floor(R() * (R() < 0.3 ? 7 : 3)), gap = 0.26 + R() * 0.12, cd = 0.2 + R() * 0.06;
      const dur = n * gap + 0.4, g = oneShotOut(t, dur, pan || (R() - 0.5) * 1.6, 0, 0.3); if (!g) return;
      const lvl = 0.09 * (1.1 - dist), bp = F('bandpass', 1900, 1.3), lp = F('lowpass', 5200 - dist * 2600, 0.5);
      const o = ctx.createOscillator(); o.type = 'sawtooth'; E.nodes++; const o2 = ctx.createOscillator(); o2.type = 'sine'; E.nodes++; const og2 = G(0.4);
      o.connect(bp); o2.connect(og2); og2.connect(bp); bp.connect(lp); lp.connect(g);
      g.gain.setValueAtTime(0, t);
      for (let k = 0; k < n; k++) {
        const x = t + k * gap, f = (1250 + R() * 250) * (k === 0 && n > 3 ? 1.12 : 1), a = lvl * (k === 0 ? 1 : 0.8 - 0.05 * k);
        o.frequency.setValueAtTime(f * 0.78, x); o.frequency.linearRampToValueAtTime(f * 1.12, x + cd * 0.25); o.frequency.exponentialRampToValueAtTime(f * 0.62, x + cd);
        o2.frequency.setValueAtTime(f * 1.6, x); o2.frequency.exponentialRampToValueAtTime(f * 0.95, x + cd);
        g.gain.setValueAtTime(0, x); g.gain.linearRampToValueAtTime(Math.max(0.0005, a), x + 0.03); g.gain.linearRampToValueAtTime(a * 0.6, x + cd * 0.6); g.gain.linearRampToValueAtTime(0, x + cd);
      }
      o.start(t); o2.start(t); o.stop(t + dur); o2.stop(t + dur);
    };
    // pigeons taking off from a ledge: quick wing claps
    E.wings = function (t, dist, pan) {
      dist = dist || 0.4; const n = 6 + Math.floor(R() * 8), g = oneShotOut(t, n * 0.09 + 0.3, pan || (R() - 0.5) * 1.6, 0, 0.3); if (!g) return;
      const s = noiseShot(PINK, t, n * 0.09 + 0.1), bp = F('bandpass', 1100, 0.8); s.connect(bp); bp.connect(g);
      const lvl = 0.06 * (1.1 - dist); g.gain.setValueAtTime(0, t);
      for (let k = 0; k < n; k++) { const x = t + k * (0.075 + R() * 0.03), a = lvl * (1 - k / n * 0.7); g.gain.setValueAtTime(0, x); g.gain.linearRampToValueAtTime(a, x + 0.008); g.gain.exponentialRampToValueAtTime(0.0005, x + 0.05); }
    };
    // footstep, by surface
    E.step = function (t, surf, run, vol) {
      const C = E.city; if (!C) return;
      const k = { hard: [1900, 1.1, 0.05, 0.9], grass: [700, 0.7, 0.09, 0.55], gravel: [2600, 0.6, 0.11, 0.75], water: [1100, 0.9, 0.16, 0.7], soft: [900, 0.8, 0.08, 0.6] }[surf] || [1800, 1, 0.05, 0.85];
      const lvl = 0.05 * k[3] * (run ? 1.25 : 0.9) * (vol == null ? 1 : vol) * (0.85 + R() * 0.3);
      const g = G(0); g.connect(C.bus);
      const s = noiseShot(surf === 'gravel' ? PINK : PINK, t, k[2] + 0.05), bp = F('bandpass', k[0] * (0.88 + R() * 0.24), k[1]); s.connect(bp); bp.connect(g);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(lvl, t + 0.006); g.gain.exponentialRampToValueAtTime(lvl * 0.35, t + k[2] * 0.4); g.gain.exponentialRampToValueAtTime(0.0002, t + k[2]);
      if (surf === 'hard') { // heel thump
        const o = ctx.createOscillator(); o.type = 'sine'; E.nodes++; const og = G(0); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.05);
        o.connect(og); og.connect(C.bus); og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(lvl * 0.9, t + 0.004); og.gain.exponentialRampToValueAtTime(0.0002, t + 0.07); o.start(t); o.stop(t + 0.09);
        setTimeout(() => { try { og.disconnect(); } catch (_) {} }, (t - ctx.currentTime + 0.5) * 1000);
      }
      setTimeout(() => { try { g.disconnect(); } catch (_) {} }, (t - ctx.currentTime + 0.6) * 1000);
    };

    // ---------------- car
    E.buildCar = function () {
      if (E.car) return E.car;
      const K = { srcs: [], rpm: 900, gear: 0, cut: 0, run: 0 };
      K.out = G(0); K.out.connect(E.bus);
      K.eng = S(ENG, 0.6, K.srcs); K.engLP = F('lowpass', 900, 0.8); K.body = F('peaking', 190, 1.1); K.body.gain.value = 5; K.engG = G(0); K.eng.connect(K.engLP); K.engLP.connect(K.body); K.body.connect(K.engG); K.engG.connect(K.out);
      K.sub = ctx.createOscillator(); K.sub.type = 'sawtooth'; K.sub.frequency.value = 15; E.nodes++; K.subLP = F('lowpass', 140, 0.7); K.subG = G(0); K.sub.connect(K.subLP); K.subLP.connect(K.subG); K.subG.connect(K.out); K.sub.start(); K.srcs.push(K.sub);
      K.intake = S(PINK, 1, K.srcs); K.inBP = F('bandpass', 300, 2.2); K.inG = G(0); K.intake.connect(K.inBP); K.inBP.connect(K.inG); K.inG.connect(K.out);
      K.tyre = S(BROWN, 1.4, K.srcs); K.tyBP = F('bandpass', 260, 0.6); K.tyG = G(0); K.tyre.connect(K.tyBP); K.tyBP.connect(K.tyG); K.tyG.connect(K.out);
      K.wind = S(PINK, 0.85, K.srcs); K.wiBP = F('bandpass', 1100, 0.5); K.wiG = G(0); K.wind.connect(K.wiBP); K.wiBP.connect(K.wiG); K.wiG.connect(K.out);
      K.sk = S(PINK, 1, K.srcs); K.skBP = F('bandpass', 1700, 7); K.skG = G(0); K.sk.connect(K.skBP); K.skBP.connect(K.skG); K.skG.connect(K.out);
      K.skO = ctx.createOscillator(); K.skO.type = 'triangle'; K.skO.frequency.value = 1250; E.nodes++; K.skOG = G(0); K.skO.connect(K.skOG); K.skOG.connect(K.skG); K.skO.start(); K.srcs.push(K.skO);
      tc(K.out.gain, 1, ctx.currentTime, 0.05);
      E.car = K; return K;
    };
    E.stopCar = function () {
      const K = E.car; if (!K) return; E.car = null;
      const t = ctx.currentTime; tc(K.out.gain, 0, t, 0.08);
      K.srcs.forEach(s => { try { s.stop(t + 0.5); } catch (_) {} });
      setTimeout(() => { try { K.out.disconnect(); } catch (_) {} }, 700);
    };
    // starter motor whirr, then the engine catches with a small rev flare
    E.crank = function (t) {
      const K = E.buildCar(); K.startAt = t + 0.75; K.run = 0; K.offAt = 0; K.flare = 0;
      const o = ctx.createOscillator(); o.type = 'sawtooth'; E.nodes++; const lp = F('lowpass', 900, 1.2), g = G(0);
      o.frequency.setValueAtTime(170, t); for (let x = t; x < t + 0.75; x += 0.11) { o.frequency.setValueAtTime(150, x); o.frequency.linearRampToValueAtTime(205, x + 0.08); }
      o.connect(lp); lp.connect(g); g.connect(K.out);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.045, t + 0.05); g.gain.setValueAtTime(0.045, t + 0.7); g.gain.linearRampToValueAtTime(0, t + 0.82);
      o.start(t); o.stop(t + 0.9);
    };
    E.engineOff = function (t) { const K = E.car; if (!K) return; K.run = 0; K.startAt = 0; K.offAt = t; };
    // car door: open = latch click; close = deep thump + latch
    E.door = function (t, close, vol) {
      vol = vol == null ? 1 : vol; const g = G(0); g.connect(E.bus);
      const s = noiseShot(PINK, t, 0.25), bp = F('bandpass', close ? 2600 : 3200, 2.5); s.connect(bp); bp.connect(g);
      const L = 0.06 * vol; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(L * (close ? 0.6 : 0.9), t + 0.004); g.gain.exponentialRampToValueAtTime(0.0002, t + 0.04);
      if (!close) { g.gain.setValueAtTime(0, t + 0.07); g.gain.linearRampToValueAtTime(L * 0.5, t + 0.074); g.gain.exponentialRampToValueAtTime(0.0002, t + 0.11); }
      if (close) {
        const o = ctx.createOscillator(); o.type = 'sine'; E.nodes++; const og = G(0); o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.18);
        o.connect(og); og.connect(E.bus); og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(0.16 * vol, t + 0.006); og.gain.exponentialRampToValueAtTime(0.0003, t + 0.26); o.start(t); o.stop(t + 0.3);
        const s2 = noiseShot(BROWN, t, 0.2), lp = F('lowpass', 320, 0.7), g2 = G(0); s2.connect(lp); lp.connect(g2); g2.connect(E.bus);
        g2.gain.setValueAtTime(0, t); g2.gain.linearRampToValueAtTime(0.22 * vol, t + 0.005); g2.gain.exponentialRampToValueAtTime(0.0003, t + 0.16);
        setTimeout(() => { try { og.disconnect(); g2.disconnect(); } catch (_) {} }, (t - ctx.currentTime + 0.8) * 1000);
      }
      setTimeout(() => { try { g.disconnect(); } catch (_) {} }, (t - ctx.currentTime + 0.8) * 1000);
    };
    // per-update car mix. st = { u, v, th, hb, ax, gear, alphaR, alphaF, inCar, fp }
    const GT = [16, 32, 52, 75, 102.8];
    E.updateCar = function (st, now, dt) {
      const K = E.car; if (!K) return;
      const v = Math.abs(st.u || 0), th = clamp(st.th || 0, 0, 1), gi = st.gear != null ? st.gear : Math.max(0, GT.findIndex(x => v < x));
      const top = GT[Math.max(0, Math.min(GT.length - 1, gi))];
      let target = Math.max(850, 6300 * v / top);
      if (gi === 0 && v < 9) target = Math.max(target, 850 + th * (2600 - v * 120)); // clutch slip when pulling away
      if ((st.u || 0) < -0.4) target = Math.max(850, 900 + v * 260); // reverse whine range
      if (st.hb && th > 0.3) target = Math.max(target, 3800 + th * 2200); // handbrake turn, revving
      if (gi !== K.gear) { if (gi > K.gear) K.cut = now + 0.16; K.gear = gi; }
      const cut = now < K.cut;
      // starting / running state
      let runK = 1;
      if (K.startAt) { if (now < K.startAt) runK = 0; else { if (!K.run) { K.run = 1; K.flare = now; } } }
      else if (!K.run && !K.offAt) { K.run = 1; }
      if (K.offAt) runK = 0;
      if (K.flare && now - K.flare < 0.9) target = Math.max(target, 850 + 1300 * Math.sin(Math.PI * clamp((now - K.flare) / 0.9, 0, 1)));
      const tau = cut ? 0.05 : target > K.rpm ? 0.12 : 0.18;
      K.rpm += (target - K.rpm) * (1 - Math.exp(-dt / tau));
      const rpm = K.rpm, rn = clamp((rpm - 850) / 6050, 0, 1);
      const load = cut ? 0.08 : clamp(th * 0.85 + (st.ax > 0.5 ? 0.15 : 0), 0, 1);
      const over = !cut && th < 0.05 && (st.ax || 0) < -0.5 && v > 4; // lifting off: overrun
      const T = now + 0.005, k = 0.06;
      tc(K.eng.playbackRate, rpm / 1500, T, cut ? 0.03 : k);
      tc(K.sub.frequency, rpm / 30, T, k); // firing order: deep rumble
      tc(K.engLP.frequency, 380 + rpm * 0.22 + load * 2200, T, k);
      const eV = runK * (0.09 + 0.07 * rn + 0.08 * load - (over ? 0.02 : 0)) * (st.fp ? 1.0 : 0.85);
      tc(K.engG.gain, eV, T, cut ? 0.025 : 0.07);
      tc(K.subG.gain, runK * (0.05 + 0.03 * load) * (1 - rn * 0.5), T, 0.1);
      tc(K.inBP.frequency, rpm / 60 * 4.2, T, k);
      tc(K.inG.gain, runK * (load * (0.03 + 0.09 * rn) + (over ? 0.012 : 0)), T, 0.06);
      const sp = clamp(v / 45, 0, 1.6);
      tc(K.tyBP.frequency, 180 + v * 9, T, 0.15); tc(K.tyG.gain, 0.12 * Math.pow(clamp(v / 30, 0, 1.5), 1.2), T, 0.15);
      tc(K.wiBP.frequency, 700 + v * 22, T, 0.2); tc(K.wiG.gain, (st.fp ? 0.035 : 0.06) * sp * sp, T, 0.2);
      // squeal: rear slip angle, lateral slide, hard braking, handbrake
      const slipA = Math.max(Math.abs(st.alphaR || 0), Math.abs(st.alphaF || 0) * 0.8), lat = Math.abs(st.v || 0);
      let sq = v > 3 ? clamp((slipA - 0.11) / 0.22, 0, 1) : 0;
      sq = Math.max(sq, v > 4 ? clamp((lat - 2.2) / 5, 0, 1) : 0);
      if ((st.ax || 0) < -10 && v > 6) sq = Math.max(sq, clamp((-st.ax - 10) / 12, 0, 0.8));
      if (st.hb && v > 5) sq = Math.max(sq, 0.55);
      if (th > 0.8 && gi === 0 && v > 0.5 && v < 6 && st.launch) sq = Math.max(sq, 0.4);
      const jit = (Math.sin(now * 23.1) + Math.sin(now * 37.7)) * 0.5;
      tc(K.skBP.frequency, 1450 + sq * 450 + jit * 120, T, 0.03);
      tc(K.skO.frequency, 1180 + sq * 300 + jit * 90, T, 0.03);
      tc(K.skOG.gain, 0.25 * sq, T, 0.05);
      tc(K.skG.gain, 0.2 * sq * clamp(v / 12, 0.3, 1), T, sq > (K.lastSq || 0) ? 0.04 : 0.12);
      K.lastSq = sq; K.rpmOut = rpm; K.sqOut = sq;
    };

    // ---------------- jetpack
    E.jetOn = function (on) {
      if (on && !E.jet) {
        const J = { srcs: [] }; J.s = S(BROWN, 1.6, J.srcs); J.lp = F('lowpass', 500, 0.7); J.g = G(0); J.h = S(PINK, 1, J.srcs); J.hb = F('bandpass', 2400, 0.7); J.hg = G(0);
        J.s.connect(J.lp); J.lp.connect(J.g); J.h.connect(J.hb); J.hb.connect(J.hg); J.g.connect(E.bus); J.hg.connect(E.bus); E.jet = J;
      } else if (!on && E.jet) {
        const J = E.jet; E.jet = null; const t = ctx.currentTime; tc(J.g.gain, 0, t, 0.08); tc(J.hg.gain, 0, t, 0.08);
        J.srcs.forEach(s => { try { s.stop(t + 0.5); } catch (_) {} });
        setTimeout(() => { try { J.g.disconnect(); J.hg.disconnect(); } catch (_) {} }, 700);
      }
    };
    E.updateJet = function (thrust, now) {
      const J = E.jet; if (!J) return; const T = now + 0.005;
      tc(J.g.gain, 0.05 + 0.22 * thrust, T, 0.08); tc(J.lp.frequency, 350 + 900 * thrust, T, 0.08); tc(J.hg.gain, 0.012 + 0.05 * thrust, T, 0.08);
    };

    // ---------------- city mix + event scheduler. cs = { urban, road, water, alt, inCar, fp, speed }
    E.updateCity = function (cs, now, dt) {
      const C = E.city; if (!C) return;
      const T = now + 0.005;
      tc(C.out.gain, 1, T, 0.4);
      // gusts: random walk
      C.gustT -= dt; if (C.gustT <= 0) { C.gust = 0.15 + R() * (R() < 0.25 ? 1 : 0.55); C.gustT = 1.5 + R() * 4; tc(C.windP.pan, (R() - 0.5) * 1.2, T, 1.5); }
      const altK = clamp(cs.alt / 80, 0, 1);
      const urban = cs.urban, road = cs.road, water = cs.water;
      const hum = (0.05 + 0.08 * urban + 0.05 * road) * (1 - 0.35 * water) * (1 - 0.5 * altK);
      tc(C.humG.gain, hum, T, 0.8); tc(C.hissG.gain, (0.022 + 0.035 * urban + 0.05 * road) * (1 - 0.4 * water) * (1 - 0.4 * altK), T, 0.8);
      const wind = (0.025 + 0.05 * urban + 0.05 * water + 0.12 * altK) * C.gust;
      tc(C.windG.gain, wind, T, 0.9); tc(C.windBP.frequency, 380 + 520 * C.gust + 300 * altK, T, 1.2);
      // muffle while sitting in the car (first person: more)
      const mf = cs.inCar ? (cs.fp ? 650 : 1500) : 16000;
      tc(C.muffle.frequency, mf, T, 0.15);
      tc(C.eOut.gain, 0.22 * urban, T, 1);
      // water
      E.waterOn(water > 0.04 && !cs.inCarFast);
      if (C.water) {
        C.waterT -= dt;
        if (C.waterT <= 0) { // one lap of water against the quay
          C.waterT = 0.5 + R() * 1.3; const a = water * (0.10 + R() * 0.10);
          const w = C.water; w.g.gain.cancelScheduledValues(now); w.g.gain.setTargetAtTime(a, now, 0.12); w.g.gain.setTargetAtTime(a * 0.25, now + 0.35, 0.3);
          w.hg.gain.cancelScheduledValues(now); w.hg.gain.setTargetAtTime(a * 0.3, now + 0.2, 0.06); w.hg.gain.setTargetAtTime(0, now + 0.4, 0.15);
          w.bp.frequency.setTargetAtTime(500 + R() * 500, now, 0.3); w.p.pan && w.p.pan.setTargetAtTime((R() - 0.5) * 0.8, now, 0.5);
        }
      }
      // one-shots. rates per minute
      const busy = cs.inCar ? 0.6 : 1;
      const rates = {
        siren: 0.55 * (0.4 + urban) * busy, horn: 1.6 * (0.2 + road + 0.4 * urban) * busy, passBy: (cs.inCar ? 0 : 5.5 * road + 1.2 * urban),
        airBrake: 0.7 * urban * busy, gull: 5.5 * water + 0.35, wings: cs.inCar ? 0 : 0.8 * urban
      };
      for (const k in rates) {
        const r = rates[k] * dt / 60;
        if (R() < r) {
          const dist = k === 'siren' ? 0.45 + R() * 0.5 : k === 'gull' ? clamp(1 - water, 0.1, 0.85) * (0.5 + R() * 0.5) : 0.25 + R() * 0.6;
          try { E[k](now + 0.02 + R() * 0.2, dist); } catch (_) {}
          C.next[k] = (C.next[k] || 0) + 1;
        }
      }
    };
    E.stopAll = function () { E.stopCity(); E.stopCar(); E.jetOn(false); };
    return E;
  }

  W.__gtaAudio = { Engine, OFF, version: '1.2.253' };
  if (OFF.all) { W.__gtaAudio.why = 'off'; return; }
  if (W.__gtaAudioNoAuto) return; // offline harness

  // ---------------------------------------------------------------- live driver
  const ST = { awake: 0, why: 'boot', ticks: 0, ms: 0, msMax: 0, steps: 0, events: 0 };
  W.__gtaAudio.status = () => Object.assign({}, ST, E ? { nodes: E.nodes, car: !!E.car, city: !!E.city, jet: !!E.jet, rpm: E.car ? Math.round(E.car.rpmOut || 0) : 0, sq: E.car ? +(E.car.sqOut || 0).toFixed(2) : 0, water: !!(E.city && E.city.water), ev: E.city ? E.city.next : null } : {});
  let E = null, lastP = null, stepAcc = 0, prevPhase = 'idle', prevIn = 0, sense = { urban: 0, road: 0, water: 0, surf: 'hard', t: -9 };
  function getAC() { try { return (typeof AC !== 'undefined' && AC) ? AC : null; } catch (_) { return null; } }
  function getMaster() { try { return (typeof master !== 'undefined' && master) ? master : null; } catch (_) { return null; } }
  function getP() { try { return (typeof P !== 'undefined' && P) ? P : null; } catch (_) { return null; } }
  function sfxVol() { try { return (typeof SET !== 'undefined' && SET && SET.sfx != null) ? +SET.sfx : 1; } catch (_) { return 1; } }
  function surfName(s) {
    s &= 127;
    if (s === 5 || s === 6) return 'water';
    if (s === 2 || s === 3 || s === 11 || s === 4 || s === 20 || s === 16 || s === 22) return 'hard';
    if (s === 12 || s === 9 || s === 17) return 'gravel';
    if (s === 14 || s === 24 || s === 18 || s === 26) return 'soft';
    return 'grass';
  }
  // look at the map around the player twice a second: buildings, roads, the river
  function senseMap(G, x, z) {
    const M = G._map; if (!M || !M.L || !M.L.s) return;
    const s = M.L.s, bh = M.L.bh, NX = M.NX, NZ = M.NZ, C = 4;
    const ix = Math.floor(x / C), iz = Math.floor(z / C);
    const at = (i, j) => (i < 0 || j < 0 || i >= NX || j >= NZ) ? -1 : j * NX + i;
    let nb = 0, nr = 0, n = 0;
    for (let dz = -12; dz <= 12; dz += 3) for (let dx = -12; dx <= 12; dx += 3) { const k = at(ix + dx, iz + dz); if (k < 0) continue; n++; if (bh && bh[k]) nb++; const c = s[k] & 127; if (c === 2 || c === 3 || c === 11) nr++; }
    let wd = 999;
    for (let a = 0; a < 16 && wd > 0; a++) {
      const ca = Math.cos(a * 0.3927), sa = Math.sin(a * 0.3927);
      for (let r = 1; r <= 50; r += (r < 10 ? 1 : 3)) { if (r * C >= wd) break; const k = at(ix + Math.round(ca * r), iz + Math.round(sa * r)); if (k < 0) break; const c = s[k] & 127; if (c === 5 || c === 6) { wd = Math.min(wd, r * C); break; } }
    }
    const k0 = at(ix, iz);
    sense.urban = n ? clamp(nb / n * 2.2, 0, 1) : 0;
    sense.road = n ? clamp(nr / n * 3, 0, 1) : 0;
    sense.water = wd >= 999 ? 0 : clamp(1 - (wd - 16) / 170, 0, 1);
    sense.surf = k0 >= 0 ? (bh && bh[k0] ? 'hard' : surfName(s[k0])) : 'hard';
  }
  function sleep(why) {
    ST.why = why; ST.lastT = 0; if (!ST.awake) return; ST.awake = 0;
    try { E && E.stopAll(); } catch (_) {}
  }
  function tick() {
    const t0 = performance.now();
    try {
      const G = W.__gta1524, ac = getAC();
      if (!G || !G.active) return sleep('not in GTA');
      if (G.paused) return sleep('paused');
      if (document.hidden) return sleep('hidden');
      if (!ac) return sleep('no audio yet');
      if (ac.state !== 'running') return sleep('ctx ' + ac.state);
      if (sfxVol() <= 0.001) return sleep('volume 0');
      const p = getP(); if (!p) return sleep('no player');
      if (!E || E.ctx !== ac) {
        const out = getMaster() || ac.destination;
        const low = (typeof QUALITY !== 'undefined' && QUALITY === 'phone') || /Android|iPhone|Mobi/i.test(navigator.userAgent || '');
        E = Engine(ac, out, { low, seed: (Date.now() & 0xffff) + 1 });
        E.bus.gain.value = 0.9;
      }
      const pn = performance.now(), dt = clamp(ST.lastT ? (pn - ST.lastT) / 1000 : 1 / 15, 0.02, 0.5); ST.lastT = pn; // real time between ticks
      const now = ac.currentTime;
      if (!ST.awake) { ST.awake = 1; lastP = null; prevPhase = (G.enter && G.enter.phase) || 'idle'; prevIn = G.inCar ? 1 : 0; if (prevIn && !OFF.car) { E.buildCar(); } }
      ST.why = 'on';
      const c = G.car || {}, inCar = !!G.inCar, fp = G.camMode === 'fp';
      const px = inCar ? c.x : p.x, pz = inCar ? c.z : p.z, py = inCar ? c.y : p.y;
      if (now - sense.t > 0.5) { sense.t = now; try { senseMap(G, px, pz); } catch (_) {} }
      let gnd = py; try { gnd = G.heightAt(px, pz); } catch (_) {}
      const alt = Math.max(0, py - gnd - 2);
      if (!OFF.city) {
        if (!E.city) E.buildCity();
        E.updateCity({ urban: sense.urban, road: sense.road, water: sense.water, alt, inCar, fp, inCarFast: inCar && Math.abs(c.u || 0) > 25 }, now, dt);
      }
      // doors and engine start/stop from the enter/exit phases
      const ph = (G.enter && G.enter.phase) || 'idle', et = (G.enter && G.enter.t) || 0;
      if (!OFF.car) {
        if (ph !== prevPhase) {
          if (ph === 'enterAnim') { E.door(now + 0.02, false); E.door(now + Math.max(0.05, 1.12 - et), true); E.crank(now + Math.max(0.3, 1.5 - et)); }
          if (ph === 'exitAnim') { E.engineOff(now); E.door(now + 0.02, false); E.door(now + Math.max(0.05, 1.05 - et), true); }
        }
        if (inCar && !prevIn && prevPhase !== 'enterAnim' && ph !== 'enterAnim') { E.door(now + 0.02, true); E.crank(now + 0.25); }
        if (inCar || ph === 'exitAnim' || ph === 'enterAnim') { const K = E.buildCar(); E.updateCar({ u: c.u || c.speed || 0, v: c.v, th: c.th, hb: c.hb, ax: c.ax, gear: c.gear, alphaR: c.alphaR, alphaF: c.alphaF, fp, launch: 1 }, now, dt); if (K.offAt && now - K.offAt > 0.8 && !inCar) E.stopCar(); }
        else if (E.car && !E.car.offAt) { E.engineOff(now); }
        else if (E.car && now - E.car.offAt > 0.8) E.stopCar();
      }
      prevPhase = ph; prevIn = inCar ? 1 : 0;
      // jetpack thrust
      const jet = !inCar && G.jetpack && G.jetpack.on && (alt > 0.4 || (p.vy || 0) > 0.5);
      E.jetOn(!!jet);
      if (jet) E.updateJet(clamp(0.4 + (p.vy || 0) * 0.12, 0, 1), now);
      // footsteps
      if (!OFF.steps && !OFF.city && !inCar && !jet && E.city) {
        if (lastP) {
          const d = Math.hypot(p.x - lastP.x, p.z - lastP.z), v = d / dt;
          if (p.onGround !== false && v > 0.6 && v < 14 && alt < 0.6) {
            const run = v > 5, stride = run ? 1.5 : 0.8; stepAcc += d;
            if (stepAcc >= stride) { stepAcc %= stride; E.step(now + 0.01, sense.surf, run, 1); ST.steps++; }
          } else stepAcc = Math.min(stepAcc, 0.4);
        }
      }
      lastP = { x: p.x, z: p.z };
    } catch (e) { ST.err = String(e && e.message || e).slice(0, 160); }
    finally { const ms = performance.now() - t0; ST.ticks++; ST.ms += ms; if (ms > ST.msMax) ST.msMax = ms; }
  }
  // the old v1.2.205 speed buzz goes to a silent stand-in while the new engine runs
  function quietOldBuzz() {
    if (OFF.car) return;
    try {
      const G = W.__gta1524; if (!G || G._wind) return;
      const nop = { setTargetAtTime() {}, setValueAtTime() {}, value: 0 };
      G._wind = { o: { frequency: nop }, f: { frequency: nop }, g: { gain: nop }, __gtaAud: 1 };
    } catch (_) {}
  }
  setInterval(() => { quietOldBuzz(); tick(); }, 1000 / 15);
  // hidden tab: let the context rest while GlenTheftAuto is the game in play
  document.addEventListener('visibilitychange', () => {
    try {
      const G = W.__gta1524, ac = getAC(); if (!ac || !G || !G.active) return;
      if (document.hidden && ac.state === 'running') { ac.suspend(); ST.suspended = 1; }
      else if (!document.hidden && ST.suspended) { ST.suspended = 0; ac.resume(); }
    } catch (_) {}
  });
})(window);
