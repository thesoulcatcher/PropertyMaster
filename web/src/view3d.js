// A small 3D renderer for the Developer Studio model, written for Propertymaster
// so no 3D library has to be downloaded. The model is plain boxes (floors, walls,
// illustrative furniture), so painting faces back to front on a 2D canvas is
// enough. Units are metres, y is up, x runs across the plan and z runs down it.

const NEAR = 0.05;
const LIGHT = normalize([0.35, 1, 0.55]);

export function normalize(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

// The six faces of a box, each with its four corners and outward normal.
export function boxFaces(box) {
  const [x0, y0, z0] = box.min;
  const [x1, y1, z1] = box.max;
  return [
    { n: [0, 1, 0], p: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]] },
    { n: [0, -1, 0], p: [[x0, y0, z0], [x0, y0, z1], [x1, y0, z1], [x1, y0, z0]] },
    { n: [0, 0, -1], p: [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]] },
    { n: [0, 0, 1], p: [[x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [x1, y0, z1]] },
    { n: [-1, 0, 0], p: [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]] },
    { n: [1, 0, 0], p: [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]] },
  ];
}

// Bounds and centre of everything in the scene.
export function sceneBounds(boxes) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const b of boxes) {
    for (let i = 0; i < 3; i += 1) {
      min[i] = Math.min(min[i], b.min[i]);
      max[i] = Math.max(max[i], b.max[i]);
    }
  }
  if (!boxes.length) return { min: [0, 0, 0], max: [1, 1, 1], centre: [0.5, 0.5, 0.5], size: 1 };
  const centre = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const size = Math.max(max[0] - min[0], max[2] - min[2], max[1] - min[1], 1);
  return { min, max, centre, size };
}

// Orbit camera: circles the centre of the model. yaw turns round it, pitch
// looks down on it (radians), distance is in metres.
export function orbitCamera({ centre, yaw, pitch, distance }) {
  const eye = [
    centre[0] + distance * Math.cos(pitch) * Math.sin(yaw),
    centre[1] + distance * Math.sin(pitch),
    centre[2] + distance * Math.cos(pitch) * Math.cos(yaw),
  ];
  return lookAt(eye, centre);
}

// Walk camera: stands at eye height and looks level, turning by yaw.
export function walkCamera({ position, yaw, pitch = 0 }) {
  const target = [
    position[0] + Math.cos(pitch) * Math.sin(yaw),
    position[1] + Math.sin(pitch),
    position[2] + Math.cos(pitch) * Math.cos(yaw),
  ];
  return lookAt(position, target);
}

export function lookAt(eye, target) {
  const f = normalize(sub(target, eye));
  let r = cross(f, [0, 1, 0]);
  if (Math.hypot(r[0], r[1], r[2]) < 1e-6) r = [1, 0, 0];
  r = normalize(r);
  const u = cross(r, f);
  return { eye, f, r, u };
}

export function toCamera(cam, p) {
  const d = sub(p, cam.eye);
  return [dot(d, cam.r), dot(d, cam.u), dot(d, cam.f)];
}

// Cut away the part of a polygon that sits behind the camera (Sutherland-Hodgman
// against the near plane), so a camera standing inside a room still draws its walls.
export function clipNear(poly, near = NEAR) {
  const out = [];
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const ain = a[2] >= near;
    const bin = b[2] >= near;
    if (ain) out.push(a);
    if (ain !== bin) {
      const t = (near - a[2]) / (b[2] - a[2]);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near]);
    }
  }
  return out;
}

export function project(pc, view) {
  const focal = view.height / (2 * Math.tan(view.fov / 2));
  return [view.width / 2 + (pc[0] / pc[2]) * focal, view.height / 2 - (pc[1] / pc[2]) * focal];
}

function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(Math.min(255, v * k)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

// Turn the scene into painted polygons, furthest first. Floors always go first so
// a wall never disappears under the floor it stands on.
export function buildFrame(items, cam, view) {
  const polys = [];
  for (const item of items) {
    const floor = item.kind === 'floor';
    for (const face of boxFaces(item)) {
      const centre = face.p.reduce((s, q) => [s[0] + q[0] / 4, s[1] + q[1] / 4, s[2] + q[2] / 4], [0, 0, 0]);
      if (dot(face.n, sub(cam.eye, centre)) <= 0) continue;
      const clipped = clipNear(face.p.map((q) => toCamera(cam, q)));
      if (clipped.length < 3) continue;
      const depth = clipped.reduce((s, q) => s + q[2], 0) / clipped.length;
      const light = 0.62 + 0.38 * Math.max(0, dot(face.n, LIGHT));
      polys.push({ floor, depth, fill: shade(item.colour, light), pts: clipped.map((q) => project(q, view)) });
    }
  }
  polys.sort((a, b) => (a.floor !== b.floor ? (a.floor ? -1 : 1) : b.depth - a.depth));
  return polys;
}

// Colours for each part, from the Propertymaster brand palette.
export const PART_COLOURS = { floor: '#e5d3b3', wall: '#f7f5f0', furniture: '#1b998b' };

export function sceneItems(model, furniture = []) {
  const items = model.boxes.map((b) => {
    const kind = b.part === 'floor' ? 'floor' : 'wall';
    return { ...b, kind, colour: PART_COLOURS[kind] };
  });
  for (const f of furniture) items.push({ ...f, kind: 'furniture', colour: PART_COLOURS.furniture });
  return items;
}

export function drawFrame(ctx, polys, { edge }) {
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1;
  ctx.strokeStyle = edge;
  for (const p of polys) {
    ctx.beginPath();
    ctx.moveTo(p.pts[0][0], p.pts[0][1]);
    for (let i = 1; i < p.pts.length; i += 1) ctx.lineTo(p.pts[i][0], p.pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = p.fill;
    ctx.fill();
    ctx.stroke();
  }
}

// Screen position of a point, or null when it is behind the camera.
export function screenPoint(cam, view, p) {
  const pc = toCamera(cam, p);
  return pc[2] < NEAR ? null : project(pc, view);
}
