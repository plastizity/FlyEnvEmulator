/**
 * MERIDIAN · Hypersonic Cruiser
 * Standalone, synchronous Three.js model. No files, loaders, textures or global state.
 *
 *   import { createVehicle } from './hypersonic-cruiser.js'
 *   const ship = createVehicle(THREE)
 *   scene.add(ship)
 *   ship.vehicle.pose({ PortElevon: 0.08, StarboardElevon: -0.08 })
 *   ship.vehicle.reset()
 *   // After removing the ship from the scene, call ship.vehicle.dispose()
 *
 * One unit = 1 m. Right +X, up +Y, nose -Z. Origin on the centre plane,
 * halfway from the nose to the swept tips. Length 64 m, span 35.6 m.
 * Positions and attachment axes are local to the returned Group.
 * The panoramic glazing represents a dark exterior. No cabin interior,
 * flight dynamics, lights or effect emitters are included.
 */

// sRGB base colour, roughness, metalness, optional material parameters
export const materials = {
  Pearl:    [0xe1e8ed, 0.31, 0.28],
  Titanium: [0x97a9ba, 0.33, 0.64],
  Graphite: [0x202b38, 0.36, 0.49],
  Glass:    [0x18334d, 0.145, 0.45],
  Cobalt:   [0x168dff, 0.23, 0.32],
  Satin:    [0xb7c4d0, 0.36, 0.44],
  Carbon:   [0x364657, 0.41, 0.46],
  Ceramic:  [0x0b111a, 0.65, 0.14]
}

const { PI, sin, cos, sqrt, exp, abs, min, max } = Math
const mix = (a, b, t) => a + (b - a) * t
const clamp = t => min(1, max(0, t))
const smooth = (a, b, v) => {
  const u = clamp((v - a) / (b - a))
  return u * u * (3 - 2 * u)
}
const bell = t => exp(-t * t)

// Each cubic continues from the previous endpoint. The leading edge is
// monotone on both axes, so the nose and outer panels share the same curve.
const leading = [
  [0, -32],
  [1, -31.9, 1.65, -16, 3.7, -9],
  [6.25, -0.3, 13.95, 13.7, 16.5, 23.6],
  [17.25, 26.5, 17.72, 29.9, 17.8, 32]
]
const trailing = [
  [0, 28.85],
  [1.64, 28.85, 3.7, 24.75, 5.5, 22],
  [7.3, 19.25, 8.65, 18.9, 9.95, 18.9],
  [13.85, 18.9, 16.15, 29.9, 17.8, 32]
]
const cubic = (a, b, c, d, t) => {
  const s = 1 - t
  return s * s * (s * a + 3 * t * b) + t * t * (3 * s * c + t * d)
}
function at(curve, value, axis = 0) {
  const other = 1 - axis
  let a = curve[0][axis], b = curve[0][other]
  if (value <= a) return b
  for (let k = 1; k < curve.length; ++k) {
    const p = curve[k]
    if (value < p[4 + axis]) {
      let lo = 0, hi = 1
      for (let i = 0; i < 28; ++i) {
        const t = (lo + hi) / 2
        if (cubic(a, p[axis], p[axis + 2], p[axis + 4], t) < value) lo = t
        else hi = t
      }
      return cubic(b, p[other], p[other + 2], p[other + 4], (lo + hi) / 2)
    }
    a = p[axis + 4]
    b = p[other + 4]
  }
  return b
}

const radius = 17.8
const shoulder = 5.5
const cut = at(leading, shoulder)
const aft = x => at(trailing, x)
const nozzle = x => (smooth(.36, .95, x) * smooth(4.14, 3.24, x)) ** .69

