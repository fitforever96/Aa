/* Proposal Studio • Stardust. Reversible live-page particle transition.
 * The page stays live and sharp underneath a pixel mask. Only the emitted
 * particles use a local sampling surface. Nothing is saved or uploaded. */
(() => {
  "use strict";
  const { min, max, abs, PI, cos, sin, sqrt, floor, ceil, hypot } = Math;
  const sat = (x) => max(0, min(1, x));
  function ease(a, b, x) {
    x = sat((x - a) / (b - a));
    return x * x * (3 - 2 * x);
  }
  const rng = (s) => () => (s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296;
  function canvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }
  function sample(root, w, h) {
    const img = canvas(w, h),
      c = img.getContext("2d", { willReadFrequently: true });
    const font = (style) => style.fontStyle + " " + style.fontWeight + " " + style.fontSize + " " + style.fontFamily;
    const drawText = (txt, r, style, color) => {
      if (!txt.trim()) return;
      c.font = font(style);
      c.fillStyle = color || style.color;
      c.textBaseline = "middle";
      if ("letterSpacing" in c) c.letterSpacing = style.letterSpacing === "normal" ? "0px" : style.letterSpacing;
      c.fillText(
        style.textTransform === "uppercase" ? txt.toUpperCase() : txt,
        r.left,
        r.top + r.height * 0.51,
        Math.max(1, r.width + 1),
      );
    };

    for (const el of [root, ...root.querySelectorAll("*")]) {
      if (el.closest('script,style,template,dialog:not([open]),[hidden],[data-no-dust],input[type="password"],[data-private]'))
        continue;
      if (el.ownerSVGElement) continue;
      const r = el.getBoundingClientRect();
      if (r.right <= 0 || r.bottom <= 0 || r.left > w || r.top > h || !r.width || !r.height) continue;
      const s = getComputedStyle(el);
      if (s.visibility !== "visible" || s.opacity === "0") continue;
      c.save();
      c.globalAlpha = Number(s.opacity);
      const x = r.x,
        y = r.y,
        b = r.width,
        d = r.height;
      c.beginPath();
      c.roundRect ? c.roundRect(x, y, b, d, parseFloat(s.borderTopLeftRadius) || 0) : c.rect(x, y, b, d);
      if (s.backgroundColor !== "rgba(0, 0, 0, 0)") {
        c.fillStyle = s.backgroundColor;
        c.fill();
      }
      if (parseFloat(s.borderTopWidth) > 0) {
        c.strokeStyle = s.borderTopColor;
        c.stroke();
      }
      if (el.tagName === "IMG" && el.complete && el.naturalWidth && el.currentSrc.startsWith(location.origin + "/")) {
        const mult =
          s.objectFit === "cover" ? max(b / el.naturalWidth, d / el.naturalHeight) : min(b / el.naturalWidth, d / el.naturalHeight);
        const ww = mult * el.naturalWidth,
          hh = mult * el.naturalHeight;
        c.clip();
        c.drawImage(el, x + (b - ww) / 2, y + (d - hh) / 2, ww, hh);
      } else if (el.tagName === "CANVAS" && el.width && el.height) {
        // WebGL models sometimes clear their buffer after drawing.
        try {
          c.drawImage(el, x, y, b, d);
        } catch {}
      } else if (el.tagName.toLowerCase() === "svg") {
        const v = el.viewBox.baseVal;
        if (v.width && v.height) {
          c.translate(x, y);
          c.scale(b / v.width, d / v.height);
          c.translate(-v.x, -v.y);
          c.strokeStyle = s.color;
          c.lineWidth = parseFloat(s.strokeWidth) || 1.6;
          c.lineJoin = c.lineCap = "round";
          for (const path of el.querySelectorAll("path,circle,rect,line,polyline,polygon")) {
            try {
              const n = (k) => Number(path.getAttribute(k)) || 0;
              const p = new Path2D(path.getAttribute("d") || "");
              if (path.tagName === "circle") p.arc(n("cx"), n("cy"), n("r"), 0, 2 * PI);
              if (path.tagName === "rect") p.rect(n("x"), n("y"), n("width"), n("height"));
              if (path.tagName === "line") {
                p.moveTo(n("x1"), n("y1"));
                p.lineTo(n("x2"), n("y2"));
              }
              if (path.points) Array.from(path.points).forEach((a, i) => (i ? p.lineTo(a.x, a.y) : p.moveTo(a.x, a.y)));
              c.stroke(p);
            } catch {}
          }
        }
      } else if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
        const pad = parseFloat(s.paddingLeft) || 0;
        drawText(
          el.value || el.placeholder,
          { left: x + pad, top: y, width: b - 2 * pad, height: min(d, parseFloat(s.lineHeight) || 20) },
          s,
          el.value ? s.color : "#939398",
        );
      } else {
        for (const child of el.childNodes) {
          if (child.nodeType !== 3 || !child.textContent.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(child);
          const rect = range.getBoundingClientRect();
          if (range.getClientRects().length === 1) drawText(child.textContent.trim(), rect, s);
          else
            for (const m of child.textContent.matchAll(/\S+/g)) {
              range.setStart(child, m.index);
              range.setEnd(child, m.index + m[0].length);
              drawText(m[0], range.getBoundingClientRect(), s);
            }
        }
      }
      c.restore();
    }
    return c.getImageData(0, 0, w, h).data;
  }
  function noise(seed) {
    const rand = rng(seed),
      v = Float32Array.from({ length: 65536 }, () => rand() - 0.5);
    return (x, y) => {
      const i = floor(x),
        j = floor(y),
        a = ease(0, 1, x - i),
        b = ease(0, 1, y - j),
        z = (j * 256 + i) & 65535;
      return (v[z] * (1 - a) + v[(z + 1) & 65535] * a) * (1 - b) + (v[(z + 256) & 65535] * (1 - a) + v[(z + 257) & 65535] * a) * b;
    };
  }
  // This field clocks both the per-pixel erosion and the release of light from
  // the same screen position. Interpolate a low frequency flow, add fine grain.
  function erosion(w, h) {
    const n = noise(517),
      r = rng(1804),
      grid = 6,
      cols = ceil(w / grid) + 1,
      rows = ceil(h / grid) + 1;
    const g = new Float32Array(cols * rows),
      a = new Uint8Array(w * h);
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const x = (i * grid) / w,
          y = (j * grid) / h;
        // Stardust lifts almost together. A shallow centre-out pressure front
        // lets the outlines of the controls hold for a beat before breaking up.
        const order = 0.025 + 0.54 * hypot(x - 0.5, y - 0.47);
        g[j * cols + i] =
          0.066 +
          0.874 * order +
          0.2 * n(x * 4, y * 3) +
          0.108 * n(x * 15, y * 12) +
          0.06 * n(x * 40, y * 31) +
          0.048 * n(x * 110, y * 85);
      }
    for (let y = 0; y < h; y++) {
      const j = floor(y / grid) * cols,
        b = (y % grid) / grid;
      for (let x = 0; x < w; x++) {
        const i = j + floor(x / grid),
          u = (x % grid) / grid;
        const q = (g[i] * (1 - u) + g[i + 1] * u) * (1 - b) + (g[i + cols] * (1 - u) + g[i + cols + 1] * u) * b;
        a[y * w + x] = max(1, min(254, (q + 0.145 * (r() - 0.5)) * 255));
      }
    }
    return a;
  }
  function extract(rgb, field, w, h, limit) {
    const rand = rng(789063),
      data = new Float32Array(limit * 10);
    let count = 0;
    for (let i = 0; i < w * h; i++) {
      const rr = rgb[i * 4],
        gg = rgb[i * 4 + 1],
        bb = rgb[i * 4 + 2],
        v = max(rr, gg, bb);
      const prob = min(0.94, 0.027 + max(0, v - 21) * 0.0066);
      if (rand() > prob) continue;
      let at = (count < limit ? count : floor(rand() * (count + 1))) * 10;
      count++;
      if (at >= limit * 10) continue;
      data[at] = (i % w) + 0.5;
      data[at + 1] = floor(i / w) + 0.5;
      data[at + 4] = rr / 255;
      data[at + 5] = gg / 255;
      data[at + 6] = bb / 255;
      data[at + 7] = field[i] / 255;
      data[at + 8] = rand();
      data[at + 9] = rand();
    }
    return data.subarray(0, min(count, limit) * 10);
  }
  // Plan each plume once, in CSS pixels, so Canvas and WebGL follow the
  // same paths. Nearby grains share the flow, then scatter at different
  // speeds. Assign stars to nearby endpoints to avoid cross-screen zips.
  function scatter(data, points, w, h) {
    const unit = min(w, h), cell = max(48, unit * 0.085);
    const cols = ceil(w / cell), rows = ceil(h / cell);
    const bucket = (x, y) =>
      max(0, min(rows - 1, floor(y / cell))) * cols + max(0, min(cols - 1, floor(x / cell)));
    const heads = new Int32Array(cols * rows).fill(-1);
    const next = new Int32Array(data.length / 10);
    const wind = noise(539), lift = noise(967);
    for (let i = 0; i < data.length; i += 10) {
      const x = data[i], y = data[i + 1], u = x / unit, v = y / unit;
      const seed = data[i + 8], speed = data[i + 9] % 1;
      const angle = 2 * PI * seed, r = 0.018 + 0.19 * speed * speed;
      const wx = 0.21 * wind(u * 4, v * 5) + 0.082 * wind(v * 16, u * 14);
      const wy = 0.22 * lift(u * 4, v * 5) + 0.082 * lift(v * 16, u * 14);
      // A short radial impulse under a slower, gently rising air current.
      const px = x + unit * (0.19 * (x / w - 0.5) + wx + r * cos(angle));
      const py = y + unit * (0.19 * (y / h - 0.5) + wy + r * sin(angle) - 0.065);
      data[i + 2] = px;
      data[i + 3] = py;
      data[i + 9] = speed;
      if (px < 0 || py < 0 || px > w || py > h) continue;
      const bin = bucket(px, py);
      next[i / 10] = heads[bin];
      heads[bin] = i;
    }
    for (const star of points || []) {
      let bin = bucket(star.x, star.y);
      // Low-power devices may have very few grains in an edge cell.
      if (heads[bin] < 0) {
        const col = bin % cols;
        if (col > 0 && heads[bin - 1] >= 0) bin--;
        else if (col + 1 < cols && heads[bin + 1] >= 0) bin++;
        else if (heads[bin - cols] >= 0) bin -= cols;
        else if (heads[bin + cols] >= 0) bin += cols;
        else continue;
      }
      const i = heads[bin];
      heads[bin] = next[i / 10];
      data[i + 2] = star.x;
      data[i + 3] = star.y;
      data[i + 9] += 1;
    }
  }
  const vertex = `
attribute vec4 loc;
attribute vec4 tint;
attribute vec2 seeds;
uniform vec2 size;
uniform float scale,t;
varying vec4 glow;
const float PI=3.14159265;
void main(){
 float start=.017+.477*tint.a;
 float anchor=step(1.,seeds.y);
 float k=clamp((t-start+.007)/(.945-start+.055*fract(seeds.y)),0.,1.);
 if(k<=0.||k>=1.){gl_Position=vec4(2.,2.,0.,1.);gl_PointSize=1.;glow=vec4(0.);return;}
 vec2 p=loc.xy/size-.5;
 vec2 target=loc.zw/size-.5;
 float a=seeds.x,b=fract(seeds.y);
 float f=sin(k*PI);
 float v=k*k*(3.-2.*k);
 float spin=a*6.283185;
 vec2 pos;
 float shine=smoothstep(.96,1.,b);
 float energy=f;
 float fall=(1.-k)*(1.-k);
 float drift=.62*(1.-fall*fall)+.38*v;
 float arc=4.*v*(1.-v);
 vec2 path=(target-p)*size;
 vec2 roll=vec2(-path.y,path.x)*(.5*(a-.5));
 roll.y-=min(size.x,size.y)*(.018+.022*b);
 pos=p+(path*drift+roll*arc)/size;
 float light=max(max(tint.r,tint.g),tint.b)+.30*anchor*v;
 float response=smoothstep(0.,.022,k)*(1.-smoothstep(.54+.22*a,.97+.03*b,k));
 response=mix(response,smoothstep(0.,.022,k)*(1.-smoothstep(.85,1.,k)),anchor);
 float variation=.64+.36*sin(8.*k+spin);
 float sparkle=shine*pow(.5+.5*sin(12.*k+spin),3.);
 sparkle*=.55;
 vec3 white=mix(vec3(.87,.89,.95),vec3(1.,.804,.529),.3*a+.65*shine);
 vec3 src=tint.rgb*.96+vec3(.035);
 vec3 rgb=mix(src,white*(.128+light*.8+.50*sparkle),smoothstep(.0,.45,k));
 float alpha=response*mix(.9,(.19+.55*variation+.20*shine),smoothstep(.015,.4,k));
 glow=vec4(rgb,alpha);
 gl_Position=vec4(pos.x*2.,-pos.y*2.,0.,1.);
 gl_PointSize=scale*(1.1+.75*b+sparkle*5.5+energy*(.18+.3*a));
}`;
  const fragment = `precision mediump float;
varying vec4 glow;
void main(){
 vec2 q=gl_PointCoord-.5;
 float d=dot(q,q);
 float a=(exp(-13.*d)*.87+.13*exp(-5.*d))*glow.a;
 gl_FragColor=vec4(glow.rgb*a,a*.72);
}`;
  function gpu(el) {
    const gl = el.getContext("webgl", { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true });
    if (!gl) return null;
    function program(v, f) {
      const p = gl.createProgram();
      for (const [code, type] of [
        [v, gl.VERTEX_SHADER],
        [f, gl.FRAGMENT_SHADER],
      ]) {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, code);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh));
        gl.attachShader(p, sh);
        gl.deleteShader(sh);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
      return p;
    }
    const cut = program(
      "attribute vec2 p;varying vec2 uv;void main(){uv=p*vec2(.5,-.5)+.5;gl_Position=vec4(p,0.,1.);}",
      "precision mediump float;uniform sampler2D field;uniform float t;varying vec2 uv;void main(){float a=.017+.477*texture2D(field,uv).r;gl_FragColor=vec4(0.,0.,0.,smoothstep(a-.016,a+.016,t));}",
    );
    const dust = program(vertex, fragment);
    const quad = gl.createBuffer(),
      stars = gl.createBuffer(),
      tex = gl.createTexture();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    for (const k of [gl.TEXTURE_MAG_FILTER, gl.TEXTURE_MIN_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    const at = (p, name) => gl.getUniformLocation(p, name);
    const t0 = at(cut, "t"),
      t1 = at(dust, "t");
    const pos = gl.getAttribLocation(cut, "p");
    const inputs = ["loc", "tint", "seeds"].map((s) => gl.getAttribLocation(dust, s));
    let n = 0;
    return {
      prepare(w, h, dpr, field, data) {
        el.width = ceil(w * dpr);
        el.height = ceil(h * dpr);
        gl.viewport(0, 0, el.width, el.height);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, w, h, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, field);
        gl.useProgram(dust);
        gl.uniform2f(at(dust, "size"), w, h);
        gl.uniform1f(at(dust, "scale"), dpr);
        gl.bindBuffer(gl.ARRAY_BUFFER, stars);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        n = data.length / 10;
      },
      draw(t) {
        gl.disable(gl.BLEND);
        gl.useProgram(cut);
        gl.uniform1f(t0, t);
        gl.bindBuffer(gl.ARRAY_BUFFER, quad);
        gl.enableVertexAttribArray(pos);
        gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disableVertexAttribArray(pos);
        gl.useProgram(dust);
        gl.uniform1f(t1, t);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindBuffer(gl.ARRAY_BUFFER, stars);
        inputs.forEach((a, i) => {
          gl.enableVertexAttribArray(a);
          gl.vertexAttribPointer(a, i === 2 ? 2 : 4, gl.FLOAT, false, 40, 16 * i);
        });
        gl.drawArrays(gl.POINTS, 0, n);
        inputs.forEach((a) => gl.disableVertexAttribArray(a));
      },
      release() {
        gl.deleteProgram(cut);
        gl.deleteProgram(dust);
        gl.deleteBuffer(quad);
        gl.deleteBuffer(stars);
        gl.deleteTexture(tex);
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      },
    };
  }

  // Canvas fallback retains the per-pixel mask and the same dashboard origins.
  // Its smaller particle budget keeps software-rendered browsers responsive.
  function software(el) {
    const c = el.getContext("2d");
    const film = canvas(1, 1),
      ctx = film.getContext("2d");
    let data, field, w, h, matte;
    const coverage = new Uint8ClampedArray(256);
    const pal = ["#989da6", "#d9d9d8", "#e9e4da", "#fff4da", "#ffceb3", "#f36870", "#ca183a", "#807f86"];
    return {
      prepare(W, H, dpr, mask, particles) {
        w = W;
        h = H;
        data = particles;
        field = mask;
        el.width = ceil(w * dpr);
        el.height = ceil(h * dpr);
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        film.width = w;
        film.height = h;
        matte = ctx.createImageData(w, h);
      },
      draw(t) {
        c.globalAlpha = 1;
        c.globalCompositeOperation = "source-over";
        if (t < 0.52) {
          const ch = matte.data;
          // Only 256 release times exist. Reuse each alpha for the whole frame.
          for (let i = 0; i < coverage.length; i++) coverage[i] = 255 * ease(-0.016, 0.016, t - 0.017 - (0.477 * i) / 255);
          for (let i = 0; i < field.length; i++) ch[i * 4 + 3] = coverage[field[i]];
          ctx.putImageData(matte, 0, 0);
          c.clearRect(0, 0, w, h);
          c.imageSmoothingEnabled = false;
          c.drawImage(film, 0, 0);
        } else {
          c.fillStyle = "#000";
          c.fillRect(0, 0, w, h);
        }
        c.globalCompositeOperation = "lighter";
        for (let i = 0; i < data.length; i += 10) {
          const a = data[i + 8],
            anchor = data[i + 9] >= 1,
            b = data[i + 9] % 1,
            start = 0.017 + 0.477 * data[i + 7],
            k = (t - start + 0.007) / (0.945 - start + 0.055 * b);
          if (k <= 0 || k >= 1) continue;
          const v = k * k * (3 - 2 * k);
          const x = data[i] / w - 0.5,
            y = data[i + 1] / h - 0.5;
          let xx = x, yy = y;
          const fall = (1 - k) * (1 - k);
          const drift = 0.62 * (1 - fall * fall) + 0.38 * v;
          const arc = 4 * v * (1 - v);
          const px = data[i + 2] - data[i], py = data[i + 3] - data[i + 1];
          const roll = 0.5 * (a - 0.5);
          xx += (px * drift - py * roll * arc) / w;
          yy += (py * drift + (px * roll - min(w, h) * (0.018 + 0.022 * b)) * arc) / h;
          const u = (xx + 0.5) * w, z = (yy + 0.5) * h;
          if (u < 0 || z < 0 || u > w || z > h) continue;
          const l = max(data[i + 4], data[i + 5], data[i + 6]),
            red = data[i + 4] > data[i + 5] * 1.8,
            hot = b > 0.959;
          c.fillStyle = pal[red && k < 0.36 ? (k < 0.19 ? 6 : 5) : hot ? 3 : l < 0.12 ? 7 : a > 0.5 ? 2 : 1];
          const energy = (0.61 + 0.39 * sin(8 * k + 6.28 * a)) * (0.12 + 0.7 * l + (hot ? 0.26 : 0));
          const alpha =
            ease(0, 0.022, k) *
            (1 - (anchor ? ease(0.85, 1, k) : ease(0.54 + 0.22 * a, 0.97 + 0.03 * b, k))) *
            (energy + (anchor ? 0.18 * v : 0));
          const r = 0.84 + 0.87 * b + (hot ? 0.8 : 0);
          c.globalAlpha = sat(alpha);
          c.fillRect(u - r * 0.5, z - r * 0.5, r, r);
          if (hot) {
            c.globalAlpha = alpha * 0.09;
            c.fillRect(u - r, z - r, r * 2, r * 2);
          }
        }
      },
      release() {
        data = field = matte = null;
      },
    };
  }
  class DustPass {
    constructor(root, sky, mount, update) {
      this.root = root;
      this.sky = sky;
      this.mount = mount;
      this.update = update;
      this.value = 0;
      this.running = false;
      this.cache = null;
    }
    attach() {
      this.el = canvas(1, 1);
      let backend;
      try {
        backend = gpu(this.el);
      } catch {
        this.el = canvas(1, 1);
      }
      this.isGPU = !!backend;
      this.backend = backend || software(this.el);
      this.el.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:0";
      this.el.setAttribute("aria-hidden", "true");
      this.mount.prepend(this.el);
      const node = this.el;
      node.addEventListener(
        "webglcontextlost",
        () => {
          if (this.el === node) this.finish();
        },
        { once: true },
      );
    }
    prepare(open) {
      if (!this.backend) this.attach();
      const w = this.mount.clientWidth,
        h = this.mount.clientHeight;
      if (!w || !h || w * h > 12500000) throw Error("Invalid scene size");
      const cache = this.cache;
      if (open || !cache || w !== cache.w || h !== cache.h) {
        const field = erosion(w, h);
        let rgb;
        try {
          rgb = sample(this.root, w, h);
        } catch {
          rgb = new Uint8Array(w * h * 4);
        }
        const limit = this.isGPU ? min(235000, max(67000, (w * h * 0.145) | 0)) : min(41000, max(17000, (w * h * 0.028) | 0));
        this.cache = { w, h, field, data: extract(rgb, field, w, h, limit) };
      }
      const { field, data } = this.cache;
      scatter(data, this.sky.positions, w, h);
      const dpr = min(2.5, window.devicePixelRatio || 1, sqrt(5200000 / (w * h)));
      this.backend.prepare(w, h, dpr, field, data);
      this.dim = [w, h];
    }
    go(open, complete, instant = false) {
      const active = this.running;
      cancelAnimationFrame(this.frame);
      this.end = open ? 1 : 0;
      this.complete = complete;
      if (instant || matchMedia("(prefers-reduced-motion: reduce)").matches) {
        this.finish();
        return;
      }
      try {
        if (!active) {
          this.prepare(open);
          this.value = open ? 0 : 1;
        }
      } catch {
        this.finish();
        return;
      }
      this.running = true;
      const from = this.value,
        duration = open ? 5550 : 4550,
        ms = duration * abs(this.end - from);
      let start;
      const animate = (now) => {
        if (this.dim[0] !== this.mount.clientWidth || this.dim[1] !== this.mount.clientHeight) {
          this.finish();
          return;
        }
        if (start === undefined) start = now;
        const k = ms ? sat((now - start) / ms) : 1;
        this.value = from + (this.end - from) * k;
        if (k >= 1) {
          this.finish();
          return;
        }
        try {
          this.backend.draw(this.value);
          this.update(this.value, ease(0.39, 0.955, this.value));
        } catch {
          this.finish();
          return;
        }
        this.frame = requestAnimationFrame(animate);
      };
      animate(performance.now());
    }
    finish() {
      const cb = this.complete;
      if (!cb) return;
      this.complete = null;
      cancelAnimationFrame(this.frame);
      this.running = false;
      this.value = this.end;
      this.update(this.value, this.value);
      this.el?.remove();
      this.backend?.release();
      this.backend = this.el = null;
      if (!this.end) this.cache = null;
      cb();
    }
    dispose() {
      this.complete = null;
      this.running = false;
      cancelAnimationFrame(this.frame);
      this.el?.remove();
      this.backend?.release();
      this.backend = this.el = this.cache = null;
    }
  }
  window.DustPass = DustPass;
})();
