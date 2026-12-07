/*
 * Delights
 *
 * The living sky in the sidebar, the night edition, the search palette and
 * the small conveniences on posts. No dependencies; every feature checks for
 * the markup it needs and stays out of the way otherwise.
 */
(() => {
  "use strict";

  const doc = document;
  const root = doc.documentElement;
  const searchIndexUrl = (doc.currentScript && doc.currentScript.dataset.searchIndex) || "/assets/search.json";
  const placesUrl = (doc.currentScript && doc.currentScript.dataset.places) || "/assets/tz-places.json";
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const SVG_NS = "http://www.w3.org/2000/svg";

  const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
  const smooth = (t) => t * t * (3 - 2 * t);

  function svg(tag, attrs, parent) {
    const node = doc.createElementNS(SVG_NS, tag);
    for (const key in attrs) node.setAttribute(key, attrs[key]);
    if (parent) parent.appendChild(node);
    return node;
  }

  function html(tag, className, text) {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function isTyping(target) {
    return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
  }

  let toastNode;
  let toastTimer;
  function toast(message) {
    if (!toastNode) {
      toastNode = html("div", "toast");
      toastNode.setAttribute("role", "status");
      doc.body.appendChild(toastNode);
    }
    toastNode.textContent = message;
    void toastNode.offsetWidth;
    toastNode.classList.add("is-shown");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastNode.classList.remove("is-shown"), 1800);
  }

  let indexPromise;
  function loadIndex() {
    if (!indexPromise) {
      indexPromise = fetch(searchIndexUrl)
        .then((response) => (response.ok ? response.json() : []))
        .catch(() => []);
    }
    return indexPromise;
  }


  /* ── Edition (day / night) ───────────────────────────────────────────── */

  const edition = {
    listeners: [],

    get night() {
      return root.dataset.edition === "night";
    },

    apply(night) {
      if (night) root.dataset.edition = "night";
      else delete root.dataset.edition;
      try {
        localStorage.setItem("edition", night ? "night" : "day");
      } catch (error) {
        /* Private mode: the choice simply lasts for this page. */
      }
      this.listeners.forEach((listener) => listener(night));
    },

    // The new edition spreads out in a circle from wherever it was asked for.
    toggle(origin) {
      const night = !this.night;
      if (!doc.startViewTransition || reducedMotion.matches) {
        this.apply(night);
        return;
      }
      const x = origin ? origin.x : innerWidth / 2;
      const y = origin ? origin.y : innerHeight / 2;
      const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      root.classList.add("is-switching-edition");
      const transition = doc.startViewTransition(() => this.apply(night));
      transition.ready
        .then(() => {
          root.animate(
            { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
            { duration: 850, easing: "cubic-bezier(0.4, 0, 0.2, 1)", pseudoElement: "::view-transition-new(root)" }
          );
        })
        .catch(() => {});
      transition.finished.finally(() => root.classList.remove("is-switching-edition"));
    },
  };

  // iOS tints the status bar and the overscroll area from the page's
  // background and theme colour. Keep both on the colour at the very top of
  // the header, which changes with the hour and the edition. These must match
  // .sidebar and .sky-dark in the stylesheets.
  const HEADER = [26, 91, 116]; // #1a5b74, the sidebar's own teal
  const SKY_DARK = [8, 29, 43]; // #081d2b
  const SKY_DARK_STRENGTH = 0.25; // night only deepens the teal a little

  function tintChrome(night) {
    const veil = night * SKY_DARK_STRENGTH;
    const colour = `rgb(${HEADER.map((v, i) => Math.round(v + (SKY_DARK[i] - v) * veil)).join(", ")})`;
    doc.body.style.backgroundColor = colour;
    doc.querySelectorAll('meta[name="theme-color"]').forEach((meta) => (meta.content = colour));
  }


  /* ── The sky ─────────────────────────────────────────────────────────── */

  function hashString(text) {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function mulberry32(seed) {
    return () => {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Smooth 1-D value noise with a few octaves, 0..1.
  function makeNoise(random) {
    const values = Array.from({ length: 256 }, random);
    const at = (t) => {
      const i = Math.floor(t);
      const f = smooth(t - i);
      return values[i & 255] * (1 - f) + values[(i + 1) & 255] * f;
    };
    return (t, octaves) => {
      let sum = 0;
      let weight = 1;
      let total = 0;
      for (let o = 0; o < octaves; o++) {
        sum += at(t * (1 << o) + o * 17.3) * weight;
        total += weight;
        weight *= 0.5;
      }
      return sum / total;
    };
  }

  /* Where the visitor probably is, without asking: their time zone names a
   * city, and tz-places.json (built from the tz database's zone.tab) gives
   * that city's coordinates. Until the table arrives, or for a zone it does
   * not know, the clock alone gives a rough answer. */
  function placeFromClock() {
    const year = new Date().getFullYear();
    const january = new Date(year, 0, 1).getTimezoneOffset();
    const july = new Date(year, 6, 1).getTimezoneOffset();
    // Standard time is the larger offset; daylight saving in July means north.
    return { lat: july > january ? -38 : 38, lon: clamp(-Math.max(january, july) / 4, -180, 180) };
  }

  function timeZone() {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    } catch (error) {
      return "";
    }
  }

  function rememberedPlace(zone) {
    try {
      const saved = JSON.parse(localStorage.getItem("sky-place") || "null");
      if (saved && saved.zone === zone && Number.isFinite(saved.lat) && Number.isFinite(saved.lon)) return saved;
    } catch (error) {
      /* No storage: look it up again. */
    }
    return null;
  }

  function lookUpPlace(zone) {
    if (!zone || !placesUrl) return Promise.resolve(null);
    return fetch(placesUrl)
      .then((response) => (response.ok ? response.json() : {}))
      .then((places) => {
        if (!places[zone]) return null;
        const place = { zone, lat: places[zone][0], lon: places[zone][1] };
        try {
          localStorage.setItem("sky-place", JSON.stringify(place));
        } catch (error) {
          /* Fine: it is looked up again next time. */
        }
        return place;
      })
      .catch(() => null);
  }

  /* Low-precision positions of the sun and moon (the standard series, good
   * to a fraction of a degree), as seen from a place on Earth. Angles are in
   * radians unless a name says otherwise. */
  const RAD = Math.PI / 180;
  const OBLIQUITY = RAD * 23.4397;
  const SUN_DISTANCE = 149598000; // km

  const rightAscension = (l, b) => Math.atan2(Math.sin(l) * Math.cos(OBLIQUITY) - Math.tan(b) * Math.sin(OBLIQUITY), Math.cos(l));
  const declination = (l, b) => Math.asin(Math.sin(b) * Math.cos(OBLIQUITY) + Math.cos(b) * Math.sin(OBLIQUITY) * Math.sin(l));
  const wrapAngle = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

  function sunCoords(d) {
    const anomaly = RAD * (357.5291 + 0.98560028 * d);
    const centre = RAD * (1.9148 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly) + 0.0003 * Math.sin(3 * anomaly));
    const longitude = anomaly + centre + RAD * 102.9372 + Math.PI;
    return { ra: rightAscension(longitude, 0), dec: declination(longitude, 0) };
  }

  function moonCoords(d) {
    const meanLongitude = RAD * (218.316 + 13.176396 * d);
    const anomaly = RAD * (134.963 + 13.064993 * d);
    const meanDistance = RAD * (93.272 + 13.22935 * d);
    const longitude = meanLongitude + RAD * 6.289 * Math.sin(anomaly);
    const latitude = RAD * 5.128 * Math.sin(meanDistance);
    return { ra: rightAscension(longitude, latitude), dec: declination(longitude, latitude), distance: 385001 - 20905 * Math.cos(anomaly) };
  }

  function observeSky(date, place) {
    const d = date.getTime() / 864e5 - 0.5 + 2440588 - 2451545; // days since J2000
    const phi = place.lat * RAD;
    const siderealTime = RAD * (280.16 + 360.9856235 * d) + place.lon * RAD;
    const sun = sunCoords(d);
    const moon = moonCoords(d);

    // hourAngle runs from -setAngle at rising, through 0 due south (or north), to +setAngle at setting.
    const seen = (body, horizonDegrees) => {
      const hourAngle = wrapAngle(siderealTime - body.ra);
      const altitude = Math.asin(Math.sin(phi) * Math.sin(body.dec) + Math.cos(phi) * Math.cos(body.dec) * Math.cos(hourAngle));
      const cosSet = (Math.sin(horizonDegrees * RAD) - Math.sin(phi) * Math.sin(body.dec)) / (Math.cos(phi) * Math.cos(body.dec));
      return { hourAngle, altitude: altitude / RAD, setAngle: Math.acos(clamp(cosSet, -1, 1)) };
    };
    const seenMoon = seen(moon, 0.125);

    const separation = Math.acos(Math.sin(sun.dec) * Math.sin(moon.dec) + Math.cos(sun.dec) * Math.cos(moon.dec) * Math.cos(sun.ra - moon.ra));
    const incidence = Math.atan2(SUN_DISTANCE * Math.sin(separation), moon.distance - SUN_DISTANCE * Math.cos(separation));
    // Which way the bright limb points: first against celestial north, then against straight up.
    const limb = Math.atan2(Math.cos(sun.dec) * Math.sin(sun.ra - moon.ra), Math.sin(sun.dec) * Math.cos(moon.dec) - Math.cos(sun.dec) * Math.sin(moon.dec) * Math.cos(sun.ra - moon.ra));
    const parallactic = Math.atan2(Math.sin(seenMoon.hourAngle), Math.tan(phi) * Math.cos(moon.dec) - Math.sin(moon.dec) * Math.cos(seenMoon.hourAngle));

    return {
      sun: seen(sun, -0.833),
      moon: seenMoon,
      lit: (1 + Math.cos(incidence)) / 2,
      phase: 0.5 + (0.5 * incidence * (limb < 0 ? -1 : 1)) / Math.PI, // 0 new, 0.5 full
      limbFromUp: limb - parallactic,
    };
  }

  function moonName(phase) {
    const names = ["New moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full moon", "Waning gibbous", "Last quarter", "Waning crescent"];
    return names[Math.round(phase * 8) % 8];
  }

  // The lit part of a moon of radius r, drawn with its bright limb to the right.
  function moonLitPath(lit, r) {
    const rx = Math.abs(1 - 2 * lit) * r;
    return `M0,${-r}A${r},${r} 0 0 1 0,${r}A${rx.toFixed(2)},${r} 0 0 ${lit > 0.5 ? 1 : 0} 0,${-r}Z`;
  }

  /* ── Printmaking ─────────────────────────────────────────────────────────
   * The range is drawn in ink rather than shaded: every mark is a filled
   * shape, so that a line can swell and taper like a burin's or a knife's.
   */

  const between = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const span = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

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
  function stroke(a, b, w0, w1, w2, bow = 0) {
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

  // Parallel lines at `angle` across a polygon. `each` gets the two ends of
  // every stretch inside it, and how far across the polygon the line lies.
  function hatch(poly, angle, spacing, each) {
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
      for (let i = 0; i + 1 < xs.length; i += 2) {
        each([xs[i] * c - y * s, xs[i] * s + y * c], [xs[i + 1] * c - y * s, xs[i + 1] * s + y * c], (y - lo) / (hi - lo));
      }
    }
  }

  const disc = (x, y, r) => `M${(x - r).toFixed(1)},${y.toFixed(1)}a${r.toFixed(2)},${r.toFixed(2)} 0 1,0 ${(2 * r).toFixed(2)},0a${r.toFixed(2)},${r.toFixed(2)} 0 1,0 ${(-2 * r).toFixed(2)},0Z`;

  /* ── The Flatirons ───────────────────────────────────────────────────── */

  const trace = (points) => points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  const noise2 = (random) => {
  const noise = makeNoise(random);
  return (t, octaves = 2) => noise(t, octaves);
  };

  // The height of a line of [x, y] points at x.
  function crestAt(points, x) {
  for (let i = 1; i < points.length; i++) {
    if (points[i][0] >= x) {
      const [x0, y0] = points[i - 1];
      const [x1, y1] = points[i];
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return points[points.length - 1][1];
  }

  // The Flatirons from Chautauqua, in a box: x0..x0+w across, `horizon` the
  // baseline, `amp` the height of the First Flatiron's summit above it.
  function flatirons(x0, w, horizon, amp, L = x0, Rr = x0 + w, seed = 1877) {
  const R = mulberry32(seed),
    N = noise2(R);
  const X = (u) => x0 + u * w,
    Y = (v) => horizon - v * amp;
  const profile = (a) => (u) => {
    if (u <= a[0][0]) return a[0][1];
    for (let i = 1; i < a.length; i++)
      if (u <= a[i][0]) {
        const [u0, v0] = a[i - 1],
          [u1, v1] = a[i];
        const t = (u - u0) / (u1 - u0);
        return v0 + (v1 - v0) * (0.65 * t + 0.35 * smooth(t));
      }
    return a[a.length - 1][1];
  };
  const ridge = (f, step = 3) => {
    const p = [];
    for (let x = L - 6; x <= Rr + 6 + step; x += step) p.push([x, Y(f((x - x0) / w))]);
    return p;
  };
  const farL = profile([
    [-1.5, 0.2],
    [0.3, 0.3],
    [0.6, 0.4],
    [0.82, 0.55],
    [0.93, 0.66],
    [1.0, 0.63],
    [1.1, 0.68],
    [1.5, 0.52],
    [2.6, 0.3],
  ]);
  const masL = profile([
    [-1.6, 0.16],
    [-0.7, 0.34],
    [-0.3, 0.5],
    [-0.1, 0.56],
    [0.02, 0.62],
    [0.17, 0.68],
    [0.28, 0.725],
    [0.37, 0.755],
    [0.46, 0.74],
    [0.56, 0.8],
    [0.64, 0.87],
    [0.72, 0.95],
    [0.78, 0.9],
    [0.86, 0.79],
    [0.95, 0.63],
    [1.1, 0.46],
    [1.5, 0.36],
    [2.6, 0.2],
  ]);
  const pinL = profile([
    [-0.1, 0.33],
    [0.1, 0.3],
    [0.34, 0.25],
    [0.6, 0.27],
    [0.85, 0.31],
    [1.1, 0.27],
  ]);
  const g = { X, Y, x0, w, horizon, amp, R, N, L, Rr };
  g.far = ridge((u) => farL(u) + 0.03 * (N(u * 9 + 2) - 0.5));
  g.massif = ridge((u) => masL(u) + 0.022 * (N(u * 16 + 3) - 0.5));
  g.forest = ridge((u) => pinL(u) + 0.03 * (N(u * 3 + 5) - 0.5));
  g.meadow = ridge((u) => 0.1 + 0.05 * (N(u * 1.6 + 9) - 0.5) - 0.07 * u);
  const P = (pts) => pts.map(([u, v]) => [X(u), Y(v)]);
  g.slabs = [
    {
      name: "Fourth",
      face: [
        [-0.08, 0.42],
        [0.085, 0.61],
        [0.083, 0.52],
        [0.02, 0.42],
      ],
      hem: 2,
      cliff: [
        [0.085, 0.61],
        [0.098, 0.6],
        [0.102, 0.49],
        [0.083, 0.52],
      ],
    },
    {
      name: "Third",
      face: [
        [0.05, 0.3],
        [0.268, 0.744],
        [0.262, 0.66],
        [0.266, 0.48],
        [0.19, 0.37],
        [0.1, 0.29],
      ],
      hem: 3,
      cliff: [
        [0.268, 0.744],
        [0.284, 0.735],
        [0.295, 0.6],
        [0.293, 0.45],
        [0.266, 0.48],
        [0.262, 0.66],
      ],
      seams: [
        [
          [0.1, 0.33],
          [0.2, 0.5],
          [0.255, 0.64],
        ],
      ],
    },
    {
      name: "Second",
      face: [
        [0.319, 0.456],
        [0.537, 0.824],
        [0.53, 0.65],
        [0.5, 0.55],
        [0.39, 0.425],
      ],
      hem: 3,
      cliff: [
        [0.537, 0.824],
        [0.551, 0.805],
        [0.553, 0.63],
        [0.53, 0.65],
      ],
      seams: [
        [
          [0.35, 0.455],
          [0.43, 0.57],
          [0.505, 0.71],
        ],
      ],
    },
    {
      name: "First",
      face: [
        [0.618, 0.48],
        [0.645, 0.67],
        [0.688, 0.965],
        [0.72, 1],
        [0.745, 0.975],
        [0.766, 0.955],
        [0.797, 0.88],
        [0.83, 0.835],
        [0.856, 0.8],
        [0.862, 0.7],
        [0.8, 0.585],
        [0.72, 0.47],
        [0.64, 0.44],
      ],
      crest: 4,
      hem: 4,
      cliff: [
        [0.766, 0.955],
        [0.797, 0.88],
        [0.83, 0.835],
        [0.856, 0.8],
        [0.862, 0.7],
        [0.835, 0.74],
        [0.8, 0.8],
        [0.77, 0.87],
      ],
      seams: [
        [
          [0.675, 0.5],
          [0.71, 0.66],
          [0.752, 0.86],
        ],
        [
          [0.74, 0.5],
          [0.775, 0.64],
          [0.81, 0.76],
        ],
      ],
    },
  ].map((s) => {
    const face = P(s.face),
      crest = face.slice(0, s.crest || 2),
      foot = crest[0],
      tip = crest[crest.length - 1];
    return { name: s.name, face, crest, foot, tip, hem: face.slice(-s.hem).concat([foot]), cliff: P(s.cliff), seams: (s.seams || []).map(P), dip: Math.atan2(tip[1] - foot[1], tip[0] - foot[0]) };
  });
  g.onRock = (p) => g.slabs.some((s) => inside(p, s.face) || inside(p, s.cliff));
  g.below = (pts, to) =>
    pts.concat([
      [Rr + 6, to],
      [L - 6, to],
    ]);
  g.pines = [];
  {
    const T = noise2(mulberry32(seed + 5)),
      r = mulberry32(seed + 9);
    for (let x = L - 4; x < Rr + 4; x += amp * 0.045 * (0.6 + r() * 0.9)) {
      const gr = T(((x - x0) / w) * 4.5 + 2.1);
      if (gr < 0.28) continue;
      const h = amp * 0.055 * (0.7 + r() * 0.8) * (0.7 + 0.5 * clamp((gr - 0.28) / 0.5, 0, 1));
      g.pines.push([x, crestAt(g.forest, x) + 2, h, h * (0.27 + r() * 0.08)]);
    }
  }
  g.brush = [];
  {
    const r = mulberry32(seed + 3);
    for (const s of g.slabs)
      for (let i = 1; i < s.hem.length; i++) {
        const L = span(s.hem[i - 1], s.hem[i]);
        for (let t = r() * 3; t < L; t += amp * 0.016 + r() * amp * 0.017) {
          const [x, y] = between(s.hem[i - 1], s.hem[i], t / L);
          const h = amp * (0.022 + r() * 0.036);
          g.brush.push([x, y + 3 + r() * 2, h + 3, h * 0.3]);
        }
      }
  }
  g.fence = [];
  {
    const r = mulberry32(seed + 7);
    for (let x = L - 6 + r() * 8; x < Rr + 10; x += amp * 0.15 + r() * 4) g.fence.push([x, crestAt(g.meadow, x) + amp * 0.06 + 4 * N(x * 0.01 + 3, 1)]);
  }
  g.tri = (list) => list.map(([x, y, h, w]) => `M${x.toFixed(1)},${(y - h).toFixed(1)}L${(x + w).toFixed(1)},${(y + 1).toFixed(1)}L${(x - w).toFixed(1)},${(y + 1).toFixed(1)}Z`).join("");
  g.rough = (pts, amt, step = 5) => {
    const out = [];
    for (let i = 1; i < pts.length; i++) {
      const n = Math.max(1, Math.round(span(pts[i - 1], pts[i]) / step));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) {
        const [x, y] = between(pts[i - 1], pts[i], k / n);
        out.push([x + (N(x * 0.11 + y * 0.07) - 0.5) * 2 * amt, y + (N(y * 0.13 - x * 0.05 + 40) - 0.5) * 2 * amt]);
      }
    }
    return out;
  };
  // the visible skyline as one line, left to right
  g.skyline = () => {
    const pts = [];
    for (const [x, y] of g.massif) {
      let top = y;
      for (const s of g.slabs) {
        const poly = s.face.concat(s.cliff);
        let lo = Infinity,
          hi = -Infinity;
        for (const p of poly) {
          lo = Math.min(lo, p[0]);
          hi = Math.max(hi, p[0]);
        }
        if (x < lo || x > hi) continue;
        for (let yy = top; yy > Y(1.05); yy -= 1) if (inside([x, yy], s.face) || inside([x, yy], s.cliff)) top = yy;
      }
      pts.push([x, top]);
    }
    return pts;
  };
  return g;
  }

  // A line engraving of the range. `ink` on `paper`; k scales the line weights.
  function engrave(sky, s, g, o) {
  const { ink, paper } = o,
    k = o.k || 1,
    R = mulberry32(o.seed || 11);
  const add = (d, op) => d && svg("path", { d, style: `fill:${ink}`, opacity: op == null ? 1 : op }, s);
  const cover = (pts) => svg("path", { d: trace(pts) + "Z", style: `fill:${paper}` }, s);
  const runs = (a, b, w, run, gap, keep) => {
    const L = span(a, b);
    let d = "",
      t = 0;
    while (t < L) {
      const e = Math.min(L, t + run[0] + R() * (run[1] - run[0]));
      const m = between(a, b, (t + e) / 2 / L);
      if (e - t > 1.5 && (!keep || keep(m))) d += stroke(between(a, b, t / L), between(a, b, e / L), w * 0.3, w, w * 0.2);
      t = e + gap[0] + R() * (gap[1] - gap[0]);
    }
    return d;
  };
  const bottom = o.bottom || g.horizon + g.amp * 0.4,
    left = g.L - 6,
    right = g.Rr + 6;
  let d = "";
  if (o.sky) {
    const { top, clouds = [] } = o.sky;
    const sun = null;
    const lump = [
      [0, 0, 30, 8],
      [-14, -6, 16, 8],
      [10, -9, 20, 11],
      [30, -2, 14, 6],
    ];
    const inCloud = (x, y) => clouds.some(([cx, cy, cs]) => lump.some(([dx, dy, rx, ry]) => ((x - cx - dx * cs) / (rx * cs + 2)) ** 2 + ((y - cy - dy * cs) / (ry * cs + 2)) ** 2 < 1));
    const floor = g.Y(0.3);
    for (let y = top; y < floor; y += 3 * k) {
      const f = (y - top) / (floor - top);
      d += runs(
        [left, y],
        [right, y],
        (0.5 * Math.pow(1 - f, 1.1) + 0.07) * k * (o.sky.weight || 1),
        [14, 60],
        [1.5, 6],
        ([x, yy]) => !inCloud(x, yy) && (!sun || Math.hypot(x - sun[0], yy - sun[1]) > sun[2] + 7 * k) && R() > f * 0.5 && R() < 0.25 + (yy - top) / (14 * k),
      );
    }
    for (const [cx, cy, cs] of clouds) {
      lump.forEach(([dx, dy, rx, ry], i) => {
        let seg = [];
        for (let a = Math.PI * 1.02; a <= Math.PI * 2; a += 0.12) {
          const p = [cx + dx * cs + Math.cos(a) * rx * cs, cy + dy * cs + Math.sin(a) * ry * cs];
          const hidden = lump.some(([ex, ey, sx, sy], j) => j !== i && ((p[0] - cx - ex * cs) / (sx * cs)) ** 2 + ((p[1] - cy - ey * cs) / (sy * cs)) ** 2 < 0.98);
          if (hidden) {
            if (seg.length > 1) d += ribbon(seg, (t) => 0.32 * k * Math.sin(Math.PI * clamp(t, 0.08, 0.92)));
            seg = [];
          } else seg.push(p);
        }
        if (seg.length > 1) d += ribbon(seg, (t) => 0.32 * k * Math.sin(Math.PI * clamp(t, 0.08, 0.92)));
      });
      for (let i = 0; i < 3; i++) d += stroke([cx - (24 - i * 7) * cs, cy + (7 + i * 2.6) * cs], [cx + (36 - i * 9) * cs, cy + (7 + i * 2.6) * cs], 0.05, 0.3 * k, 0.05);
    }
    svg("path", { class: "ink-sky", d, style: `fill:${ink}` }, sky);
    d = "";
  }
  // far ridge
  cover(g.below(g.far, bottom));
  for (let x = Math.max(left, g.x0 + g.w * 0.58); x < right; x += 2.6 * k) {
    const y = crestAt(g.far, x);
    d += stroke([x, y], [x + 2.6 * k, crestAt(g.far, x + 2.6 * k)], 0.22 * k, 0.26 * k, 0.22 * k);
    if (R() > 0.35) {
      const run = (4 + R() * 9) * k;
      d += stroke([x, y + 0.5], [x - run * 0.45, y + run], 0.26 * k, 0.16 * k, 0.03);
    }
  }
  add(d, 0.75);
  d = "";
  // the wooded flank
  cover(g.below(g.massif, bottom));
  for (let x = left; x < right; x += (1.5 + R() * 0.9) * k) {
    const y = crestAt(g.massif, x);
    d += stroke([x, y + 1.5], [x + 0.2, y - (1.2 + R() * 2.2) * k], 0.36 * k, 0.24 * k, 0.03);
  }
  const fade = ([x, y]) => {
    const fy = crestAt(g.forest, x);
    return R() > clamp((y - (fy - g.amp * 0.22)) / (g.amp * 0.22), 0, 0.8) * 0.9;
  };
  hatch(g.below(g.massif, bottom), 1.02, 2.3 * k, (a, b) => (d += runs(a, b, 0.3 * k, [4, 13], [0.8, 2.6], (m) => m[1] < crestAt(g.forest, m[0]) + 2 && fade(m))));
  hatch(g.below(g.massif, bottom), 2.2, 3.4 * k, (a, b) => (d += runs(a, b, 0.24 * k, [3, 9], [2, 7], (m) => m[1] < crestAt(g.forest, m[0]) && m[0] > g.x0 + g.w * 0.3 + (m[1] - g.Y(0.8)) * 0.3 && fade(m) && R() > 0.3)));
  add(d);
  d = "";
  // slabs
  for (const sl of g.slabs) {
    cover(sl.face);
    cover(sl.cliff);
    hatch(sl.face, sl.dip, 4.2 * k, (a, b, across) => (d += runs(a, b, (0.3 - 0.1 * across) * k, [6, 30], [3, 12], () => R() > 0.25 + across * 0.3)));
    d += ribbon(g.rough(sl.crest, 0.4 * k, 6), (t) => (0.3 + 0.55 * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.85))) * k);
    for (const seam of sl.seams) d += ribbon(g.rough(seam, 0.7 * k, 6), (t) => 0.42 * k * Math.sin(Math.PI * clamp(t, 0.1, 0.9)));
    hatch(sl.cliff, 1.75, 1.5 * k, (a, b) => (d += runs(a, b, 0.36 * k, [4, 16], [0.5, 1.6])));
    hatch(sl.cliff, 0.5, 2.4 * k, (a, b) => (d += runs(a, b, 0.28 * k, [3, 9], [1, 3])));
    d += ribbon(sl.cliff.slice(1, Math.min(sl.cliff.length, 5)).concat(), () => 0.3 * k);
  }
  d += g.tri(g.brush);
  add(d);
  d = "";
  // pines and meadow
  cover(g.below(g.forest, bottom));
  d += g.tri(g.pines.map(([x, y, h, w]) => [x, y + 2, h, w]));
  for (let i = 0; i * 1.7 * k < g.amp * 0.17; i++) {
    const f = (i * 1.7 * k) / (g.amp * 0.17);
    const line = g.forest.map(([x, y]) => [x, y + 1.5 + i * 1.7 * k]);
    for (let j = 3; j < line.length; j += 3) if (R() > f * f * 0.9) d += stroke(line[j - 3], line[j], 0.5 * (1 - f * 0.7) * k, 0.55 * (1 - f * 0.7) * k, 0.5 * (1 - f * 0.7) * k);
  }
  if (o.meadow !== false) {
    for (let i = 0; i < 3; i++) {
      const line = g.meadow.filter((_, j) => j % 4 === 0).map(([x, y]) => [x, y + i * 6 * k + 2]);
      for (let j = 1; j < line.length; j++) if (R() > 0.35 + i * 0.15) d += stroke(line[j - 1], line[j], 0.06, 0.26 * k, 0.06);
    }
    g.fence.forEach(([x, y], i) => {
      d += stroke([x, y + 3 * k], [x + 0.2, y - 5 * k], 0.5 * k, 0.48 * k, 0.4 * k);
      if (i) {
        const [px, py] = g.fence[i - 1];
        d += stroke([px, py - 3.4 * k], [x, y - 3.4 * k], 0.26 * k, 0.32 * k, 0.26 * k, 0.012) + stroke([px, py - 0.6 * k], [x, y - 0.6 * k], 0.26 * k, 0.32 * k, 0.26 * k, 0.012);
      }
    });
  }
  add(d);
  }

  const RANGES = ["title", "headpiece", "exlibris", "notebook", "letterpress", "stamp", "gilt", "poster", "drafting", "oneline"];

  function initSky() {
    const host = doc.getElementById("sky");
    if (!host) return;
    const sidebar = host.parentElement;
    const about = sidebar.querySelector(".sidebar-about");
    const post = doc.querySelector(".content > .post[data-reading-minutes]");
    const seed = hashString(location.pathname.replace(/index\.html$/, ""));

    // ?sky=21.5 previews the sky at a given hour.
    const forcedHour = parseFloat(new URLSearchParams(location.search).get("sky"));

    // The sun or moon doubles as the switch between editions. It sits beside
    // the sky, not inside it, so that it stays above the sidebar's text.
    const orb = html("button", "sky-orb");
    orb.type = "button";
    orb.hidden = true;

    // The bookplate shows a place picked at random on every load, never the
    // one shown last (?plate=dunes previews one). plates.js draws them; if
    // it never arrived, the Flatirons are engraved here as they always were.
    const plates = window.Bookplates && window.Bookplates.names().length ? window.Bookplates : null;
    const places = plates ? plates.names() : [];
    const askedPlate = new URLSearchParams(location.search).get("plate");
    const pickPlace = () => {
      let last = null;
      try {
        last = sessionStorage.getItem("sky-plate");
      } catch (error) {}
      const choices = places.length > 1 ? places.filter((name) => name !== last) : places;
      const picked = choices[Math.floor(Math.random() * choices.length)];
      try {
        sessionStorage.setItem("sky-plate", picked);
      } catch (error) {}
      return picked;
    };
    const plateName = plates ? (places.includes(askedPlate) ? askedPlate : pickPlace()) : null;
    const plateSpec = plates ? plates.get(plateName) : null;
    const caption = (plateSpec && plateSpec.caption) || "BOULDER · COLORADO";

    // Where it is goes unsaid until asked: hovering the plate, or reaching
    // it with the keyboard, sets the name in the banner, and a tap shows it
    // for a moment. The plate is a button so that all three can happen.
    const nameplate = html("button", "sky-plate");
    nameplate.type = "button";
    nameplate.hidden = true;
    nameplate.setAttribute("aria-label", `The plate shows ${caption.toLowerCase().replace(/\s*·\s*/g, ", ").replace(/(^|[\s&])(\p{L})/gu, (match, gap, letter) => gap + letter.toUpperCase())}`);
    sidebar.appendChild(nameplate);
    sidebar.appendChild(orb);
    const naming = { hover: false, focus: false, tap: false };
    let namingTimer = 0;
    const showName = () => host.classList.toggle("is-named", naming.hover || naming.focus || naming.tap);
    nameplate.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "mouse") return;
      naming.hover = true;
      showName();
    });
    nameplate.addEventListener("pointerleave", () => {
      naming.hover = false;
      showName();
    });
    nameplate.addEventListener("focus", () => {
      naming.focus = nameplate.matches(":focus-visible");
      showName();
    });
    nameplate.addEventListener("blur", () => {
      naming.focus = false;
      showName();
    });
    nameplate.addEventListener("click", () => {
      naming.tap = true;
      showName();
      clearTimeout(namingTimer);
      namingTimer = setTimeout(() => {
        naming.tap = false;
        showName();
      }, 3000);
    });

    // The header is a bookplate. The sidebar's own script names the style
    // (?range=poster previews an earlier one), so that the type
    // is set to match before anything is drawn.
    const style = RANGES.includes(sidebar.dataset.range) ? sidebar.dataset.range : "exlibris";
    sidebar.dataset.range = style;

    // ?place=40,-105 previews the sky from somewhere else.
    const forcedPlace = (new URLSearchParams(location.search).get("place") || "").split(",").map(Number);
    const zone = timeZone();
    let place = forcedPlace.length === 2 && forcedPlace.every(Number.isFinite) ? { lat: forcedPlace[0], lon: forcedPlace[1] } : rememberedPlace(zone);
    if (!place) {
      place = placeFromClock();
      lookUpPlace(zone).then((found) => {
        if (!found) return;
        place = found;
        renderSky(true);
      });
    }

    let scene = null;
    let progress = 0;
    let summited = false;

    function now() {
      const date = new Date();
      if (!Number.isNaN(forcedHour)) date.setHours(Math.floor(forcedHour), Math.round((forcedHour % 1) * 60), 0, 0);
      return date;
    }

    function build() {
      const width = sidebar.clientWidth;
      const height = sidebar.clientHeight;
      if (!width || !height) return;
      const compact = getComputedStyle(sidebar).position !== "fixed";
      const random = mulberry32(seed);

      if (scene) scene.svg.remove();
      const el = svg("svg", { viewBox: `0 0 ${width} ${height}`, preserveAspectRatio: "none", "aria-hidden": "true", focusable: "false" });
      host.appendChild(el);
      host.style.setProperty("--sky-w", width);
      host.classList.toggle("is-compact", compact);

      const frameTop = sidebar.getBoundingClientRect().top;
      const edge = (selector, side, fallback) => {
        const node = sidebar.querySelector(selector);
        return node ? node.getBoundingClientRect()[side] - frameTop : fallback;
      };
      const textTop = edge(".sidebar-about", "top", height * 0.6);
      const s = compact ? 1 : width / 288; // the plates were drawn for a sidebar 288 wide

      const defs = svg("defs", {}, el);
      const glow = svg("linearGradient", { id: "sky-glow", x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
      svg("stop", { offset: "0", "stop-color": "#f2a877", "stop-opacity": 0 }, glow);
      svg("stop", { offset: "0.65", "stop-color": "#f2a877", "stop-opacity": 0.5 }, glow);
      svg("stop", { offset: "1", "stop-color": "#f9c58c", "stop-opacity": 0.9 }, glow);
      for (const [id, colour, strength] of [["sky-sun-glow", "#fde9b6", 0.5], ["sky-moon-glow", "#dfeaf2", 0.3]]) {
        const radial = svg("radialGradient", { id }, defs);
        svg("stop", { offset: "0.25", "stop-color": colour, "stop-opacity": strength }, radial);
        svg("stop", { offset: "1", "stop-color": colour, "stop-opacity": 0 }, radial);
      }
      svg("rect", { class: "sky-dark", width, height }, el);

      // Colours come from the stylesheet, so that they follow the hour.
      const PAPER = "var(--paper)";
      const CREAM = "var(--cream)";
      const SLAB = "var(--slab)";
      const FACE = "var(--face)";
      const GOLD = "var(--gold)";
      const DRAFT = "var(--draft)";
      const shade = (colour, percent) => `color-mix(in srgb, ${colour}, #04141d ${percent}%)`;
      const tint = (colour, percent) => `color-mix(in srgb, ${colour}, #fff ${percent}%)`;
      const byNight = (day, night, percent = 100) => `color-mix(in srgb, ${day}, ${night} calc(var(--night) * ${percent}%))`;
      const byHour = (day, dusk, night) => byNight(`color-mix(in srgb, ${day}, ${dusk} calc(var(--twilight) * 100%))`, night);

      const path = (d, colour, parent, extra) => (d ? svg("path", Object.assign({ d, style: `fill:${colour}` }, extra), parent) : null);
      const line = (points, colour, w, parent, extra) =>
        svg("path", Object.assign({ d: typeof points === "string" ? points : trace(points), style: `fill:none;stroke:${colour};stroke-width:${w};stroke-linecap:round;stroke-linejoin:round` }, extra), parent);
      const type = (cls, size, colour, anchor = "start", more = "") => ({ class: cls, style: `fill:${colour};font-size:${size.toFixed(1)}px;text-anchor:${anchor};${more}` });
      const label = (text, x, y, parent, attrs) => {
        const node = svg("text", Object.assign({ x: x.toFixed(1), y: y.toFixed(1) }, attrs), parent);
        node.textContent = text;
        return node;
      };
      let clips = 0;
      const clip = (d, parent) => {
        const id = `sky-clip-${clips++}`;
        svg("path", { d }, svg("clipPath", { id }, defs));
        return svg("g", { "clip-path": `url(#${id})` }, parent);
      };
      const box = (x, y, w, h) => `M${x},${y}H${x + w}V${y + h}H${x}Z`;

      // Where the range stands. On a phone it keeps its true proportions in
      // a band along the foot of the header, clear of the type.
      const phone = () => {
        const amp = 100;
        const w = amp * 1.92;
        return { x0: (width - w) / 2 + 6, w, horizon: height - 14, amp, skyTop: 14, bottom: height, k: 0.8, L: 0, R: width, r: 8 };
      };
      const desk = (over) => {
        const horizon = clamp(textTop - 62 * s, height * 0.3, height);
        const amp = Math.min(150 * s, horizon * 0.42);
        return Object.assign({ x0: 0, w: width, horizon, amp, skyTop: Math.max(44 * s, height * 0.08), bottom: horizon + 50 * s, k: s, L: 0, R: width, r: 10 * s }, over);
      };
      const range = (b) => flatirons(b.x0, b.w, b.horizon, b.amp, b.L, b.R);

      // Dawn and dusk: light along the horizon.
      const light = (parent, b) => {
        const h = b.amp * 1.9;
        svg("rect", { class: "sky-glow", x: b.L - 10, y: b.horizon + 10 - h, width: b.R - b.L + 20, height: h + (compact ? 20 : 0), fill: "url(#sky-glow)" }, parent);
      };
      const stars = (parent, b, colour) => {
        const top = Math.max(4, b.skyTop - 34 * b.k);
        const count = clamp(Math.round(((b.R - b.L) * (b.horizon - top)) / 2600), 8, 80);
        for (let i = 0; i < count; i++) {
          const star = svg("circle", { class: "sky-star", cx: (b.L + random() * (b.R - b.L)).toFixed(1), cy: (top + random() * (b.horizon - top)).toFixed(1), r: ((0.45 + random() * random() * 1.1) * Math.min(1, b.k)).toFixed(2) }, parent);
          if (colour) star.style.fill = colour;
          star.style.setProperty("--o", (0.35 + random() * 0.65).toFixed(2));
          if (random() < 0.35) {
            star.classList.add("is-twinkling");
            star.style.setProperty("--dur", `${(3 + random() * 4).toFixed(1)}s`);
            star.style.setProperty("--delay", `${(-random() * 6).toFixed(1)}s`);
          }
        }
      };
      // The sun and the moon, drawn to suit the print they are in.
      const orbsIn = (parent, b, o = {}) => {
        const group = svg("g", {}, parent);
        const tone = o.colour || "#fdeec4";
        const sun = svg("g", { class: "sky-sun" }, group);
        const sunScale = svg("g", { class: "sky-orb-scale" }, sun);
        const r = o.sunRadius || b.r;
        if (o.glow !== false) svg("circle", { r: r * 3.4, fill: "url(#sky-sun-glow)" }, sunScale);
        if (o.behind) o.behind(sunScale, r);
        const point = (angle, reach) => [Math.cos(angle) * reach, Math.sin(angle) * reach];
        const turn = Math.PI * 2;
        const f = r / 10;
        let rays = "";
        if (o.rays === "fine") for (let i = 0; i < 28; i++) rays += stroke(point((i / 28) * turn, r + 2.5 * f), point((i / 28) * turn, r + (i % 2 ? 5.5 : 9.5) * f), 0.34 * f, 0.22 * f, 0.03);
        if (o.rays === "pen") for (let i = 0; i < 9; i++) rays += stroke(point((i / 9) * turn + 0.2, r + 4 * f), point((i / 9) * turn + 0.25, r + (9 + (i % 3) * 2) * f), 0.5 * f, 0.45 * f, 0.2 * f);
        if (o.rays === "cross") for (let i = 0; i < 4; i++) rays += stroke(point((i / 4) * turn, r + 3 * f), point((i / 4) * turn, r + 10 * f), 0.35, 0.35, 0.35);
        path(rays, tone, sunScale, { opacity: 0.9 });
        if (o.ring) svg("circle", { r, style: `fill:none;stroke:${tone};stroke-width:${o.ring}` }, sunScale);
        else svg("circle", { r, style: `fill:${tone}` }, sunScale);
        if (o.core) svg("circle", { r: r * 0.8, style: `fill:${o.core}` }, sunScale);

        const moon = svg("g", { class: "sky-moon" }, group);
        const moonScale = svg("g", { class: "sky-orb-scale" }, moon);
        const moonRadius = o.moonRadius || b.r * 1.08;
        if (o.glow !== false) svg("circle", { r: moonRadius * 3.2, fill: "url(#sky-moon-glow)" }, moonScale);
        const shadow = svg("circle", { class: "sky-moon-shadow", r: moonRadius - 0.5 }, moonScale);
        const moonLit = svg("path", { class: "sky-moon-lit" }, moonScale);
        if (o.moon) {
          shadow.style.stroke = o.moon;
          moonLit.style.fill = o.moon;
        }
        return { orbs: group, sun, moon, moonLit, moonRadius };
      };
      // Back to front: the glow, the sky, the sun and moon, then the land they set behind.
      const layers = (parent, b, o = {}) => {
        const back = svg("g", {}, parent);
        if (o.light !== false) light(back, o.lightBox || b);
        const sky = svg("g", {}, parent);
        stars(sky, b, o.star);
        return Object.assign({ b, sky, land: svg("g", {}, null) }, orbsIn(parent, b, o.orb), { parent });
      };
      const settle = (scenery) => {
        scenery.parent.appendChild(scenery.land);
        return scenery;
      };

      // The line engraving, cut like the quill in the margin.
      const plate = (parent, b, o = {}) => {
        const g = range(b);
        const L = settle(layers(parent, b, { orb: { rays: "fine" }, star: CREAM }));
        const clouds = (o.clouds || []).map(([u, f, size]) => [b.x0 + u * b.w, g.Y(1) + (b.skyTop - g.Y(1)) * f, size * b.k]);
        engrave(L.sky, L.land, g, { ink: CREAM, paper: o.paper || PAPER, k: b.k, bottom: b.bottom, meadow: false, sky: compact ? null : { top: o.top, clouds } });
        return Object.assign(L, { g });
      };
      // Flat inks, one block per colour.
      const flat = (parent, b, c, o = {}) => {
        const g = range(b);
        const L = settle(layers(parent, b, o));
        const layer = (depth) => {
          const group = svg("g", { class: "ridge-layer" }, L.land);
          if (o.parallax) group.style.setProperty("--depth", depth);
          return group;
        };
        const far = layer(0.4);
        const rock = layer(1);
        const near = layer(1.8);
        path(trace(g.below(g.far, b.bottom)) + "Z", c.far, far);
        path(trace(g.below(g.massif, b.bottom)) + "Z", c.massif, rock);
        for (const slab of g.slabs) {
          path(trace(slab.face) + "Z", c.slab, rock);
          path(trace(slab.cliff) + "Z", c.cliff, rock);
          for (const seam of slab.seams) line(seam, c.seam || c.massif, b.k * (c.seamWidth || 1), rock);
        }
        path(g.tri(g.brush), c.massif, rock);
        path(trace(g.below(g.forest, b.bottom)) + "Z" + g.tri(g.pines.map(([x, y, h, w]) => [x, y + 2, h * 1.25, w * 1.2])), c.pines, near);
        return Object.assign(L, { g, rock, near, trailDepth: o.parallax ? 1 : 0 });
      };
      const rules = (d, colour, w, parent = el) => line(d, colour, w, parent);

      // One of the bookplates, which plates.js draws. `f` is where its frame
      // stands: x and W across, `foot` and H up, and how far the drawing may
      // run to either side. The sky is hung here, so that the sun and the
      // moon go down behind the plate's land.
      const scenery = (parent, f, o = {}) => {
        const paper = o.paper || PAPER;
        if (!plateSpec) {
          const amp = f.amp;
          return plate(parent, { x0: compact ? (width - amp * 1.92) / 2 + 6 : f.x, w: compact ? amp * 1.92 : f.W, horizon: f.foot - (compact ? 6 : 28 * (amp / 100)), amp, skyTop: f.top + (compact ? 6 : 34 * (amp / 100)), bottom: f.foot + 2, k: compact ? 0.8 : f.k, L: f.left, R: f.right, r: f.r }, { top: f.top, paper, clouds: [[0.3, 0.45, 0.5]] });
        }
        const k = f.k;
        const V = (v) => f.foot - v * f.H;
        // Where on the plate the sun rises and sets, and how high noon stands.
        const [low, high] = plateSpec.arc || [0.45, 0.92];
        const horizon = V(low);
        const b = { x0: f.x, w: f.W, horizon, amp: f.H * 0.4, skyTop: Math.min(horizon - 24 * k, Math.max(V(high), f.top + 20 * k)), bottom: f.foot + 2, k, L: f.left, R: f.right, r: f.r };
        const L = settle(layers(parent, b, { orb: { rays: "fine" }, star: CREAM }));
        let route = null;
        try {
          route = plates.render(plateName, { svg, sky: L.sky, land: L.land, frame: { x: f.x, W: f.W, foot: f.foot, H: f.H, left: f.left, right: f.right, top: f.top, k }, compact, paper, cream: CREAM, lit: SLAB, id: "sky-plate" });
        } catch (error) {
          console.error(error); // a plate that will not print still leaves its sky
        }
        if (f.fade) {
          // What stands taller than the band thins out under the type.
          const [from, to] = f.fade;
          const fade = svg("linearGradient", { id: "sky-fade", gradientUnits: "userSpaceOnUse", x1: 0, y1: from, x2: 0, y2: to }, defs);
          svg("stop", { offset: 0, "stop-color": "#000" }, fade);
          svg("stop", { offset: 1, "stop-color": "#fff" }, fade);
          svg("rect", { width, height, fill: "url(#sky-fade)" }, svg("mask", { id: "sky-fade-mask", maskUnits: "userSpaceOnUse", x: 0, y: 0, width, height }, defs));
          L.land.setAttribute("mask", "url(#sky-fade-mask)");
        }
        const level = [[f.left - 10, horizon], [f.right + 10, horizon]];
        return Object.assign(L, { g: { massif: level, far: level }, route });
      };

      const draw = {
        // Ruled frame, spaced capitals, the range as a printer's device in a medallion.
        title() {
          if (compact) {
            const view = plate(clip(box(6, 6, width - 12, height - 12), el), phone());
            rules(box(6.5, 6.5, width - 13, height - 13), CREAM, 1.1);
            rules(box(10.5, 10.5, width - 21, height - 21), CREAM, 0.45);
            return view;
          }
          rules(box(12.5, 12.5, width - 25, height - 25), CREAM, 1.2);
          rules(box(17.5, 17.5, width - 35, height - 35), CREAM, 0.5);
          const from = edge("#random-lead", "bottom", textTop + 90);
          const to = edge(".sidebar-nav", "top", height - 150);
          const gap = to - from;
          const cx = width / 2;
          const ornament = (y) => {
            rules(`M${cx - 48 * s},${y}H${cx - 12 * s}M${cx + 12 * s},${y}H${cx + 48 * s}`, CREAM, 0.6);
            path(`M${cx},${y - 4}l4,4l-4,4l-4,-4Z`, CREAM, el);
          };
          const ry = Math.min(66 * s, gap * 0.25);
          const q = ry / 66;
          const rx = 88 * q;
          const cy = from + gap * 0.49;
          const b = { x0: cx - 78 * q, w: 160 * q, horizon: cy + 46 * q, amp: 82 * q, skyTop: cy - 60 * q, bottom: cy + 90 * q, k: 0.8 * q, L: cx - 94 * q, R: cx + 96 * q, r: 6.5 * q, arc: [cx - 94 * q, 190 * q] };
          if (gap < 150) {
            // No room for the device: the sky goes on unseen, behind the sidebar's own ground.
            if (gap > 30) ornament(from + gap / 2);
            return plate(clip("M0,0Z", el), b);
          }
          const oval = `M${cx - rx},${cy}a${rx},${ry} 0 1,0 ${2 * rx},0a${rx},${ry} 0 1,0 ${-2 * rx},0Z`;
          const view = plate(clip(oval, el), b, { top: cy - ry, clouds: [[0.2, 0.5, 0.5]] });
          rules(oval, CREAM, 1.3);
          svg("ellipse", { cx, cy, rx: rx + 4 * q, ry: ry + 4 * q, style: `fill:none;stroke:${CREAM};stroke-width:0.5` }, el);
          label("BOULDER  ·  COLORADO", cx, cy + ry + 26 * q, el, type("sky-caps", 7.5 * q, CREAM, "middle", "letter-spacing:0.34em"));
          ornament(from + gap * 0.125);
          ornament(to - gap * 0.065);
          return view;
        },

        // A narrow engraved band above the name, the way chapters open in old books.
        headpiece() {
          if (compact) {
            const view = plate(clip(box(8, 8, width - 16, height - 16), el), phone());
            rules(box(8.5, 8.5, width - 17, height - 17), CREAM, 1);
            return view;
          }
          const bottom = Math.round(textTop - 34 * s) + 0.5;
          const h = Math.round(Math.min(128 * s, bottom - 20));
          const top = bottom - h;
          const x = Math.round(28 * s) + 0.5;
          const w = width - 2 * x;
          const q = h / 128;
          const amp = 86 * q; // the range keeps its own proportions; the ridges run on to the rules
          const view = plate(clip(box(x, top, w, h), el), { x0: x + (w - amp * 1.92) / 2 + 4 * q, w: amp * 1.92, horizon: bottom - 12 * q, amp, skyTop: top + 8 * q, bottom: bottom + 8, k: 0.82 * q, L: x, R: x + w, r: 6 * q, arc: [x, w] }, { top: top + 4, clouds: [[-0.35, 0.5, 0.5]] });
          rules(box(x, top, w, h), CREAM, 1.1);
          rules(box(x - 3.5, top - 3.5, w + 7, h + 7), CREAM, 0.45);
          return view;
        },

        // A bookplate: arched engraving, banner, the name beneath.
        exlibris() {
          if (compact) {
            const arch = (m) => `M${m},${height - m}V60A${52 - m + 8},${52 - m + 8} 0 0 1 60,${m}H${width - 60}A${52 - m + 8},${52 - m + 8} 0 0 1 ${width - m},60V${height - m}Z`;
            // The plate keeps its proportions in the middle of the header, and
            // its country runs on to either side, all of it below the type.
            const top = clamp(edge(".copyright", "bottom", height * 0.5), height * 0.35, height - 60);
            const band = height - 8 - top;
            const H = band / ((plateSpec && plateSpec.rise) || 1);
            const W = H / 1.125;
            const view = scenery(clip(arch(8), el), { x: (width - W) / 2, W, foot: height - 8, H, left: 0, right: width, top: 8, k: clamp((0.85 * W) / 192, 0.55, 0.8), r: 8, amp: Math.min(100, band * 0.9), fade: [top - 20, top + 4] });
            rules(arch(8.5), CREAM, 1.1);
            // Its name, for whoever taps the band to ask.
            label(caption, width / 2 + 0.8, height - 15, el, type("sky-caps sky-place", 7.5, CREAM, "middle", `letter-spacing:0.22em;paint-order:stroke;stroke:${shade(PAPER, 50)};stroke-width:3.5px;stroke-linejoin:round`));
            view.button = { left: 0, top, width, height: height - top, radius: "0" };
            return view;
          }
          const card = tint(PAPER, 5);
          const cx = width / 2;
          const foot = textTop - 30 * s;
          // The arch keeps its shape whatever the window: where there is not
          // the height for it the whole plate is printed smaller, not cropped.
          const H = clamp(foot - 52 * s, 96 * s, 216 * s);
          const W = H / 1.125;
          const r = W / 2;
          const x1 = cx - r;
          const x2 = cx + r;
          const head = foot - H;
          const q = W / (192 * s);
          const cardTop = Math.round(head - 18 * s) + 0.5;
          const cardBottom = Math.round(edge(".sidebar-about", "bottom", textTop + 100) + 16 * s) + 0.5;
          const cardX = Math.round(30 * s) + 0.5;
          svg("path", { d: box(cardX, cardTop, width - 2 * cardX, cardBottom - cardTop), style: `fill:${card};stroke:${CREAM};stroke-width:1.2` }, el);
          rules(box(cardX + 5, cardTop + 5, width - 2 * cardX - 10, cardBottom - cardTop - 10), CREAM, 0.5);
          const arch = `M${x1},${foot}V${head + r}A${r},${r} 0 0 1 ${x2},${head + r}V${foot}Z`;
          const view = scenery(clip(arch, el), { x: x1, W, foot, H, left: x1 - 6, right: x2 + 6, top: head, k: 0.85 * s * Math.max(0.6, q), r: 7 * s * Math.max(0.7, q), amp: W / 1.92 }, { paper: card });
          rules(arch, CREAM, 1.1);
          // The banner says whose book it is, and, while the plate is
          // hovered, where the plate was drawn.
          const half = clamp(W * 0.385, 56 * s, 74 * s);
          svg("path", { d: `M${cx - half},${foot - 6 * s}h${2 * half}l${8 * s},${9 * s}l${-8 * s},${9 * s}h${-2 * half}l${-8 * s},${-9 * s}Z`, style: `fill:${card};stroke:${CREAM};stroke-width:0.9` }, el);
          label("EX  LIBRIS", cx, foot + 5.8 * s, el, type("sky-caps sky-exlibris", 8 * s, CREAM, "middle", "letter-spacing:0.38em"));
          let size = 6.6 * s;
          const place = label(caption, cx, foot, el, type("sky-caps sky-place", size, CREAM, "middle", "letter-spacing:0.2em"));
          const set = place.getComputedTextLength();
          if (set > 2 * half - 2 * s) size *= (2 * half - 2 * s) / set;
          place.style.fontSize = `${size.toFixed(2)}px`;
          place.setAttribute("x", (cx + size * 0.1).toFixed(1)); // letter-spacing trails the last letter
          place.setAttribute("y", (foot + 3 * s + size * 0.36).toFixed(1));
          view.button = { left: x1, top: head, width: W, height: foot + 12 * s - head, radius: `${r.toFixed(1)}px ${r.toFixed(1)}px 0 0` };
          return view;
        },

        // A loose pen sketch with the slabs numbered, as if drawn from the meadow.
        notebook() {
          const b = compact ? phone() : desk();
          const g = range(b);
          const L = settle(layers(el, b, { orb: { rays: "pen" } }));
          const hand = mulberry32(4);
          const pen = (points, w, extra) => line(points, CREAM, w * b.k, L.land, Object.assign({ opacity: 0.92 }, extra));
          path(trace(g.below(g.skyline(), b.bottom)) + "Z", PAPER, L.land);
          for (const slab of g.slabs) path(trace(slab.face) + "Z", FACE, L.land);
          pen(g.rough(g.skyline(), 1.1 * b.k, 4), 1.05);
          for (const slab of g.slabs) {
            pen(g.rough(slab.hem, 1.3 * b.k, 6), 0.7, { "stroke-dasharray": "5 3" });
            for (const seam of slab.seams) pen(g.rough(seam, 1, 6), 0.6);
            hatch(slab.cliff, 1.3, 3.2 * b.k, (a, e) => pen(g.rough([a, e], 0.6, 5), 0.6));
            hatch(slab.face, slab.dip, 9 * b.k, (a, e, across) => {
              if (across > 0.2 && hand() > 0.4) pen(g.rough([between(a, e, 0.25 + hand() * 0.2), between(a, e, 0.7 + hand() * 0.25)], 0.8, 6), 0.5, { opacity: 0.6 });
            });
          }
          const scribble = [];
          for (let x = b.L - 4; x < b.R + 4; x += 3.2 * b.k) scribble.push([x, crestAt(g.forest, x) - (scribble.length % 2 ? 2 + hand() * 7 * b.k : 0)]);
          pen(scribble, 0.75);
          if (!compact) {
            pen(g.rough(g.meadow.filter((_, i) => i % 5 === 0), 1), 0.7);
            const name = (text, [x, y], dx) => {
              label(text, x + dx, y - 22 * s, L.land, type("sky-note", 11.5 * s, CREAM, "middle"));
              pen(`M${x + dx * 0.8},${y - 19 * s}Q${x + dx * 0.5 + 5},${y - 12 * s} ${x},${y - 4}`, 0.5, { opacity: 0.8 });
            };
            name("1st", g.slabs[3].tip, 26 * s);
            name("2nd", g.slabs[2].tip, -24 * s);
            name("3rd", g.slabs[1].tip, -26 * s);
            label("Chautauqua", width * 0.52, crestAt(g.meadow, width * 0.52) + 24 * s, L.land, type("sky-note", 10.5 * s, CREAM));
          }
          return Object.assign(L, { g });
        },

        // Flat inks only: cream slabs, a darker teal mountain, an amber sun.
        letterpress() {
          const b = compact ? phone() : desk({ bottom: textTop - 6 * s });
          const view = flat(el, b, { far: tint(PAPER, 7), massif: shade(PAPER, 30), slab: SLAB, cliff: shade(PAPER, 62), pines: shade(PAPER, 55), seam: shade(PAPER, 30) }, { orb: { colour: "#e0a458", glow: false, moon: CREAM }, parallax: true });
          if (!compact) {
            // The block of pines thins out into the teal before the name.
            const fade = svg("linearGradient", { id: "sky-fade", x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
            svg("stop", { offset: "0", style: `stop-color:${PAPER};stop-opacity:0` }, fade);
            svg("stop", { offset: "0.85", style: `stop-color:${PAPER};stop-opacity:1` }, fade);
            const top = b.horizon - b.amp * 0.12;
            svg("rect", { x: 0, y: top, width, height: b.bottom + 8 - top, fill: "url(#sky-fade)" }, view.land);
          }
          return view;
        },

        // A three-cent Flatirons stamp, cancelled in Boulder with today's date.
        stamp() {
          const size = compact ? 0.52 : Math.min(s, textTop / 372);
          const sheet = svg("g", { transform: compact ? `translate(${((width - 88) / 2).toFixed(1)},${height - 122})` : `translate(0,${(textTop - 372 * size).toFixed(1)}) scale(${size.toFixed(3)})` }, el);
          const stampAt = svg("g", { transform: compact ? `rotate(-3 44 55) scale(${size})` : "translate(50,60) rotate(-4 85 105)" }, sheet);
          const gum = byNight("#f6eeda", "#c9d2cd");
          const SKY = "var(--stamp-sky)";
          svg("rect", { x: 3, y: 3, width: 170, height: 210, fill: "#000", opacity: 0.18 }, stampAt);
          path(box(0, 0, 170, 210), gum, stampAt);
          let holes = "";
          for (let x = 0; x <= 170.1; x += 8.5) holes += disc(x, 0, 2.7) + disc(x, 210, 2.7);
          for (let y = 0; y <= 210.1; y += 8.4) holes += disc(0, y, 2.7) + disc(170, y, 2.7);
          path(holes, PAPER, stampAt);
          const inner = clip(box(12, 12, 146, 186), stampAt);
          path(box(12, 12, 146, 186), SKY, inner);
          const view = flat(inner, { x0: 6, w: 158, horizon: 166, amp: 92, skyTop: 40, bottom: 200, k: 0.7, L: 12, R: 158, r: 9 }, { far: tint(SKY, 8), massif: shade(SKY, 32), slab: byHour("#f6eeda", "#f3c4a6", "#dfe6e2"), cliff: shade(SKY, 65), pines: shade(SKY, 60) }, { orb: { glow: false } });
          path(box(12, 168, 146, 30), gum, inner);
          label("BOULDER", 85, 188, inner, { style: 'font: 17px "Abril Fatface", serif; letter-spacing: 3px; text-anchor: middle; fill: #1a5b74' });
          label("3¢", 20, 34, inner, { style: `font: 19px "Abril Fatface", serif; fill: ${gum}` });
          if (compact) return view;

          const mark = svg("g", { transform: "rotate(9 214 268)", opacity: 0.85 }, sheet);
          svg("circle", { cx: 214, cy: 268, r: 42, style: `fill:none;stroke:${CREAM};stroke-width:1.4` }, mark);
          svg("circle", { cx: 214, cy: 268, r: 27, style: `fill:none;stroke:${CREAM};stroke-width:0.8` }, mark);
          svg("path", { id: "sky-mark-top", d: "M180,268a34,34 0 0 1 68,0" }, defs);
          svg("path", { id: "sky-mark-foot", d: "M176,268a38,38 0 0 0 76,0" }, defs);
          for (const [id, text] of [["sky-mark-top", "BOULDER"], ["sky-mark-foot", "COLO · 80302"]]) {
            const around = svg("text", type("sky-caps", 8, CREAM, "middle", "letter-spacing:0.28em"), mark);
            svg("textPath", { href: `#${id}`, startOffset: "50%" }, around).textContent = text;
          }
          const today = now();
          label(`${["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"][today.getMonth()]} ${today.getDate()}`, 214, 266, mark, type("sky-caps", 8.5, CREAM, "middle"));
          label(String(today.getFullYear()), 214, 277, mark, type("sky-caps", 8.5, CREAM, "middle"));
          for (let i = 0; i < 5; i++) {
            let wave = `M70,${246 + i * 9}`;
            for (let k = 0; k < 4; k++) wave += "q7,-5 14,0q7,5 14,0";
            line(wave, CREAM, 1.3, mark);
          }
          return view;
        },

        // A book's cloth cover: the range stamped in gold foil inside a ruled frame.
        gilt() {
          const weave = svg("pattern", { id: "sky-cloth", width: 3, height: 3, patternUnits: "userSpaceOnUse" }, defs);
          svg("path", { d: "M0,0H3M0,1.5H3", stroke: "#000", "stroke-width": 0.35, opacity: 0.16 }, weave);
          svg("path", { d: "M0.75,0V3M2.25,0V3", stroke: "#fff", "stroke-width": 0.3, opacity: 0.07 }, weave);
          svg("rect", { width, height, fill: "url(#sky-cloth)" }, el);
          const m = compact ? 7 : Math.round(14 * s);
          rules(box(m + 0.5, m + 0.5, width - 2 * m - 1, height - 2 * m - 1), GOLD, compact ? 1.2 : 1.6);
          rules(box(m + 5.5, m + 5.5, width - 2 * m - 11, height - 2 * m - 11), GOLD, 0.6);
          const b = compact ? Object.assign(phone(), { L: m + 6, R: width - m - 6, horizon: height - 22, amp: 92 }) : desk({ x0: 34 * s, w: width - 68 * s, L: m + 6, R: width - m - 6, amp: Math.min(125 * s, textTop * 0.36) });
          const g = range(b);
          const ground = g.Y(0.2);
          const L = settle(layers(clip(box(b.L, 0, b.R - b.L, height), el), b, { lightBox: Object.assign({}, b, { horizon: ground - 10 }), star: GOLD, orb: { colour: GOLD, moon: GOLD, rays: "fine", glow: false } }));
          path(trace(g.below(g.skyline(), ground)) + "Z", PAPER, L.land);
          path(box(b.L, ground, b.R - b.L, compact ? height : 60 * s), PAPER, L.land);
          svg("rect", { x: b.L, y: ground, width: b.R - b.L, height: compact ? height : 60 * s, fill: "url(#sky-cloth)" }, L.land);
          let d = ribbon(g.skyline().filter(([x]) => x >= b.L && x <= b.R), () => 0.65 * b.k);
          for (const slab of g.slabs) {
            d += trace(slab.cliff) + "Z";
            hatch(slab.face, slab.dip, 3.1 * b.k, (a, e, across) => {
              if (span(a, e) > 5) d += stroke(between(a, e, 0.04), between(a, e, 0.98 - across * 0.25), 0.1, (0.34 - 0.12 * across) * b.k, 0.06);
            });
          }
          d += g.tri(g.pines.filter(([x]) => x > b.L + 4 && x < b.R - 4).map(([x, y, h, w]) => [x, y + 3, h * 1.25, w * 1.3]));
          path(d, GOLD, L.land);
          rules(`M${b.L},${ground}H${b.R}`, GOLD, 0.8, L.land);
          rules(`M${b.L},${ground + 3.5}H${b.R}`, GOLD, 0.4, L.land);
          return Object.assign(L, { g });
        },

        // A 1930s serigraph: banded sky, a big low sun, the rock in alpenglow.
        poster() {
          const b = compact ? phone() : desk();
          if (!compact) b.amp = Math.min(160 * s, b.horizon * 0.44);
          const bands = [
            ["#1a5b74", "#1a5b74", "#0f3d52"],
            ["#2b7088", "#2f7087", "#12465d"],
            ["#4b8c9a", "#5b8c93", "#164f68"],
            ["#86b0a6", "#a9a58f", "#1a5b74"],
            ["#c9cf9f", "#e3b07c", "#216780"],
            ["#f0cf8c", "#f6c98a", "#2a748c"],
          ];
          const sky = svg("g", {}, el);
          // On a phone the pale bands keep below the type.
          const first = compact ? b.horizon - b.amp * 1.2 : (b.horizon + 10) / bands.length;
          const step = (b.horizon + 10 - first) / (bands.length - 1);
          bands.forEach((band, i) => path(box(0, i ? first + (i - 1) * step : 0, width, height), byHour(...band), sky));
          const navy = byNight("#0c2f40", "#04141d", 35);
          const mountain = byNight("#134a60", "#06202d", 35);
          const beams = (parent) => {
            let d = "";
            for (let i = 0; i < 18; i++) {
              const a = Math.PI + (i / 18) * Math.PI + 0.02;
              const e = a + Math.PI / 36;
              d += `M0,0L${(Math.cos(a) * 900).toFixed(0)},${(Math.sin(a) * 900).toFixed(0)}L${(Math.cos(e) * 900).toFixed(0)},${(Math.sin(e) * 900).toFixed(0)}Z`;
            }
            path(d, "#fff3cf", parent, { opacity: 0.15 });
          };
          const view = flat(
            el,
            b,
            { far: byNight("#2a6f86", "#06202d", 35), massif: mountain, slab: byHour("#f3d6a4", "#f6b98f", "#9fbccb"), cliff: byNight("#c8623f", "#2c5a70"), seam: byNight("#d98f5c", "#6f97aa"), seamWidth: 1.4, pines: navy },
            { light: false, parallax: true, orb: { glow: false, behind: beams, colour: byHour("#f6b756", "#f8a94a", "#f6b756"), core: compact ? null : "#fbd98e", sunRadius: compact ? b.r : 34 * s, moonRadius: compact ? b.r : 15 * s, moon: "#f3ead2" } }
          );
          if (!compact) {
            const g = view.g;
            const strip = Math.round(textTop - 40 * s);
            path(trace(g.below(g.meadow, strip + 2)) + "Z", byNight("#d2a652", "#5a6c5c"), view.land);
            path(box(0, strip, width, 30 * s), byNight("#f3e3bd", "#c9d3cc"), el);
            path(box(0, strip + 30 * s, width, height), navy, el);
            label("BOULDER  ·  COLORADO", width / 2, strip + 19 * s, el, type("sky-caps", 11 * s, "#0c2f40", "middle", "font-weight:700;letter-spacing:0.31em"));
          } else {
            path(box(0, b.horizon + 8, width, height), navy, view.land);
          }
          return view;
        },

        // An elevation drawing: thin white linework, a faint grid, dimension lines.
        drafting() {
          let grid = "";
          for (let x = 0; x <= width; x += 18) grid += `M${x},0V${height}`;
          for (let y = 0; y <= height; y += 18) grid += `M0,${y}H${width}`;
          line(grid, "#fff", 0.4, el, { opacity: 0.09 });
          const b = compact ? phone() : desk();
          const g = range(b);
          const L = settle(layers(el, b, { orb: { ring: 1, colour: DRAFT, moon: DRAFT, glow: false, rays: "cross" } }));
          const pen = (points, w, extra) => line(points, DRAFT, w, L.land, extra);
          path(trace(g.below(g.skyline(), b.bottom)) + "Z", PAPER, L.land);
          pen(g.skyline(), 0.9);
          for (const slab of g.slabs) {
            pen(slab.hem, 0.5, { "stroke-dasharray": "3 2" });
            pen(trace(slab.cliff) + "Z", 0.6);
            for (const seam of slab.seams) pen(seam, 0.45);
            hatch(slab.cliff, 0.78, 2.6 * b.k, (a, e) => pen([a, e], 0.35));
          }
          pen(g.forest, 0.6);
          const m = compact ? 6.5 : 10.5;
          line(box(m, m, width - 2 * m, height - 2 * m), DRAFT, 0.8, el, { opacity: 0.8 });
          if (compact) return Object.assign(L, { g });

          pen(g.meadow, 0.6);
          const first = g.slabs[3];
          [first, g.slabs[2], g.slabs[1]].forEach((slab, i) => {
            const [x, y] = slab.tip;
            svg("circle", { cx: x + 2, cy: y - 16 * s, r: 6 * s, style: `fill:${PAPER};stroke:${DRAFT};stroke-width:0.7` }, L.land);
            label(String(i + 1), x + 2, y - 16 * s + 2.6 * s, L.land, type("sky-caps", 7.5 * s, DRAFT, "middle", "letter-spacing:0"));
            pen(`M${x + 1},${y - 10 * s}V${y - 2}`, 0.5);
          });
          const rise = width - 18 * s;
          const foot = crestAt(g.meadow, rise);
          const summit = first.tip[1];
          pen(`M${rise},${summit}V${foot}M${rise - 4},${summit}h8M${rise - 4},${foot}h8M${first.tip[0] + 8},${summit}H${rise - 8}`, 0.5);
          label("1,400 FT", 0, 0, L.land, Object.assign(type("sky-caps", 6.5 * s, DRAFT), { transform: `translate(${rise + 10 * s},${(summit + foot) / 2 + 16 * s}) rotate(-90)` }));
          const scale = Math.min(b.bottom + 4 * s, textTop - 26 * s);
          line(`M${18 * s},${scale}H${width - 38 * s}M${18 * s},${scale - 4}v8M${width - 38 * s},${scale - 4}v8`, DRAFT, 0.5, el);
          label("EAST ELEVATION  ·  FLATIRONS FROM CHAUTAUQUA", 18 * s, scale + 14 * s, el, type("sky-caps", 5.8 * s, DRAFT));
          label("SHEET 1 OF 1", 18 * s, 26 * s, el, Object.assign(type("sky-caps", 6.5 * s, DRAFT), { opacity: 0.7 }));
          label("BOULDER, COLO.", width - 18 * s, 26 * s, el, Object.assign(type("sky-caps", 6.5 * s, DRAFT, "end"), { opacity: 0.7 }));
          return Object.assign(L, { g });
        },

        // The whole skyline as a single unbroken pen stroke. As quiet as it gets.
        oneline() {
          const b = compact ? phone() : desk();
          const g = range(b);
          const L = settle(layers(el, b, { orb: { ring: 1.3, glow: false, colour: CREAM, moon: CREAM } }));
          path(trace(g.below(g.skyline(), height)) + "Z", PAPER, L.land);
          path(ribbon(g.rough(g.skyline(), 0.5 * b.k, 4), (t) => (0.7 + 0.35 * Math.sin(t * 40) * Math.sin(t * 9)) * b.k), CREAM, L.land);
          return Object.assign(L, { g });
        },
      };

      const view = draw[style]();
      const { b, g } = view;
      nameplate.hidden = !view.button;
      if (view.button) {
        const { left, top, radius } = view.button;
        Object.assign(nameplate.style, { left: `${left}px`, top: `${top}px`, width: `${view.button.width}px`, height: `${view.button.height}px`, borderRadius: radius });
      }
      scene = { svg: el, width, height, compact, box: b, range: g, orbs: view.orbs, sun: view.sun, moon: view.moon, moonLit: view.moonLit, moonRadius: view.moonRadius, corner: compact && style !== "stamp", horizon: b.horizon, skyTop: b.skyTop, trail: null };

      // The trail takes the plate's own way up; on the Flatirons it leaves
      // through the pines and climbs the Third.
      if (post && !compact && view.route) {
        buildTrail(view.route, view.land, Math.min(1, b.k), 0);
      } else if (post && !compact && g.slabs) {
        const third = g.slabs[1].crest;
        const [startX] = third[0];
        const [summitX, summitY] = third[third.length - 1];
        const lift = 2.5 * Math.min(1, b.k);
        const route = [];
        for (let x = b.L + 10 * b.k; x < summitX; x += 3 * b.k) route.push([x, Math.min(crestAt(g.forest, x), x >= startX ? crestAt(third, x) : Infinity) - lift]);
        route.push([summitX, summitY - lift]);
        buildTrail(route, view.land, Math.min(1, b.k), view.trailDepth || 0);
      }
      renderSky(false);
      renderProgress();
    }

    function buildTrail(route, parent, scale, depth) {
      const d = route.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");

      const group = svg("g", { class: "trail ridge-layer" }, parent);
      group.style.setProperty("--depth", depth);
      const mask = svg("mask", { id: "trail-mask", maskUnits: "userSpaceOnUse", x: -2000, y: -2000, width: 6000, height: 6000 }, group);
      const reveal = svg("path", { d, fill: "none", stroke: "#fff", "stroke-width": 10 }, mask);
      svg("path", { class: "trail-route", d }, group);
      svg("path", { class: "trail-walked", d, mask: "url(#trail-mask)" }, group);

      const [sx, sy] = route[route.length - 1];
      const flag = svg("g", { class: "trail-flag", transform: `translate(${sx.toFixed(1)},${sy.toFixed(1)}) scale(${scale.toFixed(2)})` }, group);
      svg("circle", { class: "trail-flag-ring", r: 6, cy: -12 }, flag);
      svg("line", { class: "trail-flag-pole", y1: 1, y2: -17 }, flag);
      svg("path", { class: "trail-flag-pennant", d: "M0.6,-17L12,-13.2L0.6,-9.4Z" }, flag);

      const marker = svg("g", { class: "trail-marker" }, group);
      svg("circle", { class: "trail-marker-halo", r: 7 }, marker);
      svg("circle", { class: "trail-marker-dot", r: 2.8 }, marker);

      const length = reveal.getTotalLength();
      reveal.setAttribute("stroke-dasharray", length);
      scene.trail = { reveal, marker, flag, length, scale };
    }

    function renderSky(animate) {
      if (!scene) return;
      const { width, box, sun, moon, moonLit, moonRadius } = scene;
      const date = now();
      const sky = observeSky(date, place);

      // Dusk runs from the sun touching the horizon to about ten degrees under it.
      const night = edition.night ? 1 : smooth(clamp((1 - sky.sun.altitude) / 11, 0, 1));
      const twilight = edition.night ? 0 : clamp(1 - Math.abs(sky.sun.altitude + 1) / 9, 0, 1);
      host.classList.toggle("is-live", Boolean(animate));
      host.style.setProperty("--night", night.toFixed(3));
      host.style.setProperty("--twilight", twilight.toFixed(3));
      doc.body.classList.toggle("is-sky-live", Boolean(animate));
      tintChrome(night);

      // Each body crosses the sidebar as it crosses the real sky: left to
      // right in the north, right to left in the south, and as high as it
      // really stands (so the winter sun keeps low).
      const direction = place.lat < 0 ? -1 : 1;
      const highest = (tilt) => Math.sin(Math.min(90, 90 - Math.abs(place.lat) + tilt) * RAD);
      const spot = (body, tilt) => {
        const across = clamp(body.hourAngle / Math.max(body.setAngle, 0.3), -1.2, 1.2);
        const lift = Math.pow(clamp(Math.sin(body.altitude * RAD) / highest(tilt), 0, 1), 0.6);
        return { x: arcLeft + arcWidth * (0.5 + direction * 0.37 * across), y: box.horizon - lift * (box.horizon - box.skyTop) };
      };
      const [arcLeft, arcWidth] = box.arc || [box.x0, box.w];
      const sunSpot = spot(sky.sun, 23.44);
      const moonSpot = spot(sky.moon, 28.6);
      const sunShown = sky.sun.altitude > -1.5 && !edition.night;
      let moonShown = sky.moon.altitude > 0;
      if (scene.corner) {
        // No room for an arc in the phone header: whichever is up keeps to the
        // corner, and the sun comes down to the ridge to rise and set.
        sunSpot.x = moonSpot.x = width - 40;
        sunSpot.y = moonSpot.y = 38;
        moonShown = moonShown && !sunShown;
        if (sky.sun.altitude < 8) {
          const x = width * (0.5 + direction * (sky.sun.hourAngle < 0 ? -0.35 : 0.35));
          sunSpot.x = x;
          sunSpot.y = Math.min(crestAt(scene.range.massif, x), crestAt(scene.range.far, x)) + 5 - (sky.sun.altitude + 1.5) * 2.4;
        }
      }
      const sunk = box.horizon + 70 * box.k; // behind the ridges
      sun.style.setProperty("--x", `${sunSpot.x.toFixed(1)}px`);
      sun.style.setProperty("--y", `${(sunShown ? sunSpot.y : sunk).toFixed(1)}px`);
      moon.style.setProperty("--x", `${moonSpot.x.toFixed(1)}px`);
      moon.style.setProperty("--y", `${(moonShown ? moonSpot.y : sunk).toFixed(1)}px`);

      sun.classList.toggle("is-down", !sunShown);
      moon.classList.toggle("is-down", !moonShown);

      moonLit.setAttribute("d", moonLitPath(sky.lit, moonRadius));
      moonLit.setAttribute("transform", `rotate(${(-sky.limbFromUp / RAD - 90).toFixed(1)})`);

      const shown = sunShown ? sunSpot : moonShown ? moonSpot : null;
      orb.hidden = !shown;
      if (shown) {
        // The sun may be inside a stamp or a medallion: find where that is on the page.
        const at = new DOMPoint(shown.x, shown.y).matrixTransform(scene.orbs.getCTM());
        orb.style.left = `${at.x}px`;
        orb.style.top = `${at.y}px`;
        const label = edition.night ? "Back to the day edition" : "Switch to the night edition";
        orb.setAttribute("aria-label", label);
        orb.title = sunShown ? label : `${moonName(sky.phase)}, ${Math.round(sky.lit * 100)}% lit · ${label.toLowerCase()}`;
      }
      scene.night = night;
    }

    function renderProgress() {
      if (!scene || !scene.trail) return;
      const { reveal, marker, flag, length, scale } = scene.trail;
      reveal.setAttribute("stroke-dashoffset", (length * (1 - progress)).toFixed(1));
      const point = reveal.getPointAtLength(length * progress);
      marker.setAttribute("transform", `translate(${point.x.toFixed(1)},${point.y.toFixed(1)}) scale(${scale.toFixed(2)})`);
      flag.classList.toggle("is-up", summited);
    }

    // Reading progress drives the trail (and a thin bar on narrow screens).
    if (post) {
      const bar = html("div", "read-bar");
      bar.setAttribute("aria-hidden", "true");
      doc.body.appendChild(bar);
      let queued = false;
      const measure = () => {
        queued = false;
        const rect = post.getBoundingClientRect();
        const distance = rect.height - innerHeight * 0.85;
        progress = distance <= 0 ? 1 : clamp(-rect.top / distance, 0, 1);
        summited = progress > 0.995;
        bar.style.setProperty("--read", progress.toFixed(4));
        renderProgress();
      };
      const queue = () => {
        if (!queued) {
          queued = true;
          requestAnimationFrame(measure);
        }
      };
      addEventListener("scroll", queue, { passive: true });
      addEventListener("resize", queue, { passive: true });
      addEventListener("load", queue);
      measure();
    }

    orb.addEventListener("click", () => {
      const rect = orb.getBoundingClientRect();
      edition.toggle({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    });
    edition.listeners.push(() => renderSky(true));

    // Layers slide against each other as the pointer crosses the page.
    if (matchMedia("(hover: hover)").matches && !reducedMotion.matches) {
      let pending = false;
      let pointerX = 0;
      addEventListener(
        "pointermove",
        (event) => {
          pointerX = event.clientX;
          if (pending) return;
          pending = true;
          requestAnimationFrame(() => {
            pending = false;
            host.style.setProperty("--drift", ((pointerX / innerWidth - 0.5) * -3).toFixed(3));
          });
        },
        { passive: true }
      );
    }

    function shootingStar() {
      const wait = 6000 + Math.random() * 12000;
      setTimeout(() => {
        if (scene && scene.night > 0.7 && !doc.hidden && !reducedMotion.matches) {
          const { box } = scene;
          const k = Math.min(1, box.k);
          const x = box.L + (box.R - box.L) * (0.35 + Math.random() * 0.6);
          const y = box.skyTop - 20 * k + Math.random() * (box.horizon - box.skyTop) * 0.5;
          const streak = svg("line", { x1: 0, y1: 0, x2: 30 * k, y2: -12 * k, stroke: "#fff", "stroke-width": 1.1, "stroke-linecap": "round", opacity: 0 });
          scene.sun.parentNode.insertBefore(streak, scene.sun);
          streak
            .animate(
              [
                { transform: `translate(${x}px, ${y}px)`, opacity: 0 },
                { opacity: 0.9, offset: 0.2 },
                { transform: `translate(${x - 110 * k}px, ${y + 44 * k}px)`, opacity: 0 },
              ],
              { duration: 850, easing: "ease-out" }
            )
            .finished.then(() => streak.remove(), () => streak.remove());
        }
        shootingStar();
      }, wait);
    }

    build();
    shootingStar();
    setInterval(() => renderSky(true), 60000);

    let resizeTimer;
    let lastBuild = 0;
    // The type can move without the sidebar changing size (the search link
    // arrives late; a longer phrase wraps), and the print is fitted to it.
    const sticky = sidebar.querySelector(".sidebar-sticky");
    const nav = sidebar.querySelector(".sidebar-nav");
    const measure = () => `${sidebar.clientWidth}x${sidebar.clientHeight}x${sticky ? sticky.clientHeight : 0}x${about ? Math.round(about.getBoundingClientRect().top) : 0}`;
    let lastSize = measure();
    const watcher = new ResizeObserver(() => {
      const size = measure();
      if (size === lastSize) return;
      lastSize = size;
      // Refit at once, then no more often than the hand can drag a window.
      clearTimeout(resizeTimer);
      const refit = () => {
        lastBuild = performance.now();
        build();
      };
      if (performance.now() - lastBuild > 400) refit();
      else resizeTimer = setTimeout(refit, 120);
    });
    watcher.observe(sidebar);
    for (const node of [sticky, nav]) if (node) watcher.observe(node);
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(build);
  }


  /* ── Search palette ──────────────────────────────────────────────────── */

  function matchToken(token, text) {
    const haystack = text.toLowerCase();
    const at = haystack.indexOf(token);
    if (at >= 0) {
      const wordStart = at === 0 || /[^a-z0-9]/.test(haystack[at - 1]);
      return { score: 10 + (wordStart ? 6 : 0) + token.length, ranges: [[at, at + token.length]] };
    }
    if (token.length < 3) return null;
    // Fall back to letters in order, favouring runs and word starts.
    let cursor = 0;
    let score = 0;
    let previous = -2;
    const ranges = [];
    for (const letter of token) {
      const found = haystack.indexOf(letter, cursor);
      if (found < 0) return null;
      score += (found === previous + 1 ? 2 : 0) + (found === 0 || /[^a-z0-9]/.test(haystack[found - 1]) ? 2 : 0) - (found - cursor) * 0.25;
      ranges.push([found, found + 1]);
      previous = found;
      cursor = found + 1;
    }
    return score > 0 ? { score: score * 0.5, ranges } : null;
  }

  function searchEntries(entries, query) {
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
    const results = [];
    for (const entry of entries) {
      let total = 0;
      let ranges = [];
      let matched = true;
      for (const token of tokens) {
        const inTitle = matchToken(token, entry.t);
        const inTags = (entry.g || []).some((tag) => tag.toLowerCase().includes(token));
        const inSummary = entry.s && entry.s.toLowerCase().includes(token);
        if (!inTitle && !inTags && !inSummary) {
          matched = false;
          break;
        }
        if (inTitle) {
          total += inTitle.score * 3;
          ranges = ranges.concat(inTitle.ranges);
        }
        if (inTags) total += 12;
        if (inSummary) total += 5;
      }
      if (matched) results.push({ entry, score: total, ranges });
    }
    return results.sort((a, b) => b.score - a.score);
  }

  function highlight(text, ranges) {
    const fragment = doc.createDocumentFragment();
    const marks = new Array(text.length).fill(false);
    ranges.forEach(([from, to]) => {
      for (let i = from; i < to; i++) marks[i] = true;
    });
    let i = 0;
    while (i < text.length) {
      let j = i;
      while (j < text.length && marks[j] === marks[i]) j++;
      const slice = text.slice(i, j);
      fragment.appendChild(marks[i] ? html("mark", "", slice) : doc.createTextNode(slice));
      i = j;
    }
    return fragment;
  }

  function formatDate(iso) {
    if (!iso) return "";
    const [year, month, day] = iso.split("-").map(Number);
    return `${day} ${"Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[month - 1]} ${year}`;
  }

  function initPalette() {
    const opener = doc.getElementById("open-search");
    if (typeof HTMLDialogElement === "undefined") return;
    const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

    let dialog, input, list;
    let index = [];
    let rows = [];
    let selected = 0;

    const commands = () => [
      { t: edition.night ? "Switch to the day edition" : "Switch to the night edition", s: "theme dark light mode", hint: "Edition", run: () => edition.toggle() },
      {
        t: "Open a random post",
        s: "surprise me shuffle",
        hint: "Surprise",
        run: () => {
          const posts = index.filter((entry) => entry.k === "posts" && entry.u !== location.pathname);
          if (posts.length) location.href = posts[Math.floor(Math.random() * posts.length)].u;
        },
      },
      { t: "Browse by tag", s: "tags topics", hint: "Page", u: "/tags/" },
      { t: "About", s: "links contact", hint: "Page", u: "/about/" },
      { t: "Colophon", s: "how this site is made", hint: "Page", u: "/colophon/" },
      { t: "Components", s: "styles specimen design system ui kit", hint: "Page", u: "/components/" },
      { t: "RSS feed", s: "subscribe atom", hint: "Feed", u: "/feed.rss" },
      { t: "Let it snow", s: "send it ski winter", hint: "❄", secret: true, run: letItSnow },
    ];

    function create() {
      dialog = html("dialog", "palette");
      dialog.setAttribute("aria-label", "Search this site");
      const card = html("div", "palette-card");
      input = html("input", "palette-input");
      input.type = "text";
      input.placeholder = "Search posts, tags, and commands…";
      input.autocomplete = "off";
      input.spellcheck = false;
      input.setAttribute("role", "combobox");
      input.setAttribute("aria-expanded", "true");
      input.setAttribute("aria-controls", "palette-list");
      input.setAttribute("aria-label", "Search");
      list = html("ul", "palette-list");
      list.id = "palette-list";
      list.setAttribute("role", "listbox");
      const foot = html("div", "palette-foot");
      for (const [keys, label] of [["↑↓", "navigate"], ["↵", "open"], ["esc", "close"]]) {
        const hint = html("span");
        hint.append(html("kbd", "", keys), ` ${label}`);
        foot.appendChild(hint);
      }
      card.append(input, list, foot);
      dialog.appendChild(card);
      doc.body.appendChild(dialog);

      input.addEventListener("input", () => render());
      input.addEventListener("keydown", (event) => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          select(selected + (event.key === "ArrowDown" ? 1 : -1));
        } else if (event.key === "Enter") {
          event.preventDefault();
          activate(rows[selected], event.metaKey || event.ctrlKey);
        }
      });
      dialog.addEventListener("click", (event) => {
        if (event.target === dialog) dialog.close();
      });
      list.addEventListener("click", (event) => {
        const item = event.target.closest(".palette-item");
        if (item) activate(rows[Number(item.dataset.row)], event.metaKey || event.ctrlKey);
      });
      list.addEventListener("pointermove", (event) => {
        const item = event.target.closest(".palette-item");
        if (item && Number(item.dataset.row) !== selected) select(Number(item.dataset.row), false);
      });
    }

    function select(next, scroll = true) {
      if (!rows.length) return;
      selected = (next + rows.length) % rows.length;
      list.querySelectorAll(".palette-item").forEach((item) => {
        const active = Number(item.dataset.row) === selected;
        item.setAttribute("aria-selected", active);
        if (active) {
          input.setAttribute("aria-activedescendant", item.id);
          if (scroll) item.scrollIntoView({ block: "nearest" });
        }
      });
    }

    function activate(row, newTab) {
      if (!row) return;
      dialog.close();
      if (row.entry.run) row.entry.run();
      else if (newTab) open(row.entry.u, "_blank", "noopener");
      else location.href = row.entry.u;
    }

    function addRow(row) {
      const item = html("li", "palette-item");
      item.id = `palette-row-${rows.length}`;
      item.dataset.row = rows.length;
      item.setAttribute("role", "option");
      const title = html("span", "palette-title");
      title.appendChild(highlight(row.entry.t, row.ranges || []));
      const meta = html("span", "palette-meta", row.entry.hint || formatDate(row.entry.d));
      const tags = (row.entry.g || []).slice(0, 2).join(", ").replace(/-/g, " ");
      if (tags) meta.appendChild(html("span", "palette-tags", ` · ${tags}`));
      item.append(title, meta);
      list.appendChild(item);
      rows.push(row);
    }

    function render() {
      const query = input.value.trim();
      list.textContent = "";
      rows = [];
      if (!query) {
        list.appendChild(html("li", "palette-heading", "Commands"));
        commands().filter((command) => !command.secret).slice(0, 3).forEach((entry) => addRow({ entry }));
        if (index.length) {
          list.appendChild(html("li", "palette-heading", "Latest"));
          index.filter((entry) => entry.k === "posts").slice(0, 5).forEach((entry) => addRow({ entry }));
        }
      } else {
        const found = searchEntries(commands(), query).slice(0, 3).concat(searchEntries(index, query).slice(0, 8));
        found.sort((a, b) => b.score - a.score).forEach(addRow);
        if (!found.length) list.appendChild(html("li", "palette-empty", "Nothing by that name. The trail fades…"));
      }
      list.querySelectorAll(".palette-heading").forEach((heading) => heading.setAttribute("role", "presentation"));
      list.scrollTop = 0;
      select(0, false);
    }

    function show() {
      if (!dialog) create();
      if (dialog.open) return;
      input.value = "";
      render();
      dialog.showModal();
      loadIndex().then((entries) => {
        if (index.length) return;
        index = entries;
        if (dialog.open) render();
      });
    }

    if (opener) {
      opener.hidden = false;
      opener.querySelector("kbd").textContent = isMac ? "⌘K" : "Ctrl K";
      opener.addEventListener("click", show);
      opener.addEventListener("pointerenter", loadIndex, { once: true });
    }

    addEventListener("keydown", (event) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (dialog && dialog.open) dialog.close();
        else show();
      } else if (event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey && !isTyping(event.target)) {
        event.preventDefault();
        show();
      }
    });
  }


  /* ── Lists: the travelling title ─────────────────────────────────────── */

  // Leaving for a post: hand its title to the view transition so it travels
  // from the list into the heading. (The return trip is wired in <head>.)
  addEventListener("pageswap", (event) => {
    if (!event.viewTransition || !event.activation || !event.activation.entry) return;
    const path = new URL(event.activation.entry.url).pathname;
    let title = null;
    doc.querySelectorAll(".entry-link, .post-neighbour").forEach((link) => {
      if (!title && link.getAttribute("href") === path) title = link.querySelector(".entry-title, .post-neighbour-title");
    });
    if (!title) return;
    const heading = doc.querySelector(".post > h1");
    if (heading) heading.style.viewTransitionName = "none";
    title.style.viewTransitionName = "post-title";
  });


  /* ── Posts: anchors and copy buttons ─────────────────────────────────── */

  function copyText(text) {
    if (navigator.clipboard && isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise((resolve, reject) => {
      const area = html("textarea");
      area.value = text;
      area.style.cssText = "position:fixed;opacity:0";
      doc.body.appendChild(area);
      area.select();
      const ok = doc.execCommand("copy");
      area.remove();
      ok ? resolve() : reject(new Error("copy failed"));
    });
  }

  function initPost() {
    const post = doc.querySelector(".content > .post[data-reading-minutes]");
    if (!post) return;

    post.querySelectorAll("h2[id], h3[id]").forEach((heading) => {
      const anchor = html("a", "heading-anchor", "§");
      anchor.href = `#${heading.id}`;
      anchor.setAttribute("aria-label", "Copy a link to this section");
      anchor.addEventListener("click", (event) => {
        event.preventDefault();
        history.replaceState(null, "", anchor.href);
        heading.scrollIntoView({ behavior: reducedMotion.matches ? "auto" : "smooth" });
        copyText(anchor.href).then(() => toast("Link copied"), () => {});
      });
      heading.appendChild(anchor);
    });

    post.querySelectorAll("pre").forEach((pre) => {
      if (pre.classList.contains("mermaid") || !pre.textContent.trim()) return;
      let wrap = pre.parentElement;
      if (!wrap.classList.contains("codehilite")) {
        wrap = html("div");
        pre.replaceWith(wrap);
        wrap.appendChild(pre);
      }
      wrap.classList.add("code-wrap");
      const button = html("button", "code-copy", "copy");
      button.type = "button";
      button.addEventListener("click", () => {
        copyText(pre.textContent.replace(/\n$/, "")).then(() => {
          button.textContent = "copied ✓";
          button.classList.add("is-done");
          setTimeout(() => {
            button.textContent = "copy";
            button.classList.remove("is-done");
          }, 1600);
        }, () => {});
      });
      wrap.appendChild(button);
    });
  }


  /* ── Hover-peek footnotes & marginalia cards ─────────────────────────── */

  function initNotePopovers() {
    let popover = null;
    let hideTimer = null;
    let activeTrigger = null;

    function closePopover() {
      if (!popover) return;
      popover.classList.remove("is-open");
      const dead = popover;
      popover = null;
      activeTrigger = null;
      setTimeout(() => dead.remove(), 160);
    }

    function openPopover(trigger, label, htmlContent) {
      clearTimeout(hideTimer);
      if (activeTrigger === trigger && popover) return;
      if (popover) popover.remove();

      popover = html("div", "note-popover");
      popover.setAttribute("role", "tooltip");
      if (label) popover.appendChild(html("span", "note-popover-label", label));
      const body = html("div");
      body.innerHTML = htmlContent;
      body.querySelectorAll(".footnoteBackLink, a[href^='#fnref']").forEach((back) => back.remove());
      popover.appendChild(body);
      doc.body.appendChild(popover);
      activeTrigger = trigger;

      const rect = trigger.getBoundingClientRect();
      const popRect = popover.getBoundingClientRect();
      const pad = 12;
      let left = rect.left + rect.width / 2 - popRect.width / 2;
      left = clamp(left, pad, innerWidth - popRect.width - pad);
      let top = rect.bottom + 8;
      if (top + popRect.height > innerHeight - pad) top = Math.max(pad, rect.top - popRect.height - 8);
      popover.style.left = `${Math.round(left)}px`;
      popover.style.top = `${Math.round(top)}px`;

      popover.addEventListener("pointerenter", () => clearTimeout(hideTimer));
      popover.addEventListener("pointerleave", () => {
        hideTimer = setTimeout(closePopover, 160);
      });
      requestAnimationFrame(() => popover && popover.classList.add("is-open"));
    }

    function scheduleClose() {
      clearTimeout(hideTimer);
      hideTimer = setTimeout(closePopover, 180);
    }

    // Standard Markdown / HTML footnote references.
    doc.querySelectorAll('sup a[href^="#"], a.footnote-ref[href^="#"]').forEach((link) => {
      const id = decodeURIComponent(link.getAttribute("href").slice(1));
      if (!id) return;
      const target = doc.getElementById(id);
      if (!target) return;
      const show = () => openPopover(link, `Footnote ${link.textContent.trim()}`, target.innerHTML);
      link.addEventListener("pointerenter", show);
      link.addEventListener("focus", show);
      link.addEventListener("pointerleave", scheduleClose);
      link.addEventListener("blur", scheduleClose);
    });

    // Sidenotes: highlight margin note on wide screens, pop card when collapsed.
    doc.querySelectorAll("label.sidenote-toggle").forEach((label) => {
      const inputId = label.getAttribute("for");
      const checkbox = inputId ? doc.getElementById(inputId) : label.nextElementSibling;
      const note = checkbox && checkbox.nextElementSibling && checkbox.nextElementSibling.classList.contains("sidenote")
        ? checkbox.nextElementSibling
        : null;
      if (!note) return;

      const onEnter = () => {
        if (getComputedStyle(note).display === "none") {
          openPopover(label, "Margin note", note.innerHTML);
        } else {
          note.classList.add("is-highlighted");
        }
      };
      const onLeave = () => {
        note.classList.remove("is-highlighted");
        scheduleClose();
      };

      label.addEventListener("pointerenter", onEnter);
      label.addEventListener("focus", onEnter);
      label.addEventListener("pointerleave", onLeave);
      label.addEventListener("blur", onLeave);
    });

    addEventListener("keydown", (e) => {
      if (e.key === "Escape") closePopover();
    });
    addEventListener("scroll", () => {
      if (popover) closePopover();
    }, { passive: true });
  }


  /* ── Odds and ends ───────────────────────────────────────────────────── */

  function markCurrentSection() {
    doc.querySelectorAll("a.sidebar-nav-item").forEach((link) => {
      const href = link.getAttribute("href");
      if (href !== "/" && location.pathname.startsWith(href)) {
        link.classList.add("active");
        link.setAttribute("aria-current", location.pathname === href ? "page" : "true");
      }
    });
  }

  // On the 404 page, guess what the address was reaching for.
  function initSuggestions() {
    const box = doc.getElementById("error-suggestions");
    if (!box) return;
    const words = decodeURIComponent(location.pathname)
      .toLowerCase()
      .replace(/\.html?$/, "")
      .split(/[^a-z]+/)
      .filter((word) => word.length > 2 && !["posts", "index", "html", "the", "and", "for", "with"].includes(word));
    if (!words.length) return;
    loadIndex().then((entries) => {
      const scored = entries
        .map((entry) => {
          const haystack = `${entry.u} ${entry.t}`.toLowerCase();
          return { entry, hits: words.filter((word) => haystack.includes(word)).length };
        })
        .filter((result) => result.hits >= Math.max(1, Math.ceil(words.length / 3)))
        .sort((a, b) => b.hits - a.hits)
        .slice(0, 3);
      if (!scored.length) return;
      const list = box.querySelector("ul");
      scored.forEach(({ entry }) => {
        const item = html("li");
        const link = html("a", "error-link", entry.t);
        link.href = entry.u;
        item.appendChild(link);
        list.appendChild(item);
      });
      box.hidden = false;
    });
  }

  let snowing = false;
  function letItSnow() {
    if (snowing) return;
    snowing = true;
    const canvas = html("canvas", "snowfall");
    canvas.setAttribute("aria-hidden", "true");
    doc.body.appendChild(canvas);
    const context = canvas.getContext("2d");
    const ratio = Math.min(devicePixelRatio || 1, 2);
    const resize = () => {
      canvas.width = innerWidth * ratio;
      canvas.height = innerHeight * ratio;
    };
    resize();
    addEventListener("resize", resize);
    const flakes = Array.from({ length: Math.round(clamp(innerWidth / 9, 50, 170)) }, () => ({
      x: Math.random(),
      y: -Math.random(),
      r: 1 + Math.random() * 2.6,
      speed: 0.05 + Math.random() * 0.1,
      sway: Math.random() * Math.PI * 2,
    }));
    const started = performance.now();
    const duration = 14000;
    let last = started;
    toast("❄ Send it");

    function frame(time) {
      const dt = Math.min(0.05, (time - last) / 1000);
      last = time;
      const elapsed = time - started;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = edition.night ? "rgba(255,255,255,0.85)" : "rgba(120,160,180,0.75)";
      for (const flake of flakes) {
        flake.y += flake.speed * dt * (0.6 + flake.r / 3);
        flake.sway += dt * 1.2;
        if (flake.y > 1.03 && elapsed < duration - 3000) {
          flake.y = -0.03;
          flake.x = Math.random();
        }
        const x = (flake.x + Math.sin(flake.sway) * 0.012) * canvas.width;
        context.beginPath();
        context.arc(x, flake.y * canvas.height, flake.r * ratio, 0, Math.PI * 2);
        context.fill();
      }
      if (elapsed > duration - 1500) canvas.style.opacity = "0";
      if (elapsed < duration) requestAnimationFrame(frame);
      else {
        removeEventListener("resize", resize);
        canvas.remove();
        snowing = false;
      }
    }
    requestAnimationFrame(frame);
  }

  // ↑↑↓↓←→←→BA
  const konami = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
  let konamiAt = 0;
  addEventListener("keydown", (event) => {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    konamiAt = key === konami[konamiAt] ? konamiAt + 1 : key === konami[0] ? 1 : 0;
    if (konamiAt === konami.length) {
      konamiAt = 0;
      letItSnow();
    }
  });

  function start() {
    for (const init of [markCurrentSection, initSky, initPalette, initPost, initNotePopovers, initSuggestions]) {
      try {
        init();
      } catch (error) {
        console.error(error);
      }
    }
  }

  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", start);
  else start();
})();