// A single height field across forebody, shoulder and outer foil. Its
// boundary is shared by the dorsal and ventral charts, including both tips.
function skin(x, z, face, edge = false) {
  const start = at(leading, x), finish = aft(x)
  const u = x / radius, v = clamp((z + 32) / 60.85)
  const chord = finish - start
  const t = chord > 0.00001 ? clamp((z - start) / chord) : 0
  const blend = smooth(1.6, 7.8, x)
  const centre = -0.46 + 0.52 * sin(v * PI) + 0.68 * smooth(9, 29, z)
  const wing = 0.78 * bell((x - 8.25) / 4.75) + 2.4 * u ** 7 - 0.12
  const mean = mix(centre, wing, blend) + blend * (0.28 - 0.48 * u) *
    sin(PI * t) * smooth(0, 5, chord)
  if (edge) return [x, mean, z]

  const width = at(leading, z, 1)
  const arc = sqrt(max(0, 1 - (x / width) ** 2))
  const distance = max(0, finish - z)
  const body = 2.42 * (4 * v * (1 - v)) ** 1.04 * arc *
    bell(x / (2.17 + 1.47 * v)) * sqrt(1 - exp(-distance / 4.2))
  const foil = 2 * sqrt(t * (1 - t)) * (1.27 - 0.61 * t) *
    (0.23 + 0.67 * smooth(0, 5.2, x)) * (1 - u) ** 0.86 * smooth(-26, -6, z)
  const fairing = bell((x - (2.62 + 0.85 * bell((z - 7) / 10))) / 1.27) *
    smooth(-5, 11, z) * smooth(0, 6.5, distance)
  const lip = nozzle(x) * bell(distance / 5.6)
  const canopy = 0.76 * bell((z + 16.3) / 3.65) * bell(x / 1.5) * arc
  const h = face > 0
    ? body + canopy + foil + 0.59 * fairing + 0.43 * lip
    : 0.9 * body + 0.83 * foil + 0.8 * fairing + 0.49 * lip
  return [x, mean + face * h, z]
}

// Patches meet at common vertex IDs. Only the borders need welding. Material
// and mesh splits happen after the global smoothing pass.
function loft() {
  const points = [], triangles = [], border = new Map()
  function vertex(p, boundary) {
    if (boundary) {
      const key = p.map(v => Math.round(v * 1e6)).join(',')
      if (border.has(key)) return border.get(key)
      border.set(key, points.length)
    }
    return points.push(p) - 1
  }

  function grid(region, rows, columns, orientation, point, finish) {
    let prev
    for (let i = 0; i < rows.length; ++i) {
      const row = columns.map((x, j) => vertex(point(rows[i], x),
        i === 0 || j === 0 || i === rows.length - 1 || j === columns.length - 1))
      if (prev) for (let j = 1; j < row.length; ++j) {
        const a = prev[j - 1], b = row[j - 1], c = row[j], d = prev[j]
        const v = (rows[i - 1] + rows[i]) / 2, u = (columns[j - 1] + columns[j]) / 2
        const mat = finish(v, u)
        const part = typeof region === 'function' ? region(v, u) : region
        // The very first and last rings can end in a single pole.
        const tri = (p, q, r) => {
          if (p === q || q === r || p === r) return
          triangles.push(orientation > 0 ? [p, q, r, mat, part] : [p, r, q, mat, part])
        }
        if (length2(points[a], points[c]) < length2(points[b], points[d])) {
          tri(a, b, c)
          tri(a, c, d)
        } else {
          tri(a, b, d)
          tri(b, c, d)
        }
      }
      prev = row
    }
  }
  return { points, triangles, grid }
}

function length2(a, b) {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
}

// Angle weighting keeps highlights continuous across changes in sampling
// density, especially along the join between the forebody and swept wings.
function normals(T, points, triangles) {
  const n = points.map(() => new T.Vector3())
  const ab = new T.Vector3(), bc = new T.Vector3(), ca = new T.Vector3(), unit = new T.Vector3()
  for (const [a, b, c] of triangles) {
    ab.subVectors(points[b], points[a])
    bc.subVectors(points[c], points[b])
    ca.subVectors(points[a], points[c])
    unit.crossVectors(ab, bc)
    const area = unit.length()
    unit.multiplyScalar(1 / area)
    const A = Math.atan2(area, -ca.dot(ab)), B = Math.atan2(area, -ab.dot(bc))
    n[a].addScaledVector(unit, A)
    n[b].addScaledVector(unit, B)
    n[c].addScaledVector(unit, PI - A - B)
  }
  return n.map(v => v.normalize())
}

