// The phone on the front page: a made-up job on a made-up map, drawn like the app's Map and Job pages.
{
  const box = document.getElementById('demo');
  const H = [
    { d: '120 m', by: '120 m by road, under 1 min', from: 'Vicmap, checked Aug 2026. Check it works.', map: [232, 112], close: [226, 52] },
    { d: '260 m', by: '260 m by road, 1 min', from: 'Vicmap, checked Mar 2025. Check it works.', map: [84, 236], close: [74, 146] },
  ];
  const V = {
    map: { h: 420, job: [158, 190], way: ['M158 190V112H232', 'M158 190V236H84'], roads: 'M158-10V470M-10 112H340M-10 236H340M60-10V470M266-10V236M-10 330H340' },
    close: { h: 190, job: [150, 112], way: ['M150 112V52H226', 'M150 112V146H74'], roads: 'M150-10V210M-10 52H340M-10 146H340' },
  };
  const ROWS = [['Water', 'Hydrant 120 m', '260 m next'], ['Roads', 'Sealed, nothing flagged', '2 gates mapped within 2 km'], ['Conditions', 'NW 24 km/h, gusts 38', 'SW change about 16:10'], ['Fires nearby', 'None within 5 km', 'CFA, loaded 2 min ago']];
  let page = 'map', on = null;
  const line = (d, c, w, x = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" ${x}/>`;
  const map = () => {
    const v = V[page];
    return `<div class="map ${page}"><svg class="land" viewBox="0 0 328 ${v.h}" preserveAspectRatio="xMinYMin slice" aria-hidden="true">${line(v.roads, '#70767b', 9)}${v.way.map((d, i) => (on === i ? line(d, '#efefef', 10) + line(d, '#34d1bf', 6) : line(d, '#070707', 7) + line(d, '#34d1bf', 3.5, 'stroke-dasharray="5 4"'))).join('')}</svg>
${H.map((h, i) => `<button class="hy" data-h="${i}" aria-pressed="${on === i}" aria-label="Hydrant ${i + 1}, ${h.by}" data-at="${h[page]}"><i>${i + 1}</i>${h.d}</button>`).join('')}
<div class="pin" data-at="${v.job}"><svg width="30" height="38" viewBox="0 0 30 38" aria-hidden="true"><path d="M15 37S2 23 2 14a13 13 0 0 1 26 0c0 9-13 23-13 23Z" fill="#d1345b" stroke="#fff" stroke-width="2.5"/><circle cx="15" cy="14" r="4.5" fill="#fff"/></svg></div>
${page === 'map' ? '<div class="wind"><b><span aria-hidden="true">↘</span> 24</b> km/h NW<br>gusts 38</div>' : ''}</div>`;
  };
  const draw = (focus) => {
    box.innerHTML = `<div class="head"><b>12 Sample Street</b>Exampleton</div>${map()}${page === 'close' ? `<div class="rows" tabindex="0" role="group" aria-label="The job">${ROWS.map(([a, b, c]) => `<div class="g"><small>${a}</small><b>${b}</b>${c}</div>`).join('')}</div>` : ''}
<div class="foot" aria-live="polite">${on === null ? '<b>4 min, 2.3 km</b><small>To the job</small>' : `<b>Hydrant ${on + 1}</b>${H[on].by}<br><small>${H[on].from}</small>`}</div>
<div class="strip">${[['map', 'Map'], ['close', 'Job']].map(([p, n]) => `<button data-p="${p}" aria-pressed="${page === p}">${n}</button>`).join('')}</div>`;
    // Set here, not in the markup, so the page needs no inline styles.
    for (const el of box.querySelectorAll('[data-at]')) [el.style.left, el.style.top] = el.dataset.at.split(',').map((n) => `${n}px`);
    if (focus) box.querySelector(focus).focus({ preventScroll: true });
  };
  box.addEventListener('click', (e) => {
    const h = e.target.closest('[data-h]'), p = e.target.closest('[data-p]');
    if (h) { const i = Number(h.dataset.h); on = on === i ? null : i; draw(`[data-h="${i}"]`); }
    else if (p) { page = p.dataset.p; on = null; draw(`[data-p="${page}"]`); }
    else if (on !== null && e.target.closest('.map')) { on = null; draw(); }
  });
  draw();
}
