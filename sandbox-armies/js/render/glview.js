// Draws the scene with WebGL2. The battle's arrays go to the graphics card once
// per tick, almost untouched; blending, animation and culling happen there, so a
// frame costs about the same for 100 men or 80,000.
(function () {
  const CELL = 256;   // pixels per sheet frame
  const LOCATIONS = { state: 6, attack: 7, hurt: 8, man: 9 };

  const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
uniform vec3 uCam;   // field point in the middle, pixels per metre
uniform vec2 uHalf;  // half the view, pixels
uniform sampler2DArray uSheets;
vec4 place(vec2 p) { return vec4((p - uCam.xy) * uCam.z / uHalf * vec2(1, -1), 0, 1); }
vec2 frameUv(float frame, vec2 c) {
  return (vec2(mod(frame, 4.), floor(frame / 4.)) + .5 + c * .496) / vec2(4, 2);
}
`;

  const MEN = [`${HEAD}
layout(location=0) in float aPrevX; layout(location=1) in float aPrevY;
layout(location=2) in float aX; layout(location=3) in float aY;
layout(location=4) in float aFaceX; layout(location=5) in float aFaceY;
layout(location=6) in uint aState; // 0 fighting, 1 running away, 2 dead, 3 gone, 4 bringing arrows, 5 shield overhead
layout(location=7) in int aAttack; layout(location=8) in int aHurt;
layout(location=9) in vec2 aMan;   // sheet, radius
uniform float uNow, uBlend, uSmallest;
uniform int uPass;                 // 0 the dead, 1 shadows, 2 the living
uniform vec3 uTeam[2];
out vec2 vUv, vCorner; flat out float vLayer, vDetail, vFlash, vAlpha; flat out vec3 vTone, vFar;
const float TURN = 6.2832;
void main() {
  bool dead = aState == 2u;
  gl_Position = vec4(2, 2, 0, 1);
  if (aState == 3u || dead != (uPass == 0)) return;
  vec2 p0 = vec2(aPrevX, aPrevY), p1 = vec2(aX, aY), pos = mix(p0, p1, uBlend);
  uint u = uint(gl_InstanceID) * 2654435769u; u ^= u >> 15; u *= 0x2c1b3c6du; u ^= u >> 13;
  float h = float(u >> 16) / 65536., h2 = float(u & 65535u) / 65536.;
  float radius = aMan.y, frame = 0., angle = (h2 - .5) * .2, stretch = 1.;
  vec2 f = vec2(aFaceX, aFaceY);
  f = dot(f, f) > 0. ? normalize(f) : vec2(1, 0);
  pos += (vec2(h, h2) - .5) * radius * .4; // nobody stands exactly in line
  float speed = distance(p0, p1) * 30., age = uNow - float(aAttack);
  if (dead) { frame = 6.; angle = h * TURN; pos = p1; }
  else if (aState == 1u) {
    float stride = uNow * .1 + h;
    frame = fract(stride) < .5 ? 4. : 5.;
    angle += .28 * sin(stride * TURN);
  } else if (age >= 0. && age < 8.) {
    frame = 3.;
    pos += f * radius * .5 * sin(age / 8. * TURN / 2.); // a lunge
  } else if (aState == 5u) {
    frame = 7.;
    angle += .05 * sin(uNow * .08 + h * TURN);
  } else if (speed > .4) {
    float stride = uNow * .062 + h, q = fract(stride);
    frame = q < .25 ? 0. : q < .5 ? 1. : q < .75 ? 0. : 2.;
    angle += .1 * sin(stride * TURN);
    stretch = 1. + .05 * sin(stride * TURN * 2.);
  } else angle += .06 * sin(uNow * .05 + h * TURN);
  f = mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * f;

  vCorner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  float grow = max(1., uSmallest / (radius * uCam.z));
  float size = radius * REACH * grow * stretch * (.95 + .1 * h2);
  if (uPass == 1) pos += vec2(.3, .42) * radius * grow;
  pos += (f * vCorner.x + vec2(-f.y, f.x) * vCorner.y) * size;
  gl_Position = place(pos);

  // Far away, artwork a few pixels wide would only shimmer: use soft dots instead.
  vDetail = smoothstep(9., 20., 2. * size * uCam.z);
  vUv = frameUv(frame, vCorner);
  vLayer = aMan.x + (aState == 4u ? 2. : 0.); // the sheet with the load follows the one without
  vec4 mean = textureLod(uSheets, vec3(.5, .5, vLayer), 20.);
  vec3 team = uTeam[int(vLayer) & 1];
  vFar = mix(mean.rgb / max(mean.a, .01), team, .68);
  if (aState == 1u) vFar = mix(vFar, vec3(.93, .9, .82), .6);
  if (dead) vFar = mix(vFar, vec3(.3, .25, .18), .55);
  vTone = vec3(.89 + .22 * h) * mix(vec3(1.03, 1, .94), vec3(.97, 1, 1.05), h2);
  vAlpha = dead ? mix(.42, .85, vDetail) : 1.;
  vFlash = dead ? 0. : .55 * max(0., 1. - (uNow - float(aHurt)) / 5.);
}`, `${HEAD}
uniform int uPass;
in vec2 vUv, vCorner; flat in float vLayer, vDetail, vFlash, vAlpha; flat in vec3 vTone, vFar;
out vec4 colour;
void main() {
  vec4 art = texture(uSheets, vec3(vUv, vLayer), uPass == 1 ? 1.5 : -.5);
  float dotted = smoothstep(1.55, .6, length(vCorner) * REACH);
  if (uPass == 1) { colour = vec4(0, 0, 0, .34 * mix(dotted, art.a, vDetail)); return; }
  colour = mix(vec4(vFar, 1) * dotted, art, vDetail);
  colour.rgb = mix(colour.rgb * vTone, vec3(1, .93, .84) * colour.a, vFlash);
  colour *= vAlpha;
}`];

  const SPRITES = [`${HEAD}
layout(location=0) in vec4 aPlace; // x, y, angle, half length
layout(location=1) in vec2 aLook;  // half width, frame or -1 for a plain bar
layout(location=2) in vec4 aColour;
out vec2 vUv; out vec4 vColour; flat out float vFrame;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  vec2 f = vec2(cos(aPlace.z), sin(aPlace.z));
  gl_Position = place(aPlace.xy + f * c.x * aPlace.w + vec2(-f.y, f.x) * c.y * aLook.x);
  vUv = frameUv(max(aLook.y, 0.), c); vFrame = aLook.y;
  vColour = vec4(aColour.rgb, 1) * aColour.a;
}`, `${HEAD}
uniform float uDecor;
in vec2 vUv; in vec4 vColour; flat in float vFrame; out vec4 colour;
void main() {
  colour = vFrame < 0. ? vColour : vColour * texture(uSheets, vec3(vUv, uDecor));
  if (vFrame < 0. && vUv.x < .06 && vColour.r > 0. && vColour.a > .8) colour.rgb = vec3(.92, .88, .76) * vColour.a; // feathers
}`];

  const GROUND = [`${HEAD}
out vec2 vAt;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1.;
  gl_Position = vec4(c, 0, 1);
  vAt = c * vec2(1, -1) * uHalf / uCam.z + uCam.xy;
}`, `${HEAD}
uniform vec2 uField; uniform sampler2D uBase, uTile, uWear;
in vec2 vAt; out vec4 colour;
void main() {
  vec2 past = max(-vAt, vAt - uField);
  float beyond = max(past.x, past.y) * uCam.z; // pixels outside the field
  float blades = texture(uTile, vAt / 11.).r, broad = texture(uTile, vAt.yx / 47. + .3).r;
  vec3 c = texture(uBase, vAt / uField).rgb;
  c *= 1. + (blades - .5) * .75 + (broad - .5) * .5;
  vec2 wear = texture(uWear, vAt / uField).rg;
  float mud = smoothstep(.12, .8, wear.r * (.45 + broad * 1.1));
  c = mix(c, vec3(.52, .44, .31) * (.55 + blades * .5 + broad * .4), mud * .72);
  c = mix(c, vec3(.36, .2, .14), smoothstep(.1, 1., wear.g * (.4 + blades * 1.2)) * .5);
  c *= 1. - .16 * smoothstep(9., 0., -beyond / uCam.z); // darker toward the edge
  vec3 table = vec3(.2, .215, .17) * (1. - .35 * smoothstep(16., 0., beyond));
  vec3 rim = beyond < 1.5 ? vec3(.17, .15, .1) : vec3(.72, .66, .47);
  c = mix(c, rim, smoothstep(-.5, .5, beyond));
  colour = vec4(mix(c, table, smoothstep(3.5, 4.5, beyond)), 1);
}`];

  SA.GlView = class {
    // Throws if this browser or graphics card can't do it.
    constructor(canvas) {
      // WebGL imitated on the processor is refused: CanvasView is much faster than that.
      const gl = canvas.getContext('webgl2', {
        alpha: false, antialias: false, depth: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true
      });
      if (!gl) throw new Error('No WebGL2');
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      const card = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
      if (/swiftshader|llvmpipe|basic render/i.test(card)) throw new Error(`Only software WebGL (${card})`);
      this.gl = gl;
      this.lost = false;
      canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); this.lost = true; });
      canvas.addEventListener('webglcontextrestored', () => { this.start(); this.lost = false; });
      this.start();
    }

    start() {
      const { gl } = this;
      this.looks = SA.units.all().flatMap((unit) => this.looksOf({ unit, wears: unit.wears, shield: unit.shield }));
      this.men = this.program(MEN);
      this.sprites = this.program(SPRITES);
      this.ground = this.program(GROUND);
      this.field = this.sim = this.sheets = null; // everything must be sent again
      this.capacity = -1;
      this.buffers = this.menArray = null; // after a lost context the old ones are gone
      this.makeSheets();
      const [tile, base, wear] = [0, 1, 2].map(() => gl.createTexture());
      Object.assign(this, { tile, base, wear });
      this.empty = gl.createVertexArray();
      this.batchBuffer = gl.createBuffer();
      this.batchArray = gl.createVertexArray();
      gl.bindVertexArray(this.batchArray);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.batchBuffer);
      [[4, 0], [2, 16], [4, 24]].forEach(([size, offset], n) => {
        gl.enableVertexAttribArray(n);
        gl.vertexAttribPointer(n, size, gl.FLOAT, false, 40, offset);
        gl.vertexAttribDivisor(n, 1);
      });
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    // The sheets needed for a kind of soldier, one for each role.
    looksOf({ unit, wears, shield }) { return SA.sprites.roles(unit).map((role) => ({ unit, wears, shield, role })); }

    // Where a kind's sheets begin. Armour that is not the unit's usual gets some
    // the first time it is seen.
    lookOf(kind) {
      const find = () => this.looks.findIndex((look) => look.unit === kind.unit && look.wears === kind.wears && look.shield === kind.shield);
      if (find() < 0) {
        this.looks.push(...this.looksOf(kind));
        this.stale = true;
      }
      return find();
    }

    // A linked program with its uniforms as properties: p.uCam and so on.
    program(sources) {
      const { gl } = this;
      const id = gl.createProgram();
      sources.forEach((source, n) => {
        const shader = gl.createShader(n ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER);
        gl.shaderSource(shader, source.replaceAll('REACH', SA.sprites.REACH.toFixed(2)));
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader));
        gl.attachShader(id, shader);
      });
      gl.linkProgram(id);
      if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(id));
      const p = { id };
      const count = gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS) || 0;
      for (let n = 0; n < count; n++) {
        const { name } = gl.getActiveUniform(id, n);
        p[name.replace('[0]', '')] = gl.getUniformLocation(id, name);
      }
      gl.useProgram(id);
      ['uSheets', 'uBase', 'uTile', 'uWear'].forEach((name, unit) => { if (p[name]) gl.uniform1i(p[name], unit); });
      if (p.uTeam) gl.uniform3fv(p.uTeam, SA.teamColours.flatMap((c) => [1, 3, 5].map((k) => parseInt(c.main.slice(k, k + 2), 16) / 255)));
      if (p.uDecor) gl.uniform1f(p.uDecor, this.looks.length * 2);
      return p;
    }

    // One layer for each look in each team's colours, and one of plants and stones.
    makeSheets() {
      const { gl, looks } = this;
      const w = CELL * SA.sprites.COLUMNS;
      const h = CELL * SA.sprites.ROWS;
      gl.activeTexture(gl.TEXTURE0);
      if (this.sheets) gl.deleteTexture(this.sheets);
      this.sheets = gl.createTexture();
      this.stale = false;
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.sheets);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 11, gl.RGBA8, w, h, looks.length * 2 + 1);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      const put = (layer, canvas) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, w, h, 1, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      looks.forEach(({ unit, role, ...worn }, n) => [0, 1].forEach((team) => put(n * 2 + team, SA.sprites.unitSheet(unit, team, CELL, role, worn))));
      put(looks.length * 2, SA.sprites.decorSheet(CELL));
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }

    // Leaves the texture bound to that unit for good.
    texture(unit, texture, wrap, mipmaps) {
      const { gl } = this;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmaps ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    }

    sendField(scene) {
      const { gl } = this;
      this.field = scene.field;
      for (const [unit, texture, canvas, wrap] of [[1, this.base, scene.paint.base, gl.CLAMP_TO_EDGE], [2, this.tile, scene.paint.tile, gl.REPEAT]]) {
        this.texture(unit, texture, wrap, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
      this.texture(3, this.wear, gl.CLAMP_TO_EDGE, false);
      this.wearVersion = -1;
    }

    // Room for n men: six runs of floats, then runs of whole numbers.
    reserve(n) {
      const { gl } = this;
      for (const buffer of Object.values(this.buffers || {})) gl.deleteBuffer(buffer);
      gl.deleteVertexArray(this.menArray);
      this.sim = null;
      this.capacity = Math.max(1024, n);
      const cap = this.capacity;
      this.floats = new Float32Array(cap * 6);
      this.fixed = new Float32Array(cap * 2);
      this.menArray = gl.createVertexArray();
      gl.bindVertexArray(this.menArray);
      this.buffers = {};
      const run = (name, bytes) => {
        this.buffers[name] = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[name]);
        gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.DYNAMIC_DRAW);
      };
      const floats = (location, size, offset) => {
        gl.enableVertexAttribArray(location);
        gl.vertexAttribDivisor(location, 1);
        gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, offset);
      };
      run('floats', cap * 24);
      for (let k = 0; k < 6; k++) floats(k, 1, cap * 4 * k);
      run('man', cap * 8);
      floats(LOCATIONS.man, 2, 0);
      for (const [name, bytes, type] of [['state', 1, gl.UNSIGNED_BYTE], ['attack', 4, gl.INT], ['hurt', 4, gl.INT]]) {
        run(name, cap * bytes);
        gl.enableVertexAttribArray(LOCATIONS[name]);
        gl.vertexAttribDivisor(LOCATIONS[name], 1);
        gl.vertexAttribIPointer(LOCATIONS[name], 1, type, 0, 0);
      }
    }

    send(name, data, length) {
      const { gl } = this;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[name]);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, length);
    }

    sendMen(scene, sim) {
      const { gl } = this;
      const n = sim.count;
      if (n > this.capacity || (this.capacity > 1024 && n < this.capacity / 8)) this.reserve(n);
      if (n === 0) { this.sim = sim; return; } // a length of 0 would mean "all of it"
      if (sim !== this.sim) {
        const layers = sim.kinds.map((kind) => {
          const at = this.lookOf(kind);
          const roles = SA.sprites.roles(kind.unit);
          return [0, 1, 2, 3].map((role) => (at + roles.indexOf(role)) * 2);
        });
        if (this.stale) {
          this.makeSheets();
          gl.useProgram(this.sprites.id);
          gl.uniform1f(this.sprites.uDecor, this.looks.length * 2);
        }
        for (let i = 0; i < n; i++) {
          this.fixed[i * 2] = layers[sim.kind[i]][scene.role[i]] + sim.team[i];
          this.fixed[i * 2 + 1] = sim.radius[i];
        }
        this.send('man', this.fixed, n * 2);
      }
      this.sim = sim;
      this.version = scene.version;
      const cap = this.capacity;
      const f = this.floats;
      f.set(sim.prevX, 0);
      f.set(sim.prevY, cap);
      f.set(sim.x, cap * 2);
      f.set(sim.y, cap * 3);
      f.set(sim.faceX, cap * 4);
      f.set(sim.faceY, cap * 5);
      this.send('floats', f, cap * 6);
      this.send('state', scene.state, n);
      this.send('attack', sim.lastAttack, n);
      this.send('hurt', scene.hurt, n);
    }

    draw(scene, sim, blend) {
      const { gl } = this;
      const { camera, ratio } = scene;
      const { width, height } = gl.canvas;
      if (this.field !== scene.field) this.sendField(scene);
      if (this.wearVersion !== scene.wearVersion) {
        this.wearVersion = scene.wearVersion;
        gl.activeTexture(gl.TEXTURE3);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, this.field.w, this.field.h, 0, gl.RG, gl.UNSIGNED_BYTE, scene.wear);
      }
      if (this.sim !== sim || this.version !== scene.version) this.sendMen(scene, sim);

      gl.viewport(0, 0, width, height);
      const use = (p) => {
        gl.useProgram(p.id);
        gl.uniform3f(p.uCam, camera.x, camera.y, camera.scale * ratio);
        gl.uniform2f(p.uHalf, width / 2, height / 2);
      };
      use(this.ground);
      gl.uniform2f(this.ground.uField, this.field.w, this.field.h);
      gl.bindVertexArray(this.empty);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      use(this.sprites);
      this.drawBatch(scene.under);

      if (sim.count) {
        const { men } = this;
        use(men);
        gl.uniform1f(men.uNow, scene.now);
        gl.uniform1f(men.uBlend, blend);
        gl.uniform1f(men.uSmallest, scene.smallest * ratio);
        gl.bindVertexArray(this.menArray);
        for (let pass = sim.deathCount ? 0 : 1; pass < 3; pass++) {
          gl.uniform1i(men.uPass, pass);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, sim.count);
        }
      }

      gl.useProgram(this.sprites.id);
      this.drawBatch(scene.over);
    }

    drawBatch(batch) {
      if (!batch.count) return;
      const { gl } = this;
      gl.bindVertexArray(this.batchArray);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.batchBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, batch.data, gl.STREAM_DRAW, 0, batch.count * SA.Batch.STRIDE);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, batch.count);
    }
  };
})();
