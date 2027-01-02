/* All moving highlights are optical samples taken from the generated starfield.
   Points travel in camera space, with the more defocused lights closer. */
(() => {
  const { min, max, sin, cos, PI, pow, sqrt, ceil, round } = Math;
  const clamp = (a) => min(1, max(0, a));
  const mix = (a, b, u) => a + (b - a) * u;
  const smooth = (a, b, t) => {
    let u = clamp((t - a) / (b - a));
    return u * u * (3 - 2 * u);
  };
  const random = (seed) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  function buffer(w, h) {
    const b = document.createElement("canvas");
    b.width = ceil(w);
    b.height = ceil(h);
    return b;
  }
  function setup(canvas, w, h, dpr) {
    canvas.width = ceil(w * dpr);
    canvas.height = ceil(h * dpr);
    const c = canvas.getContext("2d");
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.imageSmoothingEnabled = true;
    return c;
  }
  function catalogue(photo) {
    const W = photo.naturalWidth,
      H = photo.naturalHeight;
    const b = buffer(W, H),
      ctx = b.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(photo, 0, 0);
    const rgb = ctx.getImageData(0, 0, W, H).data,
      light = new Uint8Array(H * W);
    for (let i = 0; i < light.length; i++) light[i] = rgb[i * 4 + 1];
    const sources = [],
      marked = new Uint32Array(H * W),
      stack = [];
    for (let start = 0; start < light.length; start++) {
      if (light[start] < 19 || marked[start]) continue;
      let x0 = W,
        x1 = 0,
        y0 = H,
        y1 = 0,
        peak = 0,
        a = 0;
      stack.push(start);
      marked[start] = start + 1;
      while (stack.length) {
        const p = stack.pop(),
          x = p % W,
          y = (p / W) | 0;
        peak = max(peak, light[p]);
        a++;
        x0 = min(x0, x);
        x1 = max(x1, x);
        y0 = min(y0, y);
        y1 = max(y1, y);
        for (let j = -W; j <= W; j += W)
          for (let i = -1; i <= 1; i++) {
            const n = p + i + j;
            if (!marked[n] && light[n] >= 10) {
              stack.push(n);
              marked[n] = start + 1;
            }
          }
      }
      const x = 0.5 * (x0 + x1 + 1),
        y = 0.5 * (y0 + y1 + 1),
        size = max(x1 - x0 + 1, y1 - y0 + 1);
      if (size > 55 || !a) continue;
      const r = min(ceil(size * 0.7 + 3), Math.floor(min(x, y, W - x, H - y)));
      if (r < 2) continue;
      sources.push({ x: x / W, y: y / H, r, size, peak, ox: round(x - r), oy: round(y - r), id: start + 1 });
    }
    // Isolate each highlight once. Give the far halo a soft fade and leave a
    // gutter for bilinear filtering so nearby light never leaks into the crop.
    const width = 1024;
    let left = 2,
      top = 2,
      row = 0;
    for (const s of sources) {
      const n = s.r * 2;
      if (left + n + 2 > width) {
        top += row + 4;
        row = 0;
        left = 2;
      }
      s.tx = left;
      s.ty = top;
      left += n + 4;
      row = max(row, n);
    }
    const height = top + row + 2,
      atlas = buffer(width, height),
      ac = atlas.getContext("2d");
    const img = ac.createImageData(width, height),
      pixels = img.data;
    for (const s of sources) {
      const r = s.r;
      for (let y = 0; y < 2 * r; y++)
        for (let x = 0; x < 2 * r; x++) {
          const i = (s.oy + y) * W + s.ox + x;
          if (marked[i] && marked[i] !== s.id) continue;
          const d = Math.hypot(x + 0.5 - r, y + 0.5 - r) / r;
          if (d >= 0.98) continue;
          const t = 4 * ((s.ty + y) * width + s.tx + x);
          for (let k = 0; k < 3; k++) pixels[t + k] = max(0, rgb[4 * i + k] - 2);
          pixels[t + 3] = 255 * smooth(0.98, 0.52, d);
        }
    }
    ac.putImageData(img, 0, 0);
    return { sources, atlas };
  }
  class Sky {
    constructor(canvas, photo) {
      this.el = canvas;
      this.photo = photo;
      this.stars = [];
      this.camX = 0;
      this.camY = 0;
      this.px = 0;
      this.py = 0;
      this.dist = 0;
    }
    async load() {
      if (!this.photo.complete) await this.photo.decode();
      const { sources: source, atlas } = catalogue(this.photo),
        rand = random(381992);
      this.atlas = atlas;
      const small = source.filter((s) => s.size < 7 && s.peak > 48);
      const glints = source.filter((s) => s.peak > 161 && s.size > 5 && s.size < 25);
      const out = source.filter((s) => s.size > 10 && s.peak > 55 && s.peak < 182);
      const pick = (a) => a[(rand() * a.length) | 0] || source[(rand() * source.length) | 0];
      if (!source.length) return;
      const add = (s, x, y, r, alpha, depth = 0) => {
        const phase = rand() * 2 * PI,
          near = depth === 2;
        const z = 0.225 + rand() * 1.15;
        this.stars.push({
          s,
          x: x - 0.5,
          y: y - 0.45,
          z,
          alpha,
          r,
          phase,
          speed: near ? 0.0122 : depth ? 0.0086 : 0.0058,
          near,
          fx: 0.09 + rand() * 0.16,
          fy: 0.13 + rand() * 0.14,
          depth,
        });
      };
      for (const s of source) add(s, s.x, s.y, s.r, s.size >= 10 ? 0.76 : 0.98, 1);
      // Spread the original light samples through space to fill the sides
      // of the viewing frustum on wider and taller displays.
      for (let i = 0; i < 2250; i++) {
        let s = pick(small),
          x = rand(),
          y = rand();
        add(s, x, y, s.r * (0.42 + rand() * 0.6), (0.33 + rand() * 0.6) * (0.64 + y * 0.5), 0);
      }
      for (let i = 0; i < 113; i++) {
        let s = pick(glints),
          x = rand(),
          y = pow(rand(), 0.82);
        add(s, x, y, s.r * (0.4 + rand() * 0.49), 0.39 + rand() * 0.57, 1);
      }
      for (let i = 0; i < 107; i++) {
        const s = pick(out),
          y = pow(rand(), 0.76);
        add(s, rand(), y, s.r * (0.6 + rand() * 1.2), (0.055 + rand() * 0.27) * (0.59 + y * 0.5), 2);
      }
      this.draw(0, 0, 0);
      this.el.parentElement.classList.add("ready");
    }
    resize(w, h, dpr) {
      this.w = w;
      this.h = h;
      this.unit = max(0.78, min(1.6, sqrt((w * h) / 1360000)));
      this.c = setup(this.el, w, h, min(dpr, 2, sqrt(4200000 / (w * h))));
      this.c.globalCompositeOperation = "lighter";
    }
    draw(t, dt, energy) {
      const { c, w, h, unit, atlas } = this;
      if (!c || !this.stars.length) return;
      const positions = this.positions || (this.positions = []);
      positions.length = 0;
      this.dist += dt * (1 + energy * 0.82);
      const damp = 1 - Math.exp(-dt * 1.45);
      this.camX += damp * (this.px - this.camX);
      this.camY += damp * (this.py - this.camY);
      const camX = (sin(this.dist * 0.097) * 6 + this.camX * 6) * unit,
        camY = (cos(this.dist * 0.112) * 5 + this.camY * 5) * unit;
      // One pixel more: on a high resolution screen the last row is a fraction, and light would pile up in it as a white line.
      c.clearRect(0, 0, w + 1, h + 1);
      const cutoff = w < 570 ? 0.55 : 1;
      let index = 0;
      for (const p of this.stars) {
        index++;
        if (cutoff < 1 && p.depth === 0 && index % 2 === 0) continue;
        const z = 0.225 + ((((p.z - 0.225 - this.dist * p.speed) % 1.15) + 1.15) % 1.15),
          inv = 1 / z;
        const x = (p.x * w + camX + sin(t * p.fx + p.phase) * (p.near ? 5 : 2)) * inv + 0.5 * w;
        const y = (p.y * h + camY + cos(t * p.fy + p.phase) * (p.near ? 5 : 2)) * inv + 0.45 * h;
        const r = p.r * unit * (p.near ? 0.98 * inv : 0.36 + 0.65 * inv);
        if (x < -r || y < -r || x > w + r || y > h + r) continue;
        const a = smooth(0.225, 0.395, z) * smooth(1.375, 1.18, z);
        const mask = clamp((x / w - 0.5) ** 2 * 7 + (y / h - 0.445) ** 2 * 21);
        const brightness = (0.88 + 0.11 * sin(t * 0.46 + p.phase)) * (1 + energy * 0.15);
        const opacity = p.alpha * a * brightness * (0.28 + 0.72 * mask) * min(1, 1.2 * inv);
        if (opacity < 0.015) continue;
        c.globalAlpha = min(1, opacity);
        const s = p.s;
        positions.push({ x, y, a: opacity, r, id: index });
        c.drawImage(atlas, s.tx, s.ty, s.r * 2, s.r * 2, x - r, y - r, r * 2, r * 2);
      }
      c.globalAlpha = 1;
    }
  }
  function lightSprite() {
    const s = buffer(80, 80),
      c = s.getContext("2d"),
      g = c.createRadialGradient(40, 40, 0, 40, 40, 40);
    [
      [0, 1],
      [0.075, 0.89],
      [0.14, 0.51],
      [0.26, 0.2],
      [0.5, 0.057],
      [0.8, 0.009],
      [1, 0],
    ].forEach(([at, a]) => g.addColorStop(at, "rgba(255,224,156," + a + ")"));
    c.fillStyle = g;
    c.fillRect(0, 0, 80, 80);
    return s;
  }
  const sprite = lightSprite();
  const font = (size) => size + 'px "Helvetica Neue", Helvetica, Arial, sans-serif';
  function compose(str, size, width) {
    const c = buffer(1, 1).getContext("2d");
    c.font = font(size);
    const lines = [];
    let line = "";
    for (let token of str.split(/\s+/)) {
      if (c.measureText(token).width > width) {
        if (line) lines.push(line);
        line = "";
        for (const char of Array.from(token)) {
          if (c.measureText(line + char).width > width) {
            lines.push(line);
            line = "";
          }
          line += char;
        }
        continue;
      }
      const test = (line ? line + " " : "") + token;
      if (c.measureText(test).width > width && line) {
        lines.push(line);
        line = token;
      } else line = test;
    }
    if (line) lines.push(line);
    return lines;
  }
  // Read the coverage of actual glyphs once, then integrate a group of
  // independent trajectories in depth for the outgoing and returning words.
  function letters(str, size, width, seed) {
    const lines = compose(str, size, width),
      rand = random(seed),
      scale = 2;
    const lineH = size * 1.26,
      box = buffer((width + 8) * scale, (lineH * lines.length + 10) * scale);
    const bw = box.width / scale,
      bh = box.height / scale;
    const c = box.getContext("2d", { willReadFrequently: true });
    c.scale(scale, scale);
    c.font = font(size);
    c.fillStyle = "#efefed";
    c.textAlign = "center";
    c.textBaseline = "middle";
    lines.forEach((line, i) => c.fillText(line, bw / 2, bh / 2 + (i - (lines.length - 1) * 0.5) * lineH + 0.035 * size));
    const data = c.getImageData(0, 0, box.width, box.height).data;
    const particles = [];
    let area = 0;
    for (let i = 3; i < data.length; i += 4) area += data[i] / 255;
    const ratio = min(0.82, 2100 / max(1, area));
    for (let y = 0; y < box.height; y++)
      for (let x = 0; x < box.width; x++) {
        const a = data[(y * box.width + x) * 4 + 3] / 255;
        if (a < 0.15 || rand() > a * ratio) continue;
        const px = (x + 0.5) / scale - bw / 2,
          py = (y + 0.5) / scale - bh / 2;
        particles.push({
          x: px,
          y: py,
          vx: (rand() - 0.5) * width * 1.12,
          vy: (rand() - 0.5) * min(420, width * 0.76),
          vz: 0.4 + rand() * 1.9,
          size: 0.38 + rand() * 0.83,
          shine: rand(),
          p: rand(),
          phase: rand() * PI * 2,
          delay: 0.42 * rand() + (0.2 * x) / box.width,
        });
      }
    return { bitmap: box, w: bw, h: bh, particles };
  }
  class Sequence {
    constructor(el) {
      this.el = el;
      this.q = null;
    }
    resize(w, h, dpr, titleSize) {
      this.w = w;
      this.h = h;
      this.size = titleSize;
      this.c = setup(this.el, w, h, min(dpr, 2.5, sqrt(4800000 / (w * h))));
      if (this.q) this.build();
    }
    start(q, answer) {
      this.q = q;
      this.answer = answer;
      this.build();
    }
    build() {
      const aw = min(this.w * 0.88 - 6, 570);
      const qw = min(this.w * 0.88, 760);
      let q = this.q;
      if (q.length > 112)
        q = this.answer.keywords.length ? this.answer.keywords.join("   ") : Array.from(q).slice(0, 105).join("") + "…";
      this.prompt = letters(q, min(24, this.size), qw, 1553);
      this.reply = letters(this.answer.title, this.size, aw, 85481);
    }
    clear() {
      this.c.clearRect(0, 0, this.w, this.h);
      this.q = null;
      this.prompt = this.reply = null;
    }
    wording(group, fade, size, y) {
      if (fade <= 0) return;
      const c = this.c;
      c.globalAlpha = clamp(fade);
      c.drawImage(group.bitmap, -group.w * 0.5 * size, y - group.h * 0.5 * size, group.w * size, group.h * size);
    }
    dust(group, time, returning) {
      const c = this.c;
      c.fillStyle = "#fff5e5";
      for (const p of group.particles) {
        const age = returning ? time - 0.38 + p.delay : time - p.delay;
        if (age <= 0 || age >= 1.78) continue;
        const a = smooth(0, 1.77, age),
          z = 1 + p.vz * a;
        const ease = 1 - Math.pow(1 - a, 1.68),
          flow = sin(a * PI);
        const x = (p.x + p.vx * ease + 18 * flow * sin(p.phase + 2.5 * a)) / z;
        const y = (p.y + p.vy * ease + 13 * flow * cos(p.phase + 2 * a)) / z;
        const power = smooth(0, 0.31, age) * smooth(1.74, 0.81, age) * (0.4 + 0.56 * p.p);
        const r = ((returning ? 0.96 : 1.06) * p.size) / sqrt(z);
        if (p.shine > 0.925) {
          let rad = r * (p.shine > 0.989 ? 14 : 6);
          c.globalAlpha = power * 0.76;
          c.drawImage(sprite, x - rad, y - rad, 2 * rad, 2 * rad);
        }
        c.globalAlpha = power;
        c.fillRect(x - 0.5 * r, y - 0.5 * r, r, r);
      }
    }
    paint(t) {
      const c = this.c;
      c.clearRect(0, 0, this.w, this.h);
      if (!this.q || t < 0) return;
      c.save();
      c.translate(this.w * 0.5, this.h * 0.46);
      c.globalCompositeOperation = "lighter";
      if (t < 3.35) {
        const u = smooth(0.04, 0.79, t),
          v = smooth(1.14, 2.02, t);
        this.wording(this.prompt, u * (1 - v), mix(0.978, 1, u) - v * 0.029, 10 * (1 - u));
        this.dust(this.prompt, t - 0.98, false);
      }
      if (t >= 2.12) {
        this.dust(this.reply, 4.31 - t, true);
        const r = smooth(3.48, 4.48, t);
        this.wording(this.reply, r, 0.984 + 0.016 * r, 0);
      }
      c.restore();
    }
  }
  window.StarField = Sky;
  window.WordSequence = Sequence;
})();
