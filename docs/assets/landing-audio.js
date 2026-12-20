/* ChipGRID landing page: looping demo music, floating volume control, mixer, live pads and trace pulses.
   Vanilla JS, Web Audio API, no dependencies, no external requests.
   The page works without this file: the native <audio> element and the static tiles stay as the fallback. */
(function () {
  'use strict';

  var TRACKS = [
    { id: 'melodia', label: 'Melody', color: 'var(--p1)' },
    { id: 'armonia', label: 'Harmony', color: 'var(--p2)' },
    { id: 'bajo', label: 'Bass', color: 'var(--tri)' },
    { id: 'ruido', label: 'Noise', color: 'var(--noi)' },
    { id: 'samples', label: 'Samples', color: 'var(--dpcm)' }
  ];
  var IDS = TRACKS.map(function (t) { return t.id; });
  var STEM_DIR = 'assets/stems/';
  var FALLBACK_URL = 'assets/Aventura.wav';
  var FADE_SECONDS = 8;
  var DEFAULT_VOLUME = 0.5;

  /* ---- Pure helpers (also exported for tests) ---- */

  function clamp01(n) { return n < 0 ? 0 : n > 1 ? 1 : (n || 0); }

  // DAW rules: if any track is soloed only soloed tracks sound (solo wins over mute); otherwise muted tracks are silent.
  function isAudible(id, st) {
    var anySolo = IDS.some(function (k) { return st.solo[k]; });
    return anySolo ? !!st.solo[id] : !st.muted[id];
  }
  // Perceptual (squared) curve for sliders; 0 when the track is not audible.
  function trackGain(id, st) {
    if (!isAudible(id, st)) return 0;
    var v = st.vol[id] === undefined ? 1 : clamp01(st.vol[id]);
    return v * v;
  }
  function masterGain(volume, muted) { return muted ? 0 : clamp01(volume) * clamp01(volume); }

  // Position inside the loop for a time in seconds. Always returns indices in range.
  function stepPosition(time, loopSeconds, totalSteps, stepsPerBar) {
    if (!(loopSeconds > 0) || !(totalSteps > 0) || !(stepsPerBar > 0)) return { index: 0, bar: 0, step: 0 };
    var t = ((time % loopSeconds) + loopSeconds) % loopSeconds;
    var index = Math.min(totalSteps - 1, Math.floor(t / loopSeconds * totalSteps + 1e-9));
    return { index: index, bar: Math.floor(index / stepsPerBar), step: index % stepsPerBar };
  }

  function validPattern(p) {
    return !!p && typeof p.bars === 'number' && typeof p.stepsPerBar === 'number' && p.bars > 0 && p.stepsPerBar > 0 &&
      Array.isArray(p.tracks) && p.tracks.length > 0 &&
      p.tracks.every(function (t) { return t && Array.isArray(t.steps) && t.steps.length >= p.bars * p.stepsPerBar; });
  }

  var api = { isAudible: isAudible, trackGain: trackGain, masterGain: masterGain, stepPosition: stepPosition, validPattern: validPattern };
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof document === 'undefined') return;

  /* ---- Icons ---- */

  var SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"';
  var ICON = {
    on: SVG + ' class="i-on"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/></svg>',
    off: SVG + ' class="i-off"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9.5l5 5M22 9.5l-5 5"/></svg>',
    play: SVG + ' class="i-play"><path class="fill" d="M8 5v14l11-7z"/></svg>',
    pause: SVG + ' class="i-pause"><path class="fill" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>',
    phones: SVG + '><path d="M4 16v-4a8 8 0 0 1 16 0v4"/><rect x="3" y="14" width="4" height="7" rx="1.5"/><rect x="17" y="14" width="4" height="7" rx="1.5"/></svg>',
    mixer: SVG + '><path d="M6 4v16M12 4v16M18 4v16"/><circle class="fill" cx="6" cy="9" r="2.4"/><circle class="fill" cx="12" cy="15" r="2.4"/><circle class="fill" cx="18" cy="8" r="2.4"/></svg>'
  };

  function init() {
    var box = document.getElementById('player');
    var mixerEl = document.getElementById('mixer');
    var bankEl = document.getElementById('bank');
    var barsEl = document.getElementById('bars');
    var nativeAudio = box && box.querySelector('audio');
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!box || !mixerEl || !AC || !window.fetch) return; // leave the static fallback

    var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var noop = function () {};
    var st = { volume: DEFAULT_VOLUME, muted: false, wantPlay: true, solo: {}, vol: {} }; // st.muted = master mute
    var tmute = {}; // per-track mutes
    var view = { muted: tmute, solo: st.solo, vol: st.vol }; // shape expected by the pure helpers
    var phase = 'loading'; // loading | ready | error
    var mode = 'stems';    // stems | single
    var ctx = null, mix, userGain, fadeGain;
    var tracks = [];       // { id, gain }
    var startTime = 0, loopSeconds = 12.8, started = false;
    var pattern = null, live = null, gridVisible = false, raf = 0;

    try {
      var v = parseFloat(localStorage.getItem('chipgrid.volume'));
      if (isFinite(v)) st.volume = clamp01(v);
      st.muted = localStorage.getItem('chipgrid.muted') === '1';
    } catch (e) { /* storage unavailable */ }
    function savePrefs() {
      try { localStorage.setItem('chipgrid.volume', String(st.volume)); localStorage.setItem('chipgrid.muted', st.muted ? '1' : '0'); } catch (e) { /* ignore */ }
    }

    /* ---- Floating control ---- */
    var fc = document.createElement('div');
    fc.className = 'fc';
    fc.setAttribute('role', 'region');
    fc.setAttribute('aria-label', 'Music controls');
    fc.innerHTML =
      '<p class="fc-hint" role="status" hidden></p>' +
      '<div class="fc-bar">' +
        '<button type="button" class="ib" data-act="play" data-playing="false" aria-label="Play music">' + ICON.play + ICON.pause + '</button>' +
        '<button type="button" class="ib" data-act="mute" aria-pressed="false" aria-label="Mute music">' + ICON.on + ICON.off + '</button>' +
        '<input type="range" class="fc-vol" min="0" max="100" step="1" aria-label="Music volume">' +
        '<button type="button" class="ib" data-act="mixer" aria-label="Go to the track mixer">' + ICON.mixer + '</button>' +
      '</div>';
    document.body.appendChild(fc);
    var hint = fc.querySelector('.fc-hint');
    var fcVol = fc.querySelector('.fc-vol');
    var fcMute = fc.querySelector('[data-act="mute"]');
    fcVol.value = Math.round(st.volume * 100);

    /* ---- Mixer (built immediately so the layout does not jump when the audio arrives) ---- */
    mixerEl.innerHTML =
      '<div class="mx-head">' +
        '<button type="button" class="ib" data-act="play" data-playing="false" aria-label="Play music">' + ICON.play + ICON.pause + '</button>' +
        '<div class="mx-title"><strong>Mixer</strong><span>Loops forever · 150 BPM</span></div>' +
      '</div>' +
      '<ul class="mx-list"></ul>';
    var list = mixerEl.querySelector('.mx-list');
    TRACKS.forEach(function (t) {
      var li = document.createElement('li');
      li.className = 'mx-row';
      li.style.setProperty('--c', t.color);
      li.setAttribute('data-track', t.id);
      li.innerHTML =
        '<span class="mx-name">' + t.label + '</span>' +
        '<button type="button" class="ib" data-act="mute" aria-pressed="false" aria-label="Mute ' + t.label + '">' + ICON.on + ICON.off + '</button>' +
        '<button type="button" class="ib" data-act="solo" aria-pressed="false" aria-label="Solo ' + t.label + '">' + ICON.phones + '</button>' +
        '<input type="range" class="mx-vol" min="0" max="100" step="1" value="100" aria-label="' + t.label + ' volume">';
      list.appendChild(li);
    });
    mixerEl.hidden = false;
    var playBtns = Array.prototype.slice.call(document.querySelectorAll('[data-act="play"]'));

    /* ---- Audio graph ---- */
    function ensureCtx() {
      if (ctx || phase === 'error') return;
      try {
        ctx = new AC({ latencyHint: 'playback' });
      } catch (e) {
        try { ctx = new AC(); } catch (e2) { fail(); return; }
      }
      mix = ctx.createGain();
      userGain = ctx.createGain();
      fadeGain = ctx.createGain();
      userGain.gain.value = masterGain(st.volume, st.muted);
      fadeGain.gain.value = 0; // silent until the fade-in is scheduled
      mix.connect(userGain); userGain.connect(fadeGain); fadeGain.connect(ctx.destination);
      ctx.onstatechange = function () { render(); kick(); };
    }

    function decode(ab) {
      return new Promise(function (resolve, reject) {
        var p = ctx.decodeAudioData(ab, resolve, reject); // callback form for older Safari
        if (p && p.catch) p.catch(reject);
      });
    }
    function loadBuffer(url) {
      return fetch(url).then(function (r) {
        if (!r.ok) throw new Error(url + ' ' + r.status);
        return r.arrayBuffer();
      }).then(decode);
    }

    function load() {
      ensureCtx();
      if (!ctx) return;
      var patternP = fetch(STEM_DIR + 'pattern.json')
        .then(function (r) { return r.ok ? r.json() : null; })
        .catch(function () { return null; });
      Promise.all(TRACKS.map(function (t) { return loadBuffer(STEM_DIR + t.id + '.wav'); }))
        .catch(function () {
          // Stems missing or undecodable: play the full mix as one track.
          mode = 'single';
          return loadBuffer(FALLBACK_URL).then(function (b) { return [b]; });
        })
        .then(function (buffers) {
          return patternP.then(function (p) { begin(buffers, validPattern(p) ? p : null); });
        })
        .catch(fail);
    }

    function begin(buffers, pat) {
      if (started) return;
      started = true;
      pattern = pat;
      loopSeconds = buffers[0].duration;
      // All sources start at the same context time with loop = true, so they stay sample-locked forever.
      var t0 = ctx.currentTime + 0.1;
      buffers.forEach(function (buf, i) {
        var id = mode === 'stems' ? TRACKS[i].id : 'full';
        var g = ctx.createGain();
        g.gain.value = mode === 'stems' ? trackGain(id, view) : 1;
        g.connect(mix);
        var src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.connect(g);
        src.start(t0);
        tracks.push({ id: id, gain: g });
      });
      startTime = t0;
      // The fade lives on its own node so the user's volume slider never fights it. If the context is still
      // suspended (autoplay policy) currentTime is frozen, so the ramp begins when the sound really starts.
      fadeGain.gain.setValueAtTime(0.001, t0);
      fadeGain.gain.linearRampToValueAtTime(1, t0 + FADE_SECONDS);

      phase = 'ready';
      if (nativeAudio) { nativeAudio.pause(); nativeAudio.hidden = true; }
      if (mode === 'single') list.style.display = 'none';
      if (pattern) buildTiles();
      render();
      kick();
    }

    function fail() {
      phase = 'error';
      if (fc.parentNode) fc.parentNode.removeChild(fc);
      mixerEl.hidden = true;
      if (nativeAudio) nativeAudio.hidden = false;
    }

    /* ---- Autoplay policy ----
       Browsers keep a context created without a user gesture "suspended" and only let it run after the first
       user activation (pointerdown, keydown, touchend, click; scrolling does not count). Some browsers allow
       it for sites the user engages with often, so we never assume either outcome: sources are scheduled right
       away and we resume on the first activation. */
    function unlock(e) {
      if (e && e.target && e.target.closest && e.target.closest('[data-act="play"]')) return; // togglePlay handles it
      ensureCtx();
      if (!ctx || !st.wantPlay || ctx.state === 'running') return;
      var p = ctx.resume();
      if (p && p.catch) p.catch(noop);
      try { // iOS Safari wants a sound started inside the gesture
        var s = ctx.createBufferSource();
        s.buffer = ctx.createBuffer(1, 1, 22050);
        s.connect(ctx.destination);
        s.start(0);
      } catch (err) { /* ignore */ }
    }
    ['pointerdown', 'keydown', 'touchend', 'click'].forEach(function (n) {
      window.addEventListener(n, unlock, { capture: true, passive: true });
    });

    function isPlaying() { return !!ctx && ctx.state === 'running' && st.wantPlay; }
    function togglePlay() {
      ensureCtx();
      if (!ctx) return;
      var p;
      if (isPlaying()) { st.wantPlay = false; p = ctx.suspend(); }
      else { st.wantPlay = true; p = ctx.resume(); }
      if (p && p.catch) p.catch(noop);
      render();
    }

    /* ---- State -> audio ---- */
    function applyMaster() {
      if (!ctx) return;
      userGain.gain.setTargetAtTime(masterGain(st.volume, st.muted), ctx.currentTime, 0.02);
    }
    function applyTracks() {
      if (ctx && mode === 'stems') {
        tracks.forEach(function (t) { t.gain.gain.setTargetAtTime(trackGain(t.id, view), ctx.currentTime, 0.015); });
      }
    }

    /* ---- Rendering of controls ---- */
    function render() {
      var running = !!ctx && ctx.state === 'running';
      var playing = isPlaying();
      playBtns.forEach(function (b) {
        b.setAttribute('data-playing', playing ? 'true' : 'false');
        b.setAttribute('aria-label', playing ? 'Pause music' : 'Play music');
      });
      fcMute.setAttribute('aria-pressed', st.muted ? 'true' : 'false');
      fc.setAttribute('aria-busy', phase === 'loading' ? 'true' : 'false');
      var msg = '';
      if (phase === 'loading') msg = 'Loading music…';
      else if (st.wantPlay && !running) msg = 'Tap anywhere to start the music';
      if (hint.textContent !== msg) hint.textContent = msg;
      hint.hidden = !msg;

      Array.prototype.forEach.call(list.children, function (li) {
        var id = li.getAttribute('data-track');
        li.querySelector('[data-act="mute"]').setAttribute('aria-pressed', tmute[id] ? 'true' : 'false');
        li.querySelector('[data-act="solo"]').setAttribute('aria-pressed', st.solo[id] ? 'true' : 'false');
        li.classList.toggle('silent', !isAudible(id, view) || st.vol[id] === 0);
      });
      if (live) {
        live.rows.forEach(function (r) { r.el.classList.toggle('dim', !isAudible(r.id, view) || st.vol[r.id] === 0); });
      }
    }

    fc.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var act = b.getAttribute('data-act');
      if (act === 'play') togglePlay();
      else if (act === 'mute') { st.muted = !st.muted; applyMaster(); savePrefs(); render(); }
      else if (act === 'mixer') {
        mixerEl.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
        mixerEl.focus({ preventScroll: true });
      }
    });
    fcVol.addEventListener('input', function () {
      st.volume = fcVol.value / 100;
      if (st.volume > 0 && st.muted) st.muted = false;
      applyMaster(); savePrefs(); render();
    });

    mixerEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var act = b.getAttribute('data-act');
      if (act === 'play') { togglePlay(); return; }
      var id = b.closest('.mx-row').getAttribute('data-track');
      if (act === 'mute') tmute[id] = !tmute[id];
      else if (act === 'solo') st.solo[id] = !st.solo[id];
      applyTracks(); render();
    });
    mixerEl.addEventListener('input', function (e) {
      if (!e.target.classList.contains('mx-vol')) return;
      var id = e.target.closest('.mx-row').getAttribute('data-track');
      st.vol[id] = e.target.value / 100;
      applyTracks(); render();
    });

    /* ---- Live pads and trace pulses ----
       The pad rows already exist in the HTML (bar 1 of the pattern, as the static fallback). Here they are
       repainted per bar and the current step is marked; each active step sends a pulse down its trace. */
    function buildTiles() {
      if (!bankEl) return;
      var spb = pattern.stepsPerBar, bars = pattern.bars;
      var rows = [];
      TRACKS.forEach(function (def, ri) {
        var pt = pattern.tracks.filter(function (t) { return t.id === def.id; })[0];
        var unit = bankEl.querySelector('.unit[data-track="' + def.id + '"]');
        if (!pt || !unit) return;
        var padsEl = unit.querySelector('.pads');
        padsEl.textContent = '';
        var cells = [];
        for (var c = 0; c < spb; c++) {
          var cell = document.createElement('i');
          cell.style.setProperty('--col', String(c));
          padsEl.appendChild(cell);
          cells.push(cell);
        }
        rows.push({ id: def.id, el: unit, cells: cells, steps: pt.steps, pulse: unit.querySelector('.pulse'), led: unit.querySelector('.led') });
      });
      var pipEls = [];
      if (barsEl) {
        barsEl.textContent = '';
        for (var b = 0; b < bars; b++) { var s = document.createElement('span'); barsEl.appendChild(s); pipEls.push(s); }
      }
      live = { grid: bankEl, rows: rows, pips: pipEls, bar: -1, step: -1, spb: spb, bars: bars };
      paintBar(0);

      if ('IntersectionObserver' in window) {
        bankEl.classList.add('pre');
        new IntersectionObserver(function (entries) {
          entries.forEach(function (en) {
            gridVisible = en.isIntersecting;
            if (gridVisible && bankEl.classList.contains('pre')) {
              void bankEl.offsetWidth; // reflow so the staggered entrance starts from the hidden state
              bankEl.classList.remove('pre');
              bankEl.classList.add('in');
            }
          });
          kick();
        }, { threshold: 0.15 }).observe(bankEl);
      } else {
        gridVisible = true;
      }
      render();
    }

    function paintBar(bar) {
      live.bar = bar;
      live.rows.forEach(function (r) {
        for (var c = 0; c < live.spb; c++) r.cells[c].classList.toggle('on', !!r.steps[bar * live.spb + c]);
      });
      live.pips.forEach(function (p, i) { p.classList.toggle('on', i === bar); });
    }

    function restart(el, cls) {
      if (!el) return;
      el.classList.remove(cls);
      void el.offsetWidth;
      el.classList.add(cls);
    }

    function update() {
      var pos = ctx.currentTime - startTime - (ctx.outputLatency || 0);
      if (pos < 0) pos = 0;
      var p = stepPosition(pos, loopSeconds, live.bars * live.spb, live.spb);
      if (p.bar !== live.bar) paintBar(p.bar);
      if (p.step !== live.step) {
        live.rows.forEach(function (r) {
          if (live.step >= 0) r.cells[live.step].classList.remove('now');
          r.cells[p.step].classList.add('now');
          if (r.steps[p.bar * live.spb + p.step] && isAudible(r.id, view) && st.vol[r.id] !== 0) {
            restart(r.pulse, 'go');
            restart(r.led, 'hit');
          }
        });
        live.step = p.step;
      }
    }

    // Draw only while the tiles are on screen and the music is actually playing.
    function frame() {
      raf = 0;
      if (!shouldRun()) return;
      update();
      raf = requestAnimationFrame(frame);
    }
    function shouldRun() { return !!live && gridVisible && started && isPlaying(); }
    function kick() { if (!raf && shouldRun()) raf = requestAnimationFrame(frame); }

    render();
    // Start downloading after the first paint, never before.
    var idle = window.requestIdleCallback || function (f) { return setTimeout(f, 300); };
    idle(load, { timeout: 1500 });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