// A station list uses [end, number of intervals] for each following span.
function stations(start, ...parts) {
  const output = [start]
  for (const [end, count] of parts) {
    for (let i = 1; i < count; ++i) output.push(mix(start, end, i / count))
    output.push(end)
    start = end
  }
  return output
}

// Stations are bent over the crown to draw the windshield and its swept
// return in the same surface as the cabin. No decals or coincident shells.
const bow = stations(-32, [-31.965, 1], [-31.84, 1], [-31.56, 1], [-31.1, 2], [-28.1, 6],
  [-28.05, 1], [-25.6, 4], [-21.55, 7], [-21.46, 1], [-21.32, 1], [-21.23, 1],
  [-17.8, 8], [-17.73, 1], [-14.65, 7], [-14.55, 1], [-14.39, 1], [-14.26, 1],
  [-13.95, 1], [-12.52, 3], [-12.33, 1], [-10.86, 3], [-10.67, 1], [-9.02, 3],
  [-8.83, 1], [-7.15, 3], [-6.96, 1], [cut, 7])

function forebody(s, q, face) {
  const sweep = q < 2.4 ? 1 - (1 - (q / 2.4) ** 2) ** .71 : smooth(shoulder, 2.4, q)
  const cam = smooth(-27.6, -21, s) * (2.35 + 1.85 * smooth(-21, -14.3, s)) * smooth(cut, -14.3, s)
  const z = face > 0 ? s + sweep * cam : s
  const width = s === cut ? shoulder : at(leading, z, 1)
  const chine = mix(.835 * width, 1.79 + .61 * smooth(-17.7, cut, z), smooth(-20, -15.5, z))
  const x = q <= 2.4 ? q / 2.4 * chine : mix(chine, width, (q - 2.4) / (shoulder - 2.4))
  return skin(x, z, face, s === -32 || q === shoulder)
}

function forwardPaint(s, q, face) {
  if (s < -28.1) return 'Titanium'
  if (s < -28.05) return 'Graphite'
  if (face < 0) {
    if (q < 2.32) return 'Graphite'
    if (q < 2.49) return 'Carbon'
    if (q < 2.56) return 'Titanium'
    return 'Pearl'
  }
  if (s < -21.55) return 'Pearl'
  if (q < 2.49 && s < -14.26) {
    if (q >= 2.4 || s < -21.46 || s > -14.39) return 'Titanium'
    if (q >= 2.32 || s < -21.23 || s > -14.65) return 'Graphite'
    return 'Glass'
  }
  if (s >= -14.26 && q >= 1.8 && q < 2.49) {
    if (q < 1.88 || q >= 2.4) return 'Titanium'
    if (q > 2.32 || q < 1.96 || s < -13.95 ||
      s > -12.52 && s < -12.33 || s > -10.86 && s < -10.67 ||
      s > -9.02 && s < -8.83 || s > -7.15) return 'Graphite'
    return 'Glass'
  }
  if (q >= 2.49 && q < 2.71 && s > -17.8) return q >= 2.56 && q < 2.65 ? 'Cobalt' : 'Graphite'
  return 'Pearl'
}

// Narrow the thermal edge as it blends into the centre section.
function edgeFlow(t, q) {
  return t * (1 - .93 * smooth(2.12, 0, abs(q - shoulder)) * smooth(.14, .035, t))
}

// Four shallow vents share the outer skin and follow the sweep of each fairing.
function flutes(t) {
  if (t < .59 || t >= .79) return 0
  const phase = ((t - .59) / .05 + 1e-8) % 1
  return smooth(.1, .64, phase) * smooth(.91, .67, phase)
}

