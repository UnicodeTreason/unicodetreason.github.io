// All sound effects are synthesized with WebAudio (the original assets are
// not redistributable here). See docs/ASSUMPTIONS.md.
window.SFX = (function () {
  var ctx = null;
  var master = null;
  var muted = false;
  var windNode = null;

  function ensure() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      startWind();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function noiseBuffer(seconds) {
    var len = Math.floor(ctx.sampleRate * seconds);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  function playNoise(dur, vol, filterType, freq, q) {
    if (muted || !ensure()) return;
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer(dur);
    var g = ctx.createGain();
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    var node = src;
    if (filterType) {
      var f = ctx.createBiquadFilter();
      f.type = filterType;
      f.frequency.value = freq;
      f.Q.value = q || 1;
      src.connect(f);
      node = f;
    }
    node.connect(g);
    g.connect(master);
    src.start();
    src.stop(ctx.currentTime + dur);
  }

  function playTone(type, f0, f1, dur, vol) {
    if (muted || !ensure()) return;
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, ctx.currentTime);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), ctx.currentTime + dur);
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g);
    g.connect(master);
    o.start();
    o.stop(ctx.currentTime + dur);
  }

  function startWind() {
    // Low looping wind bed, very quiet.
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer(2);
    src.loop = true;
    var f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 300;
    var g = ctx.createGain();
    g.gain.value = 0.05;
    src.connect(f);
    f.connect(g);
    g.connect(master);
    src.start();
    windNode = { src: src, gain: g };
  }

  return {
    unlock: ensure,
    toggleMute: function () {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    isMuted: function () { return muted; },

    jump: function () { playTone('square', 220, 440, 0.12, 0.06); },
    hop: function () { playTone('square', 180, 300, 0.08, 0.05); },
    footstep: function () { playNoise(0.03, 0.02, 'lowpass', 500); },
    obstacle: function () {
      playNoise(0.08, 0.12, 'lowpass', 900);
      playTone('triangle', 160, 60, 0.12, 0.1);
    },
    windowSmash: function () {
      playNoise(0.18, 0.14, 'highpass', 2400);
      playNoise(0.1, 0.08, 'bandpass', 5200, 2);
    },
    bombLaunch: function () { playNoise(0.3, 0.08, 'bandpass', 800, 1.5); },
    bombWhistle: function () { playTone('sine', 900, 300, 0.5, 0.05); },
    bombHit: function () {
      playNoise(0.25, 0.2, 'lowpass', 400);
      playTone('sine', 120, 40, 0.3, 0.18);
    },
    explode: function () {
      playNoise(0.6, 0.3, 'lowpass', 700);
      playTone('sine', 90, 30, 0.5, 0.25);
    },
    crumble: function () {
      playNoise(1.2, 0.16, 'lowpass', 220);
      playTone('sine', 60, 35, 1.0, 0.12);
    },
    wall: function () {
      playNoise(0.15, 0.2, 'lowpass', 600);
      playTone('square', 100, 45, 0.2, 0.12);
    },
    tumble: function () { playNoise(0.12, 0.08, 'lowpass', 700); },
    death: function () { playTone('sawtooth', 300, 50, 0.5, 0.08); },
    start: function () { playTone('square', 330, 660, 0.15, 0.07); },
    dove: function () { playNoise(0.06, 0.03, 'highpass', 3000); },
  };
})();