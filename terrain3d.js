/* ============================================================================
   SKYHELP Terrain3D — WebGL 3D Holographic Slide-Matched Map Engine
   Renders the exact original PDF 3D artwork as interactive WebGL textures:
     - "twin"   (Slide 2): 3D river valley & cyan/emerald topographic contours
     - "relief" (Slide 5): 3D extruded emerald Bihar relief & glowing blue river
     - "agri"   (Slide 4): Twilight agricultural fields & solar relay mesh poles
   Includes GLSL micro-contrast sharpening, animated radar sweep, glowing node
   shimmer, smooth 3D perspective tilt/orbit/zoom, and 4K/8K PNG export.
   ============================================================================ */

(function (global) {
  'use strict';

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

  const THEME_SOURCES = {
    twin: 'assets/map-cyan-twin.jpg',
    relief: 'assets/map-bihar-relief.jpg',
    agri: 'assets/map-agri-mesh.jpg'
  };

  class Terrain3DEngine {
    constructor(glCanvas, worldW, worldH) {
      this.canvas = glCanvas;
      this.worldW = worldW;
      this.worldH = worldH;
      this.spanX = 11.2;
      this.spanY = 6.3; // Exact 16:9 matching original PDF renders!

      this.theme = 'twin'; // 'twin' | 'relief' | 'agri'
      this.quality = '4k'; // 'hd' | '2k' | '4k' | '8k'
      this.cameraYaw = 0.0;
      this.cameraPitch = 0.04; // Subtle live tilt looking straight into the pre-rendered 3D artwork
      this.cameraDist = 8.4;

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
      this.textures = {};
      this.images = {};
      this.prog = null;
      this.vbo = null;

      this._initContext();
      this._preloadTextures();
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

      const vsSrc = `
        attribute vec3 aPos;
        attribute vec2 aUv;
        uniform mat4 uVP;
        varying vec2 vUv;
        void main() {
          vUv = aUv;
          gl_Position = uVP * vec4(aPos, 1.0);
        }
      `;

      const fsSrc = `
        precision highp float;
        uniform sampler2D uTex;
        uniform vec2 uTexStep;
        uniform float uTime;
        uniform float uSharp;
        uniform float uRadarOn;
        varying vec2 vUv;

        void main() {
          vec3 c = texture2D(uTex, vUv).rgb;

          // Subtle unsharp-mask clarity enhancement scaled by HD/2K/4K/8K profile
          vec3 blur = (
            texture2D(uTex, vUv + vec2(uTexStep.x, 0.0)).rgb +
            texture2D(uTex, vUv - vec2(uTexStep.x, 0.0)).rgb +
            texture2D(uTex, vUv + vec2(0.0, uTexStep.y)).rgb +
            texture2D(uTex, vUv - vec2(0.0, uTexStep.y)).rgb
          ) * 0.25;
          vec3 sharp = clamp(c + (c - blur) * uSharp, 0.0, 1.0);

          // Gentle shimmer along glowing cyan/emerald river & beacon pixels
          float glowMask = smoothstep(0.55, 0.95, max(sharp.g, sharp.b));
          float shimmer = 0.94 + 0.12 * sin(uTime * 2.2 + vUv.x * 14.0 - vUv.y * 9.0);
          sharp *= mix(1.0, shimmer, glowMask * 0.45);

          // Animated holographic radar sweep ring radiating gently from center
          vec2 p = (vUv - vec2(0.5, 0.52)) * vec2(1.77, 1.0);
          float d = length(p);
          float wave = smoothstep(0.045, 0.0, abs(fract(d * 1.15 - uTime * 0.14) - 0.5)) * uRadarOn;
          sharp += vec3(0.08, 0.78, 0.96) * wave * 0.14 * (1.0 - smoothstep(0.45, 1.05, d));

          // Soft navy vignette at outer frame edges to blend seamlessly with GCS shell
          float vig = smoothstep(0.88, 0.38, length((vUv - 0.5) * vec2(1.05, 1.15)));
          sharp = mix(vec3(0.02, 0.043, 0.122), sharp, mix(0.65, 1.0, vig));

          gl_FragColor = vec4(sharp, 1.0);
        }
      `;

      const vs = this._compile(gl.VERTEX_SHADER, vsSrc);
      const fs = this._compile(gl.FRAGMENT_SHADER, fsSrc);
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
        uVP: gl.getUniformLocation(prog, 'uVP'),
        uTex: gl.getUniformLocation(prog, 'uTex'),
        uTexStep: gl.getUniformLocation(prog, 'uTexStep'),
        uTime: gl.getUniformLocation(prog, 'uTime'),
        uSharp: gl.getUniformLocation(prog, 'uSharp'),
        uRadarOn: gl.getUniformLocation(prog, 'uRadarOn')
      };

      const hx = this.spanX / 2;
      const hy = this.spanY / 2;
      // Vertical 3D-oriented plane so pre-rendered PDF perspective artwork shines cleanly without distortion
      const quad = new Float32Array([
        -hx,  hy, 0,  0, 0,
         hx,  hy, 0,  1, 0,
        -hx, -hy, 0,  0, 1,
         hx, -hy, 0,  1, 1
      ]);
      this.vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);

      this.useWebGL = true;
    }

    _compile(type, src) {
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

    _preloadTextures() {
      Object.entries(THEME_SOURCES).forEach(([key, url]) => {
        const img = new Image();
        img.onload = () => {
          this.images[key] = img;
          if (!this.useWebGL) return;
          const gl = this.gl;
          const tex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
          this.textures[key] = tex;
        };
        img.src = url;
      });
    }

    setSector(sector) {
      this.sector = sector;
    }

    setQuality(quality) {
      this.quality = quality;
      this.resize(this.cssW, this.cssH);
    }

    setTheme(theme) {
      this.theme = THEME_SOURCES[theme] ? theme : 'twin';
    }

    getCurrentImage() {
      return this.images[this.theme] || null;
    }

    _getScaleFactor() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (this.quality === 'hd') return Math.min(1.0, dpr);
      if (this.quality === '2k') return Math.max(1.4, dpr);
      if (this.quality === '4k') return Math.max(2.0, dpr);
      return 2.6;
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
      const proj = mat4Perspective(0.68, aspect, 0.2, 50);
      // Fit the 16:9 artwork nicely regardless of viewport aspect ratio
      const fitDist = Math.max(this.cameraDist, (this.spanX / (2 * Math.tan(0.34) * aspect)) * 0.92);
      const yaw = Math.max(-0.46, Math.min(0.46, this.cameraYaw));
      const pitch = Math.max(-0.34, Math.min(0.44, this.cameraPitch));
      const eye = [
        Math.sin(yaw) * Math.cos(pitch) * fitDist,
        Math.sin(pitch) * fitDist,
        Math.cos(yaw) * Math.cos(pitch) * fitDist
      ];
      const view = mat4LookAt(eye, [0, 0, 0], [0, 1, 0]);
      this.vp = mat4Mul(proj, view);
      this.vpInv = mat4Invert(this.vp);
    }

    project(wx, wy, altMeters = 0) {
      if (!this.vp) this._updateMatrices();
      const x = (wx / this.worldW - 0.5) * this.spanX;
      const y = (0.5 - wy / this.worldH) * this.spanY;
      // Lift drones slightly off the textured 3D terrain plane toward the viewer (+Z)
      const z = (altMeters / 100) * 0.68;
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

    // Raycast onto Z = 0 textured map plane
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
      const dz = farPt[2] - nearPt[2];
      if (Math.abs(dz) < 0.0001) return { wx: this.worldW / 2, wy: this.worldH / 2 };
      const t = (0 - nearPt[2]) / dz;
      const hitX = nearPt[0] + (farPt[0] - nearPt[0]) * t;
      const hitY = nearPt[1] + (farPt[1] - nearPt[1]) * t;
      return {
        wx: (hitX / this.spanX + 0.5) * this.worldW,
        wy: (0.5 - hitY / this.spanY) * this.worldH
      };
    }

    render(timeSec) {
      this._updateMatrices();
      if (!this.useWebGL) return;
      const gl = this.gl;
      gl.viewport(0, 0, this.renderW, this.renderH);
      gl.clearColor(0.019, 0.043, 0.122, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      const tex = this.textures[this.theme] || this.textures.twin;
      if (!tex) return;

      const img = this.images[this.theme] || this.images.twin;
      const sharp = this.quality === '8k' ? 0.65 : this.quality === '4k' ? 0.48 : this.quality === '2k' ? 0.30 : 0.15;

      gl.useProgram(this.prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(this.loc.uTex, 0);
      gl.uniformMatrix4fv(this.loc.uVP, false, this.vp);
      gl.uniform2f(this.loc.uTexStep, 1 / (img ? img.width : 1176), 1 / (img ? img.height : 661));
      gl.uniform1f(this.loc.uTime, timeSec);
      gl.uniform1f(this.loc.uSharp, sharp);
      gl.uniform1f(this.loc.uRadarOn, this.theme === 'agri' ? 0.4 : 1.0);

      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.enableVertexAttribArray(this.loc.aPos);
      gl.vertexAttribPointer(this.loc.aPos, 3, gl.FLOAT, false, 20, 0);
      gl.enableVertexAttribArray(this.loc.aUv);
      gl.vertexAttribPointer(this.loc.aUv, 2, gl.FLOAT, false, 20, 12);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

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

      this.renderW = prevW; this.renderH = prevH;
      this.canvas.width = prevW; this.canvas.height = prevH;
      this.render(timeSec);

      return { dataUrl: out.toDataURL('image/png'), width: safeW, height: safeH };
    }
  }

  global.Terrain3DEngine = Terrain3DEngine;
})(window);
