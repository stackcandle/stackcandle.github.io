(function () {
  'use strict';

  const A = window.Analysis;
  const { D, O, H, L, C, V } = A.IDX;
  const ORDER = ['QQQ', 'SCHD', 'SGOV'];
  const DCA_PLAN = { QQQ: 1, SCHD: 8 };
  const $ = (id) => document.getElementById(id);
  const usd = (x, d = 2) => '$' + x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const signCls = (x) => (x > 0 ? 'up' : x < 0 ? 'down' : '');
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const data = window.STOCK_DATA;
  if (!data || !data.tickers) {
    showError('data/data.js 를 찾을 수 없습니다. 폴더의 "갱신.bat" 을 먼저 실행해 데이터를 받아오세요.');
    return;
  }

  const symbols = ORDER.filter((s) => data.tickers[s]);
  const results = {};
  for (const s of symbols) results[s] = A.analyze(data.tickers[s]);

  const state = { sym: symbols[0], tf: 'D', range: '1Y', from: null, to: null };
  let chart, candle, volume, maLines, athLine;
  let curBars = [];

  renderMeta();
  renderCards();
  renderAnalysis();
  renderDca();
  if (window.LightweightCharts) initChart();
  else showError('차트 라이브러리를 불러오지 못했습니다 (인터넷 연결 필요). 차트 외 분석은 정상 표시됩니다.');

  // ---------------- 헤더 ----------------
  function renderMeta() {
    const lastDate = results[symbols[0]].date;
    const upd = new Date(data.updatedAt);
    const ageH = (Date.now() - upd.getTime()) / 36e5;
    $('meta').innerHTML =
      `기준일(전일 종가) <b>${lastDate}</b><br>` +
      `데이터 갱신 ${upd.toLocaleString('ko-KR')}` +
      (ageH > 48 ? `<br><span class="stale">⚠ 데이터가 ${Math.floor(ageH / 24)}일 지났습니다. 갱신.bat 을 실행하세요.</span>` : '');
  }

  // ---------------- 요약 카드 ----------------
  function renderCards() {
    $('cards').innerHTML = symbols.map((s) => {
      const r = results[s];
      return `
      <div class="card${s === state.sym ? ' sel' : ''}" data-sym="${s}">
        <div class="head">
          <div><div class="sym">${s}</div><div class="nm">${esc(r.name)}</div></div>
          <span class="badge ${r.verdict.cls}">${r.verdict.label}</span>
        </div>
        <div class="px">${usd(r.close)}</div>
        <div class="chg ${signCls(r.change)}">${r.change >= 0 ? '▲' : '▼'} ${usd(Math.abs(r.close - r.prevClose))} (${A.pct(r.change, true)})</div>
        <dl>
          <dt>전고점 (종가)</dt><dd>${usd(r.ath)} <span class="nm">${r.athDate}</span></dd>
          <dt>전고점 대비</dt><dd class="dd-big ${r.drawdown < -0.0001 ? 'down' : ''}">${A.pct(r.drawdown)}</dd>
          <dt>장중 최고가</dt><dd>${usd(r.athHigh)} <span class="nm">${r.athHighDate}</span></dd>
          <dt>52주 범위</dt><dd>${usd(r.lo52)} ~ ${usd(r.hi52)}</dd>
        </dl>
      </div>`;
    }).join('');
    document.querySelectorAll('.card').forEach((el) =>
      el.addEventListener('click', () => { selectSymbol(el.dataset.sym); $('chart').scrollIntoView({ behavior: 'smooth', block: 'center' }); }));
  }

  // ---------------- 매수 타이밍 분석 ----------------
  function renderAnalysis() {
    $('analysis').innerHTML = symbols.map((s) => {
      const r = results[s];
      if (r.cashLike) {
        return `
        <div class="box">
          <h3>${s} <span class="badge ${r.verdict.cls}">${r.verdict.label}</span></h3>
          <div class="kv">
            <span>최근 분배금</span><span>${r.lastDiv ? usd(r.lastDiv[1], 4) + ' (' + r.lastDiv[0] + ' 배당락)' : '-'}</span>
            <span>최근 12개월 분배금 합계</span><span>${usd(r.ttmDiv, 4)}</span>
            <span>12개월 분배수익률</span><span>${(r.ttmYield * 100).toFixed(2)}%</span>
            <span>최근 분배금 연환산 수익률</span><span>${r.runRateYield ? (r.runRateYield * 100).toFixed(2) + '%' : '-'}</span>
            <span>RSI(14) / 200일선 괴리율</span><span>${r.rsi.toFixed(1)} / ${A.pct(r.dev200, true)}</span>
          </div>
          <div class="summary">${r.summary}</div>
        </div>`;
      }
      const rows = r.parts.map((p) => `
        <tr>
          <td>${p.label}</td>
          <td class="r">${p.value}</td>
          <td>${p.note}</td>
          <td class="r"><span class="bar" style="width:${Math.round(p.score * 0.5)}px"></span> ${p.score.toFixed(0)}</td>
        </tr>`).join('');
      return `
      <div class="box">
        <h3>${s} <span class="badge ${r.verdict.cls}">${r.verdict.label}</span></h3>
        <div class="score">
          <div class="num">${r.score.toFixed(0)}</div>
          <div class="gauge"><div class="needle" style="left:${r.score.toFixed(1)}%"></div></div>
        </div>
        <table>
          <thead><tr><th>지표</th><th class="r">값</th><th>해석</th><th class="r">점수</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <div class="kv" style="margin-top:10px">
          <span>이동평균 (20 / 60 / 200일)</span><span>${usd(r.ma20)} / ${usd(r.ma60)} / ${r.ma200 ? usd(r.ma200) : '-'}</span>
        </div>
        <div class="summary">${r.summary}</div>
      </div>`;
    }).join('');
  }

  // ---------------- 월요일 분할매수 ----------------
  function renderDca() {
    const nm = A.nextMonday();
    const isToday = nm.toDateString() === new Date().toDateString();
    const plans = Object.keys(DCA_PLAN).filter((s) => results[s]).map((s) => ({ s, r: results[s], d: A.dcaAnalysis(data.tickers[s], DCA_PLAN[s], results[s]) }));
    const total = plans.reduce((a, p) => a + p.d.orderAmount, 0);
    const totalCost = plans.reduce((a, p) => a + p.d.cost, 0);
    const totalValue = plans.reduce((a, p) => a + p.d.value, 0);
    const dayNames = '일월화수목금토';

    const head = `
      <div class="dca-head">
        <div class="stat"><div class="k">다음 매수일</div><div class="v">${nm.getMonth() + 1}/${nm.getDate()} (${dayNames[nm.getDay()]})${isToday ? ' · 오늘' : ''}</div></div>
        <div class="stat"><div class="k">예상 매수 금액 (전일 종가 기준)</div><div class="v">${usd(total)}</div>
          <div class="k">${plans.map((p) => `${p.s} ${p.d.qty}주 ${usd(p.d.orderAmount)}`).join(' + ')}</div></div>
        <div class="stat"><div class="k">최근 52주 동일 전략 백테스트</div>
          <div class="v ${signCls(totalValue - totalCost)}">${A.pct(totalValue / totalCost - 1, true)}</div>
          <div class="k">투자 ${usd(totalCost, 0)} → 평가 ${usd(totalValue, 0)}</div></div>
      </div>`;

    const grid = plans.map(({ s, r, d }) => {
      const recent = d.recentBuys.slice().reverse().map((b) =>
        `<tr><td>${b.date}</td><td class="r">${usd(b.price)}</td><td class="r ${signCls(r.close / b.price - 1)}">${A.pct(r.close / b.price - 1, true)}</td></tr>`).join('');
      return `
      <div class="box">
        <h3>${s} · 매주 ${d.qty}주 <span class="badge ${r.verdict.cls}">점수 ${r.score.toFixed(0)}</span></h3>
        <div class="action">
          <span class="badge ${d.action.cls}">${d.action.label}</span>
          <p>${d.action.text}</p>
        </div>
        <div class="kv">
          <span>전일 종가</span><span>${usd(r.close)}</span>
          <span>최근 4주 평균 매수가</span><span>${usd(d.avg4)} <span class="${signCls(-d.vs4)}">(현재가 ${A.pct(d.vs4, true)})</span></span>
          <span>최근 12주 평균 매수가</span><span>${usd(d.avg12)} <span class="${signCls(-d.vs12)}">(현재가 ${A.pct(d.vs12, true)})</span></span>
          <span>52주 백테스트 평균 매입단가</span><span>${usd(d.avgCost)} (${d.weeks}회 · 총 ${d.shares}주)</span>
          <span>52주 백테스트 수익률</span><span class="${signCls(d.ret)}">${A.pct(d.ret, true)}</span>
        </div>
        <table>
          <thead><tr><th>최근 매수일(주 첫 거래일)</th><th class="r">종가</th><th class="r">현재 대비</th></tr></thead>
          <tbody>${recent}</tbody>
        </table>
      </div>`;
    }).join('');

    $('dca').innerHTML = head + `<div class="dca-grid">${grid}</div>` +
      `<p class="desc" style="margin-top:12px">백테스트는 매주 첫 거래일 종가에 정해진 수량을 샀다고 가정한 단순 계산이며 배당·수수료·환율은 제외했습니다. SGOV는 분할매수 대상이 아니어서 제외했습니다.</p>`;
  }

  // ---------------- 차트 ----------------
  function initChart() {
    const LC = window.LightweightCharts;
    const el = $('chart');
    chart = LC.createChart(el, {
      layout: { background: { color: '#171b23' }, textColor: '#8b93a7', fontFamily: 'inherit' },
      grid: { vertLines: { color: '#222838' }, horzLines: { color: '#222838' } },
      rightPriceScale: { borderColor: '#2a3040' },
      timeScale: { borderColor: '#2a3040' },
      crosshair: { mode: LC.CrosshairMode.Normal },
      localization: { locale: 'ko-KR' },
      autoSize: true,
    });
    candle = chart.addCandlestickSeries({
      upColor: '#26a69a', downColor: '#ef5350', borderVisible: false,
      wickUpColor: '#26a69a', wickDownColor: '#ef5350',
    });
    volume = chart.addHistogramSeries({ priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
    chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    candle.priceScale().applyOptions({ scaleMargins: { top: 0.06, bottom: 0.22 } });
    maLines = [[20, '#f5c542'], [60, '#4aa3ff'], [200, '#c77dff']].map(([n, color]) => ({
      n, series: chart.addLineSeries({ color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }),
    }));

    chart.subscribeCrosshairMove((p) => updateLegend(p));

    // 툴바
    $('tickerTabs').innerHTML = symbols.map((s) => `<button data-sym="${s}">${s}</button>`).join('');
    $('tickerTabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) selectSymbol(b.dataset.sym); });
    $('tfTabs').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      state.tf = b.dataset.tf; setOn('tfTabs', b); loadSeries(); applyRange();
    });
    $('rangeTabs').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      state.range = b.dataset.range; state.from = state.to = null; setOn('rangeTabs', b); applyRange();
    });
    $('applyDates').addEventListener('click', () => {
      const f = $('fromDate').value, t = $('toDate').value;
      if (!f || !t || f > t) { alert('시작일과 종료일을 올바르게 입력하세요.'); return; }
      state.range = null; state.from = f; state.to = t;
      document.querySelectorAll('#rangeTabs button').forEach((x) => x.classList.remove('on'));
      applyRange();
    });

    selectSymbol(state.sym);

    // 숨겨진 탭에서 만들어진 차트는 크기가 0이라 기간 설정이 무시됨 → 보일 때 다시 적용
    window.addEventListener('tabshown', (e) => {
      if (e.detail === 'etf') requestAnimationFrame(() => applyRange());
    });
  }

  function setOn(groupId, btn) {
    document.querySelectorAll(`#${groupId} button`).forEach((x) => x.classList.toggle('on', x === btn));
  }

  function selectSymbol(sym) {
    state.sym = sym;
    document.querySelectorAll('.card').forEach((c) => c.classList.toggle('sel', c.dataset.sym === sym));
    if (!chart) return;
    document.querySelectorAll('#tickerTabs button').forEach((x) => x.classList.toggle('on', x.dataset.sym === sym));
    loadSeries();
    applyRange();
  }

  function loadSeries() {
    const t = data.tickers[state.sym];
    curBars = A.aggregate(t.bars, state.tf);
    candle.setData(curBars.map((b) => ({ time: b[D], open: b[O], high: b[H], low: b[L], close: b[C] })));
    volume.setData(curBars.map((b) => ({ time: b[D], value: b[V], color: b[C] >= b[O] ? 'rgba(38,166,154,.45)' : 'rgba(239,83,80,.45)' })));
    const closes = curBars.map((b) => b[C]);
    for (const m of maLines) {
      const vals = A.sma(closes, m.n);
      m.series.setData(curBars.map((b, i) => (vals[i] == null ? { time: b[D] } : { time: b[D], value: vals[i] })));
    }
    if (athLine) candle.removePriceLine(athLine);
    athLine = candle.createPriceLine({ price: results[state.sym].ath, color: '#ef5350', lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: '전고점' });
    updateLegend(null);
  }

  function applyRange() {
    if (!curBars.length) return;
    const first = curBars[0][D], last = curBars[curBars.length - 1][D];
    let from, to = last;
    if (state.range) {
      if (state.range === 'ALL') from = first;
      else {
        const d = new Date(last + 'T00:00:00Z');
        const num = parseInt(state.range, 10);
        if (state.range.endsWith('M')) d.setUTCMonth(d.getUTCMonth() - num);
        else d.setUTCFullYear(d.getUTCFullYear() - num);
        from = d.toISOString().slice(0, 10);
      }
    } else { from = state.from; to = state.to; }
    if (from < first) from = first;
    $('fromDate').value = from; $('toDate').value = to;
    // 범위 안에 봉이 하나 이상 있도록 보정 (월봉+1M 등)
    const inRange = curBars.filter((b) => b[D] >= from && b[D] <= to);
    if (inRange.length < 2) {
      const idx = Math.max(0, curBars.findIndex((b) => b[D] >= from) - 2);
      from = curBars[Math.min(idx, curBars.length - 2)][D];
    }
    chart.timeScale().setVisibleRange({ from, to });
  }

  function updateLegend(p) {
    let b;
    if (p && p.time) {
      const key = typeof p.time === 'string' ? p.time
        : `${p.time.year}-${String(p.time.month).padStart(2, '0')}-${String(p.time.day).padStart(2, '0')}`;
      b = curBars.find((x) => x[D] === key);
    }
    if (!b) b = curBars[curBars.length - 1];
    if (!b) return;
    const i = curBars.indexOf(b);
    const prev = i > 0 ? curBars[i - 1][C] : b[O];
    const ch = b[C] / prev - 1;
    const tfName = { D: '일봉', W: '주봉', M: '월봉' }[state.tf];
    $('legend').innerHTML =
      `<b>${state.sym}</b> ${tfName} · ${b[D]} &nbsp; 시 <b>${b[O].toFixed(2)}</b> 고 <b>${b[H].toFixed(2)}</b> 저 <b>${b[L].toFixed(2)}</b> 종 <b>${b[C].toFixed(2)}</b> ` +
      `<span class="${signCls(ch)}">${A.pct(ch, true)}</span> &nbsp; 거래량 ${b[V].toLocaleString('en-US')}`;
  }

  function showError(msg) { const e = $('error'); e.textContent = msg; e.hidden = false; }
})();