function midbody(t, q, face) {
  const flare = sin(PI * t) ** 2
  let x = q + .96 * sin(PI * q / shoulder) * flare
  const curve = .053 * (1 - q / shoulder) ** 1.4 * flare
  let u = edgeFlow(t, q) + curve
  if (face > 0) {
    // The gallery wraps around the crown and opens into the aft shoulders.
    x += .66 * (q - 2.21) * bell((q - 2.21) / 1.13) * bell((t - .68) / .145) * flare *
      smooth(0, 1.4, q) * smooth(4.86, 3.25, q)
    u -= .038 * smooth(1.56, 2.96, q) * smooth(4.86, 3.2, q) * flare
  } else {
    const scoop = smooth(0, 1.88, q) * smooth(shoulder, 3.9, q)
    x -= .56 * (q - 2.42) * scoop * smooth(.02, .093, t) * smooth(.268, .093, t)
    u += .057 * smooth(1.6, 4.2, q) * smooth(shoulder, 4.14, q) * smooth(0, .13, t) * smooth(.51, .33, t)
  }
  const z = t === 1 ? aft(q) : mix(cut, aft(x), u)
  const p = skin(x, z, face, t === 0 && q === shoulder || t === 1 && !nozzle(q))
  if (face < 0) {
    const duct = smooth(1.6, 2.32, q) * smooth(4.14, 3.42, q)
    const ramp = smooth(.04, .245, t) * smooth(.29, .252, t)
    p[1] += .6 * ramp * duct
    p[1] -= .09 * bell((q - 3.94) / .22) * smooth(.077, .262, t) * smooth(.52, .277, t)
  } else {
    const recess = smooth(1.6, 1.96, q) * smooth(2.88, 2.4, q)
    p[1] -= .235 * recess * smooth(.26, .48, t) * smooth(.54, .49, t)
    p[1] -= .089 * flutes(t) * smooth(1.4, 1.88, q) * smooth(3.05, 2.65, q)
  }
  return p
}

function bodyPaint(t, q, face) {
  if (q >= .36 && q <= 4.14 && t > .886) {
    if (t > .993 || q < .48 || q > 4.08) return 'Titanium'
    if (t > .963) return 'Carbon'
    if (t > .955) return 'Ceramic'
    if (t > .913) return 'Titanium'
    return 'Satin'
  }
  if (face < 0) {
    if (q >= 1.88 && q < 3.96 && t > .093 && t < .328) {
      if (t > .213 && t < .275 && q > 2.08 && q < 3.78) return 'Ceramic'
      if (q > 3.78 || t > .311) return 'Titanium'
      if (t > .275 && t < .29 && q < 3.78) return 'Graphite'
      return 'Carbon'
    }
    if (q < 2.32) {
      if (q > .48 && q < .66 && t > .155 && t < .82) return 'Carbon'
      if (q > 1.4 && q < 1.6 && t > .48 && t < .851) return 'Carbon'
      return 'Graphite'
    }
    if (q < 2.49) return 'Carbon'
    if (q < 2.56) return 'Titanium'
    return 'Pearl'
  }
  if (q >= 1.8 && q < 2.71 && t < .55) {
    if (q >= 2.56 && q < 2.65 && t < .493) return 'Cobalt'
    if (q < 1.88 || q >= 2.4 && q < 2.49) return 'Titanium'
    if (t > .416 && t < .518 && q < 2.4) return 'Ceramic'
    if (t > .012 && t < .29 && q > 1.96 && q < 2.32) {
      return (t - .012) % .046 < .04 ? 'Glass' : 'Carbon'
    }
    return 'Graphite'
  }
  if (t > .55 && t < .886 && q > 1.8 && q < 2.71) {
    if (q < 1.88 || q > 2.65) return 'Titanium'
    if (flutes(t) > .55) return 'Graphite'
    return 'Satin'
  }
  return 'Pearl'
}

function wing(t, q, face) {
  if (q === radius) return skin(radius, 32, face, true)
  const x = q + .99 * sin(PI * (q - shoulder) / (radius - shoulder)) * t
  const z = mix(at(leading, x), aft(x), edgeFlow(t, q))
  return skin(x, z, face, t === 0 || t === 1)
}

