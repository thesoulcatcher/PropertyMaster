import { Fragment, useEffect, useMemo, useState } from 'react';
import { get, post, money, pct } from '../api.js';
import { Field, Notice, NationSelect, Source, SvgBox, useLoad, Loading } from '../ui.jsx';
import { lineChart, heatGrid, choropleth } from '../../../src/area/charts.js';

// Each calculator: its inputs (name, label, kind, default) and the figures to show.
const CALCS = {
  'purchase-tax': {
    title: 'Purchase tax',
    intro: 'LBTT in Scotland, LTT in Wales, SDLT in England and Northern Ireland.',
    inputs: [['price', 'Purchase price (pounds)', 'money', 200000], ['additionalDwelling', 'This is an additional home (second home or buy to let)', 'bool', false]],
    show: (r) => [['Tax', money(r.tax)], ['Effective rate', pct(r.effectiveRate)], ['Which tax', r.taxName], ...(r.surchargeApplied ? [['Surcharge', r.surchargeLabel]] : [])],
  },
  deal: {
    title: 'Deal calculator',
    intro: 'Purchase costs by nation, yields, monthly cashflow and exit profit.',
    inputs: [
      ['price', 'Purchase price', 'money', 150000],
      ['additionalDwelling', 'This is an additional home', 'bool', true],
      ['monthlyRent', 'Monthly rent', 'money', 900],
      ['purchaseFees', 'Purchase fees (legal, survey, other)', 'money', 2500],
      ['refurb', 'Refurbishment', 'money', 10000],
      ['annualRunningCosts', 'Annual running costs', 'money', 2400],
      ['monthlyMortgage', 'Monthly mortgage payment', 'money', 450],
      ['exitValue', 'Exit value', 'money', 185000],
    ],
  },
  refinance: {
    title: 'Refinance test',
    intro: 'How much a lender might lend, by loan to value and interest cover. The lower one wins. Your broker has the lender’s real figures.',
    nation: false,
    inputs: [
      ['value', 'Property value after works', 'money', 185000],
      ['currentLoan', 'Current loan', 'money', 100000],
      ['monthlyRent', 'Monthly rent', 'money', 900],
      ['maxLtv', 'Maximum loan to value (for example 0.75 for 75%)', 'number', 0.75],
      ['minIcr', 'Minimum interest cover (for example 1.25)', 'number', 1.25],
      ['stressRate', 'Stress test rate (for example 0.055 for 5.5%)', 'number', 0.055],
    ],
  },
  auction: {
    title: 'Auction maximum bid',
    intro: 'The highest bid that keeps your target profit, after the buyer’s premium, purchase tax and fees.',
    inputs: [
      ['gdv', 'Value once done (GDV)', 'money', 200000],
      ['targetProfit', 'Target profit', 'money', 25000],
      ['premiumRate', 'Buyer’s premium rate (for example 0.02 for 2%)', 'number', 0.02],
      ['fixedFees', 'Fixed fees (legal pack, admin)', 'money', 1500],
      ['refurb', 'Refurbishment', 'money', 20000],
      ['sellingCostRate', 'Selling costs as a share of GDV', 'number', 0.03],
      ['additionalDwelling', 'This is an additional home', 'bool', true],
    ],
  },
};

function flatten(obj, prefix = '') {
  const out = [];
  for (const [k, v] of Object.entries(obj || {})) {
    if (['inputs', 'formulas', 'assumptions', 'breakdown', 'purchaseTax', 'note', 'source', 'asOf', 'checkedOn', 'ratesFrom', 'verified'].includes(k)) continue;
    if (typeof v === 'number') out.push([prefix + k, Math.abs(v) < 5 && !Number.isInteger(v) ? pct(v) : money(v)]);
    else if (typeof v === 'boolean') out.push([prefix + k, v ? 'Yes' : 'No']);
    else if (typeof v === 'string' && v.length < 80) out.push([prefix + k, v]);
  }
  return out;
}

function words(key) {
  return key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
}

