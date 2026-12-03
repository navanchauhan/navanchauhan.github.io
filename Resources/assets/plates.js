/* Bookplates: places I have stood in, each cut as a little woodcut for the
 * bookplate in the sidebar. delight.js frames one, hangs the sun and moon
 * behind it and lets the hour colour it; this file only knows how to draw.
 *
 * A plate is drawn in a frame of its own: u runs 0..1 across the arch and
 * v 0..1 up from its foot. What it draws carries on past both edges, so that
 * the same drawing fills the wide header of a phone.
 *
 * They are printed light on dark, like a scratchboard: the sky is ruled and
 * bright, the land stands dark against it, and whatever the light falls on
 * is cut in cream. A few flat tints (far haze, near shadow) do the rest.
 */
(function () {
  "use strict";

  const PLATES = {};
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const between = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const span = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const trace = (points) => points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");

  function hash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return h >>> 0;
  }

  function rng(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Smooth 1-D noise, 0..1.
  function noise(random) {
    const values = Array.from({ length: 256 }, random);
    const at = (t) => {
      const i = Math.floor(t);
      const f = t - i;
      const s = f * f * (3 - 2 * f);
      return values[i & 255] * (1 - s) + values[(i + 1) & 255] * s;
    };
    return (t) => (at(t) * 2 + at(t * 2 + 17.3)) / 3;
  }

  // A line along `points` whose half-width at t (0..1) is widthAt(t).
  function ribbon(points, widthAt) {
    const n = points.length;
    if (n < 2) return "";
    let out = "";
    let back = "";
    for (let i = 0; i < n; i++) {
      const [x, y] = points[i];
      const [ax, ay] = points[Math.max(0, i - 1)];
      const [bx, by] = points[Math.min(n - 1, i + 1)];
      const length = Math.hypot(bx - ax, by - ay) || 1;
      const w = widthAt(i / (n - 1));
      const nx = (-(by - ay) / length) * w;
      const ny = ((bx - ax) / length) * w;
      out += `${i ? "L" : "M"}${(x + nx).toFixed(1)},${(y + ny).toFixed(1)}`;
      back = `L${(x - nx).toFixed(1)},${(y - ny).toFixed(1)}` + back;
    }
    return out + back + "Z";
  }

  // One cut from a to b: half-width w0 at the start, w1 in the middle, w2 at the end.
  function cut(a, b, w0, w1, w2, bow = 0) {
    const mid = between(a, b, 0.5);
    if (bow) {
      mid[0] += -(b[1] - a[1]) * bow;
      mid[1] += (b[0] - a[0]) * bow;
    }
    return ribbon([a, mid, b], (t) => (t < 0.5 ? w0 + (w1 - w0) * 2 * t : w1 + (w2 - w1) * (2 * t - 1)));
  }

  function inside([x, y], poly) {
    let hit = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i];
      const [xj, yj] = poly[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
    return hit;
  }

  // Parallel lines at `angle` across a polygon: `each` gets both ends of
  // every stretch inside it, and how far across the polygon the line lies.
  function scan(poly, angle, spacing, each) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const turned = poly.map(([x, y]) => [x * c + y * s, -x * s + y * c]);
    let lo = Infinity;
    let hi = -Infinity;
    for (const [, y] of turned) {
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    for (let y = lo + spacing * 0.5; y < hi; y += spacing) {
      const xs = [];
      for (let i = 0; i < turned.length; i++) {
        const [x0, y0] = turned[i];
        const [x1, y1] = turned[(i + 1) % turned.length];
        if (y0 <= y !== y1 <= y) xs.push(x0 + ((y - y0) / (y1 - y0)) * (x1 - x0));
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) each([xs[i] * c - y * s, xs[i] * s + y * c], [xs[i + 1] * c - y * s, xs[i + 1] * s + y * c], (y - lo) / (hi - lo));
    }
  }

  // A smooth curve through the points.
  function spline(points, detail = 8) {
    const n = points.length;
    const at = (i) => points[clamp(i, 0, n - 1)];
    const out = [];
    for (let i = 0; i < n - 1; i++) {
      const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      for (let j = 0; j < detail; j++) {
        const s = j / detail;
        const blend = (a, b, c, d) => 0.5 * (2 * b + (c - a) * s + (2 * a - 5 * b + 4 * c - d) * s * s + (3 * b - a - 3 * c + d) * s * s * s);
        out.push([blend(p0[0], p1[0], p2[0], p3[0]), blend(p0[1], p1[1], p2[1], p3[1])]);
      }
    }
    out.push(points[n - 1]);
    return out;
  }

  // The height of a line of [x, y] points at x.
  function heightAt(points, x) {
    for (let i = 1; i < points.length; i++) {
      if (points[i][0] >= x) {
        const [x0, y0] = points[i - 1];
        const [x1, y1] = points[i];
        return x1 === x0 ? y1 : y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
      }
    }
    return points[points.length - 1][1];
  }

  const LUMP = [[0, 0, 30, 8], [-14, -6, 16, 8], [10, -9, 20, 11], [30, -2, 14, 6]];

  /* env: { svg(name, attrs, parent), sky, land, frame: { x, W, foot, H, left,
   * right, top, k }, compact, paper, cream, lit, id }. Returns the route the
   * reading trail takes across the plate, as points. */
  function render(name, env) {
    const spec = PLATES[name];
    if (!spec) return null;
    const f = env.frame;
    const k = f.k;
    const svg = env.svg;
    const U = (u) => f.x + u * f.W;
    const V = (v) => f.foot - v * f.H;
    const P = (points) => points.map(([u, v]) => [U(u), V(v)]);
    const R = rng(hash(name));
    const N = noise(rng(hash(name) + 7));
    const seen = (x) => x > f.left - 8 && x < f.right + 8;
    const ink = env.cream;
    const paper = env.paper;
    const mix = (a, b, percent) => `color-mix(in srgb, ${a}, ${b} ${percent}%)`;
    const shade = (colour, percent) => mix(colour, "#04141d", percent);
    const tone = {
      ink,
      paper,
      haze: mix(paper, ink, 20), // the farthest range
      far: mix(paper, ink, 9),
      near: shade(paper, 20),
      dark: shade(paper, 38),
      deep: shade(paper, 55),
      pale: mix(paper, ink, 36), // half lights
      lit: mix(paper, env.lit || ink, 66), // where the sun falls; warms at dusk
      sun: env.lit || ink,
      clay: mix(env.lit || ink, "#d0603a", 52), // the second ink: sandstone, ironwork
    };
    let group = env.land;
    let clips = 0;
    const paint = (d, colour, opacity) => (d ? svg("path", Object.assign({ d, style: `fill:${colour}` }, opacity == null || opacity === 1 ? {} : { opacity }), group) : null);

    const dash = (a, b, w, run, rest, keep) => {
      const length = span(a, b);
      if (!run) return seen((a[0] + b[0]) / 2) || seen(a[0]) || seen(b[0]) ? cut(a, b, w * 0.4, w, w * 0.4) : "";
      let d = "";
      let at = 0;
      while (at < length) {
        const end = Math.min(length, at + (run[0] + R() * (run[1] - run[0])) * k);
        const mid = between(a, b, (at + end) / 2 / length);
        if (end - at > 1.2 && seen(mid[0]) && (!keep || keep(mid))) d += cut(between(a, b, at / length), between(a, b, end / length), w * 0.3, w, w * 0.2);
        at = end + (rest[0] + R() * (rest[1] - rest[0])) * k;
      }
      return d;
    };

    const t = {
      U,
      V,
      P,
      W: f.W,
      H: f.H,
      k,
      R,
      N,
      left: f.left,
      right: f.right,
      compact: Boolean(env.compact),
      tone,
      seen,
      cut,
      ribbon,
      inside,
      trace,
      between,
      span,
      at: heightAt,
      mix,
      shade,

      // A smooth curve through [u, v] points, as pixels.
      S: (points, detail) => spline(P(points), detail),
      spline,

      // A flat tint. Pass several outlines to cut holes (even-odd).
      fill(points, colour, opacity) {
        const rings = Array.isArray(points[0][0]) ? points : [points];
        const d = rings.map((ring) => trace(ring) + "Z").join("");
        return svg("path", Object.assign({ d, style: `fill:${colour}`, "fill-rule": "evenodd" }, opacity == null ? {} : { opacity }), group);
      },
      // A drawn line of half-width w; `taper` thins it to nothing at both ends.
      edge(points, w = 0.45, colour = ink, o = {}) {
        const width = o.taper ? (s) => w * k * Math.pow(Math.sin(Math.PI * clamp(s, 0.04, 0.96)), 0.6) : () => w * k;
        return paint(ribbon(points, width), colour, o.opacity);
      },
      // Loose path data (from cut, ribbon, fir and the rest), printed in one go.
      ink: (d, colour = ink, opacity) => paint(d, colour, opacity),
      dash,
      // Hatching across a polygon: `gap` apart at `angle`, in runs and rests
      // (o.run = null for unbroken lines). o.keep(point) drops strokes.
      hatch(poly, angle, gap, o = {}) {
        const run = o.run === undefined ? [5, 16] : o.run;
        const rest = o.rest || [1, 3];
        let d = "";
        scan(poly, angle, gap * k, (a, b, across) => {
          const w = (typeof o.w === "function" ? o.w(across) : o.w || 0.3) * k;
          d += dash(a, b, w, run, rest, o.keep);
        });
        return paint(d, o.colour || ink, o.opacity);
      },
      // A skyline through [u, v] points, right across the plate, with a
      // little weather in it (`amount` in v, `freq` wiggles per plate width).
      ridge(profile, amount = 0, freq = 12) {
        const points = [];
        const step = 2 * k;
        for (let x = f.left - 2 * step; x <= f.right + 2 * step; x += step) {
          const u = (x - f.x) / f.W;
          let v = profile[profile.length - 1][1];
          if (u <= profile[0][0]) v = profile[0][1];
          else
            for (let i = 1; i < profile.length; i++) {
              if (profile[i][0] >= u) {
                const [u0, v0] = profile[i - 1];
                const [u1, v1] = profile[i];
                v = v0 + ((u - u0) / (u1 - u0)) * (v1 - v0);
                break;
              }
            }
          points.push([x, V(v + amount * (N(u * freq) - 0.5) * 2)]);
        }
        return points;
      },
      // Close a line down to v, to fill beneath it.
      below: (points, v = -0.2) => points.concat([[points[points.length - 1][0], V(v)], [points[0][0], V(v)]]),
      // Break a line up, as rock is.
      rough(points, amount, step = 5) {
        const out = [];
        for (let i = 1; i < points.length; i++) {
          const n = Math.max(1, Math.round(span(points[i - 1], points[i]) / (step * k)));
          for (let j = i === 1 ? 0 : 1; j <= n; j++) {
            const [x, y] = between(points[i - 1], points[i], j / n);
            out.push([x + (N(x * 0.11 + y * 0.07) - 0.5) * 2 * amount * k, y + (N(y * 0.13 - x * 0.05 + 40) - 0.5) * 2 * amount * k]);
          }
        }
        return out;
      },
      // A conifer standing on (x, y), h tall: path data.
      fir(x, y, h, w = h * 0.26) {
        if (!seen(x)) return "";
        const tiers = clamp(Math.round(h / (3 * k)), 3, 9);
        const step = (h * 0.9) / tiers;
        const top = y - h;
        const right = [];
        const left = [];
        for (let i = 1; i <= tiers; i++) {
          const half = w * (i / tiers) * (0.82 + R() * 0.36);
          const ty = top + step * i;
          right.push([x + half, ty], [x + half * 0.42, ty + step * 0.08]);
          left.push([x - half * (0.85 + R() * 0.3), ty], [x - half * 0.42, ty + step * 0.08]);
        }
        const foot = [[x + w * 0.1, top + step * tiers], [x + w * 0.1, y], [x - w * 0.1, y], [x - w * 0.1, top + step * tiers]];
        return trace([[x, top], ...right, ...foot, ...left.reverse()]) + "Z";
      },
      // A stand of them along a ground line (pixels), from u0 to u1.
      firs(line, u0, u1, o = {}) {
        const [lo, hi] = o.h || [8, 14];
        let d = "";
        for (let x = Math.max(U(u0), f.left - 10); x < Math.min(U(u1), f.right + 10); x += (o.gap || 4) * k * (0.5 + R())) {
          const h = (lo + R() * (hi - lo)) * k;
          d += t.fir(x, heightAt(line, x) + (o.sink == null ? 1.5 : o.sink) * k, h);
        }
        return paint(d, o.colour || tone.deep, o.opacity);
      },
      // Still or moving water between two heights: rules that open out as
      // they come nearer. o.keep(point) leaves reflections and rocks bare.
      water(v0, v1, o = {}) {
        let d = "";
        const top = V(v0);
        const bottom = V(v1);
        let gap = (o.gap || 1.7) * k;
        for (let y = top + gap * 0.6; y < bottom; y += gap, gap *= o.grow || 1.09) {
          const near = (y - top) / (bottom - top);
          const run = o.run || [4 + near * 8, 12 + near * 26];
          d += dash([f.left, y], [f.right, y], (o.w || 0.26 + near * 0.12) * k, run, o.rest || [2 + near * 3, 6 + near * 8], o.keep);
        }
        return paint(d, o.colour || ink, o.opacity == null ? 0.8 : o.opacity);
      },
      // A scatter of dots inside a polygon: sand, scree, spray.
      dots(poly, count, r = 0.4, colour = ink, opacity) {
        let lo = [Infinity, Infinity];
        let hi = [-Infinity, -Infinity];
        for (const [x, y] of poly) {
          lo = [Math.min(lo[0], x), Math.min(lo[1], y)];
          hi = [Math.max(hi[0], x), Math.max(hi[1], y)];
        }
        lo[0] = Math.max(lo[0], f.left - 4);
        hi[0] = Math.min(hi[0], f.right + 4);
        let d = "";
        for (let i = 0; i < count; i++) {
          const p = [lo[0] + R() * (hi[0] - lo[0]), lo[1] + R() * (hi[1] - lo[1])];
          if (!inside(p, poly)) continue;
          const size = r * k * (0.6 + R() * 0.8);
          d += `M${(p[0] - size).toFixed(1)},${p[1].toFixed(1)}a${size.toFixed(2)},${size.toFixed(2)} 0 1,0 ${(2 * size).toFixed(2)},0a${size.toFixed(2)},${size.toFixed(2)} 0 1,0 ${(-2 * size).toFixed(2)},0Z`;
        }
        return paint(d, colour, opacity);
      },
      // A tuft of grass or scrub: path data.
      tuft(x, y, size, spread = 1) {
        if (!seen(x)) return "";
        let d = "";
        const blades = 5 + Math.round(R() * 3);
        for (let i = 0; i < blades; i++) {
          const a = -Math.PI / 2 + (i / (blades - 1) - 0.5) * 1.5 * spread + (R() - 0.5) * 0.2;
          const reach = size * (0.6 + R() * 0.4);
          d += cut([x, y], [x + Math.cos(a) * reach, y + Math.sin(a) * reach], 0.34 * k, 0.24 * k, 0.03, (i / (blades - 1) - 0.5) * 0.25);
        }
        return d;
      },
      // Somebody, h tall, standing on (x, y): path data.
      figure(x, y, h) {
        const r = h * 0.13;
        const head = `M${(x - r).toFixed(1)},${(y - h * 0.87).toFixed(1)}a${r.toFixed(2)},${r.toFixed(2)} 0 1,0 ${(2 * r).toFixed(2)},0a${r.toFixed(2)},${r.toFixed(2)} 0 1,0 ${(-2 * r).toFixed(2)},0Z`;
        return head + cut([x, y - h * 0.74], [x, y - h * 0.36], h * 0.1, h * 0.12, h * 0.09) + cut([x, y - h * 0.4], [x - h * 0.11, y], h * 0.08, h * 0.06, h * 0.05) + cut([x, y - h * 0.4], [x + h * 0.11, y], h * 0.08, h * 0.06, h * 0.05);
      },
      // Draw only inside a polygon: whatever fn paints is clipped to it.
      within(poly, fn) {
        const id = `${env.id || "plate"}-${name}-${clips++}`;
        const holder = svg("clipPath", { id }, env.land);
        svg("path", { d: trace(poly) + "Z" }, holder);
        const outer = group;
        group = svg("g", { "clip-path": `url(#${id})` }, outer);
        fn();
        group = outer;
      },
      // The sky, ruled: heavy overhead and thinning to `floor`, clouds left bare.
      sky(o) {
        if (env.compact || !env.sky) return;
        const top = f.top;
        const floor = V(o.floor);
        const clouds = (o.clouds || []).map(([u, v, size]) => [U(u), V(v), size * k]);
        const inCloud = (x, y) => clouds.some(([cx, cy, cs]) => LUMP.some(([dx, dy, rx, ry]) => ((x - cx - dx * cs) / (rx * cs + 2)) ** 2 + ((y - cy - dy * cs) / (ry * cs + 2)) ** 2 < 1));
        let d = "";
        for (let y = top; y < floor; y += 3 * k) {
          const fall = (y - top) / (floor - top);
          const w = (0.46 * Math.pow(1 - fall, 1.1) + 0.08) * k;
          const length = f.right - f.left;
          let at = 0;
          while (at < length) {
            const end = Math.min(length, at + (14 + R() * 46) * k);
            const mid = f.left + (at + end) / 2;
            if (end - at > 1.5 && !inCloud(mid, y) && R() > fall * 0.5) d += cut([f.left + at, y], [f.left + end, y], w * 0.3, w, w * 0.2);
            at = end + (1.5 + R() * 4.5) * k;
          }
        }
        for (const [cx, cy, cs] of clouds) {
          LUMP.forEach(([dx, dy, rx, ry], i) => {
            let arc = [];
            const flush = () => {
              if (arc.length > 1) d += ribbon(arc, (s) => 0.34 * k * Math.sin(Math.PI * clamp(s, 0.08, 0.92)));
              arc = [];
            };
            for (let a = Math.PI * 1.02; a <= Math.PI * 2; a += 0.12) {
              const p = [cx + dx * cs + Math.cos(a) * rx * cs, cy + dy * cs + Math.sin(a) * ry * cs];
              if (LUMP.some(([ex, ey, sx, sy], j) => j !== i && ((p[0] - cx - ex * cs) / (sx * cs)) ** 2 + ((p[1] - cy - ey * cs) / (sy * cs)) ** 2 < 0.98)) flush();
              else arc.push(p);
            }
            flush();
          });
          for (let i = 0; i < 3; i++) d += cut([cx - (24 - i * 7) * cs, cy + (7 + i * 2.6) * cs], [cx + (36 - i * 9) * cs, cy + (7 + i * 2.6) * cs], 0.05, 0.3 * k, 0.05);
        }
        if (d) svg("path", { class: "ink-sky", d, style: `fill:${ink}` }, env.sky);
      },
    };
    if (spec.sky) t.sky(spec.sky);
    return spec.draw(t) || null;
  }

  window.Bookplates = {
    add(name, spec) {
      PLATES[name] = spec;
    },
    names: () => Object.keys(PLATES),
    get: (name) => PLATES[name],
    render,
  };
})();

/* ── The plates ──────────────────────────────────────────────────────── */