function elevon(t, q) {
  return q > 6.72 && q < 13.72 && t > .759
}

function wingPaint(t, q, face) {
  if (q > 14.9) {
    if (t < .027 || q > 17.59) return 'Titanium'
    if (q < 15.06 || t > .955) return 'Carbon'
    if (q > 15.42 && q < 15.60) return 'Cobalt'
    return 'Graphite'
  }
  if (t < .027) return 'Titanium'
  if (t < .058) return 'Satin'
  if (t > .982) return 'Titanium'
  if (elevon(t, q)) {
    if (t < .764 || q < 6.78 || q > 13.66) return 'Carbon'
    if (q > 10.12 && q < 10.18) return 'Titanium'
    return face > 0 ? 'Satin' : 'Carbon'
  }
  return 'Pearl'
}

function buildHull() {
  const { grid, points, triangles } = loft()
  const core = [0, .18, .36, .48, .66, .84, 1.02, 1.2, 1.4, 1.6, 1.8, 1.88, 1.96, 2.08,
    2.21, 2.32, 2.4, 2.49, 2.56, 2.65, 2.71, 2.88, 3.05, 3.24, 3.42, 3.6, 3.78, 3.96,
    4.08, 4.12, 4.14, 4.32, 4.5, 4.68, 4.86, 5.04, 5.2, 5.32, 5.41, 5.47, 5.5]
  const outer = stations(shoulder, [6.72, 6], [6.78, 1], [10.12, 13], [10.18, 1],
    [13.66, 14], [13.72, 1], [14.9, 6], [15.06, 1], [15.42, 2], [15.60, 1],
    [16.96, 9], [17.59, 7], [17.74, 4], [17.79, 3], [radius, 1])
  const sections = stations(0, [.0008, 1], [.003, 1], [.012, 2], [.027, 2], [.052, 2],
    [.058, 1], [.093, 1], [.098, 1], [.104, 1], [.144, 2], [.15, 1], [.19, 2], [.196, 1],
    [.213, 1], [.236, 1], [.242, 1], [.252, 1], [.261, 1], [.275, 1], [.29, 1], [.311, 1], [.328, 1],
    [.416, 4], [.48, 3], [.493, 1], [.518, 2], [.55, 2], [.59, 2], [.609, 1], [.622, 1], [.632, 1],
    [.64, 1], [.659, 1], [.672, 1], [.682, 1], [.69, 1], [.709, 1], [.722, 1], [.732, 1],
    [.74, 1], [.759, 1], [.764, 1], [.772, 1], [.782, 1], [.79, 1], [.886, 4], [.913, 2], [.955, 3], [.963, 1], [.982, 2], [.993, 2],
    [.998, 1], [.99965, 1], [1, 1])
  for (const face of [1, -1]) {
    grid('Fuselage', bow, core, face,
      (s, q) => forebody(s, q, face), (s, q) => forwardPaint(s, q, face))
    grid('Fuselage', sections, core, face,
      (t, q) => midbody(t, q, face), (t, q) => bodyPaint(t, q, face))
    grid((t, q) => elevon(t, q) ? 'StarboardElevon' : 'StarboardWing', sections, outer, face,
      (t, q) => wing(t, q, face), (t, q) => wingPaint(t, q, face))
  }

  // Fold the surface back into the two recesses. These ribs are part of
  // the shell. There are no open ends or separate overlapping nozzles.
  grid('Exhausts', [0, .061, .095, .13, .18, .215, .33, .36, .38, .415, .48, .52, .585,
    .62, .64, .67, .785, .82, .87, .905, .939, 1], core.filter(x => x >= .36 && x <= 4.14),
    1, (t, x) => {
      const z = aft(x)
      const bottom = skin(x, z, -1, !nozzle(x))[1]
      const top = skin(x, z, 1, !nozzle(x))[1]
      const h = min(t, 1 - t)
      const rib = smooth(.33, .36, h) * smooth(.415, .38, h)
      const depth = .61 * smooth(.095, .215, h) + .074 * sin(PI * t) - .22 * rib
      return [x, mix(top, bottom, t), z - depth * nozzle(x) ** 1.75]
    }, (t, x) => {
      const h = min(t, 1 - t)
      if (h < .061) return 'Titanium'
      if (h < .13 || h > .36 && h < .38) return 'Carbon'
      if (h >= .48 && x > .84 && x < 3.6) return 'Graphite'
      return 'Ceramic'
    })

  // Reflect the indexed half just once. Reuse centreline vertices, reverse
  // the winding on the port side and keep all object transforms positive.
  const mirror = points.map(([x, y, z], i) => x === 0 ? i : points.push([-x, y, z]) - 1)
  const count = triangles.length
  for (let i = 0; i < count; ++i) {
    const [a, b, c, mat, region] = triangles[i]
    const part = region === 'StarboardWing' ? 'PortWing'
      : region === 'StarboardElevon' ? 'PortElevon' : region
    triangles.push([mirror[a], mirror[c], mirror[b], mat, part])
  }
  return { points, triangles }
}

