/* One unit square per plan. Changing the camera never changes stored positions. */
const MapEngine = (() => {
  'use strict';
  const finite = Number.isFinite;
  function point(p) {
    if (!p || !finite(p.x) || !finite(p.y)) throw new TypeError('Expected finite coordinates');
  }
  function denominator(value, scale = 1) {
    if (!finite(value) || Math.abs(value) <= 1e-12 * scale) throw new RangeError('Degenerate projection');
    return value;
  }

  // Solve for the perspective terms g,h so (1,1) lands on the third corner.
  function camera(corners) {
    if (!Array.isArray(corners) || corners.length !== 4 ||
        !corners.every(c => Array.isArray(c) && c.length === 2 && c.every(finite)))
      throw new TypeError('Expected four [x,y] corners in perimeter order');
    const [[ox,oy],[bx,by],[cx,cy],[dx,dy]] = corners;
    const u = bx-cx, v = by-cy, w = dx-cx, z = dy-cy;
    const rx = cx-bx-dx+ox, ry = cy-by-dy+oy;
    const det = denominator(u*z-v*w, Math.hypot(u,v)*Math.hypot(w,z));
    const g = (rx*z-ry*w)/det, h = (u*ry-v*rx)/det;
    if (Math.min(1+g,1+h,1+g+h) < 1e-12) throw new RangeError('Expected a convex quadrilateral');
    const a = (bx-ox)*(1+g), b = (dx-ox)*(1+h), c = (by-oy)*(1+g), d = (dy-oy)*(1+h);
    denominator(a*d-b*c, Math.hypot(a,c)*Math.hypot(b,d));
    return {ox,oy,a,b,c,d,g,h};
  }
  function project(corners, p) {
    point(p);
    const {ox,oy,a,b,c,d,g,h} = camera(corners);
    const k = denominator(1+g*p.x+h*p.y);
    return {x:ox+(a*p.x+b*p.y)/k, y:oy+(c*p.x+d*p.y)/k};
  }
  // Preserve off-floor coordinates for hit testing. Only trim floating-point dust.
  function trim(v) {
    return Math.abs(v) < 1e-12 ? 0 : Math.abs(v-1) < 1e-12 ? 1 : v;
  }
  function unproject(corners, p) {
    point(p);
    const {ox,oy,a,b,c,d,g,h} = camera(corners);
    const x = p.x-ox, y = p.y-oy;
    const u = a-x*g, v = b-x*h, w = c-y*g, z = d-y*h;
    const det = denominator(u*z-v*w, Math.hypot(u,w)*Math.hypot(v,z));
    return {x:trim((x*z-y*v)/det), y:trim((u*y-w*x)/det)};
  }

  // Explicit zero is a scope commitment. Null means no approved quantity yet.
  function summary(types, points) {
    const rows = new Map();
    for (const {id,kind,target=null} of types) {
      if (rows.has(id)) throw new Error('Duplicate placement type');
      if (target !== null && (!Number.isSafeInteger(target) || target < 0))
        throw new RangeError('Expected a nonnegative whole quantity or null');
      rows.set(id, {id,kind,target,count:0,existing:0,added:0,replaced:0});
    }
    for (const p of points) {
      const row = rows.get(p.typeId);
      if (!row) throw new Error('Unrecognized placement type');
      row.count++;
      if (row.kind !== 'equipment') continue;
      if (p.status === 'existing') row.existing++;
      else if (p.status === 'new') row.added++;
      else if (p.status === 'replace') row.replaced++;
    }
    return [...rows.values()].filter(r => r.target !== null || r.count).map(r => {
      const delta = r.target === null ? null : r.count-r.target;
      return {...r,delta,ok:delta === 0};
    });
  }
  function distribute(a,b,n) {
    if (!Number.isInteger(n) || n < 2 || n > 500) throw new RangeError('Choose 2 to 500 points');
    point(a); point(b);
    if ([a.x,a.y,b.x,b.y].some(v => v < 0 || v > 1))
      throw new RangeError('Both endpoints must lie on the plan');
    if (a.x === b.x && a.y === b.y) throw new RangeError('Choose two different endpoints');
    return Array.from({length:n}, (_,i) => {
      if (i === 0) return {x:a.x,y:a.y};
      if (i === n-1) return {x:b.x,y:b.y};
      const t = i/(n-1);
      return {x:a.x+(b.x-a.x)*t, y:a.y+(b.y-a.y)*t};
    });
  }
  // Check just the current cell and eight neighbors for close pairs.
  function clashes(points,width,height,radius) {
    if (![width,height,radius].every(finite) || width <= 0 || height <= 0 || radius < 0)
      throw new RangeError('Invalid plan dimensions or radius');
    const result = new Set(), cells = new Map();
    if (!radius) return result;
    for (const p of points) {
      point(p);
      const x = p.x*width, y = p.y*height;
      const i = Math.floor(x/radius), j = Math.floor(y/radius);
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) {
        const nearby = cells.get((i+u)+','+(j+v));
        if (nearby) for (const q of nearby) {
          if ((x-q.x)**2+(y-q.y)**2 < radius**2) {
            result.add(p.id);
            result.add(q.id);
          }
        }
      }
      const key = i+','+j;
      if (!cells.has(key)) cells.set(key,[]);
      cells.get(key).push({x,y,id:p.id});
    }
    return result;
  }
  return {project,unproject,summary,distribute,clashes};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = MapEngine;