(function (Bookplates) {
  "use strict";

  // The granite coast of Acadia, with Egg Rock light out in the bay.
  Bookplates.add("acadia", {
    caption: "ACADIA · MAINE",
    rise: 0.9,
    sky: { floor: 0.5, clouds: [[0.72, 0.84, 0.45]] },
    arc: [0.46, 0.93],
    draw(t) {
      const { U, V, P, S, k, R, tone } = t;
      const sea = 0.46;
      // Islands down the bay.
      const island = (profile) => {
        const line = S(profile);
        t.fill(line.concat([[line[line.length - 1][0], V(sea)], [line[0][0], V(sea)]]), tone.haze);
        t.firs(line, profile[0][0] + 0.04, profile[profile.length - 1][0] - 0.04, { h: [2.5, 4.5], gap: 2, colour: tone.haze, sink: 0.6 });
      };
      island([[0.4, sea], [0.5, 0.492], [0.7, 0.507], [0.95, 0.5], [1.25, 0.486], [1.45, sea]]);
      island([[1.75, sea], [1.85, 0.495], [2.2, 0.51], [2.5, 0.49], [2.62, sea]]);
      island([[3.0, sea], [3.2, 0.5], [3.7, 0.505], [4.2, sea]]);
      t.fill(P([[-3, sea], [4, sea], [4, -0.2], [-3, -0.2]]), tone.near);
      t.water(sea, 0.13, { gap: 1.5 });

      // Egg Rock, and the light on it.
      const rock = S([[0.72, sea], [0.76, 0.474], [0.84, 0.48], [0.93, 0.474], [0.98, sea]]);
      t.fill(rock.concat(P([[0.98, sea - 0.006], [0.72, sea - 0.006]])), tone.dark);
      t.edge(rock, 0.3);
      const light = (points, colour) => t.fill(P(points.map(([a, b]) => [0.85 + a * 0.0135, 0.479 + b * 0.0135])), colour);
      light([[-2, 0], [-2, 2], [2, 2], [2, 0]], tone.sun);
      light([[-2.4, 2], [-1.2, 3.2], [1.2, 3.2], [2.4, 2]], tone.clay);
      light([[-0.6, 3.2], [-0.6, 4.9], [0.6, 4.9], [0.6, 3.2]], tone.sun);
      light([[-0.5, 4.9], [-0.5, 5.6], [0.5, 5.6], [0.5, 4.9]], tone.deep);
      light([[-0.8, 5.6], [0, 6.5], [0.8, 5.6]], tone.clay);
      t.edge(S([[0.68, sea - 0.012], [0.78, sea - 0.006], [0.9, sea - 0.013], [1.02, sea - 0.006]]), 0.45, tone.ink, { taper: true });

      // The wooded shore, coming out to the head.
      const crown = t.ridge([[-3, 0.66], [-2.2, 0.72], [-1.4, 0.66], [-0.7, 0.71], [-0.2, 0.69], [0.1, 0.705], [0.34, 0.7], [4, 0.7]], 0.008, 9).filter(([x]) => x <= U(0.34));
      t.fill(t.below(crown, 0.26), tone.dark);
      for (const drop of [0.24, 0.12]) t.firs(crown.map(([x, y]) => [x, y + drop * t.H]), -3, 0.02, { h: [12, 20], gap: 5, colour: tone.deep });
      t.firs(crown, -3, 0.335, { h: [15, 30], gap: 5.5, colour: tone.deep, sink: 3 });

      // Granite, in the great blocks it breaks into, stepping down to the
      // sea: each has its face to the light, its top to the sky and its
      // broken end in shadow.
      const foot = 0.262;
      const block = (u0, u1, top, o = {}) => {
        const end = (u1 - u0) * (o.end || 0.2);
        const slant = o.slant == null ? 0.02 : o.slant;
        const width = u1 - end - u0;
        const brow = [[u0 + 0.004, top], [u0 + width * 0.45, top - slant * 0.2 + (o.hump || 0)], [u1 - end, top - slant]];
        const front = t.rough(P([[u0, foot], ...brow, [u1 - end + 0.004, foot]]), 0.6, 4);
        t.fill(P([[u1 - end, foot], [u1 - end, top - slant], [u1 - end + 0.014, top - slant + 0.016], [u1 + 0.006, top - slant - 0.014], [u1, foot]]), tone.dark);
        t.fill(front, o.tone || tone.lit);
        t.fill(t.rough(P([...brow, [u1 - end + 0.014, top - slant + 0.016], [u0 + width * 0.5, top + 0.014 + (o.hump || 0)], [u0 + 0.022, top + 0.012]]), 0.4, 4), tone.sun);
        // The breaks in it: never square, never meeting in a cross.
        let cracks = "";
        for (const [from, v0, to, v1] of o.cracks || []) cracks += t.ribbon(t.rough(P([[u0 + width * from, foot + (top - foot) * v0], [u0 + width * to, foot + (top - foot) * v1]]), 0.7, 5), (s) => 0.42 * k * Math.sin(Math.PI * Math.min(1, 0.12 + s * 0.88)) ** 0.6);
        t.ink(cracks, tone.dark, 0.85);
      };
      block(0.0, 0.26, 0.705, { cracks: [[0, 0.7, 0.75, 0.6], [0.5, 0.64, 0.58, 1], [0.1, 0.3, 1, 0.38], [0.36, 0.34, 0.3, 0], [0.74, 0.62, 0.8, 0.37]], end: 0.14, slant: 0.012 });
      block(0.19, 0.4, 0.635, { cracks: [[0, 0.5, 1, 0.58], [0.62, 0.56, 0.55, 0.98], [0.3, 0.52, 0.36, 0.2], [0.36, 0.2, 1, 0.24]], tone: tone.pale, slant: 0.03, hump: 0.01 });
      block(0.34, 0.52, 0.545, { cracks: [[0, 0.66, 1, 0.56], [0.4, 0.62, 0.46, 0.98], [0.66, 0.58, 0.6, 0.14], [0, 0.28, 0.62, 0.22]], slant: 0.006 });
      block(0.47, 0.62, 0.455, { cracks: [[0, 0.5, 1, 0.62], [0.5, 0.56, 0.42, 0]], tone: tone.pale, slant: 0.034 });
      block(0.575, 0.7, 0.375, { cracks: [[0, 0.6, 1, 0.48], [0.4, 0.56, 0.48, 1]], slant: 0.01, hump: 0.008 });
      block(0.66, 0.775, 0.312, { cracks: [[0.1, 0.5, 1, 0.3]], tone: tone.pale, end: 0.26, slant: 0.03 });
      t.ink(t.fir(U(0.3), V(0.648), 17 * k) + t.fir(U(0.335), V(0.645), 11 * k) + t.fir(U(0.455), V(0.556), 12 * k), tone.deep);

      // Ledges along the rest of the shore.
      const shore = P([[-3, 0.33], [-2.6, 0.33], [-2.58, 0.37], [-2.0, 0.37], [-1.98, 0.32], [-1.4, 0.32], [-1.38, 0.38], [-0.8, 0.375], [-0.78, 0.34], [-0.3, 0.34], [-0.28, 0.4], [0.02, 0.4]]);
      t.fill(t.below(shore, 0.26), tone.lit);
      t.hatch(t.below(shore, 0.26), Math.PI / 2, 9, { w: 0.34, run: [6, 16], rest: [3, 9], colour: tone.dark, opacity: 0.8 });
      t.edge(shore, 0.5, tone.sun);

      // Rockweed at the tide line, and the sea breaking on it.
      const tide = t.ridge([[-3, 0.285], [0.77, 0.285], [0.79, 0.25], [4, 0.25]], 0.006, 30).filter(([x]) => x <= U(0.79));
      t.fill(t.below(tide, 0.255), tone.deep);
      const foam = (from, to, v, lift) => {
        const top = [];
        for (let u = from; u <= to; u += 0.012) top.push([u, v + lift * (0.45 + 0.55 * Math.abs(Math.sin(u * 37 + v * 60))) * Math.sin(Math.PI * Math.min(1, ((u - from) / (to - from)) * 1.15)) ** 0.5]);
        t.fill(P(top.concat([[to, v - 0.004], [from, v - 0.004]])), tone.ink, 0.95);
      };
      foam(-3, 0.82, 0.25, 0.018);
      const burst = [];
      for (let i = 0; i <= 16; i++) {
        const a = Math.PI * (1.08 - (i / 16) * 1.16);
        const reach = (i % 2 ? 0.05 : 0.085 + R() * 0.045) * (0.6 + 0.4 * Math.sin((Math.PI * i) / 16));
        burst.push([0.795 + Math.cos(a) * reach, 0.25 + Math.sin(a) * reach * 1.25]);
      }
      t.fill(S(burst, 5), tone.ink, 0.96);
      t.dots(S([[0.7, 0.3], [0.73, 0.4], [0.8, 0.45], [0.87, 0.4], [0.9, 0.3]]), 70, 0.6, tone.ink);
      for (const [lift, w] of [[0.03, 0.5], [0.055, 0.34]]) t.edge(S([[-0.2, 0.25 - lift], [0.3, 0.256 - lift], [0.7, 0.246 - lift], [1.1, 0.256 - lift]]), w, tone.ink, { taper: true });

      // The ledge underfoot, and spruce leaning in from the path.
      const ledge = t.rough(P([[-3, 0.12], [-0.5, 0.13], [-0.2, 0.16], [0.1, 0.15], [0.2, 0.11], [0.4, 0.1], [0.5, 0.075], [0.62, 0.08], [0.7, 0.125], [0.8, 0.14], [0.9, 0.18], [1.3, 0.18], [1.5, 0.14], [2, 0.15], [2.2, 0.185], [2.9, 0.18], [3.1, 0.13], [4, 0.13]]), 0.5, 6);
      t.fill(t.below(ledge), tone.deep);
      t.fill(ledge.concat(ledge.slice().reverse().map(([x, y]) => [x - 2 * k, y + 3.4 * k])), tone.pale);
      t.hatch(t.below(ledge.map(([x, y]) => [x, y + 2 * k])), Math.PI / 2 - 0.12, 14, { w: 0.4, run: [8, 20], rest: [5, 14], colour: t.shade(tone.paper, 72), opacity: 0.9 });
      t.edge(ledge, 0.4);
      d = "";
      for (let u = -3; u < 4; u += 0.05 + R() * 0.09) d += t.tuft(U(u), t.at(ledge, U(u)) + (6 + R() * 18) * k, (4 + R() * 5) * k, 0.9);
      t.ink(d, tone.ink, 0.8);
      d = "";
      for (const [u, h] of [[0.985, 0.36], [1.06, 0.3], [1.14, 0.38], [2.95, 0.34], [3.05, 0.42], [3.15, 0.3], [-1.9, 0.3], [-1.82, 0.38]]) d += t.fir(U(u), V(0.16), h * t.H, h * t.H * 0.2);
      t.ink(d, tone.deep);
      return P([[0.88, 0.15], [0.76, 0.27], [0.69, 0.32], [0.6, 0.385], [0.5, 0.465], [0.4, 0.555], [0.3, 0.645], [0.2, 0.715]]);
    },
  });

  // The North Window, in Arches: the sun comes up through it.
  Bookplates.add("arches", {
    caption: "ARCHES · MOAB",
    rise: 0.96,
    sky: { floor: 0.22 },
    arc: [0.3, 0.6],
    draw(t) {
      const { U, V, P, S, k, R, tone } = t;
      const rock = tone.clay;
      const glow = t.mix(tone.clay, tone.sun, 40);
      const shade = t.shade(tone.clay, 30);
      const dark = t.shade(tone.clay, 52);
      const deep = t.shade(tone.clay, 72);
      const dusty = t.mix(tone.clay, tone.haze, 45);

      // The La Sals, a long way off, and the sage flats.
      const sal = t.ridge([[-3, 0.42], [-2.7, 0.5], [-2.45, 0.46], [-2.2, 0.55], [-1.95, 0.48], [-1.6, 0.44], [-1.2, 0.4], [1, 0.38], [2.7, 0.4], [3, 0.47], [3.25, 0.54], [3.5, 0.48], [3.8, 0.5], [4, 0.44]], 0.008, 20);
      t.fill(t.below(sal), tone.haze);
      const snow = [];
      const under = [];
      sal.forEach(([x, y], i) => {
        snow.push([x, y]);
        under.unshift([x + k, y + Math.max(0, (V(0.47) - y) * 0.7) * (0.6 + 0.4 * Math.abs(Math.sin(i * 0.8)))]);
      });
      t.fill(snow.concat(under), tone.ink, 0.9);
      const flats = t.ridge([[-3, 0.31], [4, 0.31]], 0.004, 8);
      t.fill(t.below(flats), tone.far);
      t.dots(t.below(flats, 0.18), 260, 0.5, tone.dark, 0.7);

      // Turret Arch, across the way.
      const turret = P([[-2.06, 0.2], [-2.03, 0.43], [-1.98, 0.5], [-1.9, 0.525], [-1.82, 0.5], [-1.79, 0.56], [-1.775, 0.7], [-1.745, 0.735], [-1.705, 0.7], [-1.69, 0.56], [-1.6, 0.545], [-1.46, 0.5], [-1.37, 0.42], [-1.31, 0.2]]);
      const keyhole = S([[-1.665, 0.22], [-1.672, 0.36], [-1.635, 0.44], [-1.585, 0.45], [-1.545, 0.4], [-1.535, 0.22]], 6);
      const port = S([[-1.96, 0.3], [-1.955, 0.38], [-1.92, 0.42], [-1.88, 0.38], [-1.875, 0.3]], 6);
      t.fill([t.rough(turret, 0.5, 5), keyhole, port], dusty);
      t.fill(P([[-1.745, 0.735], [-1.705, 0.7], [-1.69, 0.56], [-1.6, 0.545], [-1.46, 0.5], [-1.37, 0.42], [-1.31, 0.2], [-1.5, 0.2], [-1.53, 0.46], [-1.72, 0.52]]), t.shade(dusty, 22), 0.8);
      t.fill([keyhole], tone.far, 0);

      // The fin, with the North Window through it and the South Window
      // farther along: the Spectacles.
      const skyline = t.rough(S([[-0.8, 0.16], [-0.68, 0.46], [-0.5, 0.74], [-0.2, 0.89], [0.15, 0.925], [0.4, 0.895], [0.6, 0.835], [0.76, 0.755], [0.9, 0.665], [1.02, 0.6], [1.15, 0.572], [1.3, 0.6], [1.5, 0.69], [1.75, 0.75], [2.0, 0.73], [2.22, 0.62], [2.4, 0.44], [2.54, 0.16]], 10), 0.7, 5);
      const brow = S([[0.262, 0.3], [0.27, 0.39], [0.305, 0.47], [0.365, 0.54], [0.445, 0.59], [0.535, 0.605], [0.625, 0.59], [0.705, 0.553], [0.775, 0.5], [0.822, 0.438]], 10);
      const sill = P([[0.81, 0.4], [0.74, 0.34], [0.66, 0.28], [0.58, 0.23], [0.45, 0.2], [0.3, 0.2], [0.27, 0.24]]);
      const north = brow.concat(sill);
      const brow2 = S([[1.5, 0.3], [1.52, 0.44], [1.61, 0.54], [1.75, 0.585], [1.9, 0.565], [2.02, 0.5], [2.085, 0.4]], 10);
      const south = brow2.concat(P([[2.06, 0.32], [1.9, 0.24], [1.7, 0.22], [1.54, 0.24]]));
      t.fill([skyline.concat(P([[2.54, 0.1], [-0.8, 0.1]])), north, south], rock);

      // Sunlight along the top of it.
      t.fill(skyline.concat(skyline.map(([x, y]) => [x - 1.5 * k, y + 6.5 * k]).reverse()), glow);
      // The fin turns away past the nose between the windows.
      t.fill(P([[1.0, 0.6], [1.02, 0.6], [1.15, 0.572], [1.3, 0.6], [1.36, 0.63], [1.42, 0.4], [1.4, 0.2], [1.04, 0.2], [0.98, 0.4]]), shade, 0.7);
      // The underside of each span, out of the light.
      const soffit = (arc, reach, colour) => {
        const lifted = arc.map(([x, y], i) => {
          const s = i / (arc.length - 1);
          const [ax, ay] = arc[Math.max(0, i - 1)];
          const [bx, by] = arc[Math.min(arc.length - 1, i + 1)];
          const length = Math.hypot(bx - ax, by - ay) || 1;
          const out = (reach * (0.25 + 0.75 * Math.pow(Math.sin(Math.PI * s), 0.6)) + 0.004) * t.H;
          return [x + ((by - ay) / length) * out, y - ((bx - ax) / length) * out];
        });
        t.fill(arc.concat(lifted.reverse()), colour);
      };
      soffit(brow, 0.075, shade);
      soffit(brow, 0.04, dark);
      soffit(brow2, 0.06, shade);
      soffit(brow2, 0.03, dark);
      // The rock arches over the opening in courses, like a brow.
      let d = "";
      for (const lift of [0.115, 0.16, 0.21]) {
        const course = brow.map(([x, y], i) => {
          const s = i / (brow.length - 1);
          return [x + (x - U(0.54)) * lift * 1.1, y - lift * t.H * (0.4 + 0.6 * Math.sin(Math.PI * s))];
        });
        for (let i = 3; i < course.length - 2; i += 3) if (R() < 0.78) d += t.ribbon(course.slice(i - 3, i + 1), (s) => 0.42 * k * Math.sin(Math.PI * s));
      }
      // Desert varnish down the wall.
      t.ink(d, dark, 0.55);
      // A ledge across the left wall, and the hollow under it.
      const shelf = S([[-0.66, 0.5], [-0.4, 0.52], [-0.1, 0.5], [0.12, 0.47], [0.24, 0.43]], 8);
      t.fill(shelf.concat(shelf.map(([x, y], i) => [x, y + (2 + 5 * Math.sin((Math.PI * i) / (shelf.length - 1))) * k]).reverse()), dark, 0.85);
      t.fill(S([[-0.5, 0.2], [-0.47, 0.3], [-0.36, 0.36], [-0.22, 0.33], [-0.18, 0.2]], 8), dark, 0.8);
      // The pillar on the right is laid up like masonry.
      const pillar = P([[0.822, 0.438], [0.9, 0.62], [1.0, 0.57], [1.1, 0.52], [1.1, 0.2], [0.7, 0.2], [0.74, 0.34], [0.81, 0.4]]);
      t.hatch(pillar, 0.02, 5.2, { w: 0.3, run: [7, 20], rest: [2, 6], colour: dark, opacity: 0.5 });
      t.hatch(pillar, 1.5, 11, { w: 0.26, run: [2.4, 4.4], rest: [5, 16], colour: dark, opacity: 0.4 });
      const face = skyline.concat(P([[2.54, 0.1], [-0.8, 0.1]]));
      t.hatch(face, 0.04, 8, { w: 0.24, run: [8, 30], rest: [8, 26], colour: dark, opacity: 0.4, keep: (p) => !t.inside(p, north) && !t.inside(p, south) && !t.inside(p, pillar) && p[1] > t.at(skyline, p[0]) + 9 * k });
      t.edge(skyline, 0.4);

      // Slickrock, stepping up into the window.
      const apron = t.ridge([[-3, 0.2], [-1.2, 0.2], [-0.8, 0.205], [-0.3, 0.235], [0.1, 0.25], [0.3, 0.245], [0.45, 0.25], [0.58, 0.27], [0.66, 0.31], [0.74, 0.37], [0.82, 0.425], [0.9, 0.41], [1.0, 0.36], [1.2, 0.3], [1.5, 0.27], [1.8, 0.26], [2.1, 0.3], [2.3, 0.26], [2.6, 0.2], [4, 0.2]], 0.005, 18);
      t.fill(t.below(apron), glow);
      // The boulder under the left of the span.
      const boulder = S([[0.2, 0.24], [0.215, 0.33], [0.255, 0.4], [0.305, 0.41], [0.342, 0.36], [0.352, 0.28], [0.345, 0.24]], 8);
      t.fill(boulder, rock);
      t.fill(S([[0.29, 0.24], [0.31, 0.32], [0.305, 0.41], [0.342, 0.36], [0.352, 0.28], [0.345, 0.24]], 8), shade);
      t.edge(S([[0.215, 0.33], [0.255, 0.4], [0.305, 0.41]], 8), 0.3, glow);
      const figures = t.figure(U(0.42), t.at(apron, U(0.42)) + k, 0.042 * t.H) + t.figure(U(0.458), t.at(apron, U(0.458)) + k, 0.038 * t.H);
      t.ink(figures, deep);
      const step = (profile, rise, riser, tread) => {
        const lip = t.ridge(profile, 0.006, 16);
        t.fill(t.below(lip), riser);
        t.fill(t.below(lip.map(([x, y]) => [x, y + rise * k])), tread);
        return lip;
      };
      const first = step([[-3, 0.15], [-0.5, 0.17], [0, 0.19], [0.25, 0.2], [0.4, 0.185], [0.55, 0.2], [0.7, 0.24], [0.85, 0.275], [1.0, 0.25], [1.3, 0.2], [2, 0.19], [4, 0.15]], 4, shade, rock);
      const second = step([[-3, 0.1], [-0.4, 0.11], [0, 0.13], [0.2, 0.15], [0.4, 0.12], [0.6, 0.14], [0.8, 0.175], [1.0, 0.16], [1.4, 0.12], [4, 0.1]], 5, dark, shade);
      t.hatch(t.below(apron, 0.19), 0.06, 5.5, { w: 0.24, run: [4, 14], rest: [6, 20], colour: dark, opacity: 0.4, keep: (p) => p[1] < t.at(first, p[0]) - 2 * k && !t.inside(p, boulder) });
      t.hatch(t.below(first, 0.1), -0.05, 5, { w: 0.24, run: [4, 12], rest: [6, 18], colour: deep, opacity: 0.35, keep: (p) => p[1] > t.at(first, p[0]) + 6 * k && p[1] < t.at(second, p[0]) - 2 * k });
      const near = t.ridge([[-3, 0.05], [0, 0.06], [0.2, 0.085], [0.45, 0.05], [0.7, 0.07], [0.9, 0.105], [1.2, 0.07], [4, 0.05]], 0.008, 14);
      t.fill(t.below(near), deep);
      t.edge(near, 0.34, glow, { opacity: 0.8 });
      d = "";
      for (let u = -3; u < 4; u += 0.05 + R() * 0.08) d += t.tuft(U(u), t.at(near, U(u)) + (2 + R() * 9) * k, (4 + R() * 5) * k);
      t.ink(d, tone.ink, 0.85);
      return P([[0.66, 0.06], [0.56, 0.14], [0.47, 0.2], [0.42, 0.255], [0.36, 0.3], [0.24, 0.43], [0.2, 0.6], [0.28, 0.78], [0.4, 0.895]]);
    },
  });

  // Mount Bierstadt and the Sawtooth, across the willows from Guanella Pass.
  Bookplates.add("bierstadt", {
    caption: "MOUNT BIERSTADT",
    rise: 0.92,
    sky: { floor: 0.62, clouds: [[0.32, 0.9, 0.42]] },
    arc: [0.58, 0.95],
    draw(t) {
      const { U, V, P, S, k, R, N, tone } = t;
      const disc = (x, y, r) => `M${(x - r).toFixed(1)},${y.toFixed(1)}a${r.toFixed(2)},${r.toFixed(2)} 0 1,0 ${(2 * r).toFixed(2)},0a${r.toFixed(2)},${r.toFixed(2)} 0 1,0 ${(-2 * r).toFixed(2)},0Z`;
      // Light on every slope that faces it: the rising side of each peak in a
      // skyline, down to `base`.
      const facets = (profile, base, colour, from, to) => {
        let valley = 0;
        for (let i = 1; i < profile.length; i++) {
          const rising = profile[i][1] > profile[i - 1][1];
          const more = i + 1 < profile.length && profile[i + 1][1] > profile[i][1];
          if (!rising) valley = i;
          else if (!more && profile[i][0] >= from && profile[i][0] <= to) {
            const [u, v] = profile[i];
            const u0 = profile[valley][0];
            const face = P(profile.slice(valley, i + 1).concat([[u + 0.03, v - (v - base) * 0.5], [u - 0.02, base], [u0 + (u - u0) * 0.6, base]]));
            t.fill(face, colour);
            t.hatch(face, 1.3, 3, { w: 0.24, run: [4, 12], rest: [2, 7], colour: tone.dark, opacity: 0.5 });
          }
        }
      };
      const gully = ([u, v, drop, lean, wide]) => t.ribbon(S([[u, v], [u + lean * 0.4, v - drop * 0.5], [u + lean, v - drop]], 8), (s) => (0.25 + wide * Math.sin(Math.PI * Math.min(1, s * 1.15))) * k);

      // Spalding's shoulder, the drop off the Sawtooth, the teeth, and the
      // long pull up to Bierstadt.
      const line = [[-3, 0.54], [-2.3, 0.66], [-1.8, 0.58], [-1.2, 0.7], [-0.8, 0.63], [-0.45, 0.67], [-0.25, 0.6], [-0.1, 0.585], [0.0, 0.615], [0.1, 0.66], [0.18, 0.695], [0.235, 0.722], [0.252, 0.73], [0.262, 0.645], [0.285, 0.66], [0.3, 0.61], [0.33, 0.63], [0.35, 0.585], [0.385, 0.61], [0.4, 0.59], [0.435, 0.63], [0.46, 0.62], [0.52, 0.69], [0.58, 0.75], [0.64, 0.8], [0.69, 0.83], [0.715, 0.825], [0.77, 0.79], [0.85, 0.73], [0.95, 0.665], [1.1, 0.6], [1.5, 0.66], [1.9, 0.55], [2.4, 0.63], [2.9, 0.53], [4, 0.47]];
      const peaks = t.ridge(line, 0.004, 40);
      t.fill(t.below(peaks), tone.dark);
      // The side of Bierstadt the trail climbs: out of the light, not in shadow.
      t.fill(P([[0.69, 0.83], [0.715, 0.825], [0.77, 0.79], [0.85, 0.73], [0.95, 0.665], [1.1, 0.6], [1.24, 0.46], [1.3, 0.3], [0.7, 0.3], [0.68, 0.47], [0.71, 0.56], [0.675, 0.65], [0.7, 0.74]]), tone.near);
      facets(line, 0.34, tone.pale, -3, -0.3);
      facets(line, 0.36, tone.pale, 1.2, 4);
      const spalding = P([[-0.1, 0.585], [0.0, 0.615], [0.1, 0.66], [0.18, 0.695], [0.235, 0.722], [0.252, 0.73], [0.256, 0.66], [0.235, 0.58], [0.255, 0.5], [0.23, 0.42], [0.25, 0.3], [-0.02, 0.3]]);
      // The wall under the teeth faces us; only the drop beside it is black.
      const wall = P([[0.262, 0.645], [0.285, 0.66], [0.3, 0.61], [0.33, 0.63], [0.35, 0.585], [0.385, 0.61], [0.4, 0.59], [0.435, 0.63], [0.46, 0.62], [0.47, 0.5], [0.42, 0.3], [0.28, 0.3], [0.264, 0.45], [0.278, 0.55]]);
      t.fill(wall, tone.pale);
      t.hatch(wall, 1.5, 3.4, { w: 0.22, run: [4, 12], rest: [4, 10], colour: tone.dark, opacity: 0.5 });
      const face = P([[0.46, 0.62], [0.52, 0.69], [0.58, 0.75], [0.64, 0.8], [0.69, 0.83], [0.7, 0.74], [0.675, 0.65], [0.71, 0.56], [0.68, 0.47], [0.7, 0.3], [0.42, 0.3], [0.47, 0.5]]);
      const teeth = [[[0.262, 0.645], [0.285, 0.66]], [[0.3, 0.61], [0.33, 0.63]], [[0.35, 0.585], [0.385, 0.61]], [[0.4, 0.59], [0.435, 0.63]]].map(([[a, b], [c, d]]) => P([[a, b], [c, d], [c + 0.01, d - 0.06], [c - 0.002, d - 0.14], [a - 0.004, b - 0.1]]));
      for (const lit of [spalding, face, ...teeth]) t.fill(lit, tone.lit);
      for (const lit of [spalding, face]) t.hatch(lit, 1.24, 3.4, { w: 0.26, run: [8, 26], rest: [3, 9], colour: tone.dark, opacity: 0.55 });
      let d = "";
      for (const [a, b] of [[[0.5, 0.56], [0.7, 0.6]], [[0.47, 0.46], [0.685, 0.49]], [[0.57, 0.7], [0.69, 0.725]]]) d += t.cut(P([a])[0], P([b])[0], 0.2 * k, 0.55 * k, 0.2 * k, -0.02);
      t.ink(d, tone.dark, 0.7);
      d = "";
      for (const [a, b] of [[[0.1, 0.66], [0.118, 0.42]], [[0.0, 0.615], [0.03, 0.44]]]) d += t.cut(P([a])[0], P([b])[0], 0.3 * k, 1.3 * k, 0.3 * k, 0.02);
      t.ink(d, tone.dark, 0.85);
      // Snow in the gullies under the teeth.
      d = "";
      for (const streak of [[0.655, 0.81, 0.14, -0.03, 0.9], [0.6, 0.76, 0.1, -0.025, 0.7], [0.2, 0.7, 0.12, -0.02, 0.8]]) d += gully(streak);
      t.ink(d, tone.ink);
      // Every notch in the Sawtooth heads a gully.
      d = "";
      for (const [u, v, drop, lean, wide] of [[0.3, 0.612, 0.2, 0.012, 1.5], [0.35, 0.587, 0.17, -0.008, 1.3], [0.4, 0.592, 0.19, 0.01, 1.4], [0.46, 0.62, 0.15, -0.02, 1.1]]) d += t.cut(P([[u, v]])[0], P([[u + lean, v - drop]])[0], 0.5 * k, wide * k, 0.2 * k, 0.03);
      t.ink(d, tone.dark);
      t.edge(peaks, 0.42);

      // The west shoulder, coming down toward the pass.
      const shoulder = t.ridge([[-3, 0.4], [-1.5, 0.44], [-0.6, 0.4], [-0.1, 0.37], [0.2, 0.345], [0.36, 0.35], [0.5, 0.39], [0.64, 0.45], [0.78, 0.5], [0.92, 0.52], [1.1, 0.5], [1.5, 0.46], [2.2, 0.5], [3, 0.44], [4, 0.46]], 0.005, 20);
      t.fill(t.below(shoulder), tone.far);
      t.hatch(t.below(shoulder, 0.26), 2.9, 3.6, { w: 0.22, run: [5, 14], rest: [4, 10], colour: tone.dark, opacity: 0.4 });
      t.dots(t.below(shoulder, 0.26), 260, 0.4, tone.dark, 0.6);
      t.edge(shoulder, 0.36);
      const way = [[0.7, 0.31], [0.79, 0.37], [0.71, 0.42], [0.84, 0.47], [0.77, 0.53], [0.86, 0.59], [0.8, 0.66], [0.83, 0.73], [0.75, 0.79], [0.705, 0.828]];
      t.edge(S(way, 12), 0.26, tone.sun, { opacity: 0.9 });

      // The basin: a lake with the Sawtooth in it, and willows to the knee.
      const basin = t.ridge([[-3, 0.3], [0.1, 0.285], [0.5, 0.3], [0.9, 0.31], [4, 0.3]], 0.004, 10);
      t.fill(t.below(basin), tone.near);
      const pond = t.spline(P([[0.1, 0.215], [0.16, 0.238], [0.3, 0.246], [0.44, 0.24], [0.51, 0.222], [0.47, 0.198], [0.33, 0.186], [0.18, 0.19], [0.1, 0.215], [0.16, 0.238]]), 6);
      t.fill(pond, tone.pale);
      t.within(pond, () => {
        const mirror = line.filter(([u]) => u > -0.1 && u < 0.7).map(([u, v]) => [u, 0.247 - (v - 0.55) * 0.18]);
        t.fill(P([[-0.1, 0.26]].concat(mirror, [[0.7, 0.26]])), tone.dark, 0.9);
        t.water(0.246, 0.186, { gap: 1.5, grow: 1.05, colour: tone.pale, opacity: 0.9, run: [3, 9], rest: [2, 6] });
      });
      t.edge(pond, 0.26, tone.ink, { opacity: 0.8 });

      const walk = [[0.5, -0.04], [0.61, 0.06], [0.56, 0.13], [0.68, 0.2], [0.62, 0.26], [0.7, 0.31]];
      const boards = S(walk, 10);
      const across = boards.map(([x, y]) => [y, x]).reverse();
      const bush = t.shade(tone.paper, 62);
      let body = "";
      let lights = "";
      const willow = (x, y, size) => {
        for (const [n, [dx, dy, scale]] of [[-1, 0.25, 0.7], [-0.35, -0.2, 1], [0.5, -0.05, 0.9], [1.1, 0.3, 0.65], [0, 0.5, 0.95], [-0.7, 0.55, 0.6], [0.75, 0.55, 0.6]].entries()) {
          const r = size * scale;
          const px = x + dx * size;
          const py = y + dy * size;
          body += disc(px, py, r);
          if (n > 3) continue;
          const arc = [];
          for (let a = 3.5; a <= 4.75; a += 0.25) arc.push([px + Math.cos(a) * r * 0.7, py + Math.sin(a) * r * 0.7]);
          lights += t.ribbon(arc, (q) => 0.36 * k * Math.sin(Math.PI * q));
        }
      };
      for (let v = 0.275; v > 0.11; v -= 0.035) {
        const depth = (0.275 - v) / 0.17;
        for (let u = -3 + R() * 0.2; u < 4; u += (0.07 + R() * 0.1) * (0.8 + depth)) {
          const x = U(u);
          if (!t.seen(x) || ((u - 0.305) / 0.26) ** 2 + ((v - 0.216) / 0.05) ** 2 < 1 || Math.abs(x - t.at(across, V(v))) < (0.03 + depth * 0.05) * t.W) continue;
          willow(x, V(v + R() * 0.012), (0.012 + depth * 0.016) * t.W * (0.8 + R() * 0.4));
        }
      }
      t.ink(body, bush);
      t.ink(lights, tone.ink, 0.8);

      // The near bank, and the boardwalk out across the wet ground.
      const lip = t.ridge([[-3, 0.11], [-1, 0.13], [-0.2, 0.1], [0.2, 0.12], [0.45, 0.08], [0.75, 0.085], [1.05, 0.12], [1.8, 0.1], [4, 0.12]], 0.008, 14);
      t.fill(t.below(lip), tone.deep);
      body = "";
      lights = "";
      for (let u = -3; u < 4; u += 0.22 + R() * 0.2) {
        if (u > 0.3 && u < 0.82) continue;
        willow(U(u), V(0.1 + R() * 0.03), (0.04 + R() * 0.02) * t.W);
      }
      t.ink(body, tone.deep);
      t.ink(lights, tone.ink, 0.8);
      d = "";
      for (let u = -3; u < 4; u += 0.07 + R() * 0.1) d += t.tuft(U(u), V(0.01 + R() * 0.06), (5 + R() * 4) * k);
      t.ink(d, tone.ink, 0.7);
      const wide = (s) => (0.5 + 3.8 * Math.pow(1 - s, 1.6)) * k;
      t.ink(t.ribbon(boards, wide), tone.sun);
      let planks = "";
      let total = 0;
      for (let i = 1; i < boards.length; i++) total += t.span(boards[i - 1], boards[i]);
      let run = 0;
      let next = 2 * k;
      for (let i = 1; i < boards.length; i++) {
        const a = boards[i - 1];
        const b = boards[i];
        const len = t.span(a, b);
        while (next <= run + len) {
          const [x, y] = t.between(a, b, (next - run) / len);
          const w = wide(next / total);
          const nx = -(b[1] - a[1]) / len;
          const ny = (b[0] - a[0]) / len;
          planks += t.cut([x - nx * w, y - ny * w], [x + nx * w, y + ny * w], 0.14 * k, 0.2 * k, 0.14 * k, 0);
          next += Math.max(1.5 * k, w * 0.75);
        }
        run += len;
      }
      t.ink(planks, tone.deep, 0.75);
      return P(walk.slice(1).concat(way));
    },
  });

  // Bixby Bridge, on the Big Sur coast.
  Bookplates.add("bigsur", {
    caption: "BIG SUR · CALIFORNIA",
    rise: 0.9,
    sky: { floor: 0.62, clouds: [[0.7, 0.88, 0.45]] },
    arc: [0.47, 0.93],
    draw(t) {
      const { U, V, P, S, k, R, tone } = t;
      const sea = 0.47;
      // Headlands going off down the coast.
      const capes = t.ridge([[-3, 0.5], [0.5, 0.5], [0.78, 0.54], [0.95, 0.515], [1.15, 0.5], [1.4, 0.53], [1.7, 0.485], [2.1, 0.5], [2.4, 0.47], [4, 0.46]], 0.006, 12);
      t.fill(t.below(capes), tone.haze);
      t.fill(P([[-3, sea], [4, sea], [4, -0.2], [-3, -0.2]]), tone.near);
      t.water(sea, 0, { gap: 1.5 });

      // The Santa Lucia range, coming straight down to the sea.
      const inland = S([[-3, 0.78], [-0.4, 0.8], [0, 0.84], [0.2, 0.88], [0.36, 0.82], [0.5, 0.74], [0.62, 0.68], [0.74, 0.62], [0.84, 0.57], [0.92, 0.5], [0.97, 0.4], [1.0, 0.3], [1.04, 0.21], [1.12, 0.15]]);
      t.fill(t.below(inland), tone.dark);
      t.hatch(t.below(inland, 0.3), 2.5, 2.8, { w: 0.24, run: [4, 14], rest: [2, 7], opacity: 0.5, keep: ([x, y]) => x < U(0.86) && R() < 0.8 });
      t.edge(inland, 0.38);
      const gulch = S([[0.2, 0.88], [0.3, 0.7], [0.42, 0.52], [0.52, 0.36], [0.56, 0.2]]);
      t.fill(gulch.concat(P([[1.12, 0.15], [1.04, 0.21], [1.0, 0.3], [0.97, 0.4], [0.92, 0.5], [0.84, 0.57], [0.74, 0.62], [0.62, 0.68], [0.5, 0.74], [0.36, 0.82]])), tone.near);
      t.hatch(P([[0.36, 0.82], [0.62, 0.68], [0.84, 0.57], [0.8, 0.44], [0.6, 0.4], [0.44, 0.52]]), 2.6, 2.4, { w: 0.26, run: [4, 12], rest: [2, 5], opacity: 0.6 });

      // The creek's mouth, and the surf on its beach.
      t.fill(S([[0.5, 0.2], [0.62, 0.21], [0.74, 0.185], [0.86, 0.15], [0.96, 0.11], [0.8, 0.07], [0.6, 0.08], [0.48, 0.12], [0.5, 0.2]]), tone.pale);
      for (const [lift, w] of [[0, 0.7], [0.022, 0.45], [0.04, 0.3]]) t.edge(S([[0.6, 0.1 - lift], [0.72, 0.125 - lift], [0.85, 0.105 - lift], [0.96, 0.125 - lift], [1.08, 0.105 - lift], [1.22, 0.125 - lift]]), w, tone.ink, { taper: true });

      // The north wall of the canyon.
      const wall = S([[-3, 0.585], [-0.3, 0.59], [0.08, 0.565], [0.2, 0.548], [0.255, 0.5], [0.285, 0.42], [0.31, 0.33], [0.36, 0.24], [0.44, 0.17], [0.52, 0.12]]);
      t.fill(t.below(wall), tone.deep);
      t.edge(t.rough(wall, 0.5, 4), 0.4);
      t.hatch(P([[0.2, 0.548], [0.255, 0.5], [0.285, 0.42], [0.31, 0.33], [0.36, 0.24], [0.3, 0.2], [0.22, 0.3], [0.18, 0.45]]), 1.9, 2.6, { w: 0.22, run: [3, 9], rest: [2, 6], opacity: 0.45 });

      // The bridge: one open arch, and the columns that carry the road over it.
      const stone = tone.sun;
      const shadow = tone.pale;
      const deck = 0.527;
      const outer = (u) => 0.522 - 5.18 * (u - 0.52) ** 2;
      const inner = (u) => 0.506 - 5.9 * (u - 0.52) ** 2;
      const bar = (u, from, to, w, colour = stone) => t.fill(P([[u - w / 2, from], [u - w * 0.42, to], [u + w * 0.42, to], [u + w / 2, from]]), colour);
      for (const off of [0.045, 0.08, 0.115, 0.15]) {
        for (const side of [-1, 1]) {
          const u = 0.52 + side * off;
          bar(u, outer(u), deck, 0.008);
        }
      }
      bar(0.245, 0.49, deck, 0.012);
      bar(0.795, 0.52, deck, 0.012);
      for (const u of [0.33, 0.71]) {
        bar(u, 0.27, deck, 0.034);
        bar(u + 0.009, 0.27, deck, 0.012, shadow);
      }
      const rib = [];
      const soffit = [];
      for (let u = 0.33; u <= 0.7101; u += 0.01) {
        rib.push([u, outer(u)]);
        if (u > 0.345 && u < 0.695) soffit.unshift([u, inner(u)]);
      }
      t.fill(P(rib.concat([[0.71, 0.3], [0.695, 0.3]], soffit, [[0.345, 0.3], [0.33, 0.3]])), stone);
      t.edge(P(soffit), 0.3, tone.dark);
      t.fill(P([[0.13, deck], [0.13, deck + 0.02], [0.9, deck + 0.02], [0.9, deck]]), stone);
      t.fill(P([[0.13, deck], [0.13, deck + 0.006], [0.9, deck + 0.006], [0.9, deck]]), shadow);
      let d = "";
      for (let u = 0.14; u < 0.9; u += 0.012) d += t.cut(P([[u, deck + 0.02]])[0], P([[u, deck + 0.034]])[0], 0.2 * k, 0.2 * k, 0.2 * k);
      d += t.cut(P([[0.13, deck + 0.034]])[0], P([[0.9, deck + 0.034]])[0], 0.24 * k, 0.24 * k, 0.24 * k);
      t.ink(d, stone);

      // The south wall, where the road comes off the bridge.
      const south = S([[0.8, 0.548], [0.86, 0.552], [0.93, 0.5], [0.975, 0.4], [1.0, 0.3], [1.04, 0.21], [1.12, 0.15]]);
      t.edge(south, 0.36);
      // Rocks standing off the point.
      for (const [u, w, h] of [[1.2, 0.08, 0.07], [1.34, 0.05, 0.04], [1.9, 0.12, 0.08], [2.6, 0.07, 0.05]]) {
        t.fill(S([[u - w / 2, 0.13], [u - w * 0.3, 0.13 + h * 0.8], [u, 0.13 + h], [u + w * 0.35, 0.13 + h * 0.6], [u + w / 2, 0.13]]), tone.deep);
        t.edge(S([[u - w * 0.7, 0.125], [u, 0.118], [u + w * 0.7, 0.125]]), 0.5, tone.ink, { taper: true });
      }

      // The bluff the road stops on, in the pampas grass.
      const bluff = t.ridge([[-3, 0.24], [-0.5, 0.26], [-0.1, 0.22], [0.15, 0.17], [0.34, 0.1], [0.5, 0.05], [0.75, 0.02], [1.2, 0.0], [4, -0.02]], 0.01, 14);
      t.fill(t.below(bluff), tone.deep);
      t.fill(t.below(bluff.map(([x, y]) => [x, y + 2.2 * k])), t.shade(t.tone.paper, 66));
      t.edge(bluff, 0.4);
      d = "";
      for (let u = -3; u < 1.1; u += 0.04 + R() * 0.06) d += t.tuft(U(u), t.at(bluff, U(u)) + (1 + R() * 22) * k, (4 + R() * 7) * k, 0.8);
      t.ink(d, tone.ink, 0.85);
      return P([[0.02, 0.2], [0.1, 0.4], [0.16, 0.545], [0.3, 0.55], [0.52, 0.55], [0.75, 0.55], [0.88, 0.555]]);
    },
  });

  // Wotans Throne from Cape Royal, on the North Rim.
  Bookplates.add("canyon", {
    caption: "GRAND CANYON",
    rise: 0.78,
    sky: { floor: 0.61, clouds: [[0.3, 0.88, 0.5], [0.74, 0.8, 0.38]] },
    arc: [0.61, 0.94],
    draw(t) {
      const { U, V, P, S, k, R, tone } = t;
      const rock = tone.clay;
      const glow = t.mix(tone.clay, tone.sun, 38);
      const shade = t.shade(tone.clay, 40);
      const dusty = t.mix(t.mix(tone.clay, tone.sun, 30), tone.haze, 24);
      // A course of rock between two heights, wherever a shape has any.
      const course = (shape, from, to, colour, opacity, u0 = -3, u1 = 4) => t.within(shape, () => t.fill(P([[u0, from], [u1, from], [u1, to], [u0, to]]), colour, opacity));

      // The South Rim, dead level, ten miles off.
      const rim = t.ridge([[-3, 0.62], [-0.5, 0.623], [0.1, 0.616], [0.4, 0.626], [0.9, 0.618], [1.5, 0.626], [4, 0.62]], 0.0025, 30);
      t.fill(t.below(rim), tone.haze);
      t.hatch(t.below(rim, 0.44), 0, 3.4, { w: 0.22, run: [10, 44], rest: [2, 9], colour: tone.near, opacity: 0.45, keep: (p) => p[1] > t.at(rim, p[0]) + 2 * k });
      t.edge(rim, 0.3, tone.ink, { opacity: 0.85 });

      // A temple: cliff and slope, cliff and slope, up to a cap.
      const temple = (centre, levels, body, lit, lean = 1) => {
        const left = levels.map(([half, v]) => [centre - half, v]);
        const right = levels.map(([half, v]) => [centre + half * lean, v]).reverse();
        t.fill(P(left.concat(right)), body);
        const arete = levels.map(([half, v], i) => [centre + half * (i % 2 ? 0.1 : -0.12), v]).reverse();
        t.fill(P(left.concat(arete)), lit);
        let d = "";
        levels.forEach(([half, v], i) => {
          if (i && i < levels.length - 1) d += t.cut(P([[centre - half, v]])[0], P([[centre + half * lean, v]])[0], 0.1, 0.26 * k, 0.1);
        });
        t.ink(d, tone.dark, 0.45);
        t.edge(P(left.concat(right.slice(0, 2))), 0.26, tone.ink, { opacity: 0.8 });
      };
      for (const [centre, size, lift] of [[-2.5, 1.2, 0], [-1.6, 0.9, 0.01], [1.62, 1, 0], [2.3, 0.8, 0.012], [3.2, 1.25, -0.005]]) {
        temple(centre, [[0.3 * size, 0.42], [0.2 * size, 0.49 + lift], [0.185 * size, 0.525 + lift], [0.1 * size, 0.56 + lift], [0.09 * size, 0.59 + lift], [0.04 * size, 0.606 + lift], [0.034 * size, 0.63 + lift]], tone.far, t.mix(dusty, tone.haze, 45), 0.9 + (centre % 1) * 0.2);
      }
      // The benches under them, banded like everything here.
      const bench = t.ridge([[-3, 0.47], [-1, 0.45], [-0.2, 0.475], [0.3, 0.45], [0.8, 0.46], [1.4, 0.44], [2.2, 0.47], [4, 0.45]], 0.006, 14);
      t.fill(t.below(bench), tone.paper);
      t.hatch(t.below(bench, 0.3), 0.03, 3.6, { w: 0.22, run: [8, 30], rest: [3, 10], colour: tone.dark, opacity: 0.45, keep: (p) => p[1] > t.at(bench, p[0]) + 2 * k });
      // Vishnu Temple.
      temple(0.2, [[0.21, 0.4], [0.135, 0.5], [0.125, 0.545], [0.066, 0.582], [0.06, 0.618], [0.022, 0.645], [0.016, 0.678], [0, 0.698]], tone.near, dusty, 1.1);
      const gulf = t.ridge([[-3, 0.36], [0, 0.38], [0.4, 0.34], [1, 0.38], [4, 0.36]], 0.008, 10);
      t.fill(t.below(gulf), tone.deep);

      // The promontory that comes in from the left, in steps.
      const wall = t.rough(P([[-1.15, 0.2], [-1.0, 0.36], [-0.98, 0.42], [-0.86, 0.5], [-0.84, 0.56], [-0.7, 0.6], [-0.68, 0.635], [-0.3, 0.64], [-0.07, 0.63], [0.02, 0.612], [0.035, 0.565], [0.1, 0.53], [0.112, 0.485], [0.185, 0.43], [0.195, 0.385], [0.26, 0.315], [0.268, 0.27], [0.34, 0.16], [0.36, 0.0], [-1.15, 0.0]]), 0.4, 5);
      t.fill(wall, tone.near);
      course(wall, 0.565, 0.65, dusty);
      course(wall, 0.43, 0.487, dusty, 0.8);
      course(wall, 0.27, 0.317, dusty, 0.55);
      t.hatch(wall, 0.0, 3.6, { w: 0.22, run: [6, 24], rest: [3, 10], colour: tone.deep, opacity: 0.5 });
      t.edge(wall.filter(([, y]) => y < V(0.2)), 0.36);

      // The Throne: a cap, a wooded bench, the great wall, talus, and
      // the Redwall under it all.
      const throne = t.rough(P([[0.12, 0.08], [0.22, 0.2], [0.292, 0.3], [0.3, 0.362], [0.36, 0.42], [0.42, 0.49], [0.43, 0.5], [0.438, 0.6], [0.5, 0.625], [0.585, 0.655], [0.59, 0.705], [0.66, 0.71], [0.78, 0.712], [0.9, 0.707], [0.905, 0.66], [0.96, 0.635], [1.0, 0.605], [1.012, 0.5], [1.08, 0.42], [1.16, 0.365], [1.168, 0.3], [1.28, 0.2], [1.46, 0.08]]), 0.45, 5);
      t.fill(throne, tone.dark);
      // Talus, on the side the afternoon reaches.
      const talus = P([[0.3, 0.362], [0.36, 0.42], [0.42, 0.49], [0.43, 0.497], [0.48, 0.497], [0.56, 0.51], [0.66, 0.528], [0.645, 0.45], [0.665, 0.362]]);
      t.fill(talus, tone.near);
      t.dots(talus, 130, 0.55, tone.pale, 0.6);
      t.dots(P([[0.47, 0.612], [0.52, 0.628], [0.585, 0.655], [0.905, 0.66], [0.96, 0.635], [1.0, 0.6], [0.85, 0.61], [0.6, 0.62]]), 110, 0.5, tone.pale, 0.55);
      t.dots(P([[0.22, 0.2], [0.292, 0.3], [0.68, 0.3], [0.7, 0.2]]), 90, 0.5, tone.pale, 0.4);
      // The cap.
      const cap = P([[0.585, 0.655], [0.59, 0.705], [0.66, 0.71], [0.78, 0.712], [0.9, 0.707], [0.905, 0.66]]);
      t.fill(cap, shade);
      t.fill(P([[0.585, 0.655], [0.59, 0.705], [0.66, 0.71], [0.735, 0.711], [0.728, 0.658]]), glow);
      // The great wall, bright where it faces the sun.
      const bright = P([[0.438, 0.6], [0.47, 0.612], [0.52, 0.618], [0.6, 0.62], [0.655, 0.619], [0.66, 0.528], [0.56, 0.51], [0.48, 0.497], [0.43, 0.497]]);
      const dim = P([[0.655, 0.619], [0.72, 0.616], [0.85, 0.61], [1.0, 0.6], [1.012, 0.5], [0.9, 0.515], [0.78, 0.53], [0.66, 0.528]]);
      t.fill(bright, rock);
      t.fill(P([[0.438, 0.6], [0.47, 0.612], [0.52, 0.618], [0.6, 0.62], [0.655, 0.619], [0.656, 0.598], [0.6, 0.598], [0.5, 0.594], [0.437, 0.578]]), glow);
      t.fill(dim, shade);
      // The Redwall.
      course(throne, 0.3, 0.364, t.shade(tone.clay, 14), 1, -3, 0.67);
      course(throne, 0.3, 0.364, t.shade(tone.clay, 58), 1, 0.67, 4);
      // Joints down the cliffs.
      t.hatch(bright, 1.52, 3, { w: 0.3, run: [4, 16], rest: [2, 6], colour: shade, opacity: 0.8 });
      t.hatch(P([[0.585, 0.655], [0.59, 0.705], [0.735, 0.711], [0.728, 0.658]]), 1.52, 3, { w: 0.26, run: [3, 9], rest: [2, 5], colour: shade, opacity: 0.8 });
      t.hatch(dim, 1.55, 3.4, { w: 0.24, run: [4, 12], rest: [3, 9], colour: rock, opacity: 0.35 });
      t.hatch(P([[0.292, 0.3], [0.3, 0.364], [0.67, 0.364], [0.67, 0.3]]), 1.52, 3.2, { w: 0.26, run: [3, 9], rest: [2, 6], colour: tone.dark, opacity: 0.7 });
      t.edge(throne.filter(([, y]) => y < V(0.3)), 0.4);

      // The rim underfoot: Kaibab limestone, pale in the sun.
      const ground = t.ridge([[-3, 0.14], [-1, 0.17], [-0.2, 0.2], [0.1, 0.215], [0.255, 0.207], [0.3, 0.16], [0.335, 0.1], [0.45, 0.075], [0.6, 0.09], [0.75, 0.13], [0.9, 0.17], [1.1, 0.2], [1.5, 0.17], [4, 0.15]], 0.006, 16);
      t.fill(t.below(ground), tone.pale);
      t.fill(P([[-3, 0.14], [-1, 0.17], [-0.2, 0.2], [0.1, 0.215], [0.255, 0.207], [0.275, 0.15], [0.26, 0.085], [0.1, 0.07], [-3, 0.06]]), tone.lit);
      t.fill(P([[0.255, 0.207], [0.3, 0.16], [0.335, 0.1], [0.32, 0.0], [0.27, 0.0], [0.26, 0.085], [0.275, 0.15]]), tone.dark);
      t.edge(ground, 0.38);
      let d = "";
      for (const [a, b] of [[[0.02, 0.2], [0.06, 0.1]], [[0.16, 0.205], [0.17, 0.13]], [[-0.12, 0.19], [-0.05, 0.09]], [[0.06, 0.14], [0.2, 0.12]], [[-0.4, 0.15], [-0.2, 0.13]]]) d += t.cut(P([a])[0], P([b])[0], 0.1, 0.3 * k, 0.05, 0.08);
      t.ink(d, tone.dark, 0.7);
      t.dots(t.below(ground, -0.05), 260, 0.45, tone.dark, 0.5);

      // Junipers hold the edge; an old one has twisted with the wind.
      const pad = (u, v, w, h) => {
        const x = U(u);
        const y = V(v);
        if (!t.seen(x)) return;
        const top = [];
        for (let a = Math.PI; a <= Math.PI * 2.001; a += Math.PI / 6) top.push([x + Math.cos(a) * w * t.W * (0.86 + R() * 0.28), y + Math.sin(a) * h * t.H * (0.8 + R() * 0.4)]);
        const crown = t.spline(top, 5);
        t.fill(crown.concat([[x + w * t.W * 0.7, y + 1.5 * k], [x - w * t.W * 0.7, y + 1.5 * k]]), tone.deep);
        t.ink(t.ribbon(crown.slice(2, Math.round(crown.length * 0.62)), (s) => 0.5 * k * Math.sin(Math.PI * s)), tone.ink, 0.8);
      };
      for (let u = -3; u < 4; u += 0.12 + R() * 0.3) if (u < -0.3 || u > 1.05) pad(u, 0.145 + R() * 0.05, 0.04 + R() * 0.045, 0.03 + R() * 0.03);
      pad(0.47, 0.085, 0.05, 0.04);
      pad(0.61, 0.1, 0.032, 0.028);
      const trunk = S([[0.835, 0.15], [0.818, 0.2], [0.848, 0.24], [0.824, 0.285], [0.842, 0.33]], 8);
      const limb = S([[0.84, 0.235], [0.885, 0.262], [0.915, 0.3]], 8);
      const snag = S([[0.826, 0.275], [0.782, 0.3], [0.745, 0.292]], 8);
      const bare = S([[0.83, 0.2], [0.87, 0.21], [0.9, 0.2]], 6);
      t.ink(t.ribbon(trunk, (s) => (2.3 - 1.5 * s) * k) + t.ribbon(limb, (s) => (1.1 - 0.7 * s) * k) + t.ribbon(snag, (s) => (0.9 - 0.7 * s) * k) + t.ribbon(bare, (s) => (0.7 - 0.6 * s) * k), tone.sun);
      t.ink(t.ribbon(trunk.map(([x, y]) => [x + 0.9 * k, y]), (s) => (0.8 - 0.5 * s) * k), tone.dark, 0.55);
      for (const [u, v, w, h] of [[0.93, 0.3, 0.05, 0.036], [0.9, 0.325, 0.04, 0.03], [0.845, 0.335, 0.06, 0.04], [0.8, 0.352, 0.045, 0.034], [0.865, 0.365, 0.05, 0.036], [0.76, 0.3, 0.036, 0.028]]) pad(u, v, w, h);
      const front = t.ridge([[-3, 0.03], [0.3, 0.02], [0.6, 0.04], [0.9, 0.06], [1.3, 0.04], [4, 0.03]], 0.01, 12);
      t.fill(t.below(front), tone.deep);
      d = "";
      for (let u = -3; u < 4; u += 0.04 + R() * 0.07) d += t.tuft(U(u), t.at(front, U(u)) + (1 + R() * 4) * k, (4 + R() * 5) * k);
      t.ink(d, tone.ink, 0.85);
      return P([[0.12, 0.2], [0.25, 0.22], [0.3, 0.3], [0.36, 0.42], [0.42, 0.49], [0.44, 0.6], [0.52, 0.63], [0.585, 0.655], [0.6, 0.705], [0.76, 0.712]]);
    },
  });

  // The Great Sand Dunes, under the Sangre de Cristo.
  Bookplates.add("dunes", {
    caption: "GREAT SAND DUNES · COLORADO",
    rise: 0.84,
    sky: { floor: 0.66, clouds: [[0.74, 0.9, 0.42]] },
    arc: [0.56, 0.93],
    draw(t) {
      const { U, V, P, S, k, R, N, tone } = t;
      // The range, with snow still on it.
      const profile = [[-3, 0.6], [-1.4, 0.7], [-0.8, 0.64], [-0.3, 0.72], [0, 0.66], [0.12, 0.72], [0.22, 0.8], [0.3, 0.74], [0.4, 0.7], [0.52, 0.77], [0.6, 0.71], [0.72, 0.68], [0.84, 0.75], [0.96, 0.69], [1.2, 0.72], [1.6, 0.64], [2.2, 0.72], [3, 0.62], [4, 0.6]];
      const range = t.ridge(profile, 0.012, 22);
      t.fill(t.below(range), tone.haze);
      const snow = [];
      const under = [];
      range.forEach(([x, y], i) => {
        const reach = Math.max(0, (V(0.66) - y) * 0.75) * (0.55 + 0.45 * Math.abs(Math.sin(i * 0.9)));
        snow.push([x, y]);
        under.unshift([x + 1.5 * k, y + reach]);
      });
      t.fill(snow.concat(under), tone.ink, 0.92);
      t.hatch(t.below(range, 0.5), 1.2, 3, { w: 0.2, run: [3, 9], rest: [3, 8], opacity: 0.45 });
      t.edge(range, 0.3);
      const foot = t.ridge([[-3, 0.5], [0, 0.5], [0.5, 0.49], [1, 0.5], [4, 0.5]], 0.008, 12);
      t.fill(t.below(foot), tone.dark);
      t.firs(foot, -3, 4, { h: [3, 6], gap: 2.4, colour: tone.dark });

      // A dune: its skyline, and the knife-edge that runs down from the top
      // with the light on one side of it.
      const dune = (crest, spine, base, light) => {
        const sky = S(crest, 12);
        t.fill(t.below(sky, base), light || tone.lit);
        const edge = S(spine, 12);
        const lee = sky.filter(([x]) => x >= edge[0][0]);
        const shadow = edge.concat([[lee[lee.length - 1][0], V(base)]], lee.slice().reverse());
        const body = t.below(sky, base);
        // Ripples the wind left.
        for (let i = 1; i < 16; i++) {
          const line = sky.map(([x, y]) => [x - i * 1.2 * k, y + i * 4.6 * k + 3 * Math.sin(x * 0.05 + i) * k]);
          let d = "";
          for (let j = 2; j < line.length; j += 2) if (R() < 0.5 && !t.inside(line[j], shadow) && t.inside(line[j], body)) d += t.cut(line[j - 2], line[j], 0.05, 0.3 * k, 0.05);
          t.ink(d, tone.dark, 0.38);
        }
        t.fill(shadow, tone.dark);
        t.edge(sky, 0.38);
        t.edge(edge, 0.5, tone.ink, { taper: true });
        return { sky, edge };
      };
      dune([[-1.4, 0.4], [-0.9, 0.5], [-0.5, 0.44], [-0.2, 0.47]], [[-0.9, 0.5], [-0.8, 0.44], [-0.86, 0.38], [-0.7, 0.3]], 0.2, tone.pale);
      dune([[1.1, 0.42], [1.5, 0.52], [2, 0.44], [2.6, 0.5], [3.2, 0.4]], [[1.5, 0.52], [1.6, 0.45], [1.54, 0.4], [1.7, 0.3]], 0.2, tone.pale);
      const high = dune([[-0.4, 0.38], [-0.1, 0.44], [0.16, 0.53], [0.33, 0.61], [0.42, 0.63], [0.52, 0.6], [0.72, 0.52], [1.0, 0.45], [1.4, 0.38]], [[0.42, 0.63], [0.5, 0.56], [0.47, 0.49], [0.55, 0.42], [0.52, 0.34], [0.6, 0.24]], 0.2);
      dune([[-0.9, 0.3], [-0.4, 0.37], [-0.05, 0.44], [0.16, 0.49], [0.26, 0.48], [0.44, 0.4], [0.7, 0.32], [0.95, 0.28]], [[0.16, 0.49], [0.24, 0.43], [0.2, 0.37], [0.3, 0.3], [0.27, 0.22]], 0.14);
      dune([[0.4, 0.26], [0.62, 0.33], [0.8, 0.41], [0.9, 0.44], [1.0, 0.42], [1.3, 0.34], [1.8, 0.3], [2.4, 0.33], [3.4, 0.26]], [[0.9, 0.44], [0.97, 0.37], [0.93, 0.3], [1.02, 0.22]], 0.14);
      t.ink(t.figure(U(0.3), V(0.585), 5.5 * k) + t.figure(U(0.335), V(0.607), 5 * k), tone.deep);

      // Medano Creek, braided over the flats.
      const flats = t.ridge([[-3, 0.2], [0, 0.2], [0.5, 0.185], [1, 0.2], [4, 0.2]], 0.006, 6);
      t.fill(t.below(flats), tone.near);
      t.edge(flats, 0.3, tone.ink, { opacity: 0.7 });
      for (let i = 0; i < 6; i++) {
        const braid = t.ridge([[-3, 0.165 - i * 0.03], [4, 0.165 - i * 0.03]], 0.018, 3 + i * 0.7).filter((_, j) => j % 3 === 0);
        const smooth = t.spline(braid, 4);
        let d = "";
        for (let j = 6; j < smooth.length; j += 6) if (R() < 0.8) d += t.ribbon(smooth.slice(j - 6, j + 1), (s) => (0.3 + i * 0.12) * k * Math.sin(Math.PI * s));
        t.ink(d, tone.ink, 0.75);
      }
      // Rabbitbrush on the near bank.
      const bank = t.ridge([[-3, 0.06], [0.2, 0.04], [0.5, 0.0], [0.8, 0.03], [1.2, 0.07], [4, 0.06]], 0.02, 10);
      t.fill(t.below(bank), tone.deep);
      let d = "";
      for (let u = -3; u < 4; u += 0.035 + R() * 0.05) d += t.tuft(U(u), t.at(bank, U(u)) + (1 + R() * 10) * k, (5 + R() * 6) * k);
      t.ink(d, tone.ink, 0.9);
      return P([[0.72, 0.13], [0.62, 0.2], [0.6, 0.24], [0.52, 0.34], [0.55, 0.42], [0.47, 0.49], [0.5, 0.56], [0.42, 0.63]]);
    },
  });

  // The Flatirons, from the meadow at Chautauqua.
  Bookplates.add("flatirons", {
    caption: "THE FLATIRONS · BOULDER",
    rise: 0.76,
    sky: { floor: 0.6, clouds: [[0.3, 0.87, 0.45]] },
    arc: [0.5, 0.94],
    draw(t) {
      const { U, V, P, S, k, R, N, tone } = t;
      // Traced from a photograph taken in the meadow: [x, y] across and down the print.
      const ph = ([x, y]) => [(x - 0.04) * 1.2, 0.225 + (0.8 - y) * 0.98];
      const at = (points) => P(points.map(ph));

      // The phone band is four times as wide: plant it more thinly there.
      const thin = t.compact ? 1.7 : 1;
      // Bear Peak and South Boulder Peak, away to the south.
      const back = t.ridge([[-3, 0.5], [-2.3, 0.6], [-1.85, 0.74], [-1.6, 0.66], [-1.32, 0.79], [-1.05, 0.63], [-0.6, 0.6], [-0.2, 0.62], [0.1, 0.57], [0.5, 0.5], [1.0, 0.52], [1.3, 0.58], [1.8, 0.52], [2.6, 0.46], [4, 0.42]], 0.008, 14);
      t.fill(t.below(back), tone.haze);
      t.hatch(t.below(back, 0.4), 1.2, 3 * thin, { w: 0.2, run: [3, 9], rest: [3, 9], opacity: 0.4 });
      t.edge(back, 0.28, tone.ink, { opacity: 0.8 });

      // Green Mountain, wooded to the top.
      const skyline = [[0, 0.5], [0.1, 0.47], [0.16, 0.44], [0.22, 0.42], [0.3, 0.41], [0.37, 0.41], [0.45, 0.425], [0.52, 0.435], [0.57, 0.42], [0.62, 0.41], [0.7, 0.405], [0.76, 0.44], [0.8, 0.45], [0.85, 0.47], [0.9, 0.5], [1.0, 0.51]].map(ph);
      const mountain = t.ridge([[-3, 0.34], [-2, 0.44], [-1.4, 0.5], [-0.9, 0.46], [-0.5, 0.5], [-0.2, 0.5], ...skyline, [1.3, 0.5], [1.6, 0.53], [2.0, 0.45], [2.6, 0.39], [3.2, 0.35], [4, 0.31]], 0.006, 34);
      t.fill(t.below(mountain), tone.dark);
      t.firs(mountain, -3, 4, { h: [2.5, 5], gap: 2.1 * thin, colour: tone.dark, sink: 1 });

      // Under the trees the ground shows through in places.
      for (const clearing of [[[0.74, 0.6], [0.83, 0.585], [0.93, 0.61], [0.97, 0.66], [0.88, 0.7], [0.78, 0.68]], [[0.5, 0.6], [0.55, 0.63], [0.52, 0.69], [0.47, 0.66]], [[0.27, 0.53], [0.3, 0.6], [0.265, 0.62]]]) t.fill(t.spline(at(clearing.concat([clearing[0], clearing[1]])), 6), tone.near);

      // The slabs. Each leans back into the mountain: a lit face, the
      // rib that splits it, and the dark underside along its lower edge.
      const slabs = [];
      const slab = (face, under, seams, angle, second) => {
        if (under) t.fill(at(under), tone.deep);
        const poly = at(face);
        slabs.push(poly);
        t.fill(poly, tone.lit);
        if (second) t.fill(at(second), tone.pale);
        t.hatch(poly, angle, 5.2, { w: 0.3, run: [7, 26], rest: [4, 14], colour: tone.dark, opacity: 0.7 });
        for (const seam of seams) t.edge(t.rough(at(seam), 0.5, 5), 0.4, tone.dark, { taper: true });
      };
      // The Fifth and Fourth, small on the south shoulder.
      slab([[0.062, 0.488], [0.067, 0.52], [0.032, 0.565], [0.006, 0.578], [0.028, 0.53]], [[0.067, 0.52], [0.072, 0.53], [0.035, 0.578], [0.006, 0.59], [0.006, 0.578], [0.032, 0.565]], [], 2.3);
      slab([[0.118, 0.452], [0.121, 0.48], [0.092, 0.512], [0.074, 0.515], [0.094, 0.476]], [[0.121, 0.48], [0.126, 0.49], [0.094, 0.524], [0.074, 0.527], [0.074, 0.515], [0.092, 0.512]], [], 2.3);
      // The Third.
      slab(
        [[0.255, 0.428], [0.264, 0.455], [0.259, 0.5], [0.263, 0.545], [0.246, 0.585], [0.2, 0.6], [0.15, 0.617], [0.1, 0.638], [0.083, 0.607], [0.13, 0.565], [0.19, 0.5], [0.236, 0.446]],
        [[0.263, 0.545], [0.272, 0.556], [0.252, 0.6], [0.2, 0.617], [0.15, 0.634], [0.1, 0.655], [0.1, 0.638], [0.15, 0.617], [0.2, 0.6], [0.246, 0.585]],
        [[[0.252, 0.455], [0.2, 0.52], [0.15, 0.578], [0.105, 0.622]], [[0.258, 0.505], [0.215, 0.558], [0.17, 0.598]]],
        2.28,
        [[0.259, 0.5], [0.263, 0.545], [0.246, 0.585], [0.2, 0.6], [0.17, 0.598], [0.215, 0.558], [0.258, 0.505]]
      );
      // The Second, in two leaves.
      slab(
        [[0.493, 0.417], [0.49, 0.465], [0.46, 0.516], [0.4, 0.573], [0.33, 0.613], [0.285, 0.633], [0.288, 0.616], [0.31, 0.58], [0.365, 0.525], [0.43, 0.463], [0.47, 0.434]],
        [[0.49, 0.465], [0.497, 0.478], [0.465, 0.53], [0.404, 0.588], [0.332, 0.628], [0.285, 0.648], [0.285, 0.633], [0.33, 0.613], [0.4, 0.573], [0.46, 0.516]],
        [[[0.489, 0.44], [0.43, 0.492], [0.36, 0.556], [0.297, 0.612]]],
        2.44,
        [[0.489, 0.44], [0.49, 0.465], [0.46, 0.516], [0.4, 0.573], [0.33, 0.613], [0.297, 0.612], [0.36, 0.556], [0.43, 0.492]]
      );
      // The First, the highest of them.
      slab(
        [[0.635, 0.333], [0.662, 0.345], [0.688, 0.382], [0.705, 0.398], [0.698, 0.415], [0.735, 0.425], [0.737, 0.46], [0.712, 0.52], [0.67, 0.562], [0.638, 0.592], [0.6, 0.613], [0.562, 0.638], [0.545, 0.59], [0.556, 0.53], [0.585, 0.44], [0.612, 0.362]],
        [[0.737, 0.46], [0.747, 0.474], [0.722, 0.535], [0.677, 0.578], [0.642, 0.608], [0.602, 0.63], [0.563, 0.655], [0.562, 0.638], [0.6, 0.613], [0.638, 0.592], [0.67, 0.562], [0.712, 0.52]],
        [[[0.688, 0.382], [0.672, 0.44], [0.655, 0.5], [0.622, 0.566], [0.6, 0.613]], [[0.6, 0.5], [0.635, 0.468], [0.668, 0.45]]],
        2.0,
        [[0.688, 0.382], [0.705, 0.398], [0.698, 0.415], [0.735, 0.425], [0.737, 0.46], [0.712, 0.52], [0.67, 0.562], [0.638, 0.592], [0.6, 0.613], [0.622, 0.566], [0.655, 0.5], [0.672, 0.44]]
      );
      // More of them off to the south, for anyone with a wider view.
      for (const [u, v, size] of [[-0.34, 0.47, 0.1], [-0.92, 0.45, 0.12], [-1.24, 0.6, 0.16], [-1.78, 0.58, 0.13], [1.46, 0.47, 0.08]]) {
        const lean = (points) => P(points.map(([a, b]) => [u + a * size, v + b * size]));
        t.fill(lean([[0.04, -0.3], [0.1, -0.36], [-0.5, -1.05], [-0.72, -1.1], [-0.72, -1], [-0.48, -0.94]]), tone.deep);
        const face = lean([[0, 0], [0.04, -0.3], [-0.48, -0.94], [-0.72, -1], [-0.3, -0.36]]);
        slabs.push(face);
        t.fill(face, tone.lit);
        t.hatch(face, 2.3, 5, { w: 0.28, run: [6, 18], rest: [4, 12], colour: tone.dark, opacity: 0.65 });
      }
      // The light catches every crest.
      for (const crest of [[[0.083, 0.607], [0.13, 0.565], [0.19, 0.5], [0.236, 0.446], [0.255, 0.428], [0.264, 0.455]], [[0.288, 0.616], [0.31, 0.58], [0.365, 0.525], [0.43, 0.463], [0.47, 0.434], [0.493, 0.417]], [[0.545, 0.59], [0.556, 0.53], [0.585, 0.44], [0.612, 0.362], [0.635, 0.333], [0.662, 0.345], [0.688, 0.382], [0.705, 0.398]]]) t.edge(t.rough(at(crest), 0.35, 5), 0.5, tone.sun);

      // Pines over the whole flank, thick at its foot.
      const forest = t.ridge([[-3, 0.3], [-1, 0.36], [-0.3, 0.38], ...[[0, 0.62], [0.08, 0.64], [0.16, 0.662], [0.25, 0.652], [0.3, 0.668], [0.42, 0.652], [0.5, 0.662], [0.56, 0.672], [0.62, 0.662], [0.72, 0.656], [0.8, 0.69], [0.9, 0.715], [1, 0.73]].map(ph), [1.5, 0.27], [2.4, 0.26], [4, 0.24]], 0.008, 26);
      let d = "";
      for (let x = t.left - 6; x < t.right + 6; x += (0.9 + R() * 1.5) * k * thin) {
        const top = t.at(mountain, x) + 6 * k;
        const bottom = t.at(forest, x);
        if (bottom - top < 4 * k) continue;
        const y = top + (bottom - top) * Math.pow(R(), 0.8);
        if (slabs.some((face) => t.inside([x, y - 3 * k], face))) continue;
        d += t.fir(x, y, (4.5 + R() * 4) * k);
      }
      t.ink(d, tone.deep, 0.9);
      const stand = t.shade(tone.paper, 48);
      t.fill(t.below(forest), stand);
      t.firs(forest, -3, 4, { h: [7, 13], gap: 2.4 * (t.compact ? 1.35 : 1), colour: stand, sink: 2 });
      // And a nearer rank of them along the edge of the meadow.
      const front = t.ridge([[-3, 0.25], [-1, 0.285], [0, 0.3], [0.2, 0.285], [0.45, 0.262], [0.7, 0.25], [1, 0.248], [2, 0.25], [4, 0.235]], 0.01, 22);
      const rank = t.shade(tone.paper, 64);
      t.fill(t.below(front), rank);
      t.firs(front, -3, 4, { h: [8, 17], gap: 3.1 * (t.compact ? 1.35 : 1), colour: rank, sink: 2 });

      // The meadow, with the trail going up through it.
      const meadow = t.ridge([[-3, 0.22], [-1, 0.245], [0, 0.262], [0.15, 0.245], [0.4, 0.222], [0.7, 0.212], [1, 0.206], [2, 0.215], [4, 0.2]], 0.004, 8);
      t.fill(t.below(meadow), tone.pale);
      const near = [[0.43, -0.05], [0.44, 0.04], [0.5, 0.1], [0.47, 0.15], [0.515, 0.19], [0.524, 0.215]];
      const off = [[0.58, -0.05], [0.54, 0.04], [0.555, 0.1], [0.5, 0.15], [0.532, 0.19], [0.532, 0.215]];
      const path = S(near, 8).concat(S(off, 8).reverse());
      // Grass: short strokes standing up, longer as they come nearer.
      let blades = "";
      let shadows = "";
      let row = 2.2 * k;
      for (let y = V(0.2); y < V(-0.02); y += row, row *= 1.14) {
        const depth = (y - V(0.2)) / (V(-0.02) - V(0.2));
        for (let x = t.left - 4; x < t.right + 4; x += (2.2 + R() * 4.6) * k * (0.7 + depth) * thin) {
          const p = [x, y + (R() - 0.5) * row];
          if (p[1] < t.at(meadow, x) + 2 * k || t.inside(p, path)) continue;
          const tall = (1.8 + depth * 4.2) * (0.6 + R() * 0.8) * k;
          const blade = t.cut(p, [p[0] + (R() - 0.4) * tall * 0.5, p[1] - tall], 0.34 * k, 0.24 * k, 0.03);
          if (R() < 0.36) shadows += blade;
          else blades += blade;
        }
      }
      t.ink(shadows, tone.dark, 0.55);
      t.ink(blades, tone.sun, 0.95);
      for (const [v, bend] of [[0.165, 0.012], [0.105, -0.014]]) t.edge(t.ridge([[-3, v], [0.3, v + bend], [0.9, v - bend], [4, v]], 0.008, 4), 0.3, tone.dark, { opacity: 0.3 });
      t.fill(path, tone.sun);
      t.edge(S(near, 8), 0.3, tone.dark, { opacity: 0.45 });
      // A rail fence at the edge of it.
      d = "";
      const posts = [];
      for (let u = 0.72; u < 4; u += 0.085) posts.push([U(u), V(0.115 + 0.012 * Math.sin(u * 9) - (u - 0.72) * 0.01)]);
      for (let u = -0.1; u > -3; u -= 0.085) posts.unshift([U(u), V(0.135 + 0.012 * Math.sin(u * 9))]);
      posts.forEach(([x, y], i) => {
        if (!t.seen(x)) return;
        d += t.cut([x, y + 1.5 * k], [x, y - 8.5 * k], 0.8 * k, 0.75 * k, 0.6 * k);
        const next = posts[i + 1];
        if (next && next[0] - x < 0.1 * t.W) for (const rail of [6.4, 3.2]) d += t.cut([x, y - rail * k], [next[0], next[1] - rail * k], 0.42 * k, 0.5 * k, 0.42 * k, 0.02);
      });
      t.ink(d, tone.deep);
      // Rocks left lying in the grass.
      for (const [u, v, w] of [[0.2, 0.13, 0.07], [0.28, 0.07, 0.1], [0.82, 0.04, 0.09], [-0.6, 0.1, 0.1], [-1.4, 0.07, 0.09], [1.6, 0.06, 0.1], [2.5, 0.09, 0.08]]) {
        t.fill(P([[u - w / 2, v], [u - w * 0.36, v + w * 0.3], [u + w * 0.1, v + w * 0.38], [u + w * 0.46, v + w * 0.2], [u + w / 2, v]]), tone.dark);
        t.fill(P([[u - w * 0.36, v + w * 0.3], [u + w * 0.1, v + w * 0.38], [u + w * 0.02, v + w * 0.18], [u - w * 0.26, v + w * 0.14]]), tone.sun);
      }
      // Tall grass at the very front.
      const lip = t.ridge([[-3, 0.045], [0, 0.05], [0.3, 0.03], [0.5, 0.012], [0.75, 0.03], [1, 0.05], [4, 0.045]], 0.012, 12);
      t.fill(t.below(lip), tone.deep);
      d = "";
      for (let x = t.left - 4; x < t.right + 4; x += (2.5 + R() * 4) * k * thin) d += t.tuft(x, t.at(lip, x) + (0.5 + R() * 9) * k, (5 + R() * 6) * k, 0.8);
      t.ink(d, tone.ink, 0.9);
      return P([[0.5, 0.02], [0.525, 0.1], [0.485, 0.15], [0.525, 0.2], [0.55, 0.28], [0.6, 0.34]].concat([[0.562, 0.638], [0.545, 0.59], [0.556, 0.53], [0.585, 0.44], [0.612, 0.362], [0.635, 0.333]].map(ph)));
    },
  });

  // The Golden Gate, from the Marin side.
  Bookplates.add("goldengate", {
    caption: "GOLDEN GATE BRIDGE",
    rise: 0.97,
    sky: { floor: 0.52, clouds: [[0.8, 0.84, 0.4]] },
    arc: [0.4, 0.92],
    draw(t) {
      const { U, V, P, S, k, R, tone } = t;
      const steel = tone.clay;
      const steelDark = t.shade(tone.clay, 34);
      // The city on its hills across the water.
      const hills = t.ridge([[-3, 0.45], [-1, 0.48], [-0.2, 0.45], [0.3, 0.43], [0.62, 0.44], [0.8, 0.475], [0.95, 0.46], [1.2, 0.445], [1.8, 0.48], [4, 0.44]], 0.006, 9);
      t.fill(t.below(hills), tone.haze);
      let d = "";
      for (let u = 0.84; u < 1.5; u += 0.012 + R() * 0.02) {
        const h = 0.01 + R() * 0.035 * (1 - Math.abs(u - 1.05) * 1.6);
        if (h > 0.012) d += t.trace(P([[u, 0.44], [u, 0.455 + h], [u + 0.012, 0.455 + h], [u + 0.012, 0.44]])) + "Z";
      }
      d += t.trace(P([[0.985, 0.44], [0.995, 0.53], [1.005, 0.44]])) + "Z";
      t.ink(d, tone.haze);

      // The strait.
      const sea = 0.39;
      t.fill(P([[-3, sea], [4, sea], [4, -0.2], [-3, -0.2]]), tone.near);
      t.water(sea, 0, { gap: 1.5 });
      t.ink(t.trace(P([[0.61, 0.3], [0.622, 0.345], [0.634, 0.3]])) + "Z" + t.cut(P([[0.6, 0.297]])[0], P([[0.645, 0.297]])[0], 0.5 * k, 0.6 * k, 0.4 * k), tone.ink);

      // Fog coming in under the deck.
      const fog = (from, to, base, height, colour, opacity) => {
        const top = [];
        for (let u = from; u <= to; u += 0.012) {
          const along = (u - from) / (to - from);
          top.push([u, base + height * Math.sin(Math.PI * Math.min(1, along * 1.6)) ** 0.5 * (0.62 + 0.38 * Math.abs(Math.sin(u * 23 + base * 40))) * (1 - along * 0.75)]);
        }
        t.fill(P(top.concat([[to, base], [from, base]])), colour, opacity);
      };
      fog(-3, 0.74, 0.385, 0.085, tone.pale, 0.9);

      const deckTop = (u) => (u < 0.4 ? 0.412 + (0.4 - u) * 0.03 : 0.412 - (u - 0.4) * 0.05);
      const depth = (u) => 0.019 - 0.012 * Math.min(1, Math.max(0, (u + 0.4) / 1.6));
      const tower = (centre, base, top, scale) => {
        const height = top - base;
        const leg = 0.037 * scale;
        const gap = 0.062 * scale;
        const stages = [[0, 1], [0.44, 0.88], [0.62, 0.77], [0.79, 0.67], [1, 0.67]];
        for (const side of [-1, 1]) {
          for (let i = 0; i < stages.length - 1; i++) {
            const [from, width] = stages[i];
            const to = stages[i + 1][0];
            const inner = centre + side * (gap / 2);
            const outer = inner + side * leg * width;
            const lo = Math.min(inner, outer);
            const hi = Math.max(inner, outer);
            t.fill(P([[lo, base + height * from], [lo, base + height * to], [hi, base + height * to], [hi, base + height * from]]), steel);
            t.fill(P([[lo + (hi - lo) * 0.66, base + height * from], [lo + (hi - lo) * 0.66, base + height * to], [hi, base + height * to], [hi, base + height * from]]), steelDark);
          }
        }
        // The portals between the legs, and the bracing under the roadway.
        for (const at of [0.27, 0.46, 0.63, 0.79, 0.955]) {
          const tall = (at > 0.9 ? 0.05 : 0.036) * height;
          t.fill(P([[centre - gap / 2, base + height * at], [centre - gap / 2, base + height * at + tall], [centre + gap / 2, base + height * at + tall], [centre + gap / 2, base + height * at]]), steel);
          t.fill(P([[centre - gap / 2, base + height * at], [centre - gap / 2, base + height * at + tall * 0.3], [centre + gap / 2, base + height * at + tall * 0.3], [centre + gap / 2, base + height * at]]), steelDark);
        }
        let brace = "";
        for (const [from, to] of [[0.03, 0.14], [0.14, 0.26]]) {
          const [a, b, c, e] = P([[centre - gap / 2, base + height * from], [centre + gap / 2, base + height * to], [centre + gap / 2, base + height * from], [centre - gap / 2, base + height * to]]);
          brace += t.cut(a, b, 0.5 * k * scale, 0.5 * k * scale, 0.5 * k * scale) + t.cut(c, e, 0.5 * k * scale, 0.5 * k * scale, 0.5 * k * scale);
        }
        t.ink(brace, steel);
        t.fill(P([[centre - gap / 2 - leg * 1.5, base - 0.03 * scale], [centre - gap / 2 - leg * 1.3, base + 0.012 * scale], [centre + gap / 2 + leg * 1.3, base + 0.012 * scale], [centre + gap / 2 + leg * 1.5, base - 0.03 * scale]]), tone.pale);
      };
      const cable = (points, w) => t.edge(S(points, 10), w, steel);
      const hangers = (line, from, to, step, w) => {
        let h = "";
        for (let u = from; u < to; u += step(u)) {
          const x = U(u);
          const y = t.at(line, x);
          if (y < V(deckTop(u)) - 1) h += t.cut([x, y], [x, V(deckTop(u))], w * k, w * k, w * k);
        }
        t.ink(h, steel, 0.9);
      };
      const far = S([[0.4, 0.915], [0.47, 0.74], [0.54, 0.59], [0.61, 0.48], [0.665, 0.436], [0.71, 0.446], [0.75, 0.5], [0.79, 0.606]], 10);
      const beyond = S([[0.79, 0.606], [0.87, 0.5], [0.95, 0.43], [1.1, 0.385], [1.5, 0.36]], 10);
      const side = S([[-0.6, 0.428], [-0.3, 0.44], [-0.12, 0.49], [0.02, 0.575], [0.15, 0.68], [0.28, 0.8], [0.4, 0.915]], 10);

      tower(0.79, 0.3, 0.615, 0.44);
      hangers(far, 0.42, 0.79, (u) => 0.024 - (u - 0.4) * 0.03, 0.16);
      hangers(beyond, 0.8, 1.4, () => 0.012, 0.12);
      hangers(side, -0.5, 0.385, () => 0.026, 0.18);
      // The roadway.
      const road = [];
      const under = [];
      for (let u = -3; u <= 4; u += 0.05) {
        road.push([u, deckTop(u)]);
        under.unshift([u, deckTop(u) - depth(u)]);
      }
      t.fill(P(road.concat(under)), steel);
      t.edge(P(road), 0.22, tone.ink, { opacity: 0.85 });
      t.edge(far, 0.55, steel);
      t.edge(beyond, 0.4, steel);
      tower(0.4, 0.2, 0.925, 1);
      t.edge(side, 0.7, steel);
      fog(0.2, 1.3, 0.385, 0.05, tone.pale, 0.75);
      fog(-3, 0.5, 0.36, 0.06, tone.haze, 0.95);

      // The headland underfoot.
      const head = t.ridge([[-3, 0.2], [-0.6, 0.27], [-0.2, 0.31], [0.05, 0.28], [0.22, 0.21], [0.38, 0.13], [0.6, 0.07], [0.9, 0.035], [1.5, 0.09], [4, 0.13]], 0.008, 14);
      t.fill(t.below(head), tone.deep);
      t.edge(head, 0.4);
      d = "";
      for (let u = -3; u < 4; u += 0.03 + R() * 0.05) {
        const x = U(u);
        d += t.tuft(x, t.at(head, x) + (2 + R() * 26) * k, (3 + R() * 4) * k);
      }
      t.ink(d, tone.ink, 0.8);
      return side;
    },
  });

  // Grays and Torreys, from Stevens Gulch.
  Bookplates.add("grays", {
    caption: "GRAYS & TORREYS",
    rise: 0.9,
    sky: { floor: 0.64, clouds: [[0.5, 0.93, 0.38]] },
    arc: [0.6, 0.95],
    draw(t) {
      const { U, V, P, S, k, R, N, tone } = t;
      const disc = (x, y, r) => `M${(x - r).toFixed(1)},${y.toFixed(1)}a${r.toFixed(2)},${r.toFixed(2)} 0 1,0 ${(2 * r).toFixed(2)},0a${r.toFixed(2)},${r.toFixed(2)} 0 1,0 ${(-2 * r).toFixed(2)},0Z`;
      // Light on every slope that faces it: the rising side of each peak in a
      // skyline, down to `base`.
      const facets = (profile, base, colour, from, to) => {
        let valley = 0;
        for (let i = 1; i < profile.length; i++) {
          const rising = profile[i][1] > profile[i - 1][1];
          const more = i + 1 < profile.length && profile[i + 1][1] > profile[i][1];
          if (!rising) valley = i;
          else if (!more && profile[i][0] >= from && profile[i][0] <= to) {
            const [u, v] = profile[i];
            const u0 = profile[valley][0];
            const face = P(profile.slice(valley, i + 1).concat([[u + 0.03, v - (v - base) * 0.5], [u - 0.02, base], [u0 + (u - u0) * 0.6, base]]));
            t.fill(face, colour);
            t.hatch(face, 1.3, 3, { w: 0.24, run: [4, 12], rest: [2, 7], colour: tone.dark, opacity: 0.5 });
          }
        }
      };

      // The two of them: Grays broad on the left, Torreys sharp on the right.
      const line = [[-3, 0.5], [-2.3, 0.64], [-1.8, 0.56], [-1.2, 0.7], [-0.8, 0.6], [-0.4, 0.66], [-0.12, 0.6], [0.02, 0.645], [0.09, 0.705], [0.16, 0.755], [0.22, 0.785], [0.275, 0.8], [0.33, 0.8], [0.38, 0.775], [0.43, 0.73], [0.48, 0.675], [0.525, 0.64], [0.56, 0.655], [0.6, 0.715], [0.635, 0.775], [0.662, 0.83], [0.68, 0.845], [0.7, 0.81], [0.735, 0.76], [0.775, 0.725], [0.82, 0.705], [0.88, 0.64], [0.96, 0.59], [1.1, 0.55], [1.5, 0.66], [1.9, 0.54], [2.4, 0.62], [2.9, 0.52], [4, 0.48]];
      const peaks = t.ridge(line, 0.004, 40);
      t.fill(t.below(peaks), tone.dark);
      facets(line, 0.3, tone.pale, -3, -0.1);
      facets(line, 0.3, tone.pale, 1.2, 4);
      // Each has a face to the light, and a spur that divides it from the shade.
      const grays = P([[-0.4, 0.3], [-0.12, 0.6], [0.02, 0.645], [0.09, 0.705], [0.16, 0.755], [0.22, 0.785], [0.275, 0.8], [0.315, 0.802], [0.332, 0.71], [0.3, 0.62], [0.335, 0.52], [0.31, 0.42], [0.34, 0.26], [-0.4, 0.26]]);
      const torreys = P([[0.525, 0.64], [0.56, 0.655], [0.6, 0.715], [0.635, 0.775], [0.662, 0.83], [0.68, 0.845], [0.69, 0.75], [0.665, 0.65], [0.7, 0.55], [0.672, 0.44], [0.7, 0.26], [0.49, 0.26], [0.52, 0.4], [0.5, 0.52]]);
      const shade = P([[0.315, 0.802], [0.33, 0.8], [0.38, 0.775], [0.43, 0.73], [0.48, 0.675], [0.525, 0.64], [0.5, 0.52], [0.52, 0.4], [0.49, 0.26], [0.34, 0.26], [0.31, 0.42], [0.335, 0.52], [0.3, 0.62], [0.332, 0.71]]);
      t.fill(shade, tone.near);
      t.hatch(shade, 1.4, 3.6, { w: 0.2, run: [4, 12], rest: [5, 14], colour: tone.dark, opacity: 0.55 });
      for (const face of [grays, torreys]) {
        t.fill(face, tone.lit);
        t.hatch(face, 1.22, 3.4, { w: 0.26, run: [8, 26], rest: [3, 9], colour: tone.dark, opacity: 0.55 });
      }
      // Bands of cliff across both faces.
      let d = "";
      for (const [a, b] of [[[0.07, 0.63], [0.31, 0.675]], [[-0.02, 0.54], [0.32, 0.58]], [[0.05, 0.44], [0.315, 0.47]], [[0.56, 0.6], [0.672, 0.63]], [[0.6, 0.7], [0.685, 0.722]], [[0.51, 0.5], [0.69, 0.53]], [[0.52, 0.4], [0.675, 0.42]]]) d += t.cut(P([a])[0], P([b])[0], 0.2 * k, 0.55 * k, 0.2 * k, -0.02);
      t.ink(d, tone.dark, 0.7);
      // Snow: the couloir on Torreys, and what is left in the gullies.
      d = t.ribbon(S([[0.672, 0.83], [0.655, 0.76], [0.635, 0.69], [0.618, 0.61], [0.612, 0.54]], 8), (s) => (0.4 + 2.5 * Math.sin(Math.PI * Math.min(1, s * 1.1)) ** 1.2) * k);
      const gully = ([u, v, drop, lean, wide]) => t.ribbon(S([[u, v], [u + lean * 0.4, v - drop * 0.5], [u + lean, v - drop]], 8), (s) => (0.25 + wide * Math.sin(Math.PI * Math.min(1, s * 1.15))) * k);
      for (const streak of [[0.255, 0.785, 0.17, -0.04, 1.05], [0.18, 0.75, 0.14, -0.035, 0.9], [0.11, 0.69, 0.1, -0.03, 0.8], [0.585, 0.68, 0.12, -0.025, 0.85]]) d += gully(streak);
      t.ink(d, tone.ink);
      d = "";
      for (const streak of [[0.455, 0.69, 0.17, -0.02, 0.9], [0.39, 0.755, 0.15, -0.015, 0.8], [0.755, 0.735, 0.14, 0.035, 0.9], [0.84, 0.675, 0.11, 0.035, 0.75]]) d += gully(streak);
      t.ink(d, tone.pale, 0.9);
      t.edge(peaks, 0.42);

      // The walls of the gulch: McClellan in shadow, Kelso in the sun.
      const westLine = [[-3, 0.52], [-2.4, 0.66], [-1.9, 0.58], [-1.4, 0.73], [-0.9, 0.66], [-0.5, 0.71], [-0.22, 0.67], [0.0, 0.6], [0.09, 0.52], [0.17, 0.44], [0.27, 0.36], [0.37, 0.3], [0.48, 0.265], [4, 0.2]];
      const west = t.ridge(westLine, 0.005, 30);
      t.fill(t.below(west), tone.deep);
      facets(westLine, 0.24, tone.dark, -3, -0.2);
      t.hatch(t.below(west, 0.2), 1.95, 4.4, { w: 0.2, run: [4, 11], rest: [5, 13], opacity: 0.2 });
      t.edge(west, 0.4);
      const eastLine = [[-3, 0.2], [0.5, 0.265], [0.62, 0.295], [0.73, 0.355], [0.83, 0.445], [0.91, 0.535], [1.0, 0.6], [1.15, 0.66], [1.35, 0.72], [1.7, 0.6], [2.1, 0.68], [2.6, 0.56], [3.2, 0.62], [4, 0.5]];
      const east = t.ridge(eastLine, 0.005, 30);
      t.fill(t.below(east), tone.near);
      t.hatch(t.below(east, 0.1), 0.62, 3, { w: 0.22, run: [4, 12], rest: [3, 8], opacity: 0.32 });
      t.dots(t.below(east, 0.1), 240, 0.4, tone.deep, 0.6);
      t.edge(east, 0.4);

      // The trail, switching back up Grays: dark on the lit rock, light below it.
      const way = [[0.5, 0.26], [0.42, 0.3], [0.47, 0.335], [0.37, 0.38], [0.42, 0.42], [0.29, 0.455], [0.2, 0.5], [0.28, 0.55], [0.18, 0.61], [0.265, 0.66], [0.2, 0.72], [0.28, 0.765], [0.3, 0.8]];
      const trail = S(way, 12);
      const first = trail.findIndex((p) => t.inside(p, grays));
      t.edge(trail.slice(0, first + 1), 0.3, tone.sun, { opacity: 0.9 });
      t.edge(trail.slice(first), 0.34, tone.deep, { opacity: 0.85 });

      // The floor of the gulch: the creek, and willows either side of it.
      const floor = t.ridge([[-3, 0.25], [0.2, 0.25], [0.5, 0.235], [0.8, 0.25], [4, 0.25]], 0.006, 9);
      t.fill(t.below(floor), tone.dark);
      const creek = S([[0.5, 0.25], [0.53, 0.2], [0.45, 0.15], [0.56, 0.1], [0.46, 0.04], [0.56, -0.04]], 10);
      t.ink(t.ribbon(creek, (s) => (0.5 + 3.2 * s) * k), tone.sun);
      const bush = t.shade(tone.paper, 66);
      let body = "";
      let lights = "";
      const across = creek.map(([x, y]) => [y, x]).reverse();
      for (let v = 0.215; v > -0.04; v -= 0.05) {
        const depth = (0.215 - v) / 0.26;
        for (let u = -3 + R() * 0.2; u < 4; u += (0.16 + R() * 0.2) * (0.75 + depth)) {
          const x = U(u);
          if (!t.seen(x) || Math.abs(x - t.at(across, V(v))) < (0.05 + depth * 0.08) * t.W) continue;
          const size = (0.024 + depth * 0.034) * t.W * (0.8 + R() * 0.4);
          const y = V(v + R() * 0.02);
          for (const [n, [dx, dy, scale]] of [[-1, 0.25, 0.7], [-0.35, -0.2, 1], [0.5, -0.05, 0.9], [1.1, 0.3, 0.65], [0, 0.55, 0.95], [-0.7, 0.6, 0.6], [0.75, 0.6, 0.6]].entries()) {
            const r = size * scale;
            const px = x + dx * size;
            const py = y + dy * size;
            body += disc(px, py, r);
            if (n > 3) continue;
            const arc = [];
            for (let a = 3.5; a <= 4.75; a += 0.25) arc.push([px + Math.cos(a) * r * 0.7, py + Math.sin(a) * r * 0.7]);
            lights += t.ribbon(arc, (q) => 0.36 * k * Math.sin(Math.PI * q));
          }
        }
      }
      t.ink(body, bush);
      t.ink(lights, tone.ink, 0.8);
      return P([[0.56, 0.1], [0.45, 0.15], [0.53, 0.2]].concat(way, [[0.43, 0.73], [0.525, 0.64], [0.6, 0.715], [0.68, 0.845]]));
    },
  });

  // Lake Haiyaha, in the boulders under Hallett Peak.
  Bookplates.add("haiyaha", {
    caption: "LAKE HAIYAHA",
    rise: 0.92,
    sky: { floor: 0.62, clouds: [[0.42, 0.91, 0.4]] },
    arc: [0.56, 0.94],
    draw(t) {
      const { U, V, P, S, k, R, N, tone } = t;
      const disc = (x, y, r) => `M${(x - r).toFixed(1)},${y.toFixed(1)}a${r.toFixed(2)},${r.toFixed(2)} 0 1,0 ${(2 * r).toFixed(2)},0a${r.toFixed(2)},${r.toFixed(2)} 0 1,0 ${(-2 * r).toFixed(2)},0Z`;
      // Light on every slope that faces it: the rising side of each peak in a
      // skyline, from the valley before it down to `base`.
      const facets = (profile, base, colour, from, to) => {
        let valley = 0;
        for (let i = 1; i < profile.length; i++) {
          const rising = profile[i][1] > profile[i - 1][1];
          const more = i + 1 < profile.length && profile[i + 1][1] > profile[i][1];
          if (!rising) valley = i;
          else if (!more && profile[i][0] >= from && profile[i][0] <= to) {
            const [u, v] = profile[i];
            const u0 = profile[valley][0];
            const face = P(profile.slice(valley, i + 1).concat([[u + 0.03, v - (v - base) * 0.5], [u - 0.02, base], [u0 + (u - u0) * 0.6, base]]));
            t.fill(face, colour);
            t.hatch(face, 1.46, 2.8, { w: 0.24, run: [4, 12], rest: [2, 6], colour: tone.dark, opacity: 0.6 });
          }
        }
      };

      // The head of Chaos Canyon, far back, with last winter still in it.
      const head = t.ridge([[-3, 0.56], [-1, 0.62], [0.2, 0.6], [0.34, 0.63], [0.44, 0.69], [0.5, 0.665], [0.57, 0.7], [0.66, 0.64], [1, 0.6], [2, 0.64], [4, 0.56]], 0.01, 18);
      t.fill(t.below(head), tone.haze);
      t.edge(head, 0.28, tone.ink, { opacity: 0.8 });
      let d = "";
      for (const [u, v, drop, lean] of [[0.41, 0.655, 0.12, 0.02], [0.465, 0.665, 0.16, -0.01], [0.545, 0.68, 0.14, -0.02]]) d += t.ribbon(S([[u, v], [u + lean * 0.4, v - drop * 0.4], [u + lean, v - drop]]), (s) => (0.3 + 1.6 * Math.sin(Math.PI * Math.min(1, s * 1.2))) * k);
      t.ink(d, tone.ink, 0.92);

      // Otis Peak on the left, its canyon side in shadow.
      const otisLine = [[-3, 0.6], [-2.4, 0.66], [-1.9, 0.6], [-1.5, 0.74], [-1.1, 0.64], [-0.5, 0.79], [-0.2, 0.72], [0.02, 0.8], [0.13, 0.845], [0.19, 0.81], [0.25, 0.75], [0.31, 0.68], [0.38, 0.6], [0.45, 0.52], [0.52, 0.46], [0.62, 0.42], [4, 0.3]];
      const otis = t.ridge(otisLine, 0.006, 30);
      t.fill(t.below(otis), tone.dark);
      facets(otisLine, 0.42, tone.near, -3, 0.14);
      for (const rib of [[[0.19, 0.81], [0.25, 0.75], [0.27, 0.6], [0.3, 0.46], [0.2, 0.42], [0.2, 0.6], [0.17, 0.72]], [[0.31, 0.68], [0.38, 0.6], [0.41, 0.5], [0.4, 0.42], [0.32, 0.42], [0.33, 0.56]]]) t.fill(P(rib), tone.near, 0.6);
      t.edge(otis, 0.4);

      // Hallett Peak on the right, square-shouldered, with the light full on it.
      const hallettLine = [[-3, 0.2], [0.4, 0.36], [0.5, 0.5], [0.555, 0.585], [0.59, 0.69], [0.625, 0.715], [0.645, 0.8], [0.675, 0.862], [0.715, 0.872], [0.76, 0.878], [0.795, 0.852], [0.835, 0.78], [0.89, 0.745], [0.96, 0.67], [1.06, 0.6], [1.3, 0.7], [1.6, 0.6], [1.9, 0.66], [2.3, 0.58], [2.8, 0.66], [3.3, 0.56], [4, 0.5]];
      const hallett = t.ridge(hallettLine, 0.005, 40);
      t.fill(t.below(hallett), tone.dark);
      const half = P([[0.715, 0.872], [0.76, 0.878], [0.795, 0.852], [0.786, 0.72], [0.8, 0.58], [0.77, 0.44], [0.7, 0.5], [0.724, 0.62], [0.706, 0.75]]);
      t.fill(half, tone.pale);
      t.hatch(half, 1.5, 3, { w: 0.26, run: [4, 12], rest: [2, 6], colour: tone.dark, opacity: 0.6 });
      const face = P([[0.5, 0.5], [0.555, 0.585], [0.59, 0.69], [0.625, 0.715], [0.645, 0.8], [0.675, 0.862], [0.715, 0.872], [0.706, 0.75], [0.724, 0.62], [0.7, 0.5], [0.66, 0.4], [0.48, 0.4]]);
      t.fill(face, tone.lit);
      t.hatch(face, 1.46, 2.8, { w: 0.26, run: [4, 14], rest: [2, 6], colour: tone.dark, opacity: 0.7 });
      facets(hallettLine, 0.42, tone.pale, 1, 4);
      // Ledges that hold the snow.
      d = "";
      for (const [a, b] of [[[0.6, 0.66], [0.7, 0.672]], [[0.57, 0.56], [0.72, 0.578]], [[0.66, 0.77], [0.71, 0.776]], [[0.73, 0.69], [0.79, 0.7]], [[0.56, 0.48], [0.69, 0.5]]]) d += t.cut(P([a])[0], P([b])[0], 0.3 * k, 1.1 * k, 0.3 * k, 0.03);
      t.ink(d, tone.ink);
      t.edge(hallett, 0.42);

      // Talus, then spruce down to the far shore.
      const talus = t.ridge([[-3, 0.45], [0, 0.43], [0.3, 0.41], [0.5, 0.4], [0.7, 0.43], [1, 0.46], [4, 0.44]], 0.008, 16);
      t.fill(t.below(talus), tone.near);
      t.dots(t.below(talus, 0.3), 380, 0.42, tone.ink, 0.5);
      const far = t.ridge([[-3, 0.4], [0.2, 0.385], [0.5, 0.37], [0.8, 0.39], [1.2, 0.4], [4, 0.4]], 0.008, 20);
      t.fill(t.below(far), tone.deep);
      t.firs(far, -3, 4, { h: [6, 12], gap: 2.6, colour: tone.deep, sink: 2 });

      // The lake, milky with rock flour.
      const shore = 0.335;
      t.fill(P([[-3, shore], [4, shore], [4, -0.2], [-3, -0.2]]), tone.pale);
      t.water(shore, 0.27, { gap: 1.5, grow: 1.02, colour: tone.deep, opacity: 0.5, run: [4, 16], rest: [1, 4] });
      t.water(shore - 0.02, 0, { gap: 2.2, colour: tone.sun, opacity: 0.95 });

      // The old limber pine, leaning out over the water.
      const wood = t.shade(tone.paper, 70);
      const limb = (points, from, to) => {
        const line = S(points, 10);
        t.ink(t.ribbon(line, (s) => (to + (from - to) * Math.pow(1 - s, 1.3)) * k), wood);
        return line;
      };
      const grain = (line, from, to, shift) => t.ribbon(line.map(([x, y], i) => {
        const s = i / (line.length - 1);
        const w = (to + (from - to) * Math.pow(1 - s, 1.3)) * k;
        return [x + shift * w, y - 0.4 * w * Math.abs(shift)];
      }), (s) => 0.4 * k * Math.sin(Math.PI * Math.min(1, s * 1.15)));
      // A dead limb, weathered silver.
      t.ink(t.ribbon(S([[0.15, 0.3], [0.24, 0.335], [0.31, 0.33], [0.37, 0.3]], 8), (s) => (1.5 - 1.2 * s) * k) + t.ribbon(S([[0.27, 0.336], [0.31, 0.37], [0.33, 0.41]], 8), (s) => (0.9 - 0.7 * s) * k), tone.sun);
      limb([[0.11, 0.21], [0.05, 0.3], [0.0, 0.38], [-0.02, 0.43]], 2.2, 0.6);
      limb([[0.21, 0.4], [0.3, 0.44], [0.39, 0.5], [0.44, 0.555]], 2.2, 0.6);
      limb([[0.26, 0.49], [0.22, 0.56], [0.15, 0.61]], 1.8, 0.5);
      const trunk = limb([[0.08, -0.02], [0.125, 0.1], [0.1, 0.2], [0.15, 0.3], [0.21, 0.4], [0.27, 0.5], [0.3, 0.58], [0.3, 0.65]], 4.6, 1);
      t.ink(grain(trunk, 4.6, 1, -0.5) + grain(trunk, 4.6, 1, 0.3), tone.ink, 0.6);
      let needles = "";
      let lights = "";
      for (const [u, v, w, h, n] of [[-0.03, 0.455, 0.13, 0.04, 4], [0.14, 0.635, 0.14, 0.04, 4], [0.45, 0.58, 0.17, 0.045, 5], [0.3, 0.68, 0.22, 0.055, 6], [0.38, 0.655, 0.1, 0.036, 3]]) {
        for (let i = 0; i < n; i++) {
          const s = n === 1 ? 0.5 : i / (n - 1);
          const x = U(u) + (s - 0.5) * w * t.W;
          const r = h * t.W * (0.62 + 0.38 * Math.sin(Math.PI * s)) * (0.85 + R() * 0.3);
          const y = V(v) - h * t.W * 0.3 * Math.sin(Math.PI * s);
          needles += disc(x, y, r);
          const arc = [];
          for (let a = 3.45; a <= 4.8; a += 0.22) arc.push([x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7]);
          lights += t.ribbon(arc, (q) => 0.4 * k * Math.sin(Math.PI * q));
        }
      }
      t.ink(needles, wood);
      t.ink(lights, tone.ink, 0.85);

      // Boulders, piled the length of the near shore.
      // A row is printed as its odd stones and then its even ones, so that
      // neighbours can overlap and each lot is still only four paths.
      const row = (stones) => {
        for (const turn of [0, 1]) {
          const base = [];
          const side = [];
          const top = [];
          let rim = "";
          stones.forEach(([u, v, w, h, seed], i) => {
            if (i % 2 !== turn || !t.seen(U(u))) return;
            const at = (points) => points.map(([a, b]) => [U(u + a * w), V(v + b * h)]);
            const skew = 0.06 * Math.sin(seed * 7);
            base.push(at([[-0.52, 0], [-0.5, 0.42], [-0.3 + skew, 0.84], [0.06 + skew, 1], [0.4, 0.82], [0.54, 0.4], [0.5, 0]]));
            side.push(at([[0.06 + skew, 1], [0.4, 0.82], [0.54, 0.4], [0.5, 0], [0.3, 0], [0.34, 0.44], [0.16, 0.7]]));
            top.push(at([[-0.5, 0.42], [-0.3 + skew, 0.84], [0.06 + skew, 1], [0.16, 0.7], [-0.12, 0.5]]));
            rim += t.ribbon(at([[-0.52, 0], [-0.5, 0.42], [-0.3 + skew, 0.84], [0.06 + skew, 1], [0.4, 0.82], [0.54, 0.4]]), () => 0.36 * k);
          });
          if (!base.length) continue;
          t.fill(base, tone.dark);
          t.fill(side, tone.deep);
          t.fill(top, tone.lit);
          t.ink(rim, tone.ink);
        }
      };
      let stones = [];
      for (let u = -2.8; u < 3.8; u += 0.1 + R() * 0.1) stones.push([u, 0.12 + R() * 0.045, 0.1 + R() * 0.08, 0.035 + R() * 0.03, u * 9]);
      row(stones);
      stones = [];
      for (let u = -2.8; u < 3.8; u += 0.16 + R() * 0.14) stones.push([u, 0.05 + R() * 0.035, 0.18 + R() * 0.1, 0.07 + R() * 0.04, u * 5]);
      row(stones);
      stones = [];
      for (let u = -2.8; u < 3.8; u += 0.24 + R() * 0.16) stones.push([u, -0.03 + R() * 0.02, 0.28 + R() * 0.12, 0.1 + R() * 0.05, u * 3]);
      row(stones);
      return P([[0.96, 0.17], [0.84, 0.33], [0.7, 0.38], [0.56, 0.42], [0.5, 0.5], [0.555, 0.585], [0.59, 0.69], [0.625, 0.715], [0.645, 0.8], [0.675, 0.862], [0.74, 0.876]]);
    },
  });

  // The pier at Pismo Beach.
  Bookplates.add("pismo", {
    caption: "PISMO BEACH",
    rise: 0.76,
    sky: { floor: 0.45, clouds: [[0.3, 0.86, 0.45]] },
    arc: [0.42, 0.92],
    draw(t) {
      const { U, V, P, S, k, R, tone } = t;
      const sea = 0.42;
      // The hills behind Shell Beach, and the dunes down the coast.
      const hills = t.ridge([[-3, 0.45], [-1.6, 0.47], [-0.6, 0.44], [0.1, 0.435], [0.5, 0.44], [0.75, 0.475], [0.95, 0.5], [1.2, 0.485], [1.6, 0.53], [2.2, 0.5], [3, 0.55], [4, 0.5]], 0.006, 10);
      t.fill(t.below(hills), tone.haze);
      t.fill(P([[-3, sea], [4, sea], [4, -0.2], [-3, -0.2]]), tone.near);
      t.water(sea, 0.2, { gap: 1.4 });
      // Sets coming in.
      const breaker = (v, lift, opacity) => {
        const top = t.ridge([[-3, v + lift], [4, v + lift]], lift * 0.55, 13 + v * 20);
        const foot = t.ridge([[-3, v], [4, v]], lift * 0.2, 6);
        t.fill(top.concat(foot.slice().reverse()), tone.ink, opacity);
      };
      breaker(0.345, 0.007, 0.8);
      breaker(0.3, 0.012, 0.9);

      // The pier, going out to where the horizon is.
      const depth = (i) => 1 / (1 + 0.36 * i);
      const vanish = [0.2, 0.432];
      const at = (f, across = 0) => vanish[0] + (1.14 - vanish[0]) * f + across * 0.11 * f;
      const deck = (f) => vanish[1] + (0.7 - vanish[1]) * f;
      const foot = (f) => vanish[1] - (vanish[1] - 0.08) * f;
      const bents = [];
      for (let i = -2; i <= 16; i++) bents.push(depth(i));
      const first = bents[0];
      const last = bents[bents.length - 1];
      const pile = (f, across, inset = 0) => {
        const u = at(f, across);
        const w = 0.026 * f;
        return t.seen(U(u)) ? t.trace(P([[u - w / 2, foot(f)], [u - w / 2, deck(f)], [u + w / 2 - w * inset, deck(f)], [u + w / 2 - w * inset, foot(f)]])) + "Z" : "";
      };
      t.ink(bents.map((f) => pile(f, 1)).join(""), tone.dark);
      let d = "";
      for (const f of bents) {
        const [a, b, c, e] = P([[at(f), deck(f) - 0.03 * f], [at(f, 1), deck(f) - 0.19 * f], [at(f, 1), deck(f) - 0.03 * f], [at(f), deck(f) - 0.19 * f]]);
        d += t.cut(a, b, 0.42 * k * f, 0.42 * k * f, 0.42 * k * f) + t.cut(c, e, 0.42 * k * f, 0.42 * k * f, 0.42 * k * f);
      }
      t.ink(d, tone.dark);
      t.fill(P([[at(first), deck(first)], [at(last), deck(last)], [at(last, 1), deck(last)], [at(first, 1), deck(first)]]), tone.deep);
      t.ink(bents.map((f) => pile(f, 0)).join(""), tone.deep);
      t.ink(bents.filter((f) => f > 0.3).map((f) => pile(f, 0, 0.64)).join(""), tone.pale);
      // Its side to the light, the rail, and the lamps.
      const side = (f) => deck(f) + 0.05 * f;
      t.fill(P([[at(first), deck(first)], [at(last), deck(last)], [at(last), side(last)], [at(first), side(first)]]), tone.lit);
      t.fill(P([[at(first), deck(first)], [at(last), deck(last)], [at(last), deck(last) + 0.01 * last], [at(first), deck(first) + 0.01 * first]]), tone.dark);
      t.fill(P([[at(last) - 0.05, deck(last)], [at(last) - 0.05, side(last) + 0.004], [at(last) + 0.02, side(last) + 0.004], [at(last) + 0.02, deck(last)]]), tone.lit);
      d = "";
      const rail = (f) => side(f) + 0.045 * f;
      d += t.ribbon(P([[at(first), rail(first)], [at(1), rail(1)], [at(last), rail(last)]]), (s) => (0.5 - 0.38 * s) * k);
      d += t.ribbon(P([[at(first), rail(first) - 0.02 * first], [at(1), rail(1) - 0.02], [at(last), rail(last) - 0.02 * last]]), (s) => (0.3 - 0.22 * s) * k);
      for (let i = -2; i <= 16; i += 0.5) {
        const f = depth(i);
        const [a, b] = P([[at(f), side(f)], [at(f), rail(f)]]);
        d += t.cut(a, b, 0.3 * k * f, 0.3 * k * f, 0.3 * k * f);
      }
      for (const i of [-1.4, -0.4, 1, 2.5, 4.5, 7.5]) {
        const f = depth(i);
        const [a, b, c] = P([[at(f), side(f)], [at(f), side(f) + 0.14 * f], [at(f) - 0.03 * f, side(f) + 0.15 * f]]);
        d += t.cut(a, b, 0.5 * k * f, 0.4 * k * f, 0.34 * k * f) + t.cut(b, c, 0.34 * k * f, 0.4 * k * f, 0.9 * k * f);
      }
      t.ink(d, tone.sun);

      breaker(0.238, 0.02, 0.95);
      // The wet sand, holding the sky.
      const swash = t.ridge([[-3, 0.19], [4, 0.19]], 0.012, 5);
      t.fill(t.below(swash), tone.far);
      t.edge(swash, 0.55, tone.ink);
      t.water(0.178, 0.07, { gap: 2.2, opacity: 0.5 });
      for (const f of bents.slice(0, 5)) {
        for (const across of [0, 1]) {
          const u = at(f, across);
          const w = 0.026 * f;
          if (foot(f) > 0.2) continue;
          t.fill(S([[u - w / 2, foot(f)], [u - w * 0.7, foot(f) - 0.03], [u - w * 0.3, foot(f) - 0.06], [u - w * 0.6, foot(f) - 0.09], [u + w * 0.4, foot(f) - 0.09], [u + w * 0.7, foot(f) - 0.06], [u + w * 0.3, foot(f) - 0.03], [u + w / 2, foot(f)]]), tone.dark, 0.6);
        }
      }

      // Gulls, and the palms along the front.
      d = "";
      for (const [u, v, size] of [[0.44, 0.74, 1], [0.56, 0.69, 0.7], [0.36, 0.63, 0.6], [1.5, 0.7, 0.9], [-0.7, 0.72, 0.8], [2.3, 0.64, 0.7], [-1.6, 0.66, 0.7]]) {
        const [x, y] = [U(u), V(v)];
        const w = 7 * k * size;
        d += t.ribbon(t.spline([[x - w, y + w * 0.1], [x - w * 0.45, y - w * 0.32], [x, y], [x + w * 0.45, y - w * 0.32], [x + w, y + w * 0.1]], 6), (s) => 0.75 * k * size * Math.sin(Math.PI * s) ** 0.6);
      }
      t.ink(d, tone.sun);
      const sand = t.ridge([[-3, 0.1], [-0.4, 0.105], [0.1, 0.095], [0.5, 0.065], [0.9, 0.05], [1.6, 0.07], [4, 0.09]], 0.008, 7);
      const palm = (u, top, lean) => {
        if (!t.seen(U(u)) && !t.seen(U(u + lean))) return;
        const stem = S([[u, 0.05], [u + lean * 0.3, 0.05 + (top - 0.05) * 0.4], [u + lean * 0.8, 0.05 + (top - 0.05) * 0.8], [u + lean, top]], 8);
        const [cx, cy] = stem[stem.length - 1];
        const reach = 0.105 * t.W;
        let head = t.ribbon(stem, (s) => (1.5 - 0.7 * s) * k);
        // A fan palm: a round head of fronds, and the old ones hanging under it.
        for (let i = 0; i < 17; i++) {
          const a = (i / 17) * Math.PI * 2 + (R() - 0.5) * 0.2;
          const up = -Math.sin(a);
          const length = reach * (up > -0.2 ? 0.8 + R() * 0.3 : 0.5 + R() * 0.2);
          const tip = [cx + Math.cos(a) * length, cy - up * length * 0.85 + (up < 0.3 ? length * 0.22 : 0)];
          head += t.ribbon(t.spline([[cx, cy], [cx + Math.cos(a) * length * 0.5, cy - up * length * 0.5 - length * 0.06], tip], 5), (s) => 1.7 * k * Math.sin(Math.PI * Math.min(1, 0.3 + s * 0.7)) ** 0.7);
        }
        t.ink(head, tone.deep);
      };
      for (const [u, top, lean] of [[0.1, 0.66, 0.03], [0.24, 0.54, -0.025], [-0.42, 0.6, 0.03], [-0.6, 0.5, -0.02], [-1.3, 0.62, 0.02], [-2.1, 0.55, -0.03], [-2.35, 0.64, 0.02], [1.75, 0.6, -0.03], [1.95, 0.5, 0.02], [2.9, 0.62, 0.03], [3.5, 0.52, -0.02]]) palm(u, top, lean);
      t.fill(t.below(sand), tone.deep);
      t.edge(sand, 0.4);
      d = "";
      for (let u = -3; u < 4; u += 0.03 + R() * 0.05) if (u < 0.55 || u > 1.3) d += t.tuft(U(u), t.at(sand, U(u)) + (1 + R() * 16) * k, (5 + R() * 7) * k, 0.9);
      t.ink(d, tone.ink, 0.85);
      return P([[0.12, 0.07], [0.5, 0.11], [at(depth(1.5)), foot(depth(1.5))], [at(depth(1.5)), side(depth(1.5))], [at(depth(1)), side(depth(1))]]);
    },
  });

  // Lake Powell: Lone Rock standing in still water.
  Bookplates.add("powell", {
    caption: "LAKE POWELL",
    rise: 0.88,
    sky: { floor: 0.42, clouds: [[0.3, 0.9, 0.42]] },
    arc: [0.41, 0.93],
    draw(t) {
      const { U, V, P, S, k, R, tone } = t;
      const rock = tone.clay;
      const glow = t.mix(tone.clay, tone.sun, 40);
      const shade = t.shade(tone.clay, 34);
      const dark = t.shade(tone.clay, 54);
      const deep = t.shade(tone.clay, 72);
      const dusty = t.mix(t.mix(tone.clay, tone.sun, 30), tone.haze, 30);
      const ring = t.mix(tone.sun, tone.clay, 14);
      const lake = tone.near;
      const level = 0.405;
      // The pale band the falling lake leaves along every wall.
      const tidemark = (shape, from, height, colour = ring, opacity = 1) => t.within(shape, () => t.fill(P([[-3, from], [4, from], [4, from + height], [-3, from + height]]), colour, opacity));

      // Navajo Mountain, and the mesas along the far shore.
      t.fill(t.below(S([[-1.2, 0.4], [-0.4, 0.42], [0, 0.47], [0.24, 0.535], [0.4, 0.55], [0.58, 0.51], [0.9, 0.43], [1.4, 0.4]], 10)), tone.haze);
      const mesas = P([[-3, 0.46], [-2.5, 0.47], [-2.45, 0.53], [-2.0, 0.54], [-1.96, 0.47], [-1.5, 0.45], [-1.1, 0.46], [-1.06, 0.5], [-0.7, 0.5], [-0.66, 0.45], [0.28, 0.44], [0.3, 0.49], [0.33, 0.515], [0.38, 0.52], [0.4, 0.49], [0.412, 0.462], [0.43, 0.458], [0.44, 0.5], [0.47, 0.52], [0.5, 0.5], [0.52, 0.45], [0.84, 0.44], [0.86, 0.48], [0.9, 0.51], [0.93, 0.565], [1.05, 0.575], [1.3, 0.565], [1.34, 0.5], [1.5, 0.485], [1.6, 0.44], [1.9, 0.45], [1.95, 0.6], [1.97, 0.665], [2.06, 0.67], [2.1, 0.6], [2.15, 0.46], [2.6, 0.47], [2.7, 0.56], [3.2, 0.57], [3.3, 0.47], [4, 0.45], [4, level], [-3, level]]);
      t.fill(mesas, dusty);
      t.hatch(mesas, 0, 3, { w: 0.2, run: [8, 30], rest: [3, 10], colour: shade, opacity: 0.4 });
      t.hatch(mesas, 1.55, 5, { w: 0.5, run: [3, 9], rest: [4, 14], colour: shade, opacity: 0.3 });
      tidemark(mesas, level, 0.012);
      t.edge(mesas.slice(0, -2), 0.26, tone.ink, { opacity: 0.8 });

      // The lake.
      t.fill(P([[-3, level], [4, level], [4, -0.2], [-3, -0.2]]), lake);

      // Lone Rock.
      const base = 0.36;
      const butte = t.rough(P([[0.515, base], [0.522, 0.5], [0.54, 0.62], [0.556, 0.7], [0.585, 0.752], [0.63, 0.782], [0.675, 0.776], [0.705, 0.742], [0.737, 0.752], [0.765, 0.722], [0.785, 0.62], [0.798, 0.5], [0.81, base]]), 0.5, 5);
      const arete = P([[0.63, 0.782], [0.645, 0.68], [0.632, 0.58], [0.65, 0.47], [0.642, base]]);
      const sunny = t.rough(P([[0.515, base], [0.522, 0.5], [0.54, 0.62], [0.556, 0.7], [0.585, 0.752], [0.63, 0.782]]), 0.5, 5).concat(arete.slice(1));
      // Its reflection, broken by the water.
      const mirror = (points, squash = 0.82) => points.map(([x, y]) => [x + (y - V(base)) * 0.02, V(base) + (V(base) - y) * squash]);
      t.fill(mirror(butte), shade, 0.75);
      t.fill(mirror(sunny), rock, 0.7);
      t.hatch(mirror(butte), 0, 2.4, { w: 0.42, run: [6, 22], rest: [1, 4], colour: lake, opacity: 0.9 });
      t.fill(butte, shade);
      t.fill(sunny, rock);
      t.fill(t.rough(P([[0.522, 0.5], [0.54, 0.62], [0.556, 0.7], [0.585, 0.752], [0.63, 0.782]]), 0.5, 5).concat(P([[0.62, 0.745], [0.585, 0.71], [0.566, 0.64], [0.55, 0.52]])), glow);
      t.hatch(sunny, 1.53, 3.2, { w: 0.28, run: [5, 18], rest: [3, 9], colour: shade, opacity: 0.6 });
      t.hatch(butte, 1.56, 3.6, { w: 0.24, run: [4, 12], rest: [3, 10], colour: rock, opacity: 0.3, keep: (p) => !t.inside(p, sunny) });
      t.hatch(butte, 0.02, 9, { w: 0.26, run: [6, 20], rest: [4, 12], colour: dark, opacity: 0.45 });
      tidemark(butte, base, 0.04);
      tidemark(butte, base, 0.04, shade, 0.001);
      t.within(butte, () => t.fill(P([[0.645, base], [0.9, base], [0.9, base + 0.04], [0.648, base + 0.04]]), t.mix(ring, shade, 35)));
      t.edge(butte.slice(1, -1), 0.4);

      // The canyon wall on the left, in its own shadow.
      const wall = t.rough(P([[-3, 0.62], [-2.62, 0.665], [-2.58, 0.5], [-2.42, 0.47], [-2.36, 0.7], [-1.9, 0.74], [-1.52, 0.705], [-1.47, 0.55], [-1.32, 0.52], [-1.26, 0.76], [-0.8, 0.8], [-0.3, 0.832], [-0.05, 0.822], [0.1, 0.8], [0.2, 0.765], [0.258, 0.742], [0.272, 0.61], [0.298, 0.585], [0.312, 0.3], [-3, 0.24]]), 0.5, 5);
      const wallMirror = wall.map(([x, y]) => [x, y + (V(0.3) - y) * 2 * 0.5 + (x - U(0.312)) * 0.0]);
      t.fill(P([[-3, 0.24], [0.312, 0.3], [0.3, 0.1], [-3, 0.0]]), dark, 0.55);
      t.hatch(P([[-3, 0.24], [0.312, 0.3], [0.3, 0.1], [-3, 0.0]]), 0, 2.6, { w: 0.42, run: [8, 26], rest: [1, 4], colour: lake, opacity: 0.9 });
      t.fill(wall, shade);
      // Desert varnish, streaking down from the rim.
      const rim = P([[-3, 0.62], [-2.62, 0.665], [-2.58, 0.5], [-2.42, 0.47], [-2.36, 0.7], [-1.9, 0.74], [-1.52, 0.705], [-1.47, 0.55], [-1.32, 0.52], [-1.26, 0.76], [-0.8, 0.8], [-0.3, 0.832], [-0.05, 0.822], [0.1, 0.8], [0.2, 0.765], [0.258, 0.742], [0.272, 0.61], [0.298, 0.585]]);
      t.within(wall, () => {
        let streaks = "";
        for (let u = -3; u < 0.3; u += 0.012 + R() * 0.04) {
          const x = U(u);
          if (!t.seen(x)) continue;
          const y = t.at(rim, x);
          streaks += t.cut([x, y + 2 * k], [x + (R() - 0.5) * 3 * k, y + (0.05 + R() * R() * 0.3) * t.H], (0.5 + R() * 0.9) * k, (0.4 + R() * 0.5) * k, 0.05);
        }
        t.ink(streaks, dark, 0.6);
        // Bedding, in long faint lines.
        t.hatch(wall, 0.015, 15, { w: 0.24, run: [30, 90], rest: [8, 30], colour: dark, opacity: 0.45 });
        // Alcoves the river undercut, each under its own arch of shadow.
        for (const [u, v, w, h] of [[0.02, 0.36, 0.3, 0.2], [-0.72, 0.34, 0.34, 0.22], [-1.95, 0.32, 0.3, 0.2], [-2.8, 0.3, 0.26, 0.16]]) {
          const outer = S([[u - w / 2, v], [u - w * 0.36, v + h * 0.72], [u, v + h], [u + w * 0.36, v + h * 0.72], [u + w / 2, v]], 10);
          const inner = S([[u - w / 2, v], [u - w * 0.3, v + h * 0.46], [u + w * 0.03, v + h * 0.66], [u + w * 0.36, v + h * 0.5], [u + w / 2, v]], 10);
          t.fill(outer.concat(inner.slice().reverse()), dark);
          t.fill(inner, t.mix(shade, rock, 22));
          t.edge(outer, 0.24, glow, { opacity: 0.55 });
        }
      });
      t.within(wall, () => {
        const line = P([[-3, 0.24], [0.312, 0.3]]);
        t.fill(line.concat(line.map(([x, y]) => [x, y - 0.045 * t.H]).reverse()), t.mix(ring, shade, 30));
      });
      t.edge(wall.slice(0, -2), 0.4);

      // Water: bright where it has the sky in it.
      t.water(level, 0, { gap: 1.6, keep: (p) => !t.inside(p, mirror(butte)) && !(p[0] < U(0.312) && p[1] > V(0.3) - (U(0.312) - p[0]) * 0.02 && p[1] < V(0.1)) });
      t.edge(P([[0.3, level], [4, level]]), 0.3, tone.ink, { opacity: 0.9 });

      // Somebody's boat, and its wake.
      const boat = [U(0.44), V(0.235)];
      const hull = (points) => points.map(([a, b]) => [boat[0] - a * t.W, boat[1] - b * t.H]);
      let d = t.ribbon(t.spline(hull([[0.03, 0.002], [0.1, 0.012], [0.2, 0.019], [0.3, 0.022]]), 8), (s) => (1.2 - 1.1 * s) * k);
      d += t.ribbon(t.spline(hull([[0.03, -0.004], [0.11, -0.02], [0.22, -0.032], [0.33, -0.038]]), 8), (s) => (1.4 - 1.3 * s) * k);
      d += t.cut(hull([[0.045, -0.002]])[0], hull([[0.15, -0.006]])[0], 0.7 * k, 0.4 * k, 0.05);
      t.ink(d, tone.ink, 0.92);
      t.fill(hull([[-0.052, 0.006], [-0.036, 0.024], [0.034, 0.024], [0.04, 0], [-0.036, -0.005]]), tone.sun);
      t.fill(hull([[-0.016, 0.024], [-0.006, 0.044], [0.018, 0.044], [0.022, 0.024]]), deep);

      // Slickrock at the water's edge.
      const shore = t.ridge([[-3, 0.07], [-0.4, 0.05], [0.2, 0.035], [0.5, 0.055], [0.72, 0.11], [0.9, 0.155], [1.1, 0.19], [1.5, 0.15], [2.2, 0.17], [4, 0.1]], 0.006, 12);
      t.fill(t.below(shore), dark);
      t.fill(t.below(shore.map(([x, y]) => [x, y + 4.5 * k])), deep);
      t.edge(shore, 0.38, glow);
      d = "";
      for (let i = 1; i < 5; i++) {
        const bed = shore.map(([x, y]) => [x, y + (4 + i * 6) * k + 3 * k * Math.sin(x * 0.03 + i)]);
        for (let j = 6; j < bed.length; j += 6) if (R() < 0.55) d += t.ribbon(bed.slice(j - 6, j + 1), (s) => 0.3 * k * Math.sin(Math.PI * s));
      }
      t.ink(d, rock, 0.5);
      d = "";
      for (let u = -3; u < 4; u += 0.07 + R() * 0.12) d += t.tuft(U(u), t.at(shore, U(u)) + (6 + R() * 10) * k, (4 + R() * 4) * k);
      t.ink(d, tone.ink, 0.8);
      return P([[0.96, 0.17], [0.88, 0.3], [0.81, 0.37], [0.8, 0.5], [0.785, 0.62], [0.765, 0.722], [0.705, 0.742], [0.63, 0.782]]);
    },
  });

  // The Pyramid at Memphis, on the Mississippi.
  Bookplates.add("pyramid", {
    caption: "THE PYRAMID · MEMPHIS",
    rise: 0.86,
    sky: { floor: 0.44, clouds: [[0.74, 0.86, 0.45]] },
    arc: [0.41, 0.93],
    draw(t) {
      const { U, V, P, S, k, R, tone } = t;
      const lerp = (a, b, s) => [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s];
      const box = (u0, v0, u1, v1) => t.trace(P([[u0, v0], [u0, v1], [u1, v1], [u1, v0]])) + "Z";
      const river = 0.39;
      // The Arkansas bottoms, and downtown along the bluff.
      const flats = t.ridge([[-3, 0.428], [4, 0.428]], 0.007, 18);
      t.fill(t.below(flats), tone.haze);
      let d = "";
      for (let u = -3; u < -0.02; u += 0.03 + R() * 0.05) {
        const w = 0.03 + R() * 0.05;
        const h = 0.03 + R() * R() * 0.2;
        d += box(u, 0.4, u + w, 0.43 + h);
        if (R() < 0.3) d += box(u + w * 0.3, 0.43 + h, u + w * 0.7, 0.45 + h);
      }
      t.ink(d, tone.far);
      t.fill(P([[-3, river], [4, river], [4, -0.2], [-3, -0.2]]), tone.near);

      // The bridge: two arches, an M against the sky.
      const road = 0.413;
      d = "";
      for (const [from, to] of [[0.655, 0.815], [0.815, 0.975]]) {
        for (const rise of [0.064, 0.05]) {
          const arch = [];
          for (let s = 0; s <= 1.0001; s += 0.05) arch.push([from + (to - from) * s, road + rise * 4 * s * (1 - s)]);
          d += t.ribbon(P(arch), () => 0.36 * k);
        }
        for (let s = 0.125; s < 0.99; s += 0.125) d += t.cut(P([[from + (to - from) * s, road]])[0], P([[from + (to - from) * s, road + 0.064 * 4 * s * (1 - s)]])[0], 0.14 * k, 0.14 * k, 0.14 * k);
      }
      d += box(0.56, road - 0.004, 4, road + 0.005);
      for (let u = 0.655; u < 4; u += 0.16) d += box(u - 0.006, river - 0.004, u + 0.006, road);
      t.ink(d, tone.pale);

      const face = P([[0.03, 0.372], [0.5, 0.347], [0.36, 0.8]]);
      t.fill(P([[0.03, 0.29], [0.5, 0.3], [0.44, 0.1], [0.36, -0.12], [0.26, 0.06]]), tone.lit, 0.2);
      t.water(river, 0.1, { gap: 1.6, keep: ([x, y]) => (t.inside([x, 2 * V(0.3) - y - 0.05 * t.H], face) ? R() < 0.95 : R() < 0.32) });

      // The east bank: cobbles at the landing, trees along the levee.
      const landing = S([[-3, 0.3], [0.3, 0.3], [0.56, 0.305], [0.72, 0.33], [0.84, 0.365], [0.93, 0.385], [1.04, river]]);
      t.fill(landing.concat(P([[1.04, 0.4], [-3, 0.4]])), tone.dark);
      t.fill(landing.concat(landing.slice().reverse().map(([x, y]) => [x, y - 0.03 * t.H])), tone.far);
      t.edge(landing, 0.34);
      const canopy = (u, v, r) => {
        if (!t.seen(U(u))) return "";
        const points = [];
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2;
          const reach = r * t.W * (0.78 + R() * 0.44);
          points.push([U(u) + Math.cos(a) * reach, V(v) - Math.sin(a) * reach * 0.82]);
        }
        return t.trace(t.spline(points.concat([points[0]]), 4)) + "Z" + box(u - r * 0.08, v - r * 1.4, u + r * 0.08, v);
      };
      d = "";
      for (let u = -3; u < 4; u += 0.035 + R() * 0.05) if (u < 0.03 || (u > 0.71 && u < 1.0)) d += canopy(u, 0.385 + R() * 0.012 - Math.max(0, u - 0.72) * 0.0, 0.024 + R() * 0.02);
      t.ink(d, tone.deep);

      // The Pyramid: glass to the light, the far side in shadow.
      const [west, corner, east, apex] = [[0.03, 0.372], [0.5, 0.347], [0.7, 0.37], [0.36, 0.8]];
      const on = (across, up) => lerp(lerp(west, corner, across), apex, up);
      const shady = (across, up) => lerp(lerp(corner, east, across), apex, up);
      t.fill(P([west, corner, apex]), tone.lit);
      t.fill(P([corner, east, apex]), tone.dark);
      t.fill(P([on(0.2, 0), on(0.36, 0), apex]), tone.sun, 0.4);
      d = "";
      let dim = "";
      for (let i = 1; i < 12; i++) {
        d += t.cut(...P([on(0, i / 12), on(1, i / 12)]), 0.22 * k, 0.22 * k, 0.22 * k);
        dim += t.cut(...P([shady(0, i / 12), shady(1, i / 12)]), 0.2 * k, 0.2 * k, 0.2 * k);
      }
      for (let i = 1; i < 9; i++) d += t.cut(...P([on(i / 9, 0), apex]), 0.24 * k, 0.16 * k, 0.02);
      for (let i = 1; i < 4; i++) dim += t.cut(...P([shady(i / 4, 0), apex]), 0.2 * k, 0.14 * k, 0.02);
      t.ink(d, tone.dark, 0.55);
      t.ink(dim, tone.ink, 0.22);
      // The sign, the doors, and the lookout under the point.
      t.fill(P([on(0.3, 0.3), on(0.74, 0.3), on(0.74, 0.47), on(0.3, 0.47)]), tone.sun);
      t.edge(P([on(0.3, 0.3), on(0.74, 0.3), on(0.74, 0.47), on(0.3, 0.47), on(0.3, 0.3)]), 0.34, tone.dark);
      t.fill(P([on(0.4, 0), on(0.62, 0), on(0.62, 0.1), on(0.4, 0.1)]), tone.deep);
      t.fill(P([on(0.37, 0.1), on(0.65, 0.1), on(0.65, 0.125), on(0.37, 0.125)]), tone.sun);
      t.edge(P([west, apex]), 0.34);
      t.edge(P([corner, apex]), 0.42);
      const [l, r] = [lerp(west, apex, 0.865), lerp(east, apex, 0.865)];
      t.fill(P([[l[0] - 0.012, l[1] - 0.016], [l[0] - 0.012, l[1]], [r[0] + 0.012, r[1]], [r[0] + 0.012, r[1] - 0.016]]), tone.deep);
      t.fill(P([[l[0] - 0.02, l[1]], [l[0] - 0.02, l[1] + 0.009], [r[0] + 0.02, r[1] + 0.009], [r[0] + 0.02, r[1]]]), tone.sun);
      t.ink(t.cut(...P([apex, [apex[0], apex[1] + 0.035]]), 0.3 * k, 0.24 * k, 0.1 * k), tone.sun);

      // A tow going upriver.
      d = "";
      let tops = "";
      for (let u = 0.44; u < 0.84; u += 0.135) {
        d += box(u, 0.196, u + 0.128, 0.216);
        tops += box(u + 0.006, 0.216, u + 0.122, 0.228);
      }
      d += t.trace(P([[0.3, 0.196], [0.292, 0.216], [0.432, 0.216], [0.432, 0.196]])) + "Z";
      t.ink(d, tone.deep);
      t.ink(tops, tone.pale);
      t.ink(box(0.315, 0.216, 0.415, 0.236) + box(0.33, 0.236, 0.4, 0.254) + box(0.35, 0.254, 0.385, 0.27) + box(0.322, 0.236, 0.328, 0.262), tone.sun);
      t.ink(box(0.325, 0.222, 0.405, 0.229) + box(0.34, 0.241, 0.39, 0.248) + box(0.354, 0.259, 0.381, 0.266), tone.dark);
      for (const [from, to, v, w] of [[0.02, 0.3, 0.193, 0.6], [0.08, 0.3, 0.178, 0.4], [0.3, 0.86, 0.192, 0.3], [0.84, 0.94, 0.193, 0.6]]) t.edge(S([[from, v], [(from + to) / 2, v + 0.004], [to, v]]), w, tone.ink, { taper: true });

      // The bank on this side, in the willows.
      const bank = t.ridge([[-3, 0.1], [-0.3, 0.09], [0.2, 0.07], [0.5, 0.035], [0.8, 0.06], [1.2, 0.1], [4, 0.085]], 0.012, 12);
      t.fill(t.below(bank), tone.deep);
      t.edge(bank, 0.4);
      d = "";
      for (let u = -3; u < 4; u += 0.03 + R() * 0.05) d += t.tuft(U(u), t.at(bank, U(u)) + (1 + R() * 20) * k, (5 + R() * 7) * k, 0.7);
      t.ink(d, tone.ink, 0.85);
      return P([[0.64, 0.05], [0.58, 0.2], [0.53, 0.3], [0.5, 0.347], [0.45, 0.5], [0.4, 0.66], [0.36, 0.8]]);
    },
  });

  // Red Rocks, from the top row.
  Bookplates.add("redrocks", {
    caption: "RED ROCKS",
    rise: 0.92,
    sky: { floor: 0.6, clouds: [[0.56, 0.9, 0.42]] },
    arc: [0.62, 0.94],
    draw(t) {
      const { U, V, P, S, k, R, tone } = t;
      const rock = tone.clay;
      const glow = t.mix(tone.clay, tone.sun, 40);
      const shade = t.shade(tone.clay, 32);
      const dark = t.shade(tone.clay, 54);

      // The plains, and Denver standing up out of them.
      t.fill(P([[-3, 0.625], [4, 0.625], [4, -0.2], [-3, -0.2]]), tone.haze);
      t.hatch(P([[-3, 0.62], [4, 0.62], [4, 0.54], [-3, 0.54]]), 0, 2.6, { w: 0.2, run: [10, 40], rest: [3, 12], colour: tone.near, opacity: 0.45 });
      let d = "";
      for (const [u, w, h] of [[0.452, 0.012, 0.012], [0.468, 0.01, 0.024], [0.482, 0.012, 0.016], [0.498, 0.01, 0.032], [0.512, 0.012, 0.02], [0.528, 0.01, 0.026], [0.542, 0.014, 0.012]]) d += t.trace(P([[u, 0.62], [u, 0.625 + h], [u + w, 0.625 + h], [u + w, 0.62]])) + "Z";
      t.ink(d, tone.haze);
      // The hogback, and the valley this side of it.
      const hogback = t.ridge([[-3, 0.555], [-1, 0.575], [-0.2, 0.55], [0.3, 0.57], [0.6, 0.553], [1, 0.575], [1.6, 0.55], [2.4, 0.58], [4, 0.56]], 0.006, 14);
      t.fill(t.below(hogback), tone.near);
      t.edge(hogback, 0.3, tone.ink, { opacity: 0.8 });
      const valley = t.ridge([[-3, 0.5], [0.2, 0.49], [0.5, 0.48], [0.8, 0.492], [4, 0.5]], 0.006, 10);
      t.fill(t.below(valley), tone.dark);
      t.firs(valley, -3, 4, { h: [3, 6], gap: 3, colour: tone.dark });

      // A fin of the Fountain sandstone, tipped up on edge.
      const slab = (u, v, w, h) => {
        const at = (points) => P(points.map(([a, b]) => [u + a * w, v + b * h]));
        t.fill(at([[-1, 0], [-0.62, 0.55], [0.1, 1], [0.42, 0.86], [0.7, 0.4], [0.8, 0]]), rock);
        t.fill(at([[0.1, 1], [0.42, 0.86], [0.7, 0.4], [0.8, 0], [0.45, 0], [0.4, 0.5]]), shade);
        t.edge(at([[-1, 0], [-0.62, 0.55], [0.1, 1], [0.42, 0.86]]), 0.32, glow);
      };
      const hills = t.ridge([[-3, 0.5], [-2.3, 0.62], [-1.7, 0.56], [-1.2, 0.5], [-0.6, 0.4], [1.5, 0.4], [1.9, 0.5], [2.5, 0.6], [3.2, 0.52], [4, 0.56]], 0.01, 12);
      t.fill(t.below(hills), tone.dark);
      t.firs(hills, -3, -0.7, { h: [5, 9], gap: 5, colour: tone.deep });
      t.firs(hills, 1.5, 4, { h: [5, 9], gap: 5, colour: tone.deep });
      slab(-1.75, 0.34, 0.34, 0.34);
      slab(-1.15, 0.3, 0.2, 0.2);
      slab(2.05, 0.32, 0.3, 0.3);
      slab(2.9, 0.34, 0.4, 0.36);
      slab(3.5, 0.3, 0.2, 0.2);

      // Stage Rock, the stage and its roof.
      const stageRock = t.rough(P([[0.36, 0.42], [0.385, 0.49], [0.44, 0.528], [0.5, 0.535], [0.57, 0.512], [0.62, 0.47], [0.645, 0.42]]), 0.4, 4);
      t.fill(stageRock, rock);
      t.fill(P([[0.5, 0.535], [0.57, 0.512], [0.62, 0.47], [0.645, 0.42], [0.54, 0.42], [0.52, 0.48]]), shade);
      t.hatch(stageRock, -0.45, 3.4, { w: 0.24, run: [5, 16], rest: [2, 6], colour: dark, opacity: 0.45 });
      t.fill(P([[0.395, 0.405], [0.605, 0.405], [0.615, 0.43], [0.385, 0.43]]), tone.sun);
      t.fill(P([[0.4, 0.43], [0.6, 0.43], [0.6, 0.452], [0.4, 0.452]]), tone.deep);
      t.fill(P([[0.375, 0.452], [0.625, 0.452], [0.61, 0.478], [0.39, 0.478]]), tone.pale);
      t.fill(P([[0.375, 0.452], [0.625, 0.452], [0.624, 0.459], [0.376, 0.459]]), tone.dark);

      // The rows, bending round the stage and widening as they climb.
      const edge = (side, v) => 0.5 + side * (0.13 + ((0.4 - v) / 0.45) * 0.52);
      const row = (v, sag) => {
        const points = [];
        const from = edge(-1, v);
        const to = edge(1, v);
        for (let s = 0; s <= 1.0001; s += 0.05) points.push([from + (to - from) * s, v - sag * (1 - (2 * s - 1) ** 2)]);
        return points;
      };
      t.fill(P([[edge(-1, 0.4), 0.4], [edge(1, 0.4), 0.4], [edge(1, -0.1), -0.1], [edge(-1, -0.1), -0.1]]), tone.dark);
      const rows = 17;
      for (let i = 0; i < rows; i++) {
        const near = i / (rows - 1);
        const v = 0.392 - 0.39 * Math.pow(near, 1.55);
        const next = 0.392 - 0.39 * Math.pow((i + 1) / (rows - 1), 1.55);
        const sag = 0.008 + 0.034 * near;
        const bench = row(v, sag);
        const front = row(v - (v - next) * 0.52, sag + 0.001).reverse();
        t.fill(P(bench.concat(front)), i % 4 === 3 ? tone.lit : tone.pale);
      }
      // The stairs up either side, under the rocks.
      for (const side of [-1, 1]) {
        const inner = [];
        const outer = [];
        for (let v = 0.4; v >= -0.101; v -= 0.05) {
          inner.push([edge(side, v), v]);
          outer.unshift([edge(side, v) + side * (0.012 + (0.4 - v) * 0.09), v]);
        }
        t.fill(P(inner.concat(outer)), tone.far);
        d = "";
        for (let v = 0.39; v > -0.1; v -= 0.008 + (0.4 - v) * 0.03) d += t.cut(P([[edge(side, v), v]])[0], P([[edge(side, v) + side * (0.012 + (0.4 - v) * 0.09), v]])[0], 0.2 * k, 0.24 * k, 0.2 * k);
        t.ink(d, tone.deep, 0.6);
      }

      // Creation Rock on the left, leaning out over the seats.
      const creationTop = [[-0.86, 0.3], [-0.72, 0.5], [-0.52, 0.63], [-0.34, 0.7], [-0.26, 0.775], [-0.1, 0.81], [-0.02, 0.868], [0.08, 0.9], [0.15, 0.895], [0.2, 0.855], [0.245, 0.845], [0.285, 0.8], [0.3, 0.755], [0.345, 0.71], [0.352, 0.65], [0.338, 0.6], [0.362, 0.54], [0.352, 0.47], [0.364, 0.425], [0.352, 0.4]];
      const creationEdge = t.rough(P(creationTop), 0.7, 4);
      const creation = creationEdge.concat(P([[0.34, 0.39], [-0.2, -0.12], [-0.9, -0.12]]));
      t.fill(creation, rock);
      const overhang = t.rough(P(creationTop.slice(8)), 0.7, 4).concat(P([[0.34, 0.39], [0.2, 0.26], [0.24, 0.4], [0.27, 0.52], [0.25, 0.62], [0.27, 0.7], [0.22, 0.78], [0.17, 0.84]]));
      t.fill(overhang, shade);
      t.fill(t.rough(P(creationTop.slice(0, 9)), 0.7, 4).concat(P([[0.13, 0.868], [0.06, 0.87], [-0.03, 0.838], [-0.11, 0.782], [-0.27, 0.745], [-0.35, 0.672], [-0.53, 0.6], [-0.72, 0.47]])), glow);
      // Cracks where the beds have parted.
      let cracks = "";
      for (const [a, b] of [[[-0.3, 0.42], [0.16, 0.68]], [[-0.1, 0.3], [0.2, 0.46]], [[-0.5, 0.44], [-0.16, 0.64]], [[0.05, 0.2], [0.24, 0.3]]]) cracks += t.cut(P([a])[0], P([b])[0], 0.1, 1.4 * k, 0.1, 0.03);
      t.ink(cracks, dark, 0.7);
      t.hatch(creation, -0.52, 10, { w: 1.5, run: null, colour: shade, opacity: 0.42 });
      t.hatch(creation, -0.52, 6, { w: 0.3, run: [10, 40], rest: [4, 14], colour: dark, opacity: 0.45 });
      t.edge(creationEdge.slice(0, Math.round(creationEdge.length * 0.7)), 0.4);

      // Ship Rock on the right.
      const shipTop = [[0.648, 0.4], [0.64, 0.46], [0.656, 0.52], [0.648, 0.58], [0.682, 0.655], [0.715, 0.68], [0.74, 0.735], [0.795, 0.77], [0.85, 0.805], [0.92, 0.8], [0.965, 0.76], [1.03, 0.745], [1.1, 0.67], [1.2, 0.61], [1.3, 0.5], [1.42, 0.43], [1.5, 0.3], [1.62, 0.1]];
      const shipEdge = t.rough(P(shipTop), 0.7, 4);
      const ship = shipEdge.concat(P([[1.62, -0.12], [1.2, -0.12], [0.66, 0.39]]));
      t.fill(ship, rock);
      t.fill(t.rough(P(shipTop.slice(9)), 0.7, 4).concat(P([[1.62, -0.12], [1.2, -0.12], [1.0, 0.1], [1.02, 0.36], [0.96, 0.5], [0.97, 0.66]])), shade);
      t.fill(t.rough(P(shipTop.slice(0, 10)), 0.7, 4).concat(P([[0.9, 0.772], [0.845, 0.775], [0.79, 0.74], [0.755, 0.705], [0.725, 0.65], [0.7, 0.63], [0.672, 0.56], [0.68, 0.5], [0.668, 0.44]])), glow);
      cracks = "";
      for (const [a, b] of [[[0.7, 0.42], [0.95, 0.56]], [[0.76, 0.3], [0.98, 0.42]], [[0.86, 0.2], [1.04, 0.3]], [[0.72, 0.54], [0.9, 0.64]]]) cracks += t.cut(P([a])[0], P([b])[0], 0.1, 1.4 * k, 0.1, 0.03);
      t.ink(cracks, dark, 0.7);
      t.hatch(ship, -0.52, 10, { w: 1.5, run: null, colour: shade, opacity: 0.42 });
      t.hatch(ship, -0.52, 6, { w: 0.3, run: [10, 40], rest: [4, 14], colour: dark, opacity: 0.45 });
      t.edge(shipEdge.slice(2, Math.round(shipEdge.length * 0.62)), 0.4);

      // The top of the house, and two who came early.
      const top = t.ridge([[-3, 0.035], [4, 0.035]], 0.002, 6);
      t.fill(t.below(top), tone.deep);
      t.edge(top, 0.4);
      t.ink(t.figure(U(0.27), V(0.035), 0.085 * t.H) + t.figure(U(0.33), V(0.035), 0.078 * t.H), tone.deep);
      return P([[0.93, 0.04], [0.82, 0.18], [0.72, 0.31], [0.65, 0.39], [0.5, 0.41], [0.37, 0.41], [0.35, 0.56], [0.31, 0.7], [0.215, 0.862], [0.13, 0.886]]);
    },
  });

  // Mount Sanitas, up the spine of the hogback.
  Bookplates.add("sanitas", {
    caption: "MOUNT SANITAS",
    rise: 0.9,
    sky: { floor: 0.5, clouds: [[0.76, 0.84, 0.44]] },
    arc: [0.37, 0.93],
    draw(t) {
      const { U, V, P, S, k, R, N, tone } = t;
      const disc = (x, y, r) => `M${(x - r).toFixed(1)},${y.toFixed(1)}a${r.toFixed(2)},${r.toFixed(2)} 0 1,0 ${(2 * r).toFixed(2)},0a${r.toFixed(2)},${r.toFixed(2)} 0 1,0 ${(-2 * r).toFixed(2)},0Z`;
      // The foothills going back toward the Divide.
      const divide = t.ridge([[-3, 0.6], [-1.6, 0.7], [-0.9, 0.62], [-0.4, 0.68], [-0.05, 0.62], [0.12, 0.66], [0.3, 0.58], [4, 0.3]], 0.01, 16);
      t.fill(t.below(divide), tone.haze);
      t.edge(divide, 0.28, tone.ink, { opacity: 0.8 });
      const hills = t.ridge([[-3, 0.5], [-1, 0.56], [-0.4, 0.5], [-0.1, 0.54], [0.12, 0.5], [0.3, 0.44], [4, 0.2]], 0.01, 18);
      t.fill(t.below(hills), tone.far);
      t.firs(hills, -3, 0.3, { h: [3, 6], gap: 2.6, colour: tone.far, sink: 1 });

      // The plains, out to the edge of the world, and the town at their near edge.
      const horizon = 0.37;
      t.fill(P([[-3, horizon + 0.014], [4, horizon + 0.014], [4, horizon], [-3, horizon]]), tone.haze);
      t.fill(P([[-3, horizon], [4, horizon], [4, -0.2], [-3, -0.2]]), tone.far);
      let d = "";
      let gap = 0.9 * k;
      for (let y = V(horizon) + gap; y < V(0.0); y += gap, gap *= 1.2) d += t.dash([t.left, y], [t.right, y], 0.2 * k, [8, 40], [3, 14]);
      for (let i = -30; i < 40; i++) d += t.cut(P([[0.86 + i * 0.012, horizon]])[0], P([[0.86 + i * 0.16, -0.1]])[0], 0.05, 0.2 * k, 0.26 * k);
      t.ink(d, tone.ink, 0.42);
      d = "";
      for (let i = 0; i < 170; i++) {
        const u = 0.7 + R() * 3.2;
        const v = 0.2 + R() * R() * 0.14;
        const w = 0.012 + R() * 0.02;
        if (t.seen(U(u))) d += t.trace(P([[u, v], [u, v + 0.008 + R() * 0.012], [u + w, v + 0.008 + R() * 0.012], [u + w, v]])) + "Z";
      }
      t.ink(d, tone.pale);
      for (const [u, v, w] of [[0.93, 0.33, 0.07], [1.5, 0.34, 0.16], [2.4, 0.33, 0.12]]) t.fill(S([[u - w, v], [u, v + 0.007], [u + w, v], [u, v - 0.007], [u - w, v]], 6), tone.sun);

      // The hogback itself: the west side lit, the east falling away in shadow.
      const crest = [[-3, 0.3], [-1.2, 0.36], [-0.5, 0.4], [-0.15, 0.45], [0, 0.52], [0.1, 0.56], [0.18, 0.63], [0.26, 0.67], [0.32, 0.735], [0.38, 0.775], [0.42, 0.8], [0.46, 0.785], [0.5, 0.73], [0.56, 0.66], [0.6, 0.6], [0.68, 0.52], [0.72, 0.44], [0.8, 0.36], [0.88, 0.28], [1.0, 0.2], [1.2, 0.14], [1.6, 0.11], [4, 0.09]];
      const ridge = t.ridge(crest, 0.006, 26);
      t.fill(t.below(ridge), tone.near);
      const spine = [[0.42, 0.8], [0.445, 0.7], [0.485, 0.6], [0.465, 0.5], [0.515, 0.4], [0.495, 0.3], [0.53, 0.2], [0.47, 0.1], [0.5, -0.04]];
      const line = S(spine, 10);
      const east = ridge.filter(([x]) => x >= line[0][0]);
      t.fill(line.concat([[east[east.length - 1][0], V(-0.2)]], east.slice().reverse()), tone.dark);
      t.edge(ridge, 0.4);

      // Fins of sandstone stand out of it all the way up.
      // Gathered a stand at a time, and each stand printed as four paths.
      let rocks = { shade: [], face: [], cracks: "", rim: "" };
      const fin = (u, v, w, h, lean = 0.5) => {
        const at = (points) => points.map(([a, b]) => [U(u + a * w + b * h * lean), V(v + b * h)]);
        rocks.shade.push(at([[0.1, 1], [0.34, 0.86], [0.5, 0.3], [0.5, 0], [0.12, 0], [0.16, 0.5]]));
        rocks.face.push(at([[-0.5, 0], [-0.44, 0.52], [-0.2, 0.9], [0.1, 1], [0.16, 0.5], [0.12, 0]]));
        // Cracks along the bedding, which leans as the fin does.
        const top = (a) => (a < -0.2 ? 0.52 + ((a + 0.44) / 0.24) * 0.38 : 0.9 + ((a + 0.2) / 0.3) * 0.1);
        const step = (3.4 * k) / (w * t.W);
        for (let a = -0.44 + step * (0.5 + R() * 0.4); a < 0.1; a += step * (0.75 + R() * 0.5)) {
          const end = top(a) - 0.08;
          for (let b = 0.06 + R() * 0.2; b < end - 0.1; ) {
            const to = Math.min(end, b + 0.2 + R() * 0.3);
            const [p, q] = at([[a, b], [a, to]]);
            rocks.cracks += t.cut(p, q, 0.1 * k, 0.26 * k, 0.1 * k);
            b = to + 0.08 + R() * 0.12;
          }
        }
        rocks.rim += t.ribbon(at([[-0.5, 0], [-0.44, 0.52], [-0.2, 0.9], [0.1, 1], [0.34, 0.86]]), () => 0.4 * k);
      };
      const stand = () => {
        if (rocks.face.length) {
          t.fill(rocks.shade, tone.deep);
          t.fill(rocks.face, tone.lit);
          t.ink(rocks.cracks, tone.dark, 0.6);
          t.ink(rocks.rim, tone.sun);
        }
        rocks = { shade: [], face: [], cracks: "", rim: "" };
      };
      for (const rock of [[0.19, 0.62, 0.06, 0.05], [0.27, 0.66, 0.05, 0.065], [0.335, 0.735, 0.045, 0.05], [0.52, 0.69, 0.05, 0.055], [0.6, 0.585, 0.055, 0.055], [0.7, 0.45, 0.065, 0.06], [0.29, 0.5, 0.07, 0.05], [0.14, 0.42, 0.09, 0.06], [0.36, 0.33, 0.1, 0.07], [0.66, 0.33, 0.08, 0.06], [-0.3, 0.37, 0.08, 0.06], [-1, 0.33, 0.1, 0.07], [1.1, 0.14, 0.09, 0.06], [2, 0.08, 0.1, 0.06]]) fin(...rock);
      stand();
      // The summit rocks, and the post on top of them.
      fin(0.4, 0.775, 0.085, 0.052, 0.3);
      fin(0.452, 0.765, 0.05, 0.036, 0.3);
      stand();
      t.ink(t.cut(P([[0.424, 0.822]])[0], P([[0.424, 0.876]])[0], 0.75 * k, 0.65 * k, 0.55 * k) + t.trace(P([[0.424, 0.874], [0.424, 0.858], [0.452, 0.862], [0.452, 0.87]])) + "Z", tone.deep);

      // Ponderosas: a bare trunk, and the needles in rounds at the ends of the boughs.
      const dusk = t.shade(tone.paper, 64);
      let wood = "";
      let glint = "";
      const grove = () => {
        t.ink(wood, dusk);
        t.ink(glint, tone.ink, 0.8);
        wood = "";
        glint = "";
      };
      const ponderosa = (u, v, h) => {
        const x = U(u);
        const y = V(v);
        const tall = h * t.H;
        if (!t.seen(x)) return;
        let body = t.cut([x, y + 1.5 * k], [x + tall * 0.03, y - tall * 0.95], tall * 0.034, tall * 0.022, tall * 0.006);
        let lights = t.cut([x - tall * 0.024, y], [x - tall * 0.008, y - tall * 0.42], 0.05, 0.32 * k, 0.05);
        const boughs = [[-0.17, 0.4, 0.085], [0.18, 0.47, 0.09], [-0.16, 0.57, 0.095], [0.15, 0.66, 0.09], [-0.1, 0.76, 0.085], [0.08, 0.85, 0.08], [0, 0.95, 0.07]];
        for (const [side, up, size] of boughs) {
          const cx = x + side * tall + tall * 0.03 * up;
          const cy = y - up * tall;
          body += t.cut([x + tall * 0.03 * up, cy + tall * 0.07], [cx, cy], tall * 0.012, tall * 0.01, tall * 0.008);
          for (const [dx, dy, scale] of [[-0.6, 0.15, 0.7], [0, 0, 1], [0.6, 0.15, 0.7]]) {
            const r = size * tall * scale * (0.85 + R() * 0.3);
            const px = cx + dx * size * tall;
            const py = cy + dy * size * tall;
            body += disc(px, py, r);
            if (dx <= 0) {
              const arc = [];
              for (let a = 3.5; a <= 4.75; a += 0.25) arc.push([px + Math.cos(a) * r * 0.68, py + Math.sin(a) * r * 0.68]);
              lights += t.ribbon(arc, (q) => 0.36 * k * Math.sin(Math.PI * q));
            }
          }
        }
        wood += body;
        glint += lights;
      };
      for (const tree of [[0.06, 0.515, 0.085], [0.13, 0.56, 0.07], [0.23, 0.6, 0.085], [0.305, 0.63, 0.06], [0.36, 0.7, 0.05], [0.55, 0.62, 0.075], [0.64, 0.52, 0.085], [0.76, 0.38, 0.1], [0.08, 0.3, 0.17], [0.27, 0.36, 0.15], [0.36, 0.52, 0.1], [0.63, 0.36, 0.13], [0.74, 0.22, 0.14], [-0.5, 0.3, 0.16], [-1.2, 0.28, 0.14], [-1.9, 0.26, 0.15], [1.3, 0.1, 0.13], [1.9, 0.08, 0.12], [2.6, 0.07, 0.13]]) ponderosa(...tree);
      grove();

      // The trail: stone and log steps, straight up the spine.
      const half = (s) => 0.008 + 0.075 * Math.pow(1 - s, 2);
      const way = S(spine.slice().reverse(), 10);
      const leftEdge = [];
      const rightEdge = [];
      way.forEach(([x, y], i) => {
        const w = half(i / (way.length - 1)) * t.W;
        leftEdge.push([x - w, y]);
        rightEdge.unshift([x + w, y]);
      });
      t.fill(leftEdge.concat(rightEdge), tone.pale);
      d = "";
      for (let i = 2; i < way.length - 2; ) {
        const s = i / (way.length - 1);
        const [x, y] = way[i];
        const w = half(s) * t.W;
        const tilt = (R() - 0.5) * 1.6 * k * (1 - s);
        d += t.cut([x - w * (0.7 + R() * 0.3), y + tilt], [x + w * (0.7 + R() * 0.3), y - tilt], 0.4 * k, (0.7 - 0.3 * s) * k, 0.4 * k);
        i += s < 0.3 ? 2 : s < 0.6 ? 2 + Math.round(R()) : 3;
      }
      t.ink(d, tone.deep, 0.85);

      // Slabs either side of the path at the bottom.
      fin(0.12, -0.03, 0.34, 0.17, 0.35);
      fin(0.9, -0.03, 0.3, 0.13, 0.3);
      for (let u = -2.8; u < 3.8; u += 0.5 + R() * 0.3) if ((u < -0.3 || u > 1.25) && t.seen(U(u))) fin(u, -0.02, 0.2 + R() * 0.16, 0.1 + R() * 0.07, 0.35);
      stand();
      ponderosa(-0.01, 0.0, 0.34);
      grove();
      d = "";
      for (let x = t.left; x < t.right; x += (4 + R() * 7) * k) d += t.tuft(x, V(R() * 0.2), (4 + R() * 5) * k, 0.8);
      t.ink(d, tone.ink, 0.75);
      return way.concat(P([[0.424, 0.83]]));
    },
  });

  // Shark Fin Cove, north of Santa Cruz.
  Bookplates.add("sharkfin", {
    caption: "SHARK FIN COVE",
    rise: 0.87,
    sky: { floor: 0.6, clouds: [[0.27, 0.9, 0.42]] },
    arc: [0.56, 0.94],
    draw(t) {
      const { U, V, P, S, k, R, tone } = t;
      const sea = 0.56;
      // The coast going off north, and the open water.
      const coast = t.ridge([[-3, 0.585], [-1.5, 0.6], [-0.6, 0.585], [0.3, 0.572], [0.75, 0.578], [1.1, 0.6], [1.6, 0.615], [2.4, 0.59], [4, 0.6]], 0.004, 10);
      t.fill(t.below(coast), tone.haze);
      t.fill(P([[-3, sea], [4, sea], [4, -0.2], [-3, -0.2]]), tone.near);
      t.water(sea, 0.12, { gap: 1.5 });

      const surf = (points, w = 0.55) => t.edge(S(points), w, tone.ink, { taper: true });
      // A bluff of pale mudstone: bedded face, a shadowed end, turf on top.
      const headland = (u0, u1, base, top, shadeLeft) => {
        const brow = [[u0 + 0.012, top - 0.06], [u0 + 0.05, top - 0.008], [(u0 + u1) / 2, top + 0.006], [u1 - 0.07, top], [u1 - 0.03, top - 0.024], [u1 - 0.006, top - 0.09]];
        const face = t.rough(P([[u0, base], ...brow, [u1, base]]), 0.5, 4);
        t.fill(face, tone.lit);
        t.hatch(face, 0.02, 3.3, { w: 0.24, run: [5, 20], rest: [2, 7], colour: tone.dark, opacity: 0.42 });
        const end = shadeLeft ? [[u0, base], [u0 + 0.012, top - 0.06], [u0 + 0.05, top - 0.008], [u0 + 0.075, top - 0.004], [u0 + 0.07, base]] : [[u1 - 0.075, base], [u1 - 0.07, top], [u1 - 0.03, top - 0.024], [u1 - 0.006, top - 0.09], [u1, base]];
        t.fill(P(end), tone.dark);
        const turf = P(brow);
        t.fill(turf.concat(turf.slice().reverse().map(([x, y]) => [x, y + 0.024 * t.H])), tone.deep);
        t.edge(t.rough(turf, 0.4, 4), 0.38);
        t.fill(P([[u0, base], [u0, base + 0.014], [u1, base + 0.014], [u1, base]]), tone.deep);
        surf([[u0 - 0.03, base - 0.004], [u0 + (u1 - u0) * 0.3, base + 0.004], [u0 + (u1 - u0) * 0.65, base - 0.004], [u1 + 0.03, base + 0.002]]);
      };
      headland(-2.9, -1.3, 0.45, 0.635);
      headland(-1.02, 0.37, 0.44, 0.645);
      // The sea has cut a cave through it.
      t.fill(S([[0.1, 0.44], [0.103, 0.495], [0.125, 0.525], [0.158, 0.528], [0.182, 0.5], [0.188, 0.44]]), tone.deep);
      t.fill(S([[0.118, 0.44], [0.122, 0.47], [0.146, 0.475], [0.152, 0.44]]), tone.near);
      headland(2.45, 4.3, 0.42, 0.63, true);

      // A lesser rock, and the fin itself: a sheer pale face to the light,
      // turf and shadow down its back.
      const stack = (outline, lit, wet) => {
        const shape = t.rough(S(outline, 6), 0.7, 3);
        t.fill(shape, tone.dark);
        const face = t.rough(S(lit, 6), 0.7, 3);
        t.fill(face, tone.lit);
        t.hatch(face, -0.42, 3, { w: 0.24, run: [4, 14], rest: [2, 6], colour: tone.dark, opacity: 0.5 });
        t.edge(shape, 0.42);
        const [x0] = shape[0];
        const [x1] = shape[shape.length - 1];
        t.fill([[x0, V(wet)], [x0, V(wet + 0.014)], [x1, V(wet + 0.014)], [x1, V(wet)]], tone.deep);
      };
      stack([[0.385, 0.36], [0.392, 0.39], [0.415, 0.405], [0.445, 0.398], [0.462, 0.38], [0.47, 0.36]], [[0.385, 0.36], [0.392, 0.39], [0.415, 0.405], [0.428, 0.385], [0.43, 0.36]], 0.36);
      stack(
        [[0.47, 0.36], [0.5, 0.47], [0.525, 0.57], [0.55, 0.66], [0.58, 0.74], [0.605, 0.795], [0.622, 0.818], [0.64, 0.79], [0.675, 0.72], [0.715, 0.62], [0.75, 0.51], [0.78, 0.42], [0.8, 0.36]],
        [[0.47, 0.36], [0.5, 0.47], [0.525, 0.57], [0.55, 0.66], [0.58, 0.74], [0.605, 0.795], [0.622, 0.818], [0.618, 0.72], [0.632, 0.62], [0.624, 0.5], [0.65, 0.36]],
        0.36
      );
      t.hatch(P([[0.622, 0.818], [0.64, 0.79], [0.675, 0.72], [0.715, 0.62], [0.75, 0.51], [0.78, 0.42], [0.8, 0.374], [0.65, 0.374], [0.624, 0.5], [0.632, 0.62], [0.618, 0.72]]), -0.42, 3.4, { w: 0.3, run: [4, 12], rest: [3, 8], colour: tone.deep, opacity: 0.9 });
      surf([[0.36, 0.352], [0.43, 0.345], [0.5, 0.354], [0.6, 0.342], [0.7, 0.352], [0.8, 0.345]], 0.7);
      surf([[0.45, 0.33], [0.55, 0.324], [0.66, 0.332], [0.76, 0.326]], 0.4);
      stack([[2.1, 0.38], [2.11, 0.46], [2.14, 0.5], [2.2, 0.47], [2.25, 0.38]], [[2.1, 0.38], [2.11, 0.46], [2.14, 0.5], [2.15, 0.38]], 0.38);

      // The far wall of the cove, facing the light.
      const wall = [[0.9, 0.34], [0.903, 0.47], [0.925, 0.58], [0.96, 0.635], [1.3, 0.66], [1.7, 0.648], [1.9, 0.6], [1.95, 0.34]];
      const cliff = t.rough(P(wall), 0.5, 4);
      t.fill(cliff, tone.lit);
      t.hatch(cliff, 0.03, 3.3, { w: 0.24, run: [5, 20], rest: [2, 7], colour: tone.dark, opacity: 0.42 });
      const brow = P(wall.slice(2, 7));
      t.fill(brow.concat(brow.slice().reverse().map(([x, y]) => [x, y + 0.026 * t.H])), tone.deep);
      t.edge(t.rough(P(wall.slice(0, 7)), 0.4, 4), 0.4);
      t.fill(P([[0.9, 0.34], [0.9, 0.356], [1.95, 0.356], [1.95, 0.34]]), tone.deep);
      surf([[0.84, 0.335], [0.95, 0.342], [1.1, 0.332], [1.3, 0.34]], 0.6);

      // Shelves of reef, the beach, and the surf coming in on it.
      for (const [u, v, w] of [[-0.9, 0.31, 0.5], [0.06, 0.305, 0.44], [-0.3, 0.27, 0.36], [1.5, 0.27, 0.5], [2.6, 0.29, 0.6]]) {
        t.fill(S([[u - w / 2, v], [u - w * 0.3, v + 0.014], [u + w * 0.2, v + 0.017], [u + w / 2, v + 0.004], [u + w * 0.3, v - 0.012], [u - w * 0.3, v - 0.012], [u - w / 2, v]]), tone.deep);
        t.edge(S([[u - w / 2, v], [u - w * 0.3, v + 0.014], [u + w * 0.2, v + 0.017], [u + w / 2, v + 0.004]]), 0.34);
        surf([[u - w * 0.55, v - 0.02], [u, v - 0.026], [u + w * 0.55, v - 0.018]], 0.45);
      }
      const strand = [[-3, 0.2], [-0.6, 0.235], [0, 0.232], [0.25, 0.212], [0.45, 0.178], [0.62, 0.13], [0.76, 0.07], [0.84, 0.0]];
      const sand = S(strand);
      t.fill(sand.concat(P([[0.84, -0.2], [-3, -0.2]])), tone.pale);
      const wash = sand.map(([x, y], i) => [x + 3 * k, y - (4.5 + 1.6 * Math.sin(i * 0.9)) * k]);
      t.fill(wash.concat(sand.slice().reverse()), tone.ink, 0.92);
      t.dots(sand.map(([x, y]) => [x - 2 * k, y + 5 * k]).concat(P([[0.84, -0.2], [-3, -0.2]])), 260, 0.4, tone.dark, 0.55);
      for (const [lift, w] of [[0.034, 0.5], [0.066, 0.32]]) surf(strand.slice(1, 7).map(([u, v]) => [u + lift * 0.9, v + lift]), w);

      // The bluff the path comes down, in ice plant.
      const bluff = t.ridge([[-3, 0.13], [-0.4, 0.11], [0, 0.09], [0.2, 0.065], [0.4, 0.085], [0.55, 0.15], [0.75, 0.215], [0.95, 0.245], [1.3, 0.2], [2, 0.16], [4, 0.2]], 0.01, 14);
      t.fill(t.below(bluff), tone.deep);
      t.edge(bluff, 0.4);
      let d = "";
      for (let u = -3; u < 4; u += 0.025 + R() * 0.04) d += t.tuft(U(u), t.at(bluff, U(u)) + (2 + R() * 30) * k, (2.5 + R() * 3.5) * k, 1.3);
      t.ink(d, tone.ink, 0.85);
      t.dots(t.below(bluff.map(([x, y]) => [x, y + 3 * k])), 150, 0.55, tone.sun, 0.9);
      return P([[0.3, 0.07], [0.42, 0.14], [0.47, 0.25], [0.488, 0.36], [0.496, 0.46], [0.508, 0.56], [0.524, 0.66], [0.544, 0.74], [0.56, 0.778]]);
    },
  });

  // Sky Pond, under the Cathedral Spires.
  Bookplates.add("skypond", {
    caption: "SKY POND · ROCKY MOUNTAIN",
    rise: 0.94,
    sky: { floor: 0.66, clouds: [[0.24, 0.9, 0.4]] },
    arc: [0.6, 0.94],
    draw(t) {
      const { U, V, P, S, k, R, N, tone } = t;
      // Taylor Peak at the head of the gorge, and its glacier.
      const wall = t.ridge([[-3, 0.5], [-1.2, 0.6], [-0.5, 0.66], [-0.12, 0.7], [0.04, 0.79], [0.13, 0.845], [0.2, 0.81], [0.28, 0.73], [0.4, 0.69], [0.6, 0.66], [1.0, 0.6], [1.6, 0.66], [2.4, 0.56], [4, 0.5]], 0.012, 16);
      t.fill(t.below(wall), tone.haze);
      t.edge(wall, 0.3, tone.ink, { opacity: 0.8 });
      t.hatch(t.below(wall, 0.4), 1.25, 3.2, { w: 0.2, run: [3, 9], rest: [3, 9], opacity: 0.5 });
      let d = "";
      for (const [u, v, drop, lean] of [[0.07, 0.775, 0.2, 0.03], [0.165, 0.8, 0.26, -0.02], [0.24, 0.735, 0.16, 0.02], [-0.3, 0.66, 0.14, 0.03], [1.3, 0.6, 0.12, -0.03]]) d += t.ribbon(S([[u, v], [u + lean * 0.4, v - drop * 0.4], [u + lean, v - drop]]), (s) => (0.4 + 2.2 * Math.sin(Math.PI * Math.min(1, s * 1.25))) * k);
      t.ink(d, tone.ink, 0.9);

      // The spires: the Sharkstooth, the Petit Grepon, the Saber, the Foil.
      const comb = [[-3, 0.4], [-0.5, 0.47], [-0.1, 0.43], [0.2, 0.44], [0.3, 0.5], [0.38, 0.58], [0.44, 0.66], [0.485, 0.78], [0.52, 0.9], [0.545, 0.8], [0.565, 0.74], [0.585, 0.7], [0.6, 0.735], [0.616, 0.8], [0.63, 0.805], [0.642, 0.72], [0.66, 0.66], [0.685, 0.715], [0.7, 0.76], [0.715, 0.7], [0.735, 0.63], [0.755, 0.66], [0.772, 0.695], [0.79, 0.63], [0.82, 0.585], [0.845, 0.61], [0.87, 0.56], [0.95, 0.5], [1.1, 0.46], [1.4, 0.52], [1.8, 0.45], [2.5, 0.5], [4, 0.42]];
      const spires = t.ridge(comb, 0.004, 40);
      t.fill(t.below(spires), tone.dark);
      // The faces the morning reaches.
      const faces = [
        [[0.3, 0.5], [0.38, 0.58], [0.44, 0.66], [0.485, 0.78], [0.52, 0.9], [0.528, 0.76], [0.522, 0.64], [0.542, 0.52], [0.536, 0.42], [0.3, 0.42]],
        [[0.585, 0.7], [0.6, 0.735], [0.616, 0.8], [0.626, 0.8], [0.622, 0.7], [0.632, 0.58], [0.622, 0.42], [0.572, 0.42]],
        [[0.66, 0.66], [0.685, 0.715], [0.7, 0.76], [0.706, 0.66], [0.7, 0.55], [0.71, 0.42], [0.655, 0.42]],
        [[0.735, 0.63], [0.755, 0.66], [0.772, 0.695], [0.778, 0.6], [0.774, 0.5], [0.78, 0.42], [0.73, 0.42]],
        [[0.82, 0.585], [0.845, 0.61], [0.85, 0.54], [0.846, 0.42], [0.812, 0.42]],
        [[1.1, 0.46], [1.4, 0.52], [1.42, 0.4], [1.1, 0.4]],
        [[-0.5, 0.47], [-0.1, 0.43], [-0.1, 0.36], [-0.8, 0.36], [-0.9, 0.455]],
      ].map(P);
      for (const face of faces) {
        t.fill(face, tone.lit);
        t.hatch(face, 1.38, 2.6, { w: 0.26, run: [3, 12], rest: [2, 6], colour: tone.dark, opacity: 0.75 });
      }
      t.edge(spires, 0.42);
      t.hatch(t.below(spires, 0.4), 1.75, 3, { w: 0.2, run: [3, 8], rest: [3, 10], opacity: 0.35, keep: (p) => !faces.some((face) => t.inside(p, face)) });

      // Scree and old snow under them.
      const apron = t.ridge([[-3, 0.36], [-0.3, 0.37], [0.1, 0.4], [0.3, 0.46], [0.5, 0.475], [0.8, 0.455], [1.1, 0.42], [1.5, 0.41], [4, 0.37]], 0.006, 20);
      t.fill(t.below(apron), tone.far);
      t.dots(t.below(apron, 0.26), 420, 0.42, tone.dark, 0.8);
      let snow = "";
      for (const [u, v, len, wide] of [[0.33, 0.44, 0.2, 3.2], [0.5, 0.455, 0.16, 2.6], [0.62, 0.43, 0.2, 3.4], [0.42, 0.37, 0.24, 3.8], [0.7, 0.38, 0.14, 2.4], [1.25, 0.4, 0.3, 3], [-0.5, 0.345, 0.26, 3], [1.9, 0.37, 0.3, 3], [-1.5, 0.34, 0.3, 3]])
        snow += t.ribbon(S([[u, v], [u + len * 0.3, v - 0.012], [u + len * 0.65, v - 0.03], [u + len, v - 0.036]], 8), (s) => (0.3 + wide * Math.sin(Math.PI * s) ** 0.8) * k);
      t.ink(snow, tone.ink);

      // The walls of the cirque come down on either hand.
      const left = t.ridge([[-3, 0.5], [-2.3, 0.6], [-1.7, 0.52], [-1.1, 0.66], [-0.7, 0.58], [-0.34, 0.67], [-0.04, 0.63], [0.05, 0.55], [0.1, 0.46], [0.17, 0.38], [0.24, 0.31], [0.3, 0.27], [0.32, -0.3], [4, -0.3]], 0.004, 30);
      t.fill(t.below(left), tone.deep);
      t.hatch(t.below(left, 0.2), 1.9, 3.4, { w: 0.22, run: [4, 12], rest: [3, 9], opacity: 0.28, keep: ([x]) => x < U(0.3) });
      t.edge(left.filter(([x]) => x <= U(0.3)), 0.4);
      const right = S([[0.66, 0.27], [0.76, 0.3], [0.86, 0.36], [0.96, 0.45], [1.1, 0.52], [1.6, 0.56], [4, 0.52]]);
      t.fill(t.below(right), tone.dark);
      t.hatch(t.below(right, 0.2), 0.5, 2.6, { w: 0.24, run: [3, 9], rest: [2, 6], opacity: 0.55 });
      t.edge(t.rough(right, 0.5, 4), 0.38);
      t.firs(right, 0.72, 3.6, { h: [7, 13], gap: 5.5, colour: tone.deep });

      // The pond, and the spires again in it.
      const shore = 0.27;
      t.fill(P([[-3, shore], [4, shore], [4, -0.2], [-3, -0.2]]), tone.deep);
      t.water(shore, 0, { keep: ([x, y]) => {
        const mirror = [x, V(shore) - (y - V(shore)) * 1.7 - 0.15 * t.H];
        return faces.some((face) => t.inside(mirror, face)) ? R() < 0.95 : R() < 0.3;
      } });
      t.edge(P([[-3, shore], [4, shore]]), 0.3, tone.ink, { opacity: 0.9 });

      // Boulders along the near shore.
      const boulder = (u, v, w, h) => {
        const at = (points) => points.map(([a, b]) => [U(u + a * w), V(v + b * h)]);
        t.fill(at([[-0.5, 0], [-0.44, 0.5], [-0.2, 0.9], [0.18, 1], [0.44, 0.74], [0.55, 0.22], [0.5, 0]]), tone.dark);
        t.fill(at([[-0.44, 0.5], [-0.2, 0.9], [0.18, 1], [0.08, 0.62], [-0.22, 0.42]]), tone.pale);
        t.edge(at([[-0.5, 0], [-0.44, 0.5], [-0.2, 0.9], [0.18, 1], [0.44, 0.74], [0.55, 0.22]]), 0.34);
      };
      for (let u = -2.6; u < 3.6; u += 0.3 + R() * 0.3) if (u < -0.15 || u > 1.1) boulder(u, 0.0 + R() * 0.03, 0.2 + R() * 0.2, 0.06 + R() * 0.07);
      for (const rock of [[0.56, 0.045, 0.16, 0.045], [0.08, 0.0, 0.34, 0.12], [0.34, -0.02, 0.24, 0.085], [0.86, 0.0, 0.36, 0.13], [0.63, -0.03, 0.22, 0.075]]) boulder(...rock);
      return P([[0.98, 0.2], [0.84, 0.3], [0.66, 0.36], [0.52, 0.43], [0.46, 0.52], [0.44, 0.66], [0.485, 0.78], [0.52, 0.9]]);
    },
  });

  // Snow Lake under Chair Peak, from the saddle the trail comes over.
  Bookplates.add("snowlake", {
    caption: "SNOW LAKE · SNOQUALMIE PASS",
    rise: 0.93,
    sky: { floor: 0.62, clouds: [[0.6, 0.9, 0.38]] },
    arc: [0.6, 0.95],
    draw(t) {
      const { U, V, P, S, k, R, N, tone } = t;
      // Light on every slope that faces it: the rising side of each peak in a
      // skyline, down to `base`.
      const facets = (profile, base, colour, from, to) => {
        let valley = 0;
        for (let i = 1; i < profile.length; i++) {
          const rising = profile[i][1] > profile[i - 1][1];
          const more = i + 1 < profile.length && profile[i + 1][1] > profile[i][1];
          if (!rising) valley = i;
          else if (!more && profile[i][0] >= from && profile[i][0] <= to) {
            const [u, v] = profile[i];
            const u0 = profile[valley][0];
            const face = P(profile.slice(valley, i + 1).concat([[u + 0.03, v - (v - base) * 0.5], [u - 0.02, base], [u0 + (u - u0) * 0.6, base]]));
            t.fill(face, colour);
            t.hatch(face, 1.3, 3, { w: 0.24, run: [4, 12], rest: [2, 7], colour: tone.dark, opacity: 0.5 });
          }
        }
      };
      const gully = ([u, v, drop, lean, wide]) => t.ribbon(S([[u, v], [u + lean * 0.4, v - drop * 0.5], [u + lean, v - drop]], 8), (s) => (0.25 + wide * Math.sin(Math.PI * Math.min(1, s * 1.15))) * k);

      // The crest beyond the saddle, a long way off.
      const far = t.ridge([[-3, 0.56], [-2, 0.64], [-1.2, 0.56], [-0.5, 0.62], [0.0, 0.56], [0.3, 0.6], [0.42, 0.66], [0.5, 0.745], [0.535, 0.72], [0.57, 0.66], [0.7, 0.6], [1.0, 0.62], [1.4, 0.74], [1.7, 0.62], [2.4, 0.7], [3, 0.6], [4, 0.62]], 0.008, 18);
      t.fill(t.below(far), tone.haze);
      t.edge(far, 0.3, tone.ink, { opacity: 0.8 });
      t.hatch(t.below(far, 0.4), 1.25, 3.2, { w: 0.2, run: [3, 9], rest: [3, 9], opacity: 0.5 });

      // Chair Peak on the left, Roosevelt on the right, the saddle between.
      const line = [[-3, 0.5], [-2.4, 0.62], [-1.9, 0.55], [-1.4, 0.68], [-1.0, 0.6], [-0.6, 0.66], [-0.3, 0.58], [-0.1, 0.61], [0.02, 0.68], [0.08, 0.745], [0.115, 0.735], [0.16, 0.805], [0.19, 0.795], [0.228, 0.875], [0.262, 0.87], [0.28, 0.805], [0.305, 0.815], [0.335, 0.745], [0.375, 0.72], [0.42, 0.66], [0.47, 0.615], [0.52, 0.585], [0.565, 0.615], [0.61, 0.675], [0.65, 0.695], [0.695, 0.765], [0.74, 0.79], [0.775, 0.752], [0.815, 0.74], [0.865, 0.68], [0.93, 0.64], [1.02, 0.585], [1.2, 0.62], [1.5, 0.7], [1.8, 0.58], [2.3, 0.66], [2.9, 0.54], [4, 0.5]];
      const peaks = t.ridge(line, 0.004, 44);
      t.fill(t.below(peaks), tone.dark);
      t.fill(P([[0.74, 0.79], [0.775, 0.752], [0.815, 0.74], [0.865, 0.68], [0.93, 0.64], [1.02, 0.585], [1.1, 0.48], [1.12, 0.38], [0.745, 0.38], [0.73, 0.46], [0.75, 0.54], [0.725, 0.63], [0.748, 0.71]]), tone.near);
      facets(line, 0.4, tone.pale, -3, -0.5);
      facets(line, 0.4, tone.pale, 1.1, 4);
      const faces = [
        [[-0.3, 0.58], [-0.1, 0.61], [0.02, 0.68], [0.08, 0.745], [0.115, 0.735], [0.16, 0.805], [0.19, 0.795], [0.228, 0.875], [0.262, 0.87], [0.268, 0.78], [0.25, 0.69], [0.28, 0.6], [0.26, 0.5], [0.29, 0.38], [-0.2, 0.38]],
        [[0.28, 0.805], [0.305, 0.815], [0.312, 0.75], [0.298, 0.68], [0.283, 0.73]],
        [[0.52, 0.585], [0.565, 0.615], [0.61, 0.675], [0.65, 0.695], [0.655, 0.62], [0.635, 0.54], [0.65, 0.46], [0.63, 0.38], [0.5, 0.38], [0.535, 0.5]],
        [[0.65, 0.695], [0.695, 0.765], [0.74, 0.79], [0.748, 0.71], [0.725, 0.63], [0.75, 0.54], [0.73, 0.46], [0.745, 0.38], [0.68, 0.38], [0.69, 0.5], [0.665, 0.6]],
      ].map(P);
      for (const face of faces) {
        t.fill(face, tone.lit);
        t.hatch(face, 1.3, 3.2, { w: 0.26, run: [6, 20], rest: [3, 8], colour: tone.dark, opacity: 0.6 });
      }
      // The ribs of the Chair throw their own shadows.
      let d = "";
      for (const [a, b] of [[[0.115, 0.735], [0.135, 0.47]], [[0.19, 0.795], [0.205, 0.5]], [[0.02, 0.68], [0.0, 0.48]]]) d += t.cut(P([a])[0], P([b])[0], 0.3 * k, 1.7 * k, 0.3 * k, 0.02);
      t.ink(d, tone.dark);
      // Snow that lasts the summer: the gullies, and the field under the saddle.
      d = "";
      for (const streak of [[0.337, 0.735, 0.24, 0.03, 1], [0.395, 0.69, 0.12, 0.02, 0.7], [0.215, 0.84, 0.15, -0.02, 0.8], [0.145, 0.775, 0.12, -0.02, 0.7], [0.685, 0.74, 0.13, -0.02, 0.75], [0.508, 0.58, 0.16, -0.02, 1]]) d += gully(streak);
      t.ink(d, tone.ink);
      d = "";
      for (const streak of [[0.8, 0.735, 0.14, 0.03, 0.9], [0.87, 0.67, 0.11, 0.03, 0.8], [0.95, 0.62, 0.09, 0.03, 0.7]]) d += gully(streak);
      t.ink(d, tone.pale, 0.9);
      t.edge(peaks, 0.42);

      // The foot of the walls: cliff, and talus fanning down to the water.
      const shore = 0.37;
      const apron = t.ridge([[-3, 0.45], [-0.6, 0.44], [-0.2, 0.42], [0.0, 0.41], [0.1, 0.45], [0.2, 0.42], [0.32, 0.47], [0.44, 0.43], [0.56, 0.455], [0.66, 0.42], [0.77, 0.46], [0.9, 0.42], [1.05, 0.44], [1.4, 0.47], [2.2, 0.44], [4, 0.46]], 0.006, 24);
      t.fill(t.below(apron), tone.dark);
      t.dots(t.below(apron, shore), 200, 0.4, tone.far, 0.55);

      // The lake, and the lit rock again in it.
      t.fill(P([[-3, shore], [4, shore], [4, -0.2], [-3, -0.2]]), tone.near);
      for (const face of faces) {
        const mirror = face.map(([x, y]) => [x, V(shore) + (V(shore) - y) * 0.55]);
        t.fill(mirror, tone.lit, 0.5);
        t.hatch(mirror, 0, 2.3, { w: 0.5, run: [8, 30], rest: [1, 4], colour: tone.near });
      }
      t.water(shore, 0.04, { keep: () => R() < 0.32 });
      const strand = t.ridge([[-3, shore], [4, shore]], 0.002, 10);
      t.edge(strand, 0.3, tone.ink, { opacity: 0.9 });
      t.firs(strand, -0.1, 1.1, { h: [4, 9], gap: 3.4, colour: tone.deep });
      // Forested arms close it in on either hand.
      const west = S([[-3, 0.52], [-1.6, 0.5], [-0.9, 0.47], [-0.45, 0.43], [-0.2, 0.395], [-0.05, 0.365]], 8);
      const east = S([[1.07, 0.365], [1.25, 0.39], [1.5, 0.44], [2.0, 0.48], [2.8, 0.46], [4, 0.5]], 8);
      for (const arm of [west, east]) t.fill(t.below(arm, 0.1), tone.dark);
      t.firs(west, -3, -0.08, { h: [6, 11], gap: 3.6, colour: tone.deep });
      t.firs(east, 1.1, 4, { h: [6, 11], gap: 3.6, colour: tone.deep });
      // An island of rock, with three trees on it.
      t.fill(P([[0.52, 0.25], [0.55, 0.274], [0.61, 0.282], [0.665, 0.266], [0.69, 0.25]]), tone.deep);
      t.fill(P([[0.52, 0.25], [0.55, 0.274], [0.61, 0.282], [0.595, 0.262], [0.555, 0.254]]), tone.pale);
      t.ink(t.fir(U(0.59), V(0.276), 0.11 * t.H, 0.016 * t.H) + t.fir(U(0.628), V(0.274), 0.08 * t.H, 0.013 * t.H) + t.fir(U(0.655), V(0.266), 0.05 * t.H, 0.01 * t.H), tone.deep);

      // The near slope, and the firs that stand either side of the view.
      const slope = S([[-3, 0.25], [-2, 0.22], [-1.2, 0.26], [-0.5, 0.24], [-0.12, 0.27], [0.08, 0.24], [0.24, 0.16], [0.4, 0.09], [0.52, 0.07], [0.66, 0.09], [0.8, 0.16], [0.93, 0.23], [1.1, 0.27], [1.6, 0.25], [2.4, 0.22], [3.2, 0.26], [4, 0.23]], 8);
      t.fill(t.below(slope), t.shade(tone.paper, 47));
      t.edge(t.rough(slope, 0.5, 4), 0.36);
      let trees = "";
      const stand = (u, tall) => {
        const x = U(u);
        if (!t.seen(x)) return;
        const h = tall * t.H;
        trees += t.fir(x, t.at(slope, x) + 2 * k, h, h * 0.14);
      };
      for (const [u, tall] of [[0.07, 0.48], [-0.01, 0.38], [0.14, 0.33], [0.2, 0.2], [-0.08, 0.3], [0.93, 0.47], [1.01, 0.4], [0.86, 0.3], [0.79, 0.18], [1.08, 0.3]]) stand(u, tall);
      for (let u = -3; u < 4; u += 0.06 + R() * 0.12) if (u < -0.15 || u > 1.15) stand(u, R() < 0.2 ? 0.3 + R() * 0.14 : 0.1 + R() * 0.18);
      t.ink(trees, tone.deep);
      // Rock and heather underfoot.
      const boulder = (u, v, w, h) => {
        const at = (points) => points.map(([a, b]) => [U(u + a * w), V(v + b * h)]);
        t.fill(at([[-0.5, 0], [-0.44, 0.5], [-0.2, 0.9], [0.18, 1], [0.44, 0.74], [0.55, 0.22], [0.5, 0]]), t.shade(tone.paper, 68));
        t.fill(at([[-0.44, 0.5], [-0.2, 0.9], [0.18, 1], [0.08, 0.62], [-0.22, 0.42]]), tone.pale);
      };
      for (const rock of [[0.3, 0.075, 0.1, 0.04], [0.17, 0.125, 0.07, 0.028], [0.74, 0.07, 0.12, 0.045], [0.88, 0.13, 0.07, 0.03]]) boulder(...rock);
      for (let u = -2.8; u < 3.8; u += 0.3 + R() * 0.4) if (u < -0.2 || u > 1.2) boulder(u, 0.1 + R() * 0.05, 0.08 + R() * 0.06, 0.03 + R() * 0.02);
      const lip = t.ridge([[-3, 0.07], [-1, 0.09], [0, 0.065], [0.5, 0.035], [1, 0.065], [2, 0.09], [4, 0.07]], 0.008, 14);
      t.fill(t.below(lip), t.shade(tone.paper, 68));
      d = "";
      for (let u = -3; u < 4; u += 0.06 + R() * 0.1) d += t.tuft(U(u), V(0.005 + R() * 0.05), (4 + R() * 4) * k);
      t.ink(d, tone.ink, 0.7);
      return P([[0.56, 0.08], [0.3, 0.14], [0.1, 0.3], [0.06, 0.38], [0.14, 0.45], [0.2, 0.56], [0.18, 0.68], [0.21, 0.8], [0.245, 0.873]]);
    },
  });

  // The Grove of Titans, in the Jedediah Smith redwoods.
  Bookplates.add("titans", {
    caption: "GROVE OF TITANS",
    rise: 0.74,
    sky: { floor: 0.32 },
    arc: [0.36, 0.9],
    draw(t) {
      const { U, V, P, S, k, R, N, tone } = t;
      const bark = t.shade(tone.clay, 60);
      const barkLit = t.shade(tone.clay, 20);
      const barkDeep = t.shade(tone.clay, 76);
      // A redwood: nearly parallel sides, a flare at the foot, light down its
      // left edge and the bark in long furrows.
      const trunk = (u, w0, w1, lean, base, body, o = {}) => {
        if (!t.seen(U(u - w0)) && !t.seen(U(u + w0)) && !t.seen(U(u + lean))) return;
        const left = [];
        const right = [];
        const strip = [];
        for (let v = base; v <= 1.08; v += 0.03) {
          const s = (v - base) / (1.08 - base);
          const width = w0 + (w1 - w0) * s;
          const half = width / 2 + w0 * (o.flare == null ? 0.3 : o.flare) * Math.exp(-(v - base) / 0.05);
          const mid = u + lean * s + (N(v * 5 + u * 9) - 0.5) * 0.008;
          left.push([mid - half, v]);
          right.unshift([mid + half, v]);
          strip.unshift([mid - half + width * (o.strip || 0.24) * (0.7 + 0.6 * N(v * 8 + u * 31)), v]);
        }
        const shape = P(left.concat(right));
        t.fill(shape, body);
        if (o.light) t.fill(P(left.concat(strip)), o.light);
        if (o.furrow) t.hatch(shape, Math.PI / 2 - lean * 0.9, (o.gap || 2.8) * (t.compact ? 1.7 : 1), { w: 0.3, run: [8, 30], rest: [2, 8], colour: o.furrow, opacity: o.opacity || 0.55 });
        if (o.edge) t.edge(P(left), o.edge);
      };
      // The grove, going back and back.
      for (let u = -3; u < 4; u += 0.08 + R() * 0.13) trunk(u, 0.022 + R() * 0.03, 0.02, (R() - 0.5) * 0.03, 0.3, tone.haze, { flare: 0 });
      const brush = t.ridge([[-3, 0.37], [4, 0.37]], 0.035, 11);
      t.fill(t.below(brush), tone.far);
      for (const [u, w, lean] of [[-2.5, 0.1, 0.02], [-1.9, 0.08, -0.02], [-1.35, 0.11, 0.01], [-0.62, 0.09, 0.02], [0.13, 0.085, -0.015], [0.85, 0.1, 0.02], [1.5, 0.09, -0.02], [2.3, 0.11, 0.02], [3.2, 0.09, 0]]) {
        trunk(u, w, w * 0.8, lean, 0.24, tone.near, { light: t.mix(tone.near, tone.ink, 26), furrow: tone.deep, gap: 3, opacity: 0.4 });
      }
      const bank = t.ridge([[-3, 0.27], [4, 0.27]], 0.03, 7);
      t.fill(t.below(bank), tone.dark);
      // Light coming down between them.
      for (const [u, w] of [[0.02, 0.07], [0.78, 0.05], [-1.0, 0.08], [1.75, 0.07], [2.8, 0.06]]) t.fill(P([[u - 0.34, 1.1], [u - 0.34 + w, 1.1], [u + w * 1.8, 0.2], [u - w * 0.4, 0.2]]), tone.ink, 0.11);

      const floor = t.ridge([[-3, 0.17], [0.3, 0.165], [0.7, 0.15], [1.2, 0.17], [4, 0.17]], 0.012, 8);
      t.fill(t.below(floor), tone.deep);
      // The titans.
      const giant = (u, w, lean, base) => trunk(u, w, w * 0.82, lean, base, tone.dark, { light: t.mix(tone.dark, tone.ink, 24), strip: 0.17, furrow: tone.deep, edge: 0.4, opacity: 0.7 });
      for (const [u, w, lean, base] of [[-2.75, 0.24, 0.02, 0.1], [-1.75, 0.3, -0.02, 0.07], [-0.95, 0.22, 0.02, 0.12], [-0.14, 0.27, -0.02, 0.08], [1.14, 0.3, 0.025, 0.07], [1.95, 0.24, -0.02, 0.11], [2.75, 0.3, 0.02, 0.08], [3.6, 0.24, 0, 0.1]]) giant(u, w, lean, base);
      // Two grown into one at the root.
      const root = S([[0.235, 0.1], [0.275, 0.19], [0.3, 0.3], [0.31, 0.44], [0.4, 0.5], [0.515, 0.47], [0.62, 0.5], [0.69, 0.44], [0.7, 0.3], [0.728, 0.19], [0.775, 0.1]]);
      t.fill(root, bark);
      trunk(0.41, 0.205, 0.165, -0.035, 0.4, bark, { flare: 0, light: barkLit, strip: 0.3, furrow: barkDeep, edge: 0.42, opacity: 0.8 });
      trunk(0.605, 0.175, 0.14, 0.04, 0.4, bark, { flare: 0, light: barkLit, strip: 0.2, furrow: barkDeep, opacity: 0.8 });
      t.fill(S([[0.235, 0.1], [0.275, 0.19], [0.3, 0.3], [0.308, 0.4], [0.362, 0.4], [0.35, 0.3], [0.335, 0.19], [0.32, 0.1]]), barkLit);
      t.hatch(root, Math.PI / 2, 2.8, { w: 0.3, run: [8, 26], rest: [2, 7], colour: barkDeep, opacity: 0.8 });
      t.edge(S([[0.515, 0.5], [0.508, 0.4], [0.52, 0.28], [0.505, 0.14]]), 0.6, barkDeep, { taper: true });
      t.edge(S([[0.235, 0.1], [0.275, 0.19], [0.3, 0.3], [0.31, 0.44]]), 0.42);

      // The boardwalk, raised over the roots.
      const farSide = [[1.25, 0.1], [0.95, 0.105], [0.76, 0.125], [0.56, 0.146], [0.36, 0.159], [0.16, 0.168], [-0.06, 0.172], [-0.4, 0.175], [-3, 0.176]];
      const nearSide = [[0.82, -0.07], [0.72, 0.0], [0.6, 0.055], [0.45, 0.096], [0.29, 0.126], [0.12, 0.144], [-0.06, 0.155], [-0.4, 0.162], [-3, 0.165]];
      const far = S(farSide, 6);
      const near = S(nearSide, 6);
      const rail = (line, height, w, colour) => {
        const top = line.map(([x, y], i) => [x, y - height(i / (line.length - 1)) * t.H]);
        let d = t.ribbon(top, () => w * k) + t.ribbon(line.map(([x, y], i) => [x, y - height(i / (line.length - 1)) * t.H * 0.5]), () => w * 0.5 * k);
        for (let i = 0; i < line.length; i += 3) d += t.cut(line[i], top[i], w * k, w * k, w * k);
        t.ink(d, colour);
      };
      rail(far, (s) => 0.05 * (1 - s) ** 3 + 0.012, 0.3, tone.pale);
      t.fill(near.concat(near.slice().reverse().map(([x, y], i) => [x, y + (0.035 * (i / near.length) ** 3 + 0.006) * t.H])), t.shade(tone.paper, 70));
      t.fill(far.concat(near.slice().reverse()), tone.pale);
      let d = "";
      for (let i = 1; i < far.length - 8; i++) d += t.cut(far[i], near[i], 0.2 * k, 0.24 * k, 0.2 * k);
      t.ink(d, tone.dark, 0.5);
      t.edge(far, 0.3, tone.ink);

      // Sword ferns, and somebody for scale.
      const fern = (x, y, size) => {
        if (!t.seen(x)) return "";
        let f = "";
        const fronds = 8;
        for (let i = 0; i < fronds; i++) {
          const a = (i / (fronds - 1) - 0.5) * 2.1 + (R() - 0.5) * 0.18;
          const reach = size * (0.7 + R() * 0.4) * (1 - Math.abs(a) * 0.18);
          const tip = [x + Math.sin(a) * reach, y - Math.cos(a) * reach];
          const mid = [x + Math.sin(a * 0.72) * reach * 0.55, y - Math.cos(a * 0.72) * reach * 0.55];
          f += t.ribbon(t.spline([[x, y], mid, tip], 5), (s) => 0.085 * size * Math.sin(Math.PI * Math.min(1, 0.1 + s * 0.9)) ** 0.8);
        }
        return f;
      };
      d = "";
      for (let u = -3; u < 4; u += 0.03 + R() * 0.04) d += fern(U(u), t.at(bank, U(u)) + (2 + R() * 14) * k, (4 + R() * 4) * k);
      t.ink(d, tone.pale, 0.55);
      d = "";
      for (let u = -3; u < 4; u += 0.035 + R() * 0.05) {
        const x = U(u);
        const y = t.at(floor, x) + (1 + R() * 8) * k;
        if (!t.inside([x, y - 2 * k], far.concat(near.slice().reverse()))) d += fern(x, y, (6 + R() * 5) * k);
      }
      t.ink(d, tone.pale);
      t.ink(t.figure(U(0.5), V(0.118), 0.062 * t.H), tone.sun);
      rail(near, (s) => 0.1 * (1 - s) ** 3 + 0.014, 0.34, tone.ink);
      d = "";
      for (let u = -3; u < 4; u += 0.05 + R() * 0.07) {
        const x = U(u);
        const y = V(0.03 - R() * 0.05);
        if (!t.inside([x, y - 3 * k], far.concat(near.slice().reverse()))) d += fern(x, y, (10 + R() * 8) * k);
      }
      t.ink(d, tone.lit);
      return P([[0.92, 0.04], [0.68, 0.1], [0.5, 0.125], [0.33, 0.145], [0.315, 0.3], [0.31, 0.5], [0.3, 0.75], [0.3, 0.97]]);
    },
  });

  // White Sands: gypsum dunes, and the yuccas that keep ahead of them.
  Bookplates.add("whitesands", {
    caption: "WHITE SANDS",
    rise: 0.74,
    sky: { floor: 0.6, clouds: [[0.26, 0.86, 0.5], [0.76, 0.76, 0.34]] },
    arc: [0.58, 0.93],
    draw(t) {
      const { U, V, P, S, k, R, tone } = t;
      const white = tone.sun;
      const blue = t.mix(tone.paper, tone.ink, 46);
      const hollow = t.mix(tone.paper, tone.ink, 22);

      // The San Andres, low along the west.
      const back = t.ridge([[-3, 0.62], [-2.2, 0.66], [-1.5, 0.63], [-0.8, 0.67], [-0.3, 0.64], [0.1, 0.675], [0.3, 0.65], [0.5, 0.685], [0.7, 0.655], [0.95, 0.67], [1.3, 0.64], [1.9, 0.67], [2.6, 0.63], [3.3, 0.66], [4, 0.63]], 0.008, 26);
      t.fill(t.below(back), tone.haze);
      const range = t.ridge([[-3, 0.6], [-2, 0.615], [-1.2, 0.6], [-0.5, 0.625], [0, 0.6], [0.2, 0.63], [0.36, 0.612], [0.6, 0.635], [0.8, 0.61], [1.1, 0.625], [1.6, 0.6], [2.3, 0.62], [3, 0.6], [4, 0.61]], 0.007, 30);
      t.fill(t.below(range), tone.far);
      t.hatch(t.below(range, 0.5), 1.1, 2.8, { w: 0.2, run: [3, 8], rest: [3, 8], opacity: 0.35 });
      t.edge(range, 0.26, tone.ink, { opacity: 0.7 });

      // The dune field, row behind row.
      for (const [v, colour] of [[0.565, white], [0.548, blue], [0.535, white], [0.512, blue], [0.497, white]]) {
        t.fill(t.below(t.ridge([[-3, v], [-1, v + 0.008], [0, v - 0.004], [0.6, v + 0.007], [1.2, v - 0.003], [2.4, v + 0.008], [4, v]], 0.005, 9 + v * 30)), colour);
      }

      // A dune: its crest against the sky, the ripples on the windward side,
      // and each slip face in shadow, from its knife-edge round to its foot.
      const dune = (crest, base, faces, o = {}) => {
        const sky = S(crest, 12);
        const body = t.below(sky, base);
        t.fill(body, white);
        // Both ends of a slip face start exactly on the skyline.
        const onSky = ([u]) => [u, (t.at(sky, U(u)) - V(0)) / (V(1) - V(0))];
        const shadows = faces.map(([spine, foot]) => {
          const edge = S([onSky(spine[0])].concat(spine.slice(1)), 12);
          const toe = S([onSky(foot[0])].concat(foot.slice(1)), 10);
          const lee = sky.filter(([x]) => x > edge[0][0] && x < toe[0][0]);
          return { edge, shape: edge.concat(toe.slice().reverse(), lee.slice().reverse()) };
        });
        let d = "";
        const gap = (o.gap || 2.7) * k;
        for (let i = 1; i < (o.rows || 26); i++) {
          const line = sky.filter((_, j) => j % 2 === 0).map(([x, y]) => [x - i * 0.9 * k, y + i * gap + 1.6 * k * Math.sin(x * 0.07 + i * 1.3) + 1.1 * k * Math.sin(x * 0.023 + i * 0.6)]);
          let from = 0;
          for (let j = 1; j <= line.length; j++) {
            const out = j === line.length || !t.seen(line[j][0]) || shadows.some((sh) => t.inside(line[j], sh.shape)) || !t.inside(line[j], body) || R() < 0.06;
            if (out) {
              if (j - from > 2) d += t.ribbon(line.slice(from, j), (s) => (0.2 + 0.1 * (i / 26)) * k * Math.pow(Math.sin(Math.PI * s), 0.5));
              from = j + 1;
            }
          }
        }
        t.ink(d, blue, 0.9);
        for (const sh of shadows) {
          t.fill(sh.shape, blue);
          t.edge(sh.edge, 0.3, hollow, { taper: true });
        }
        return { sky };
      };
      dune([[0.5, 0.4], [0.78, 0.43], [1.0, 0.455], [1.1, 0.462], [1.22, 0.445], [1.5, 0.39], [2.2, 0.43], [2.6, 0.45], [3.1, 0.38], [4, 0.4]], 0.2, [
        [[[1.1, 0.462], [1.18, 0.41], [1.14, 0.36], [1.24, 0.29], [1.24, 0.2]], [[1.4, 0.41], [1.48, 0.33], [1.6, 0.2]]],
        [[[2.6, 0.45], [2.68, 0.4], [2.64, 0.35], [2.74, 0.28], [2.74, 0.2]], [[2.92, 0.41], [3.0, 0.32], [3.12, 0.2]]],
      ], { rows: 16 });
      dune([[-3, 0.36], [-2.2, 0.43], [-1.6, 0.4], [-1.2, 0.37], [-0.6, 0.41], [-0.2, 0.4], [0.08, 0.445], [0.26, 0.495], [0.35, 0.508], [0.48, 0.475], [0.64, 0.415], [1.0, 0.36], [1.4, 0.33], [2, 0.3], [4, 0.3]], 0.2, [
        [[[0.34, 0.508], [0.44, 0.45], [0.4, 0.39], [0.5, 0.32], [0.5, 0.2]], [[0.62, 0.425], [0.68, 0.35], [0.77, 0.2]]],
        [[[-0.6, 0.41], [-0.53, 0.36], [-0.57, 0.31], [-0.48, 0.25], [-0.48, 0.2]], [[-0.36, 0.4], [-0.3, 0.32], [-0.2, 0.2]]],
        [[[-2.2, 0.43], [-2.12, 0.38], [-2.16, 0.32], [-2.06, 0.26], [-2.06, 0.2]], [[-1.9, 0.415], [-1.82, 0.33], [-1.72, 0.2]]],
      ], { rows: 20 });
      // The hollow between the dunes, where things grow.
      const flat = t.ridge([[-3, 0.25], [-1, 0.262], [0.2, 0.25], [0.7, 0.262], [1.3, 0.25], [4, 0.26]], 0.004, 8);
      t.fill(t.below(flat), hollow);
      let d = "";
      for (let u = -3; u < 4; u += 0.03 + R() * 0.05) d += t.tuft(U(u), V(0.2 + R() * 0.045), (2.5 + R() * 3) * k);
      t.ink(d, tone.deep, 0.75);
      const near = dune([[-3, 0.2], [-2.3, 0.26], [-1.5, 0.21], [-0.7, 0.2], [-0.3, 0.2], [0.1, 0.212], [0.4, 0.245], [0.66, 0.298], [0.8, 0.33], [0.88, 0.34], [0.98, 0.315], [1.2, 0.24], [1.4, 0.21], [2, 0.26], [2.6, 0.2], [3.3, 0.24], [4, 0.2]], -0.2, [
        [[[0.87, 0.34], [0.94, 0.27], [0.9, 0.19], [1.0, 0.09], [0.97, -0.02]], [[1.4, 0.21], [1.32, 0.1], [1.4, -0.02]]],
        [[[-2.3, 0.26], [-2.22, 0.2], [-2.26, 0.13], [-2.14, 0.04], [-2.16, -0.02]], [[-1.5, 0.21], [-1.58, 0.1], [-1.5, -0.02]]],
        [[[2, 0.26], [2.08, 0.2], [2.04, 0.13], [2.16, 0.04], [2.14, -0.02]], [[2.6, 0.2], [2.52, 0.1], [2.6, -0.02]]],
      ], { rows: 34, gap: 3 });
      t.edge(near.sky, 0.3, hollow);

      // A soaptree yucca: a shock of blades, a skirt of dead ones, and the
      // tall stalk it flowered on. Its shadow lies long on the sand.
      const yucca = (u, v, size, stalk, lean = 0) => {
        const x = U(u);
        const y = V(v);
        if (!t.seen(x)) return;
        const s = size * t.H;
        t.fill([[x, y], [x + s * 2.6, y - s * 0.16], [x + s * 4.6, y - s * 0.34], [x + s * 4.5, y - s * 0.22], [x + s * 2.4, y + s * 0.1]], blue, 0.85);
        const head = [x + lean * s * 0.3, y - s * 0.9];
        let blades = "";
        for (let i = 0; i < 26; i++) {
          const a = -Math.PI / 2 + ((i / 25) * 2 - 1) * 2.25;
          const reach = s * (0.62 + R() * 0.3) * (Math.abs(a + Math.PI / 2) > 1.6 ? 0.85 : 1);
          blades += t.cut(head, [head[0] + Math.cos(a) * reach, head[1] + Math.sin(a) * reach], 0.9 * k, 0.55 * k, 0.04, (R() - 0.5) * 0.12);
        }
        // Last year's blades hang down the trunk in a skirt.
        for (let i = 0; i < 9; i++) {
          const a = Math.PI / 2 + ((i / 8) * 2 - 1) * 0.75;
          const from = [head[0], head[1] + s * 0.1];
          blades += t.cut(from, [from[0] + Math.cos(a) * s * 0.5, from[1] + Math.sin(a) * s * 0.55], 0.9 * k, 0.6 * k, 0.05);
        }
        t.fill([[x - s * 0.07, y], [head[0] - s * 0.09, head[1]], [head[0] + s * 0.09, head[1]], [x + s * 0.07, y]], tone.deep);
        t.ink(blades, tone.deep);
        if (stalk) {
          const tip = [head[0] + lean * s * 0.5, head[1] - stalk * s];
          t.ink(t.cut(head, tip, 0.55 * k, 0.45 * k, 0.3 * k, lean * 0.03), tone.deep);
          let plume = "";
          for (let i = 0; i < 22; i++) {
            const along = 0.52 + (i / 21) * 0.5;
            const at = t.between(head, tip, along);
            const side = i % 2 ? 1 : -1;
            const w = s * 0.2 * Math.sin(Math.PI * Math.min(1, (along - 0.5) * 2.1)) + 0.6 * k;
            plume += t.cut(at, [at[0] + side * w, at[1] - w * 0.9], 0.5 * k, 0.5 * k, 0.2 * k);
          }
          t.ink(plume, tone.deep);
        }
      };
      for (let u = -2.8; u < 3.8; u += 0.3 + R() * 0.5) if (u < -0.2 || u > 1.15) yucca(u, 0.1 + R() * 0.08, 0.05 + R() * 0.035, R() < 0.6 ? 2.2 + R() * 1.4 : 0, R() - 0.5);
      yucca(0.6, 0.215, 0.036, 2.6, 0.3);
      yucca(0.42, 0.17, 0.03, 0, 0);
      yucca(0.2, 0.11, 0.095, 3.0, -0.25);
      yucca(0.74, 0.07, 0.066, 2.7, 0.35);

      // The near hollow, in shadow, and the grass in it.
      const lip = t.ridge([[-3, 0.035], [-0.4, 0.05], [0.1, 0.03], [0.5, 0.022], [0.9, 0.04], [1.4, 0.03], [4, 0.04]], 0.008, 10);
      t.fill(t.below(lip), tone.deep);
      d = "";
      for (let u = -3; u < 4; u += 0.03 + R() * 0.05) d += t.tuft(U(u), t.at(lip, U(u)) + (1 + R() * 3) * k, (5 + R() * 6) * k, 0.9);
      t.ink(d, tone.deep);
      d = "";
      for (let u = -3; u < 4; u += 0.05 + R() * 0.08) d += t.tuft(U(u), t.at(lip, U(u)) + (4 + R() * 6) * k, (3 + R() * 4) * k);
      t.ink(d, tone.ink, 0.8);
      return P([[0.99, 0.08], [0.9, 0.19], [0.94, 0.27], [0.87, 0.34], [0.7, 0.33], [0.52, 0.31], [0.4, 0.39], [0.44, 0.45], [0.34, 0.508]]);
    },
  });

  // Old Faithful, going off on time.
  Bookplates.add("yellowstone", {
    caption: "OLD FAITHFUL · YELLOWSTONE",
    rise: 0.93,
    sky: { floor: 0.46 },
    arc: [0.44, 0.93],
    draw(t) {
      const { U, V, P, S, k, R, tone } = t;
      const white = tone.ink;
      const grey = t.mix(tone.paper, tone.ink, 52);
      // Lodgepole pines are all trunk and not much else.
      const pines = (line, u0, u1, lo, hi, gap, colour) => {
        let d = "";
        for (let x = Math.max(U(u0), t.left - 10); x < Math.min(U(u1), t.right + 10); x += gap * k * (0.5 + R())) {
          const h = (lo + R() * (hi - lo)) * k;
          d += t.fir(x, t.at(line, x) + 1.5 * k, h, h * 0.17);
        }
        t.ink(d, colour);
      };

      // The hills round the basin, timbered to the top.
      const far = t.ridge([[-3, 0.46], [-1.6, 0.5], [-0.6, 0.47], [0, 0.495], [0.4, 0.47], [0.9, 0.5], [1.5, 0.47], [2.4, 0.51], [3.2, 0.47], [4, 0.49]], 0.008, 14);
      t.fill(t.below(far), tone.haze);
      pines(far, -3, 4, 3, 5, 2.2, tone.haze);
      const ridge = t.ridge([[-3, 0.41], [-1.4, 0.43], [-0.5, 0.4], [0.15, 0.425], [0.5, 0.405], [0.85, 0.43], [1.4, 0.4], [2.2, 0.435], [4, 0.41]], 0.008, 12);
      t.fill(t.below(ridge), tone.near);
      pines(ridge, -3, 4, 5, 9, 2.6, tone.near);
      const wood = t.ridge([[-3, 0.34], [-1, 0.35], [0, 0.34], [0.5, 0.345], [1, 0.34], [2, 0.35], [4, 0.34]], 0.004, 9);
      t.fill(t.below(wood), tone.deep);
      pines(wood, -3, 4, 9, 17, 3, tone.deep);

      // The basin floor: sinter, pale as ash.
      const basin = t.ridge([[-3, 0.31], [-1, 0.318], [0, 0.31], [0.5, 0.314], [1, 0.31], [2, 0.318], [4, 0.31]], 0.003, 8);
      t.fill(t.below(basin), grey);
      t.hatch(t.below(basin, 0.1), 0.0, 3.4, { w: 0.24, run: [10, 36], rest: [6, 22], colour: white, opacity: 0.55, keep: (p) => p[1] > t.at(basin, p[0]) + 3 * k });
      // Other vents, steaming quietly.
      const steam = (lumps, colour, opacity) => {
        let d = "";
        for (const [u, v, r] of lumps) {
          const x = U(u);
          const y = V(v);
          const size = r * t.W;
          if (t.seen(x)) d += `M${(x - size).toFixed(1)},${y.toFixed(1)}a${size.toFixed(1)},${size.toFixed(1)} 0 1,0 ${(2 * size).toFixed(1)},0a${size.toFixed(1)},${size.toFixed(1)} 0 1,0 ${(-2 * size).toFixed(1)},0Z`;
        }
        t.ink(d, colour, opacity);
      };
      for (const [u, size] of [[-2.3, 1], [-1.2, 0.7], [1.9, 0.9], [3.0, 0.75], [0.1, 0.42], [0.92, 0.34]]) {
        // A thin stem of steam, and the puff it gathers into.
        const stem = S([[u, 0.3], [u + 0.004 * size, 0.325], [u + 0.02 * size, 0.352]], 6);
        if (t.seen(stem[0][0])) t.ink(t.ribbon(stem, (s) => (0.005 + 0.012 * s) * size * t.W), white, 0.9);
        steam([[0.022, 0.36, 0.026], [0.05, 0.374, 0.032], [0.034, 0.394, 0.03], [0.074, 0.398, 0.034], [0.108, 0.408, 0.026], [0.062, 0.42, 0.024], [0.14, 0.416, 0.017]].map(([a, b, r]) => [u + a * size, 0.3 + (b - 0.3) * (0.5 + 0.5 * size), r * size]), white, 0.9);
        t.fill(S([[u - 0.07 * size, 0.29], [u - 0.03 * size, 0.305], [u + 0.03 * size, 0.305], [u + 0.08 * size, 0.29]], 6), white);
      }

      // The cone, and the runoff down it.
      const cone = S([[0.2, 0.2], [0.3, 0.212], [0.38, 0.232], [0.45, 0.262], [0.5, 0.272], [0.55, 0.262], [0.62, 0.232], [0.7, 0.212], [0.82, 0.2]], 10);
      t.fill(t.below(cone, 0.1), white);
      t.fill(S([[0.5, 0.272], [0.55, 0.262], [0.62, 0.232], [0.7, 0.212], [0.82, 0.2]], 10).concat(P([[0.82, 0.14], [0.6, 0.14], [0.54, 0.2]])), grey);
      let d = "";
      for (const run of [[[0.47, 0.262], [0.42, 0.225], [0.36, 0.2], [0.26, 0.17]], [[0.5, 0.265], [0.49, 0.22], [0.52, 0.18], [0.5, 0.13]], [[0.53, 0.262], [0.58, 0.22], [0.66, 0.19], [0.76, 0.16]], [[0.44, 0.25], [0.34, 0.225], [0.24, 0.212]], [[0.56, 0.25], [0.64, 0.226], [0.74, 0.21]]]) d += t.ribbon(S(run, 8), (s) => (0.3 + 0.6 * s) * k * Math.sin(Math.PI * Math.min(1, 0.2 + s)));
      t.ink(d, tone.near, 0.75);
      const apron = t.ridge([[-3, 0.2], [0, 0.2], [0.5, 0.19], [1, 0.2], [4, 0.2]], 0.004, 9);
      t.fill(t.below(apron), grey);
      t.hatch(t.below(apron, 0.05), 0.0, 3.6, { w: 0.26, run: [10, 40], rest: [5, 20], colour: white, opacity: 0.6, keep: (p) => p[1] > t.at(apron, p[0]) + 3 * k });
      t.fill(t.below(cone, 0.1).filter(([, y]) => y <= V(0.196)).concat(P([[0.82, 0.196], [0.2, 0.196]])), white, 0);

      // The eruption: a column of water, and steam leaning off downwind.
      const column = [];
      const lee = [];
      for (let s = 0; s <= 1.0001; s += 0.05) {
        const v = 0.268 + s * 0.42;
        const half = 0.012 + 0.04 * s * s + 0.004 * Math.sin(s * 31);
        column.push([0.5 - half + 0.01 * s, v]);
        lee.unshift([0.5 + half * 1.15 + 0.012 * s + 0.004 * Math.sin(s * 23), v]);
      }
      const lumps = [[0.5, 0.67, 0.072], [0.455, 0.71, 0.06], [0.54, 0.725, 0.078], [0.49, 0.775, 0.07], [0.565, 0.795, 0.082], [0.515, 0.835, 0.055], [0.63, 0.835, 0.072], [0.69, 0.862, 0.052], [0.745, 0.842, 0.05], [0.795, 0.812, 0.04], [0.845, 0.795, 0.028]];
      steam(lumps.map(([u, v, r]) => [u + 0.02, v - 0.018, r * 1.02]), grey, 1);
      t.fill(P(column.concat(lee)), grey);
      t.fill(P(column.concat(lee.map(([u, v]) => [0.5 + (u - 0.5) * 0.38, v]))), white);
      steam(lumps.slice(0, 8), white, 1);
      steam([[0.745, 0.846, 0.04], [0.795, 0.816, 0.03]], white, 0.75);
      // The roll of it.
      d = "";
      for (const [u, v, r, from, to] of [[0.5, 0.67, 0.05, 0.3, 1.6], [0.54, 0.725, 0.055, 0.2, 1.5], [0.565, 0.795, 0.058, 0.1, 1.4], [0.63, 0.835, 0.05, 0.2, 1.5], [0.49, 0.775, 0.045, 0.6, 1.9], [0.69, 0.862, 0.034, 0.2, 1.5]]) {
        const arc = [];
        for (let a = from; a <= to; a += 0.15) arc.push([U(u) + Math.cos(a) * r * t.W, V(v) + Math.sin(a) * r * t.W]);
        d += t.ribbon(arc, (s) => 0.6 * k * Math.sin(Math.PI * s));
      }
      t.ink(d, grey, 0.9);
      d = "";
      for (let i = 0; i < 9; i++) {
        const u = 0.478 + R() * 0.05;
        const v = 0.29 + R() * 0.3;
        d += t.cut(P([[u, v]])[0], P([[u + 0.004, v + 0.05 + R() * 0.06]])[0], 0.05, 0.35 * k, 0.05);
      }
      t.ink(d, grey, 0.8);
      t.dots(P([[0.38, 0.5], [0.44, 0.74], [0.4, 0.8], [0.34, 0.62]]), 26, 0.5, white, 0.9);
      steam([[0.455, 0.275, 0.026], [0.54, 0.28, 0.03], [0.5, 0.3, 0.03]], white, 1);

      // A bison, not much interested.
      const beast = (u, v, size) => {
        const at = (points) => P(points.map(([a, b]) => [u + a * size, v + b * size]));
        // Head down to the left, all shoulder, not much behind.
        t.fill(at([[-0.3, 0], [-0.33, 0.2], [-0.39, 0.25], [-0.43, 0.14], [-0.5, 0.17], [-0.57, 0.26], [-0.56, 0.4], [-0.5, 0.52], [-0.41, 0.63], [-0.3, 0.73], [-0.16, 0.78], [-0.02, 0.74], [0.14, 0.63], [0.34, 0.58], [0.47, 0.52], [0.52, 0.42], [0.5, 0.26], [0.46, 0.2], [0.46, 0], [0.38, 0], [0.35, 0.2], [0.12, 0.22], [-0.12, 0.2], [-0.2, 0], [-0.3, 0]]), tone.deep);
        t.ink(t.cut(at([[0.5, 0.44]])[0], at([[0.56, 0.2]])[0], 0.5 * k, 0.4 * k, 0.6 * k) + t.cut(at([[-0.5, 0.52]])[0], at([[-0.56, 0.6]])[0], 0.6 * k, 0.4 * k, 0.1), tone.deep);
      };
      beast(0.84, 0.213, 0.13);
      beast(2.5, 0.22, 0.09);
      beast(-1.7, 0.215, 0.1);

      // The boardwalk, and the people it keeps off the crust.
      const walk = t.ridge([[-3, 0.1], [-0.5, 0.11], [0.2, 0.1], [0.6, 0.085], [1.0, 0.09], [1.6, 0.11], [4, 0.1]], 0.002, 6);
      t.fill(t.below(walk), tone.deep);
      t.fill(walk.concat(walk.map(([x, y]) => [x, y + 3.4 * k]).reverse()), tone.pale);
      d = "";
      for (let x = t.left; x < t.right; x += 9 * k) d += t.cut([x, t.at(walk, x) + 3.4 * k], [x, t.at(walk, x) + 9 * k], 0.5 * k, 0.5 * k, 0.4 * k);
      t.ink(d, tone.pale, 0.8);
      d = "";
      for (const [u, h] of [[0.16, 0.07], [0.215, 0.062], [0.36, 0.068], [0.66, 0.066], [0.7, 0.05], [-0.9, 0.066], [-1.5, 0.07], [1.8, 0.066], [2.6, 0.07], [3.2, 0.06]]) d += t.figure(U(u), t.at(walk, U(u)) + k, h * t.H);
      t.ink(d, tone.deep);
      const front = t.ridge([[-3, 0.03], [0.3, 0.04], [0.7, 0.02], [1.2, 0.04], [4, 0.03]], 0.008, 12);
      d = "";
      for (let u = -3; u < 4; u += 0.04 + R() * 0.07) d += t.tuft(U(u), t.at(front, U(u)) + (1 + R() * 6) * k, (4 + R() * 5) * k);
      t.ink(d, tone.ink, 0.8);
      return P([[0.04, 0.11], [0.3, 0.1], [0.42, 0.16], [0.49, 0.25], [0.5, 0.45], [0.5, 0.62], [0.52, 0.76], [0.6, 0.86]]);
    },
  });
})(window.Bookplates);