// Both sides of each flexible trailing edge use the same displacement.
// The hinge line and both ends remain fixed. Angles are absolute radians,
// positive down, with no tick or controller attached to the model.
const limit = .21
function bend(x, z) {
  const s = abs(x)
  const span = smooth(7.16, 8.54, s) * smooth(14.16, 12.73, s)
  if (!span) return 0
  const d = z - mix(at(leading, s), aft(s), .77)
  return -Math.tan(limit) * span * max(0, d) * smooth(0, .46, d)
}

function addFlex(T, geometry) {
  const p = geometry.attributes.position, n = geometry.attributes.normal
  const up = new Float32Array(p.count * 3), down = new Float32Array(p.count * 3)
  const dnUp = new Float32Array(p.count * 3), dnDown = new Float32Array(p.count * 3)
  const normal = new T.Vector3(), target = new T.Vector3()
  for (let i = 0; i < p.count; ++i) {
    const x = p.getX(i), z = p.getZ(i)
    const dy = bend(x, z)
    if (!dy) continue
    const offset = 3 * i
    down[offset + 1] = dy
    up[offset + 1] = -dy
    // Inverse transpose of the displacement field's local Jacobian.
    const e = .001
    const dx = (bend(x + e, z) - bend(x - e, z)) / (2 * e)
    const dz = (bend(x, z + e) - bend(x, z - e)) / (2 * e)
    normal.fromBufferAttribute(n, i)
    for (const direction of [1, -1]) {
      const f = direction * normal.y
      target.set(normal.x - dx * f, normal.y, normal.z - dz * f)
        .normalize().sub(normal).toArray(direction > 0 ? dnDown : dnUp, offset)
    }
  }
  const targets = (positive, negative) => [positive, negative].map((data, i) => {
    const attr = new T.BufferAttribute(data, 3)
    attr.name = i === 0 ? 'Down' : 'Up'
    return attr
  })
  geometry.morphTargetsRelative = true
  geometry.morphAttributes.position = targets(down, up)
  geometry.morphAttributes.normal = targets(dnDown, dnUp)
}

function addMeshes(T, nodes, palette) {
  const { points, triangles } = buildHull()
  const p = points.map(v => new T.Vector3(...v))
  const n = normals(T, p, triangles)
  const batches = new Map()
  for (const [a, b, c, mat, part] of triangles) {
    const region = mat === 'Glass' ? 'PanoramicGlazing' : part
    const key = region + '_' + mat
    if (!batches.has(key)) batches.set(key, { region, mat, lookup: new Map(), indices: [] })
    const { lookup, indices } = batches.get(key)
    for (const index of [a, b, c]) {
      if (!lookup.has(index)) lookup.set(index, lookup.size)
      indices.push(lookup.get(index))
    }
  }

  for (const [name, { region, mat, lookup, indices }] of batches) {
    const geometry = new T.BufferGeometry()
    const attribute = vectors => {
      const array = new Float32Array(lookup.size * 3)
      for (const [id, offset] of lookup) vectors[id].toArray(array, 3 * offset)
      return new T.BufferAttribute(array, 3)
    }
    geometry.setAttribute('position', attribute(p))
    geometry.setAttribute('normal', attribute(n))
    geometry.setIndex(indices)
    if (region.endsWith('Elevon')) addFlex(T, geometry)
    geometry.computeBoundingSphere()
    geometry.computeBoundingBox()
    const mesh = new T.Mesh(geometry, palette[mat])
    geometry.name = mesh.name = name
    mesh.castShadow = mesh.receiveShadow = true
    nodes[region].add(mesh)
  }
}

