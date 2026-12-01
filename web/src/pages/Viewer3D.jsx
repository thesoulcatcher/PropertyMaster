import { useEffect, useMemo, useRef, useState } from 'react';
import { buildFrame, drawFrame, orbitCamera, sceneBounds, sceneItems, screenPoint, walkCamera } from '../view3d.js';

const FOV = (60 * Math.PI) / 180;
const WALK_FOV = (72 * Math.PI) / 180;
const STEP = Math.PI / 12;

// In each room the walkthrough stands near the near wall, looking back across the
// room towards the furniture, so the first view shows the whole room rather than one wall close up.
function standingPoint(stop, rooms) {
  const r = rooms.find((x) => x.name === stop.room);
  if (!r) return stop.position;
  return [r.x + r.w / 2, stop.position[1], r.y + r.d - Math.min(0.45, r.d * 0.15)];
}

function cssVar(name, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

// The 3D viewer. "orbit" circles the whole model from outside; "walk" stands in
// each room at eye height. Drag to turn, or use the buttons or arrow keys.
export function Viewer3D({ model, walk, mode }) {
  const wrap = useRef(null);
  const canvas = useRef(null);
  const drag = useRef(null);
  const [width, setWidth] = useState(640);
  const [furnished, setFurnished] = useState(false);
  const [stop, setStop] = useState(0);
  const bounds = useMemo(() => sceneBounds(model.boxes), [model]);
  const [orbit, setOrbit] = useState({ yaw: Math.PI / 5, pitch: 0.75, distance: bounds.size * 1.15 });
  const [look, setLook] = useState({ yaw: 0, pitch: -0.08 });

  const walkData = walk ? (furnished ? walk.full : walk.bare) : null;
  const items = useMemo(() => sceneItems(model, mode === 'walk' && walkData ? walkData.furniture : []), [model, mode, walkData]);
  const height = Math.round(Math.min(Math.max(width * 0.62, 260), 520));
  const stops = walkData?.stops || [];
  const here = stops[stop] || null;

  useEffect(() => {
    const el = wrap.current;
    if (!el) return undefined;
    // Measure the space the viewer sits in (not the canvas itself), on any change
    // of layout or window size, so the picture always fits the screen.
    const box = el.parentElement || el;
    const measure = () => setWidth(Math.max(280, Math.floor(box.clientWidth)));
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    window.addEventListener('resize', measure);
    measure();
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(width * dpr);
    c.height = Math.round(height * dpr);
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = cssVar('--surface-2', '#efebe2');
    ctx.fillRect(0, 0, width, height);
    const view = { width, height, fov: mode === 'walk' ? WALK_FOV : FOV };
    const cam = mode === 'walk' && here
      ? walkCamera({ position: standingPoint(here, model.rooms), yaw: Math.PI + look.yaw, pitch: look.pitch })
      : orbitCamera({ centre: [bounds.centre[0], 0, bounds.centre[2]], ...orbit });
    drawFrame(ctx, buildFrame(items, cam, view), { edge: 'rgba(43,45,66,0.35)' });
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    if (mode !== 'walk') {
      for (const r of model.rooms) {
        const s = screenPoint(cam, view, [r.x + r.w / 2, 0.05, r.y + r.d / 2]);
        if (!s) continue;
        ctx.fillStyle = 'rgba(247,245,240,0.85)';
        const w = ctx.measureText(r.name).width + 10;
        ctx.fillRect(s[0] - w / 2, s[1] - 10, w, 18);
        ctx.fillStyle = '#14213d';
        ctx.fillText(r.name, s[0], s[1] + 4);
      }
    }
    ctx.textAlign = 'right';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(200,85,61,0.9)';
    ctx.fillText('DRAFT: not for building', width - 10, height - 10);
  }, [width, height, items, mode, orbit, look, here, bounds, model]);

  const turn = (dYaw, dPitch) => {
    if (mode === 'walk') {
      setLook((l) => ({ yaw: l.yaw - dYaw, pitch: Math.max(-0.6, Math.min(0.6, l.pitch + dPitch)) }));
    } else {
      setOrbit((o) => ({ ...o, yaw: o.yaw + dYaw, pitch: Math.max(0.12, Math.min(1.5, o.pitch + dPitch)) }));
    }
  };
  const zoom = (k) => setOrbit((o) => ({ ...o, distance: Math.max(bounds.size * 0.6, Math.min(bounds.size * 4, o.distance * k)) }));
  const reset = () => {
    setOrbit({ yaw: Math.PI / 5, pitch: 0.75, distance: bounds.size * 1.15 });
    setLook({ yaw: 0, pitch: -0.08 });
  };

  const onPointerDown = (e) => {
    drag.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e) => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x;
    const dy = e.clientY - drag.current.y;
    drag.current = { x: e.clientX, y: e.clientY };
    const k = mode === 'walk' ? -1 : 1;
    turn(k * dx * 0.01, dy * 0.01 * (mode === 'walk' ? -1 : 1));
  };
  const onPointerUp = () => {
    drag.current = null;
  };
  const onKey = (e) => {
    const map = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] };
    if (map[e.key]) {
      e.preventDefault();
      turn(...map[e.key]);
    } else if (mode !== 'walk' && (e.key === '+' || e.key === '=')) zoom(0.85);
    else if (mode !== 'walk' && e.key === '-') zoom(1.18);
  };

  const label = mode === 'walk'
    ? `3D walkthrough, standing in ${here ? here.room : 'the first room'}. ${walkData ? walkData.label : ''}`
    : `3D model of ${model.rooms.length} rooms: ${model.rooms.map((r) => r.name).join(', ')}. ${model.label}`;

  return (
    <div className="stack viewer3d" ref={wrap}>
      <canvas
        ref={canvas}
        style={{ width: `${width}px`, height: `${height}px`, maxWidth: '100%', touchAction: 'none', borderRadius: 'var(--radius)', border: '1px solid var(--border)', cursor: 'grab' }}
        tabIndex={0}
        role="img"
        aria-label={label}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKey}
      />
      <div className="row" role="group" aria-label="Viewer controls">
        <button className="btn secondary" type="button" onClick={() => turn(-STEP, 0)}>Turn left</button>
        <button className="btn secondary" type="button" onClick={() => turn(STEP, 0)}>Turn right</button>
        {mode === 'walk' ? (
          <>
            <button className="btn secondary" type="button" disabled={stop === 0} onClick={() => { setStop(stop - 1); setLook({ yaw: 0, pitch: -0.08 }); }}>Previous room</button>
            <button className="btn secondary" type="button" disabled={stop >= stops.length - 1} onClick={() => { setStop(stop + 1); setLook({ yaw: 0, pitch: -0.08 }); }}>Next room</button>
            <label className="row small" style={{ gap: 6 }}>
              <input type="checkbox" checked={furnished} onChange={(e) => setFurnished(e.target.checked)} /> Show illustrative furniture
            </label>
          </>
        ) : (
          <>
            <button className="btn secondary" type="button" onClick={() => turn(0, 0.15)}>Look from higher</button>
            <button className="btn secondary" type="button" onClick={() => turn(0, -0.15)}>Look from lower</button>
            <button className="btn secondary" type="button" onClick={() => zoom(0.85)}>Closer</button>
            <button className="btn secondary" type="button" onClick={() => zoom(1.18)}>Further</button>
          </>
        )}
        <button className="btn secondary" type="button" onClick={reset}>Reset view</button>
      </div>
      <p className="small muted">
        {mode === 'walk'
          ? `Room ${Math.min(stop + 1, stops.length)} of ${stops.length}: ${here ? here.room : ''}. Drag the picture or use the arrow keys to look around.`
          : 'Drag the picture or use the arrow keys to turn the model; plus and minus move closer and further.'}
      </p>
      {mode === 'walk' && furnished && walkData ? <p className="small muted">{walkData.label}</p> : null}
    </div>
  );
}
