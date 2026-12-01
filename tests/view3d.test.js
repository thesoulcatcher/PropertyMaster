// The Studio 3D viewer's maths: cameras, clipping and painting order.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { floorplanModel, walkthrough } from '../src/core/studio.js';
import {
  boxFaces, buildFrame, clipNear, lookAt, orbitCamera, sceneBounds, sceneItems, screenPoint, toCamera, walkCamera,
} from '../web/src/view3d.js';

const rooms = [
  { name: 'Kitchen', type: 'kitchen', x: 0, y: 0, w: 4, d: 3 },
  { name: 'Living room', type: 'living', x: 4, y: 0, w: 5, d: 4 },
];
const view = { width: 640, height: 400, fov: Math.PI / 3 };

test('a box has six faces with outward normals', () => {
  const faces = boxFaces({ min: [0, 0, 0], max: [1, 2, 3] });
  assert.equal(faces.length, 6);
  for (const f of faces) {
    const c = f.p.reduce((s, q) => s.map((v, i) => v + q[i] / 4), [0, 0, 0]);
    const out = c.map((v, i) => v + f.n[i] * 0.1);
    const inside = out[0] > 0 && out[0] < 1 && out[1] > 0 && out[1] < 2 && out[2] > 0 && out[2] < 3;
    assert.equal(inside, false, `normal ${f.n} points into the box`);
  }
});

test('the camera sees the point it looks at in the middle of the picture', () => {
  const cam = lookAt([0, 5, 10], [0, 0, 0]);
  const s = screenPoint(cam, view, [0, 0, 0]);
  assert.ok(Math.abs(s[0] - 320) < 1e-6 && Math.abs(s[1] - 200) < 1e-6);
  assert.equal(screenPoint(cam, view, [0, 10, 20]), null, 'a point behind the camera is not drawn');
});

test('the plan is not mirrored: seen from above, across runs right and down runs down', () => {
  const cam = orbitCamera({ centre: [0, 0, 0], yaw: 0, pitch: Math.PI / 2 - 0.001, distance: 10 });
  const a = screenPoint(cam, view, [1, 0, 0]);
  const b = screenPoint(cam, view, [0, 0, 1]);
  assert.ok(a[0] > 320, 'positive across appears to the right');
  assert.ok(b[1] > 200, 'positive down appears lower on the screen');
});

test('clipping keeps only what is in front of the camera', () => {
  const poly = [[-1, 0, -1], [1, 0, -1], [1, 0, 1], [-1, 0, 1]];
  const out = clipNear(poly, 0.05);
  assert.ok(out.length >= 3);
  for (const p of out) assert.ok(p[2] >= 0.05 - 1e-9);
  assert.equal(clipNear([[0, 0, -2], [1, 0, -2], [1, 1, -2]]).length, 0);
});

test('orbit view draws the whole model with floors painted first', () => {
  const model = floorplanModel(rooms);
  const b = sceneBounds(model.boxes);
  const cam = orbitCamera({ centre: b.centre, yaw: 0.6, pitch: 0.75, distance: b.size * 1.6 });
  const polys = buildFrame(sceneItems(model), cam, view);
  assert.ok(polys.length > 0);
  const firstWall = polys.findIndex((p) => !p.floor);
  assert.ok(polys.slice(firstWall).every((p) => !p.floor), 'no floor painted over a wall');
  for (let i = firstWall + 1; i < polys.length; i += 1) assert.ok(polys[i - 1].depth >= polys[i].depth, 'walls painted far to near');
});

test('walkthrough camera stands inside each room and still sees its walls', () => {
  const model = floorplanModel(rooms);
  const walk = walkthrough(rooms, { furnished: true });
  const cam = walkCamera({ position: walk.stops[1].position, yaw: 0 });
  assert.ok(toCamera(cam, walk.stops[1].position).every((v) => Math.abs(v) < 1e-9));
  const polys = buildFrame(sceneItems(model, walk.furniture), cam, view);
  assert.ok(polys.some((p) => !p.floor), 'walls in view from inside the room');
  assert.ok(sceneItems(model, walk.furniture).some((i) => i.kind === 'furniture'));
});