/** Build a completely independent instance with the host's Three.js namespace. */
export function createVehicle(THREE) {
  const T = THREE
  const root = new T.Group()
  root.name = 'HypersonicCruiser'
  function group(parent, name) {
    const g = new T.Group()
    g.name = name
    parent.add(g)
    return g
  }
  const fixed = group(root, 'Static')
  const movable = group(root, 'Movable')
  const anchors = group(root, 'Attachments')
  const nodes = {}
  for (const name of ['Fuselage', 'PanoramicGlazing', 'Exhausts', 'PortWing', 'StarboardWing']) {
    nodes[name] = group(fixed, name)
  }
  const controls = ['PortElevon', 'StarboardElevon']
  for (const name of controls) nodes[name] = group(movable, name)
  const palette = {}
  for (const [name, [color, roughness, metalness, extra]] of Object.entries(materials)) {
    palette[name] = new T.MeshStandardMaterial({ name, color, roughness, metalness, ...extra })
  }
  addMeshes(T, nodes, palette)

  // Empty local markers. Local -Z points aft on the exhaust markers.
  function socket(name, x, y, z, rear = false) {
    const anchor = group(anchors, name)
    anchor.userData.socket = true
    anchor.position.set(x, y, z)
    if (rear) anchor.rotation.y = PI
  }
  const outlet = aft(2.21)
  const y = (skin(2.21, outlet, 1)[1] + skin(2.21, outlet, -1)[1]) * .5
  const tip = skin(radius, 32, 1, true)
  for (const [side, sign] of [['Port', -1], ['Starboard', 1]]) {
    socket(side + 'Exhaust', sign * 2.21, y, outlet + .02, true)
    socket(side + 'Tip', sign * radius, tip[1], tip[2])
  }
  root.userData = {
    id: 'hypersonic-cruiser', label: 'Hypersonic Cruiser', units: 'm',
    axes: { right: '+X', up: '+Y', forward: '-Z' },
    referenceCenter: [0, 0, 0], origin: 'Mid-length datum, centre plane',
    sizeXYZ_m: [35.6, 5.004, 64],
    sockets: anchors.children.map(o => o.name),
    joints: controls.map(name => ({ name, type: 'morph', units: 'rad', limit }))
  }

  function pose(values) {
    const entries = Object.entries(values)
    for (const [name, value] of entries) {
      if (!controls.includes(name) || !Number.isFinite(value)) {
        throw new RangeError('Unknown control or non-finite angle for ' + name)
      }
    }
    for (const [name, angle] of entries) {
      for (const { morphTargetInfluences: w } of nodes[name].children) {
        w[0] = clamp(angle / limit)
        w[1] = clamp(-angle / limit)
      }
    }
  }
  function dispose() {
    for (const node of Object.values(nodes)) {
      for (const mesh of node.children) mesh.geometry.dispose()
    }
    for (const material of Object.values(palette)) material.dispose()
  }
  Object.defineProperty(root, 'vehicle', {
    value: {
      materials: palette,
      pose,
      reset: () => pose({ PortElevon: 0, StarboardElevon: 0 }),
      attachment: name => anchors.children.find(o => o.name === name) ?? null,
      dispose
    }
  })
  root.updateMatrixWorld(true)
  return root
}

export default createVehicle