function Calculator({ id }) {
  const def = CALCS[id];
  const init = Object.fromEntries(def.inputs.map(([k, , , d]) => [k, d]));
  const [values, setValues] = useState({ ...init, nation: 'scotland' });
  const [result, setResult] = useState(null);
  const [err, setErr] = useState(null);
  const run = async (e) => {
    e.preventDefault();
    setErr(null);
    setResult(null);
    const body = { ...values };
    for (const [k, , kind] of def.inputs) {
      if (kind !== 'bool') body[k] = values[k] === '' ? '' : Number(values[k]);
    }
    if (def.nation === false) delete body.nation;
    try {
      setResult(await post(`/calc/${id}`, body));
    } catch (e2) {
      setErr(e2.message);
    }
  };
  const tax = result && (result.purchaseTax && typeof result.purchaseTax === 'object' ? result.purchaseTax : result.taxName ? result : null);
  const rows = result ? (def.show ? def.show(result) : flatten(result).map(([k, v]) => [words(k), v])) : [];
  return (
    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
      <form className="card" onSubmit={run}>
        <p className="small muted">{def.intro}</p>
        {def.nation === false ? null : <Field label="Where the property is"><NationSelect value={values.nation} onChange={(v) => setValues({ ...values, nation: v })} /></Field>}
        {def.inputs.map(([k, label, kind]) =>
          kind === 'bool' ? (
            <label key={k} className="check"><input type="checkbox" checked={values[k]} onChange={(e) => setValues({ ...values, [k]: e.target.checked })} /> <span>{label}</span></label>
          ) : (
            <Field key={k} label={label}><input inputMode="decimal" value={values[k]} onChange={(e) => setValues({ ...values, [k]: e.target.value })} /></Field>
          ),
        )}
        <button className="btn" type="submit">Work it out</button>
      </form>
      <div className="card result">
        <Notice kind="warn">{err}</Notice>
        {!result && !err ? <p className="muted">Fill in the figures and press Work it out. A blank, zero or absurd input is refused with a reason, never turned into a number.</p> : null}
        {result ? (
          <div className="stack">
            <dl>{rows.map(([k, v], i) => <Fragment key={`${k}-${i}`}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>
            {result.formulas ? <><h3>How it was worked out</h3><ul className="small">{Object.values(result.formulas).map((f) => <li key={f}>{f}</li>)}</ul></> : null}
            {result.assumptions ? <><h3>Assumptions</h3><ul className="small">{result.assumptions.map((a) => <li key={a}>{a}</li>)}</ul></> : null}
            {tax ? <Source href={tax.source}>{tax.note}</Source> : null}
            <p className="small muted">Arithmetic on your figures, not advice. Confirm tax with your accountant on your facts.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function HmoCheck() {
  const [nation, setNation] = useState('scotland');
  const [households, setHouseholds] = useState(3);
  const [rooms, setRooms] = useState([{ name: 'Room 1', areaM2: 9, occupants: 1 }, { name: 'Room 2', areaM2: 7, occupants: 1 }, { name: 'Room 3', areaM2: 11, occupants: 2 }]);
  const [r, setR] = useState(null);
  const [err, setErr] = useState(null);
  const run = async () => {
    setErr(null);
    try {
      setR(await post('/calc/hmo', { nation, households: Number(households), rooms: rooms.map((x) => ({ ...x, areaM2: Number(x.areaM2), occupants: Number(x.occupants) })) }));
    } catch (e) {
      setErr(e.message);
    }
  };
  return (
    <div className="card stack">
      <div className="row">
        <div style={{ minWidth: 200 }}><Field label="Nation"><NationSelect value={nation} onChange={setNation} /></Field></div>
        <div style={{ width: 160 }}><Field label="Households"><input inputMode="numeric" value={households} onChange={(e) => setHouseholds(e.target.value)} /></Field></div>
      </div>
      {rooms.map((room, i) => (
        <div className="row" key={i}>
          <input style={{ maxWidth: 160 }} aria-label="Room name" value={room.name} onChange={(e) => setRooms(rooms.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
          <input style={{ maxWidth: 120 }} aria-label="Area in square metres" inputMode="decimal" value={room.areaM2} onChange={(e) => setRooms(rooms.map((x, j) => (j === i ? { ...x, areaM2: e.target.value } : x)))} />
          <select style={{ maxWidth: 140 }} aria-label="Sleeping" value={room.occupants} onChange={(e) => setRooms(rooms.map((x, j) => (j === i ? { ...x, occupants: Number(e.target.value) } : x)))}>
            <option value={1}>1 person</option>
            <option value={2}>2 people</option>
          </select>
        </div>
      ))}
      <div className="row">
        <button className="btn secondary" type="button" onClick={() => setRooms([...rooms, { name: `Room ${rooms.length + 1}`, areaM2: 8, occupants: 1 }])}>Add a room</button>
        <button className="btn" type="button" onClick={run}>Check</button>
      </div>
      <Notice kind="warn">{err}</Notice>
      {r ? (
        <div className="stack">
          <p><strong>Licence needed: {r.mandatoryLicenceNeeded === null ? 'check with the council' : r.mandatoryLicenceNeeded ? 'yes' : 'not by the national threshold'}</strong></p>
          {r.failingRooms.length ? <Notice kind="warn">Below the minimum size: {r.failingRooms.join(', ')}.</Notice> : null}
          <Source href={r.source}>{r.note}</Source>
        </div>
      ) : null}
    </div>
  );
}

export function CalculatorsPage() {
  const [tab, setTab] = useState('purchase-tax');
  return (
    <div className="stack">
      <h1>Calculators</h1>
      <div className="tabs" role="tablist">
        {[...Object.entries(CALCS).map(([id, d]) => [id, d.title]), ['hmo', 'HMO rooms']].map(([id, title]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{title}</button>
        ))}
      </div>
      {tab === 'hmo' ? <HmoCheck /> : <Calculator key={tab} id={tab} />}
    </div>
  );
}

// EXAMPLE figures only, made up to show how the charts read. No real area data is
// loaded yet; the sources below are where it will come from.
const EXAMPLE_SERIES = ['2021', '2022', '2023', '2024', '2025'].map((y, i) => ({ label: y, value: 150000 + i * 6500 + (i === 3 ? -4000 : 0) }));
const EXAMPLE_AREAS = [
  ['Example North', 0.051], ['Example Central', 0.024], ['Example East', 0.006], ['Example South', -0.012],
  ['Example West', -0.034], ['Example Coast', 0.038], ['Example Hills', -0.002], ['Example Town', 0.017],
];

function chartMode() {
  const chosen = document.documentElement.getAttribute('data-theme');
  const dark = chosen === 'dark' || (!chosen && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  return dark ? 'dark' : 'light';
}

function ExampleCharts({ mode }) {
  const line = useMemo(() => lineChart({ title: 'EXAMPLE: average sold price, Example Town', points: EXAMPLE_SERIES, source: 'Example data only, not real prices', mode }), [mode]);
  const heat = useMemo(() => heatGrid({ title: 'EXAMPLE: change in sold prices over one year', cells: EXAMPLE_AREAS.map(([name, value]) => ({ name, value })), source: 'Example data only, not real prices', mode }), [mode]);
  return (
    <>
      <Notice kind="warn">These charts show EXAMPLE figures so you can see how they read. Real area data is not loaded yet.</Notice>
      <h2>Price over time</h2>
      <SvgBox svg={line} label="Example line chart of average sold price" />
      <h2>Rises and falls by area</h2>
      <SvgBox svg={heat} label="Example heat map of one-year price change" />
    </>
  );
}

const GROUPS = [['scotland', 'Scotland'], ['england', 'England'], ['wales', 'Wales'], ['northern_ireland', 'Northern Ireland']];

// One point a year, in the same month as the latest figure, for the last 11 years.
function yearlyPoints(series) {
  const last = series[series.length - 1];
  const month = last.date.slice(5);
  return series.filter((p) => p.date.slice(5) === month).slice(-11).map((p) => ({ label: p.date.slice(0, 4), value: p.averagePrice }));
}

function RealCharts({ status, mode }) {
  const [q, setQ] = useState('');
  const [code, setCode] = useState(null);
  const [group, setGroup] = useState('scotland');
  const [years, setYears] = useState(1);
  const areas = useLoad(() => get(`/area/hpi/areas?q=${encodeURIComponent(q)}`), [q]);
  useEffect(() => {
    const list = areas.data?.areas || [];
    if (list.length && !list.some((a) => a.code === code)) setCode(list[0].code);
  }, [areas.data, code]);
  const trend = useLoad(() => (code ? get(`/area/hpi/trend/${code}`) : Promise.resolve(null)), [code]);
  const change = useLoad(() => get(`/area/hpi/change?group=${group}&years=${years}`), [group, years]);
  const sourceLine = `UK House Price Index, HM Land Registry, published ${status.published || 'date not recorded'}`;
  const line = useMemo(() => (trend.data ? lineChart({ title: `Average sold price, ${trend.data.region}`, points: yearlyPoints(trend.data.series), source: sourceLine, mode }) : null), [trend.data, mode, sourceLine]);
  const heat = useMemo(() => (change.data?.cells?.length ? heatGrid({ title: `Change in average sold prices over ${years === 1 ? 'one year' : 'five years'}`, cells: change.data.cells.map((c) => ({ name: c.name, value: c.value })), source: sourceLine, mode }) : null), [change.data, years, mode, sourceLine]);
  const mapData = useLoad(() => get(`/area/map?group=${group}&years=${years}`), [group, years]);
  const map = useMemo(() => (mapData.data?.loaded && mapData.data.geojson.features.length ? choropleth({ title: `Change in average sold prices over ${years === 1 ? 'one year' : 'five years'}, by council area`, geojson: mapData.data.geojson, values: mapData.data.values, source: sourceLine, mode, width: 520, height: 620 }) : null), [mapData.data, years, mode, sourceLine]);
  return (
    <>
      <Notice kind="info">{status.basis} Figures to {status.latestMonth}, published {status.published || 'date not recorded'}.</Notice>
      <h2>Price over time</h2>
      <div className="row">
        <Field label="Find an area"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="For example Edinburgh" /></Field>
        <Field label="Area">
          <select value={code || ''} onChange={(e) => setCode(e.target.value)}>
            {(areas.data?.areas || []).map((a) => <option key={a.code} value={a.code}>{a.region}</option>)}
          </select>
        </Field>
      </div>
      {line ? <SvgBox svg={line} label={`Line chart of average sold price in ${trend.data.region}`} /> : null}
      {trend.data ? (
        <p className="small">
          {trend.data.region}: {money(trend.data.latest.averagePrice)} in {trend.data.latest.date}.
          {trend.data.oneYear ? ` Over one year (${trend.data.oneYear.from} to ${trend.data.oneYear.to}): ${pct(trend.data.oneYear.change)}.` : ''}
          {trend.data.fiveYear ? ` Over five years: ${pct(trend.data.fiveYear.change)}.` : ''}
        </p>
      ) : null}
      <h2>Rises and falls by area</h2>
      <div className="row">
        <Field label="Nation">
          <select value={group} onChange={(e) => setGroup(e.target.value)}>{GROUPS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </Field>
        <Field label="Over">
          <select value={years} onChange={(e) => setYears(Number(e.target.value))}><option value={1}>One year</option><option value={5}>Five years</option></select>
        </Field>
      </div>
      {heat ? <SvgBox svg={heat} label={`Heat map of price change by area, ${change.data.label}`} /> : null}
      <h2>Map by council area</h2>
      {map ? (
        <>
          <SvgBox svg={map} label={`Map of price change by council area, ${GROUPS.find(([v]) => v === group)[1]}`} />
          <p className="small muted">Point at an area to see its name and figure.{mapData.data.missing.length ? ` No price figures for: ${mapData.data.missing.join(', ')} (counted with a neighbouring area in the price index).` : ''}</p>
          <p className="small muted">{mapData.data.attribution[1]}</p>
        </>
      ) : mapData.data ? <p className="small muted">The council area map appears once the boundary shapes are loaded.</p> : null}
      <Source href={status.sourceUrl}>{status.attribution}</Source>
    </>
  );
}

function CrimeSection({ mode }) {
  const [nation, setNation] = useState('scotland');
  const data = useLoad(() => get(`/area/crime-map?group=${nation}`), [nation]);
  const d = data.data;
  const svg = useMemo(() => (d?.loaded && d.available && Object.keys(d.values).length
    ? choropleth({ title: `Crimes recorded per 1,000 residents, ${d.source.period}`, geojson: d.geojson, values: d.values, kind: 'sequential', source: d.source.title, mode, width: 520, height: 620 })
    : null), [d, mode]);
  return (
    <>
      <h2>Crime by council area</h2>
      <Field label="Nation">
        <select value={nation} onChange={(e) => setNation(e.target.value)}>{GROUPS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </Field>
      {d && !d.loaded ? <p className="small muted">Crime figures are not loaded yet.</p> : null}
      {d?.loaded && !d.available ? <Notice kind="info">Northern Ireland: {d.reason}</Notice> : null}
      {svg ? (
        <>
          <SvgBox svg={svg} label={`Map of crimes recorded per 1,000 residents by council area, ${d.source.period}`} />
          <p className="small">{d.basis} Darker means more crime recorded per resident. Point at an area to see its name and figure.</p>
          {d.missing.length ? <p className="small muted">No figure published for: {d.missing.join(', ')}.</p> : null}
          {d.notes.length ? (
            <details className="small"><summary>Notes on {d.notes.length} areas</summary><ul>{d.notes.map((n) => <li key={n}>{n}</li>)}</ul></details>
          ) : null}
          <Source href={d.source.url}>{d.source.attribution} {d.source.title}, published {d.source.published}. Population: {d.source.population}.</Source>
        </>
      ) : null}
    </>
  );
}

const FLOOD_LEVELS = [['high', 'High'], ['medium', 'Medium'], ['low', 'Low'], ['not_assessed', 'Not assessed']];

function FloodSection() {
  const [nation, setNation] = useState('scotland');
  const [level, setLevel] = useState('');
  const [result, setResult] = useState(null);
  const [err, setErr] = useState(null);
  const sources = useLoad(() => get('/area/sources'), []);
  const ids = { scotland: 'sepa-flood', england: 'ea-flood', wales: 'nrw-flood', northern_ireland: 'rivers-agency-flood' };
  const src = sources.data?.sources.find((s) => s.id === ids[nation]);
  const record = async (v) => {
    setLevel(v);
    setErr(null);
    setResult(null);
    if (!v) return;
    try {
      setResult(await post('/area/flood', { nation, level: v, checkedOn: new Date().toISOString().slice(0, 10) }));
    } catch (e) {
      setErr(e.message);
    }
  };
  return (
    <>
      <h2>Flood risk</h2>
      <p className="small">Each nation’s flood body has its own official checker. Look the address up there, then note the result here so it is kept with its source and date.</p>
      <div className="row">
        <Field label="Nation">
          <select value={nation} onChange={(e) => { setNation(e.target.value); setLevel(''); setResult(null); }}>{GROUPS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </Field>
        <Field label="Result shown by the checker">
          <select value={level} onChange={(e) => record(e.target.value)}>
            <option value="">Choose after checking</option>
            {FLOOD_LEVELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
      </div>
      {src ? <p><a className="btn secondary" href={src.checker} target="_blank" rel="noreferrer noopener">Open {src.checkerName}</a></p> : null}
      {src ? <p className="small muted">{src.wording}</p> : null}
      <Notice kind="warn">{err}</Notice>
      {result ? (
        <div className="card small">
          <p><strong>{result.label}</strong> ({result.floodType} flooding), noted {result.checkedOn}.</p>
          {result.lowRiskNote ? <p>{result.lowRiskNote}</p> : null}
          <p className="muted">{result.wording}</p>
        </div>
      ) : null}
    </>
  );
}

export function AreaPage() {
  const sources = useLoad(() => get('/area/sources'), []);
  const status = useLoad(() => get('/area/hpi/status'), []);
  const mode = chartMode();
  return (
    <div className="stack">
      <h1>Area maps</h1>
      {status.data?.loaded ? <RealCharts status={status.data} mode={mode} /> : status.data ? <ExampleCharts mode={mode} /> : null}
      <p className="small muted">Teal shows rises, clay shows falls, grey shows little change. Each area also shows its figure in words.</p>
      <CrimeSection mode={mode} />
      <FloodSection />
      <h2>Where the data comes from</h2>
      <Loading state={sources}>
        {(d) => (
          <div className="stack">
            <div className="table-wrap">
              <table>
                <thead><tr><th scope="col">Source</th><th scope="col">Covers</th><th scope="col">Level</th><th scope="col">Licence</th></tr></thead>
                <tbody>
                  {d.sources.map((s) => (
                    <tr key={s.id}>
                      <td><a href={s.url} target="_blank" rel="noreferrer noopener">{s.name}</a><div className="small muted">{s.wording}</div></td>
                      <td>{s.kind}, {s.nation.replace(/_/g, ' ')}</td>
                      <td>{s.level}</td>
                      <td className="small">{s.licence}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="small">Never used: {d.blocked.map((b) => b.name).join(', ')}.</p>
            <p className="small muted">{d.disclaimer}</p>
          </div>
        )}
      </Loading>
    </div>
  );
}
