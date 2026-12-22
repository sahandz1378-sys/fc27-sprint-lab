// Minimal, dependency-free SVG line chart with a hover crosshair.
const NS = 'http://www.w3.org/2000/svg';
const W = 640, H = 400;
const PAD = { l: 52, r: 18, t: 14, b: 42 };

function niceStep(range, target = 6) {
  const raw = range / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  const step = norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10;
  return step * mag;
}

function ticks(min, max) {
  const step = niceStep(max - min || 1);
  const out = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(+v.toFixed(6));
  return out;
}

function interp(data, x) {
  if (!data.length || x < data[0][0] || x > data[data.length - 1][0]) return null;
  for (let i = 1; i < data.length; i++) {
    const [x0, y0] = data[i - 1], [x1, y1] = data[i];
    if (x1 >= x) return y0 + ((x - x0) / (x1 - x0 || 1)) * (y1 - y0);
  }
  return null;
}

function el(name, attrs = {}, parent) {
  const node = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (parent) parent.append(node);
  return node;
}

/**
 * @param {HTMLElement} container
 * @param {{series:{name:string,color:string,data:[number,number][]}[], xMax:number, yMax:number, yMin?:number,
 *          xLabel:string, yLabel:string, xFmt?:(n:number)=>string, yFmt?:(n:number)=>string, emptyText?:string}} cfg
 */
export function lineChart(container, cfg) {
  const { series, xMax, yMax, yMin = 0, xLabel, yLabel } = cfg;
  const xFmt = cfg.xFmt || ((n) => String(n));
  const yFmt = cfg.yFmt || ((n) => String(n));
  container.replaceChildren();

  if (!series.length) {
    const empty = document.createElement('div');
    empty.className = 'chart-empty';
    empty.textContent = cfg.emptyText || 'Add players to see the curve';
    container.append(empty);
    return;
  }

  const sx = (x) => PAD.l + (x / xMax) * (W - PAD.l - PAD.r);
  const sy = (y) => H - PAD.b - ((y - yMin) / (yMax - yMin || 1)) * (H - PAD.t - PAD.b);

  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${yLabel} against ${xLabel}` });
  const grid = el('g', { class: 'grid' }, svg);
  const axis = el('g', { class: 'axis' }, svg);

  for (const x of ticks(0, xMax)) {
    el('line', { x1: sx(x), x2: sx(x), y1: PAD.t, y2: H - PAD.b }, grid);
    el('text', { x: sx(x), y: H - PAD.b + 16, 'text-anchor': 'middle' }, axis).textContent = xFmt(x);
  }
  for (const y of ticks(yMin, yMax)) {
    el('line', { x1: PAD.l, x2: W - PAD.r, y1: sy(y), y2: sy(y) }, grid);
    el('text', { x: PAD.l - 8, y: sy(y) + 4, 'text-anchor': 'end' }, axis).textContent = yFmt(y);
  }
  el('text', { class: 'axis-label', x: (PAD.l + W - PAD.r) / 2, y: H - 6, 'text-anchor': 'middle' }, svg).textContent = xLabel;
  el('text', { class: 'axis-label', x: 12, y: (PAD.t + H - PAD.b) / 2, 'text-anchor': 'middle',
    transform: `rotate(-90 12 ${(PAD.t + H - PAD.b) / 2})` }, svg).textContent = yLabel;

  const g = el('g', { class: 'series' }, svg);
  for (const s of series) {
    const pts = s.data.filter(([x]) => x <= xMax + 1e-9);
    if (!pts.length) continue;
    const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`).join('');
    el('path', { d, stroke: s.color }, g);
  }

  // Hover crosshair + tooltip
  const cross = el('line', { class: 'cross', y1: PAD.t, y2: H - PAD.b, visibility: 'hidden' }, svg);
  const dots = series.map((s) => el('circle', { r: 4.5, fill: s.color, stroke: '#0b0f14', 'stroke-width': 2, visibility: 'hidden' }, svg));
  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.hidden = true;
  container.append(svg, tip);

  const hide = () => {
    tip.hidden = true;
    cross.setAttribute('visibility', 'hidden');
    dots.forEach((d) => d.setAttribute('visibility', 'hidden'));
  };

  svg.addEventListener('pointermove', (e) => {
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    const x = ((pt.x - PAD.l) / (W - PAD.l - PAD.r)) * xMax;
    if (x < 0 || x > xMax) return hide();
    cross.setAttribute('x1', sx(x));
    cross.setAttribute('x2', sx(x));
    cross.setAttribute('visibility', 'visible');

    tip.replaceChildren();
    const head = document.createElement('div');
    head.innerHTML = `<strong>${xLabel.split(' (')[0]}: ${x.toFixed(2)}</strong>`;
    tip.append(head);
    series.forEach((s, i) => {
      const y = interp(s.data, x);
      if (y == null) return dots[i].setAttribute('visibility', 'hidden');
      dots[i].setAttribute('cx', sx(x));
      dots[i].setAttribute('cy', sy(y));
      dots[i].setAttribute('visibility', 'visible');
      const row = document.createElement('div');
      row.className = 'row';
      const sw = document.createElement('span');
      sw.className = 'sw';
      sw.style.background = s.color;
      row.append(sw, `${s.name}: ${y.toFixed(2)}`);
      tip.append(row);
    });
    const rect = container.getBoundingClientRect();
    tip.style.left = `${Math.min(Math.max(e.clientX - rect.left, 80), rect.width - 80)}px`;
    tip.style.top = `${e.clientY - rect.top}px`;
    tip.hidden = false;
  });
  svg.addEventListener('pointerleave', hide);
}
