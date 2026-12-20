/* ============================================================================
   SKYHELP Terrain3D — Zero-Dependency WebGL 3D Holographic Mapping Engine
   Slide-matched visuals:
     - "twin"   (Slide 2): Cyan/cobalt/emerald wireframe topographic terrain
     - "relief" (Slide 5): Extruded emerald Bihar slab + glowing cyan river
   Gracefully falls back to high-DPI Canvas 2D holographic rendering if WebGL
   is unavailable, and uses WebGL anti-aliased contours for crisp 4K/8K output.
   ============================================================================ */

(function (global) {
  'use strict';

  // Deterministic pseudo-noise for smooth organic ridges & hills
  function hash2(x, y) {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  }

  function valueNoise(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy);
    const b = hash2(ix + 1, iy);
    const c = hash2(ix, iy + 1);
    const d = hash2(ix + 1, iy + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  function fbm(x, y) {
    let val = 0;
    let amp = 0.55;
    let freq = 1;
    for (let i = 0; i < 4; i++) {
      val += amp * valueNoise(x * freq, y * freq);
      freq *= 2.08;
      amp *= 0.48;
    }
    return val;
  }

  function distToSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }

  function distToPolyline(px, py, pts) {
    let minD = 9999;
    for (let i = 0; i < pts.length - 1; i++) {
      const d = distToSegment(px, py, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
      if (d < minD) minD = d;
    }
    return minD;
  }

  // Minimal column-major 4x4 matrix helpers
  function mat4Perspective(fovRad, aspect, near, far) {
    const f = 1.0 / Math.tan(fovRad / 2);
    const nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0
    ]);
  }

  function mat4LookAt(eye, target, up) {
    const zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    const z0 = zx / len, z1 = zy / len, z2 = zz / len;
    const xx = up[1] * z2 - up[2] * z1;
    const xy = up[2] * z0 - up[0] * z2;
    const xz = up[0] * z1 - up[1] * z0;
    len = Math.hypot(xx, xy, xz) || 1;
    const x0 = xx / len, x1 = xy / len, x2 = xz / len;
    const y0 = z1 * x2 - z2 * x1;
    const y1 = z2 * x0 - z0 * x2;
    const y2 = z0 * x1 - z1 * x0;
    return new Float32Array([
      x0, y0, z0, 0,
      x1, y1, z1, 0,
      x2, y2, z2, 0,
      -(x0 * eye[0] + x1 * eye[1] + x2 * eye[2]),
      -(y0 * eye[0] + y1 * eye[1] + y2 * eye[2]),
      -(z0 * eye[0] + z1 * eye[1] + z2 * eye[2]),
      1
    ]);
  }

  function mat4Mul(a, b) {
    const out = new Float32Array(16);
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        out[j * 4 + i] =
          a[0 * 4 + i] * b[j * 4 + 0] +
          a[1 * 4 + i] * b[j * 4 + 1] +
          a[2 * 4 + i] * b[j * 4 + 2] +
          a[3 * 4 + i] * b[j * 4 + 3];
      }
    }
    return out;
  }

  function mat4Invert(m) {
    const inv = new Float32Array(16);
    inv[0] = m[5]*m[10]*m[15] - m[5]*m[11]*m[14] - m[9]*m[6]*m[15] + m[9]*m[7]*m[14] + m[13]*m[6]*m[11] - m[13]*m[7]*m[10];
    inv[4] = -m[4]*m[10]*m[15] + m[4]*m[11]*m[14] + m[8]*m[6]*m[15] - m[8]*m[7]*m[14] - m[12]*m[6]*m[11] + m[12]*m[7]*m[10];
    inv[8] = m[4]*m[9]*m[15] - m[4]*m[11]*m[13] - m[8]*m[5]*m[15] + m[8]*m[7]*m[13] + m[12]*m[5]*m[11] - m[12]*m[7]*m[9];
    inv[12] = -m[4]*m[9]*m[14] + m[4]*m[10]*m[13] + m[8]*m[5]*m[14] - m[8]*m[6]*m[13] - m[12]*m[5]*m[10] + m[12]*m[6]*m[9];
    inv[1] = -m[1]*m[10]*m[15] + m[1]*m[11]*m[14] + m[9]*m[2]*m[15] - m[9]*m[3]*m[14] - m[13]*m[2]*m[11] + m[13]*m[3]*m[10];
    inv[5] = m[0]*m[10]*m[15] - m[0]*m[11]*m[14] - m[8]*m[2]*m[15] + m[8]*m[3]*m[14] + m[12]*m[2]*m[11] - m[12]*m[3]*m[10];
    inv[9] = -m[0]*m[9]*m[15] + m[0]*m[11]*m[13] + m[8]*m[1]*m[15] - m[8]*m[3]*m[13] - m[12]*m[1]*m[11] + m[12]*m[3]*m[9];
    inv[13] = m[0]*m[9]*m[14] - m[0]*m[10]*m[13] - m[8]*m[1]*m[14] + m[8]*m[2]*m[13] + m[12]*m[1]*m[10] - m[12]*m[2]*m[9];
    inv[2] = m[1]*m[6]*m[15] - m[1]*m[7]*m[14] - m[5]*m[2]*m[15] + m[5]*m[3]*m[14] + m[13]*m[2]*m[7] - m[13]*m[3]*m[6];
    inv[6] = -m[0]*m[6]*m[15] + m[0]*m[7]*m[14] + m[4]*m[2]*m[15] - m[4]*m[3]*m[14] - m[12]*m[2]*m[7] + m[12]*m[3]*m[6];
    inv[10] = m[0]*m[5]*m[15] - m[0]*m[7]*m[13] - m[4]*m[1]*m[15] + m[4]*m[3]*m[13] + m[12]*m[1]*m[7] - m[12]*m[3]*m[5];
    inv[14] = -m[0]*m[5]*m[14] + m[0]*m[6]*m[13] + m[4]*m[1]*m[14] - m[4]*m[2]*m[13] - m[12]*m[1]*m[6] + m[12]*m[2]*m[5];
    inv[3] = -m[1]*m[6]*m[11] + m[1]*m[7]*m[10] + m[5]*m[2]*m[11] - m[5]*m[3]*m[10] - m[9]*m[2]*m[7] + m[9]*m[3]*m[6];
    inv[7] = m[0]*m[6]*m[11] - m[0]*m[7]*m[10] - m[4]*m[2]*m[11] + m[4]*m[3]*m[10] + m[8]*m[2]*m[7] - m[8]*m[3]*m[6];
    inv[11] = -m[0]*m[5]*m[11] + m[0]*m[7]*m[9] + m[4]*m[1]*m[11] - m[4]*m[3]*m[9] - m[8]*m[1]*m[7] + m[8]*m[3]*m[5];
    inv[15] = m[0]*m[5]*m[10] - m[0]*m[6]*m[9] - m[4]*m[1]*m[10] + m[4]*m[2]*m[9] + m[8]*m[1]*m[6] - m[8]*m[2]*m[5];
    let det = m[0]*inv[0] + m[1]*inv[4] + m[2]*inv[8] + m[3]*inv[12];
    if (!det) return null;
    det = 1 / det;
    for (let i = 0; i < 16; i++) inv[i] *= det;
    return inv;
  }

  class Terrain3DEngine {
    constructor(glCanvas, worldW, worldH) {
      this.canvas = glCanvas;
      this.worldW = worldW;
      this.worldH = worldH;
      this.spanX = 10.0;
      this.spanZ = 6.4;

      this.theme = 'twin'; // 'twin' (Slide 2 cyan contour) | 'relief' (Slide 5 emerald Bihar slab)
      this.quality = '4k'; // 'hd' | '2k' | '4k' | '8k'
      this.cameraYaw = 0.0;
      this.cameraPitch = 0.88; // radians from horizontal (1.48 = top-down 2D, 0.72 = dramatic 3D)
      this.cameraDist = 11.4;

      this.cssW = 800;
      this.cssH = 520;
      this.renderW = 800;
      this.renderH = 520;
      this.maxTexSize = 4096;

      this.vp = null;
      this.vpInv = null;
      this.sector = null;

      this.useWebGL = false;
      this.gl = null;
      this.hasDerivatives = false;
      this.prog = null;
      this.vaoVertCount = 0;
      this.skirtVertCount = 0;
      this.vbo = null;
      this.ibo = null;
      this.skirtVbo = null;
      this.skirtIbo = null;

      this._initContext();
    }

    _initContext() {
      const opts = { antialias: true, alpha: false, preserveDrawingBuffer: true };
      const gl = this.canvas.getContext('webgl', opts) || this.canvas.getContext('experimental-webgl', opts);
      if (!gl) {
        this.useWebGL = false;
        return;
      }
      this.gl = gl;
      this.maxTexSize = Math.min(8192, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096);
      this.hasDerivatives = Boolean(gl.getExtension('OES_standard_derivatives'));

      const vsSrc = `
        attribute vec3 aPos;
        attribute vec2 aUv;
        attribute float aRiver;
        attribute float aSkirt;
        uniform mat4 uVP;
        varying vec3 vWorldPos;
        varying vec2 vUv;
        varying float vHeight;
        varying float vRiver;
        varying float vSkirt;
        void main() {
          vWorldPos = aPos;
          vUv = aUv;
          vHeight = aPos.y;
          vRiver = aRiver;
          vSkirt = aSkirt;
          gl_Position = uVP * vec4(aPos, 1.0);
        }
      `;

      const derivExt = this.hasDerivatives ? '#extension GL_OES_standard_derivatives : enable\n' : '';
      const derivFn = this.hasDerivatives
        ? `float aaLine(float val, float w) { float fw = max(fwidth(val), 0.0008); return 1.0 - smoothstep(0.0, fw * w, abs(fract(val - 0.5) - 0.5)); }`
        : `float aaLine(float val, float w) { return 1.0 - smoothstep(0.0, 0.045 * w, abs(fract(val - 0.5) - 0.5)); }`;

      const fsSrc = `${derivExt}
        precision highp float;
        uniform float uTime;
        uniform float uTheme; // 0.0 = Cyan Digital Twin (Slide 2), 1.0 = Emerald Bihar Relief (Slide 5)
        varying vec3 vWorldPos;
        varying vec2 vUv;
        varying float vHeight;
        varying float vRiver;
        varying float vSkirt;
        ${derivFn}
        void main() {
          vec3 navyBg = vec3(0.019, 0.043, 0.122);
          vec3 cobalt = vec3(0.055, 0.24, 0.56);
          vec3 cyan   = vec3(0.098, 0.890, 1.000);
          vec3 emld   = vec3(0.180, 0.898, 0.616);

          // Vertical extruded slab edges
          if (vSkirt > 0.5) {
            float wallGrad = clamp((vHeight + 0.52) / 1.4, 0.0, 1.0);
            float stripe = aaLine(vHeight * 14.0, 1.1) * 0.4;
            vec3 edgeCol = mix(cobalt * 0.35, mix(cyan, emld, uTheme), wallGrad * 0.55 + stripe * 0.4);
            gl_FragColor = vec4(edgeCol * (0.45 + 0.55 * wallGrad), 1.0);
            return;
          }

          float hNorm = clamp((vHeight + 0.18) / 1.45, 0.0, 1.0);

          // High-precision topographic contour lines (razor sharp at 4K/8K!)
          float majorContour = aaLine(vHeight * 7.5, 1.35);
          float minorContour = aaLine(vHeight * 30.0, 0.95);
          float gridLine = max(aaLine(vUv.x * 16.0, 0.85), aaLine(vUv.y * 10.0, 0.85));

          // Animated radar sweep pulse radiating from Patna hub center
          float distC = length(vWorldPos.xz);
          float sweep = smoothstep(0.16, 0.0, abs(fract(distC * 0.16 - uTime * 0.22) - 0.5));
          float ring = aaLine(distC * 0.48, 0.85) * 0.18;

          // Theme 0: Cyan/Cobalt/Emerald wireframe contour map (Slide 2)
          vec3 twinBase = mix(navyBg * 1.15, cobalt * 0.48, hNorm * 0.85);
          vec3 twinContourCol = mix(cyan, emld, smoothstep(0.32, 0.88, hNorm));
          vec3 twinCol = twinBase
            + twinContourCol * (minorContour * 0.38 + majorContour * 0.92)
            + cyan * (gridLine * 0.09 + sweep * 0.24 + ring * 0.4);

          // Theme 1: Glowing Emerald 3D Bihar relief slab (Slide 5)
          vec3 relBase = mix(vec3(0.025, 0.14, 0.12), vec3(0.09, 0.56, 0.41), hNorm);
          vec3 relCol = relBase
            + emld * (minorContour * 0.24 + majorContour * 0.62)
            + cyan * (gridLine * 0.07 + sweep * 0.16 + ring);

          vec3 col = mix(twinCol, relCol, uTheme);

          // Glowing winding river channel (Ganges)
          float riverMask = smoothstep(0.28, 0.88, vRiver);
          float riverFlow = 0.86 + 0.14 * sin(vWorldPos.x * 4.5 - uTime * 2.4 + vWorldPos.z * 2.0);
          vec3 riverCol = mix(cobalt * 0.9, cyan * 1.18, riverMask) * riverFlow;
          col = mix(col, riverCol, riverMask * 0.9);

          // Subtle perimeter frame glow
          float edgeX = smoothstep(0.02, 0.0, min(vUv.x, 1.0 - vUv.x));
          float edgeY = smoothstep(0.025, 0.0, min(vUv.y, 1.0 - vUv.y));
          float border = max(edgeX, edgeY);
          col = mix(col, mix(cyan, emld, uTheme), border * 0.55);

          // Atmospheric distance fade
          float fog = smoothstep(14.0, 24.0, length(vWorldPos.xz));
          col = mix(col, navyBg, fog * 0.55);

          gl_FragColor = vec4(col, 1.0);
        }
      `;

      const vs = this._compileShader(gl.VERTEX_SHADER, vsSrc);
      const fs = this._compileShader(gl.FRAGMENT_SHADER, fsSrc);
      if (!vs || !fs) {
        this.useWebGL = false;
        return;
      }

      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        this.useWebGL = false;
        return;
      }

      this.prog = prog;
      this.loc = {
        aPos: gl.getAttribLocation(prog, 'aPos'),
        aUv: gl.getAttribLocation(prog, 'aUv'),
        aRiver: gl.getAttribLocation(prog, 'aRiver'),
        aSkirt: gl.getAttribLocation(prog, 'aSkirt'),
        uVP: gl.getUniformLocation(prog, 'uVP'),
        uTime: gl.getUniformLocation(prog, 'uTime'),
        uTheme: gl.getUniformLocation(prog, 'uTheme')
      };

      this.vbo = gl.createBuffer();
      this.ibo = gl.createBuffer();
      this.skirtVbo = gl.createBuffer();
      this.skirtIbo = gl.createBuffer();
      this.useWebGL = true;
    }

    _compileShader(type, src) {
      const gl = this.gl;
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.warn('Terrain3D shader error:', gl.getShaderInfoLog(sh));
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    }

    sampleHeight(wx, wy) {
      if (!this.sector) return 0;
      const nx = wx / this.worldW;
      const ny = wy / this.worldH;
      const seed = this.sector.seed || 1.3;

      // Multi-octave ridges higher around outer valleys, gently sloping near river basin
      const ridge = fbm(nx * 3.8 + seed, ny * 2.8 + seed * 0.7);
      const fine = fbm(nx * 10.5 - seed, ny * 8.4 + seed);
      const riverDist = distToPolyline(wx, wy, this.sector.riverPts);
      const riverCarve = Math.exp(-Math.pow(riverDist / 38, 2));

      // Border taper so slab feels sculpted like a sleek holographic relief model
      const edgeFade =
        Math.min(1, nx / 0.08) *
        Math.min(1, (1 - nx) / 0.08) *
        Math.min(1, ny / 0.09) *
        Math.min(1, (1 - ny) / 0.09);

      const ridgeBoost = this.sector.ridgeBoost || 1.0;
      const h = ((ridge * 1.15 + fine * 0.25) * ridgeBoost * (0.28 + 0.72 * edgeFade)) - riverCarve * 0.42;
      return Math.max(-0.22, h);
    }

    sampleRiver(wx, wy) {
      if (!this.sector) return 0;
      const d = distToPolyline(wx, wy, this.sector.riverPts);
      return Math.max(0, 1 - d / 26);
    }

    setSector(sector) {
      this.sector = sector;
      if (this.useWebGL) this.rebuildMesh();
    }

    setQuality(quality) {
      this.quality = quality;
      if (this.useWebGL) this.rebuildMesh();
      this.resize(this.cssW, this.cssH);
    }

    setTheme(theme) {
      this.theme = theme;
    }

    rebuildMesh() {
      const gl = this.gl;
      if (!gl || !this.sector) return;
      const highMesh = this.quality === '4k' || this.quality === '8k';
      const segX = highMesh ? 148 : 96;
      const segZ = highMesh ? 96 : 64;

      // Interleaved vertex format: x, y, z, u, v, river, skirt (7 floats)
      const verts = [];
      const indices = [];

      for (let iz = 0; iz <= segZ; iz++) {
        const v = iz / segZ;
        const wy = v * this.worldH;
        const wz = (v - 0.5) * this.spanZ;
        for (let ix = 0; ix <= segX; ix++) {
          const u = ix / segX;
          const wx = u * this.worldW;
          const x = (u - 0.5) * this.spanX;
          const h = this.sampleHeight(wx, wy);
          const riv = this.sampleRiver(wx, wy);
          verts.push(x, h, wz, u, v, riv, 0.0);
        }
      }

      const row = segX + 1;
      for (let iz = 0; iz < segZ; iz++) {
        for (let ix = 0; ix < segX; ix++) {
          const a = iz * row + ix;
          const b = a + 1;
          const c = a + row;
          const d = c + 1;
          indices.push(a, c, b, b, c, d);
        }
      }

      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
      this.vaoVertCount = indices.length;

      // Extruded vertical slab skirts along all 4 sides
      const skirtVerts = [];
      const skirtIdx = [];
      const baseY = -0.52;
      let cursor = 0;

      const addEdge = (pts) => {
        const start = cursor;
        for (let i = 0; i < pts.length; i++) {
          const [u, v] = pts[i];
          const wx = u * this.worldW;
          const wy = v * this.worldH;
          const x = (u - 0.5) * this.spanX;
          const z = (v - 0.5) * this.spanZ;
          const h = this.sampleHeight(wx, wy);
          skirtVerts.push(x, h, z, u, v, 0, 1.0);
          skirtVerts.push(x, baseY, z, u, v, 0, 1.0);
          cursor += 2;
        }
        for (let i = 0; i < pts.length - 1; i++) {
          const i0 = start + i * 2;
          skirtIdx.push(i0, i0 + 1, i0 + 2, i0 + 2, i0 + 1, i0 + 3);
        }
      };

      const north = [], south = [], west = [], east = [];
      for (let ix = 0; ix <= segX; ix++) { north.push([ix / segX, 0]); south.push([ix / segX, 1]); }
      for (let iz = 0; iz <= segZ; iz++) { west.push([0, iz / segZ]); east.push([1, iz / segZ]); }
      addEdge(north); addEdge(south); addEdge(west); addEdge(east);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.skirtVbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(skirtVerts), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.skirtIbo);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(skirtIdx), gl.STATIC_DRAW);
      this.skirtVertCount = skirtIdx.length;
    }

    _getScaleFactor() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (this.quality === 'hd') return Math.min(1.0, dpr);
      if (this.quality === '2k') return Math.max(1.4, dpr);
      if (this.quality === '4k') return Math.max(2.0, dpr);
      return 2.6; // '8k' crisp supersampled interactive profile (clamped safely below GPU max)
    }

    resize(cssW, cssH) {
      this.cssW = Math.max(300, cssW);
      this.cssH = Math.max(260, cssH);
      const sf = this._getScaleFactor();
      const maxCap = this.quality === '8k' ? Math.min(this.maxTexSize, 4096)
        : this.quality === '4k' ? Math.min(this.maxTexSize, 3840)
        : Math.min(this.maxTexSize, 2560);

      let rw = Math.round(this.cssW * sf);
      let rh = Math.round(this.cssH * sf);
      if (rw > maxCap) {
        const k = maxCap / rw;
        rw = Math.round(rw * k);
        rh = Math.round(rh * k);
      }
      this.renderW = rw;
      this.renderH = rh;
      this.canvas.width = rw;
      this.canvas.height = rh;
      if (this.gl) this.gl.viewport(0, 0, rw, rh);
    }

    getResolutionLabel() {
      const tag = this.quality.toUpperCase();
      return `${tag} · ${this.renderW}×${this.renderH}${this.useWebGL ? ' WebGL' : ' 2D'}`;
    }

    _updateMatrices() {
      const aspect = this.cssW / this.cssH;
      const proj = mat4Perspective(0.68, aspect, 0.2, 60);
      const eye = [
        Math.sin(this.cameraYaw) * Math.cos(this.cameraPitch) * this.cameraDist,
        Math.sin(this.cameraPitch) * this.cameraDist,
        Math.cos(this.cameraYaw) * Math.cos(this.cameraPitch) * this.cameraDist
      ];
      const view = mat4LookAt(eye, [0, 0.15, 0], [0, 1, 0]);
      this.vp = mat4Mul(proj, view);
      this.vpInv = mat4Invert(this.vp);
    }

    worldToGL(wx, wy, altMeters = 0) {
      const x = (wx / this.worldW - 0.5) * this.spanX;
      const z = (wy / this.worldH - 0.5) * this.spanZ;
      const groundH = this.sampleHeight(wx, wy);
      return [x, groundH + (altMeters / 100) * 1.15, z];
    }

    project(wx, wy, altMeters = 0) {
      if (!this.vp) this._updateMatrices();
      const [x, y, z] = this.worldToGL(wx, wy, altMeters);
      const m = this.vp;
      const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
      const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
      const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (cw <= 0.001) return { sx: -9999, sy: -9999, visible: false, depth: 999 };
      return {
        sx: ((cx / cw) * 0.5 + 0.5) * this.cssW,
        sy: (1 - ((cy / cw) * 0.5 + 0.5)) * this.cssH,
        visible: true,
        depth: cw
      };
    }

    // Raycast screen click onto average terrain plane (y = 0.25)
    pickWorld(sx, sy) {
      if (!this.vpInv) this._updateMatrices();
      const ndcX = (sx / this.cssW) * 2 - 1;
      const ndcY = 1 - (sy / this.cssH) * 2;
      const unproj = (z) => {
        const m = this.vpInv;
        const x = m[0]*ndcX + m[4]*ndcY + m[8]*z + m[12];
        const y = m[1]*ndcX + m[5]*ndcY + m[9]*z + m[13];
        const zz = m[2]*ndcX + m[6]*ndcY + m[10]*z + m[14];
        const w = m[3]*ndcX + m[7]*ndcY + m[11]*z + m[15];
        return [x / w, y / w, zz / w];
      };
      const nearPt = unproj(-1);
      const farPt = unproj(1);
      const dy = farPt[1] - nearPt[1];
      if (Math.abs(dy) < 0.0001) return { wx: this.worldW / 2, wy: this.worldH / 2 };
      const t = (0.25 - nearPt[1]) / dy;
      const hitX = nearPt[0] + (farPt[0] - nearPt[0]) * t;
      const hitZ = nearPt[2] + (farPt[2] - nearPt[2]) * t;
      return {
        wx: (hitX / this.spanX + 0.5) * this.worldW,
        wy: (hitZ / this.spanZ + 0.5) * this.worldH
      };
    }

    render(timeSec) {
      this._updateMatrices();
      if (!this.useWebGL) return;
      const gl = this.gl;
      gl.viewport(0, 0, this.renderW, this.renderH);
      gl.clearColor(0.019, 0.043, 0.122, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);

      gl.useProgram(this.prog);
      gl.uniformMatrix4fv(this.loc.uVP, false, this.vp);
      gl.uniform1f(this.loc.uTime, timeSec);
      gl.uniform1f(this.loc.uTheme, this.theme === 'relief' ? 1.0 : 0.0);

      const bindStride = 7 * 4;
      const drawMesh = (vbo, ibo, count) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.enableVertexAttribArray(this.loc.aPos);
        gl.vertexAttribPointer(this.loc.aPos, 3, gl.FLOAT, false, bindStride, 0);
        gl.enableVertexAttribArray(this.loc.aUv);
        gl.vertexAttribPointer(this.loc.aUv, 2, gl.FLOAT, false, bindStride, 12);
        gl.enableVertexAttribArray(this.loc.aRiver);
        gl.vertexAttribPointer(this.loc.aRiver, 1, gl.FLOAT, false, bindStride, 20);
        gl.enableVertexAttribArray(this.loc.aSkirt);
        gl.vertexAttribPointer(this.loc.aSkirt, 1, gl.FLOAT, false, bindStride, 24);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
      };

      drawMesh(this.skirtVbo, this.skirtIbo, this.skirtVertCount);
      drawMesh(this.vbo, this.ibo, this.vaoVertCount);
    }

    // Export high-resolution snapshot clamped safely to GPU limits
    captureHighResPNG(targetW, targetH, overlayCanvas, timeSec) {
      const safeW = Math.min(this.maxTexSize, targetW);
      const safeH = Math.min(this.maxTexSize, Math.round(safeW * (this.cssH / this.cssW)));
      const prevW = this.renderW, prevH = this.renderH;
      this.renderW = safeW; this.renderH = safeH;
      this.canvas.width = safeW; this.canvas.height = safeH;
      this.render(timeSec);

      const out = document.createElement('canvas');
      out.width = safeW;
      out.height = safeH;
      const octx = out.getContext('2d');
      octx.drawImage(this.canvas, 0, 0, safeW, safeH);
      if (overlayCanvas) octx.drawImage(overlayCanvas, 0, 0, safeW, safeH);

      // Restore interactive buffer size
      this.renderW = prevW; this.renderH = prevH;
      this.canvas.width = prevW; this.canvas.height = prevH;
      this.render(timeSec);

      return { dataUrl: out.toDataURL('image/png'), width: safeW, height: safeH };
    }
  }

  global.Terrain3DEngine = Terrain3DEngine;
})(window);
