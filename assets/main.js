(() => {
  'use strict';

  const root = document.documentElement;
  const isKo = () => root.lang === 'ko';

  /* ---------- 언어 전환 ---------- */

  const title = document.querySelector('title');
  const titles = { en: title.textContent, ko: title.dataset.ko };

  function applyLang() {
    document.title = titles[isKo() ? 'ko' : 'en'];
    if (chart) label();
  }

  document.getElementById('lang').addEventListener('click', () => {
    root.lang = isKo() ? 'en' : 'ko';
    applyLang();
    try { localStorage.setItem('lang', root.lang); } catch (e) { /* 저장소 차단 시 이번 화면에만 적용 */ }
    // 지금 보는 언어 그대로 주소를 공유할 수 있게 한다
    const url = new URL(location.href);
    if (isKo()) url.searchParams.set('lang', 'ko'); else url.searchParams.delete('lang');
    history.replaceState(null, '', url);
  });

  /* ---------- 실적 요약: 아래 목록을 세어 숫자를 맞춘다 ---------- */

  for (const n of document.querySelectorAll('[data-count]')) n.textContent = document.querySelectorAll(n.dataset.count).length;

  /* ---------- 타임라인 ---------- */

  const LANES = [
    ['education', 'Education', '학력'],
    ['experience', 'Experience', '경력'],
    ['project', 'Projects', '프로젝트'],
    ['paper', 'Papers', '논문', 'J\u00a0journal, C\u00a0conference', 'J\u00a0학술지, C\u00a0학술대회'],
  ];

  const host = document.getElementById('timeline');
  const today = new Date();
  const rows = [];   // 막대: { el, text, item }
  const pins = [];   // 논문 번호표: { el, at }
  const ticks = [];  // 연도 눈금: { el, at }
  let chart = null, present = null, tip = null;

  // "2026-02" → 1년 1월부터 센 개월 수. 형식이 틀리면 어느 항목인지 알리고 멈춘다.
  function month(value, item) {
    const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value || '');
    if (!m) throw new Error(`timeline: #${item.id} has an invalid date "${value}" (expected YYYY-MM)`);
    return +m[1] * 12 + +m[2] - 1;
  }

  const el = (tag, cls, parent) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (parent) parent.append(node);
    return node;
  };

  function build() {
    const now = today.getFullYear() * 12 + today.getMonth() + today.getDate() / 31;
    const items = [...document.querySelectorAll('[data-lane]')].map(item => {
      const from = month(item.dataset.from, item);
      const ongoing = item.dataset.to === 'now';
      const to = item.dataset.lane === 'paper' ? from + 1 : ongoing ? now : month(item.dataset.to, item) + 1;
      if (to <= from) throw new Error(`timeline: #${item.id} ends before it starts`);
      if (!LANES.some(([key]) => key === item.dataset.lane)) throw new Error(`timeline: #${item.id} has an unknown lane "${item.dataset.lane}"`);
      return { item, from, to, ongoing, lane: item.dataset.lane };
    });

    // 축은 가장 이른 항목의 해 1월부터 오늘까지. 앞으로의 일정이 있으면 그 끝까지 늘어난다.
    const start = Math.floor(Math.min(...items.map(d => d.from)) / 12) * 12;
    const end = Math.max(now, ...items.map(d => d.to));
    const at = m => (m - start) / (end - start);
    const pct = v => `${(v * 100).toFixed(3)}%`;

    const wrap = el('div', 'wrap', host);
    chart = el('div', 'chart', wrap);
    const h2 = el('h2', '', chart);
    h2.id = 'timeline-title';
    host.setAttribute('aria-labelledby', h2.id);
    bilingual(h2, 'Timeline', '타임라인');

    for (const [key, en, ko, noteEn, noteKo] of LANES) {
      const inLane = items.filter(d => d.lane === key).sort((a, b) => a.from - b.from || a.to - b.to);
      if (!inLane.length) continue;
      const name = el('div', 'lane-name', chart);
      bilingual(name, en, ko);
      if (noteEn) bilingual(el('small', '', name), noteEn, noteKo);
      const lane = el('div', key === 'paper' ? 'lane pins' : 'lane', chart);

      for (const d of inLane) {
        const link = el('a', '', lane);
        link.href = `#${d.item.id}`;
        if (key === 'paper') {
          link.className = 'tag';
          link.textContent = d.item.id;
          link.style.setProperty('--x', pct(at(d.from + .5)));
          pins.push({ el: link, at: at(d.from + .5) });
        } else {
          link.className = d.ongoing ? 'row now' : 'row';
          link.style.setProperty('--x', pct(at(d.from)));
          link.style.setProperty('--w', pct(at(d.to) - at(d.from)));
          el('i', '', link);
          rows.push({ el: link, text: el('span', '', link), item: d.item, x: at(d.from), w: at(d.to) - at(d.from) });
        }
        link.style.setProperty('--t', at(d.from).toFixed(3));
        link.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') showTip(link, d.item); });
        link.addEventListener('focus', () => { if (link.matches(':focus-visible')) showTip(link, d.item); });
        link.addEventListener('pointerleave', hideTip);
        link.addEventListener('blur', hideTip);
      }
    }

    const years = el('div', 'years', chart);
    years.setAttribute('aria-hidden', 'true');
    for (let m = start; m < end; m += 12) {
      const tick = el('span', '', years);
      tick.textContent = m / 12;
      tick.style.setProperty('--x', pct(at(m)));
      ticks.push({ el: tick, at: at(m) });
    }
    present = { el: el('span', 'present', years), at: at(now) };
    present.el.style.setProperty('--x', pct(present.at));
    bilingual(present.el, 'Present', '현재');
    chart.prepend(years);

    tip = el('div', 'tip', wrap);
    tip.hidden = true;
    document.addEventListener('keydown', e => { if (e.key === 'Escape') hideTip(); });
  }

  function bilingual(node, en, ko) {
    el('span', 'en', node).textContent = en;
    el('span', 'ko', node).textContent = ko;
  }

  // 막대 이름을 현재 언어로 바꾸고, 들어갈 자리를 다시 고른다
  function label() {
    for (const r of rows) r.text.textContent = isKo() ? r.item.dataset.ko : r.item.dataset.en;
    place();
  }

  function place() {
    if (!rows.length) return;
    const width = rows[0].el.clientWidth;
    // 이름은 막대 안, 왼쪽, 오른쪽 순으로 들어가는 곳에 둔다. 다 좁으면 넓은 쪽에 두고 말줄임한다.
    for (const r of rows) r.text.style.maxWidth = '';
    const sizes = rows.map(r => r.text.offsetWidth);
    rows.forEach((r, i) => {
      const before = r.x * width - 10, after = (1 - r.x - r.w) * width - 10;
      const inside = sizes[i] + 20 <= r.w * width;
      const left = sizes[i] <= before || (sizes[i] > after && before >= after);
      r.el.dataset.side = inside ? 'in' : left ? 'left' : 'right';
      if (!inside) r.text.style.maxWidth = `${left ? before : after}px`;
    });
    // 연도: 촘촘하면 건너뛰고, 오른쪽 끝에서 잘릴 글자는 숨긴다. "현재"는 연도와 겹치지 않을 때만 보인다.
    const every = ticks.length > 1 ? Math.ceil(ticks[0].el.offsetWidth / ((ticks[1].at - ticks[0].at) * width)) : 1;
    const right = present.at * width, left = right - present.el.offsetWidth;
    let clash = left < 0;
    ticks.forEach((t, i) => {
      const x = t.at * width, hide = i % every > 0 || x + t.el.offsetWidth > width;
      t.el.classList.toggle('cut', hide);
      if (!hide && x < right + 8 && x + t.el.offsetWidth > left - 8) clash = true;
    });
    present.el.classList.toggle('cut', clash);
    // 가까운 달의 번호표는 겹치지 않게 다음 줄로 내린다
    if (!pins.length) return;
    const gap = pins[0].el.offsetWidth + 3;
    const last = [];
    for (const p of pins) {
      const x = p.at * width;
      let r = last.findIndex(prev => x - prev >= gap);
      if (r < 0) r = last.length;
      last[r] = x;
      p.el.style.setProperty('--r', r);
    }
    pins[0].el.parentElement.style.setProperty('--rows', last.length);
  }

  function visibleText(node) {
    return node ? node.innerText.trim() : '';
  }

  function showTip(link, item) {
    tip.replaceChildren();
    el('strong', '', tip).textContent = visibleText(item.querySelector('.title'));
    el('span', '', tip).textContent = visibleText(item.querySelector('.when'));
    tip.hidden = false;
    const box = tip.offsetParent.getBoundingClientRect();
    const mark = (link.querySelector('i') || link).getBoundingClientRect();
    const x = mark.left + mark.width / 2 - box.left - tip.offsetWidth / 2;
    tip.style.left = `${Math.max(0, Math.min(x, box.width - tip.offsetWidth))}px`;
    tip.style.top = `${mark.top - box.top - tip.offsetHeight - 8}px`;
  }

  function hideTip() { tip.hidden = true; }

  build();
  applyLang();
  document.fonts.ready.then(place);
  new ResizeObserver(place).observe(chart);
})();
