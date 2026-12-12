/* 지표 계산 · 매수 타이밍 점수 · 분할매수 분석
 * bar 형식: [date "YYYY-MM-DD", open, high, low, close, volume]
 */
(function (global) {
  'use strict';

  const D = 0, O = 1, H = 2, L = 3, C = 4, V = 5;

  // ---------- 날짜 유틸 ----------
  function parseDate(s) { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); }
  function fmtDate(dt) { return dt.toISOString().slice(0, 10); }
  function mondayOf(s) {
    const dt = parseDate(s);
    const dow = (dt.getUTCDay() + 6) % 7; // 월=0
    dt.setUTCDate(dt.getUTCDate() - dow);
    return fmtDate(dt);
  }

  // ---------- 봉 집계 ----------
  function aggregate(bars, tf) {
    if (tf === 'D') return bars;
    const keyOf = tf === 'W' ? (b) => mondayOf(b[D]) : (b) => b[D].slice(0, 7) + '-01';
    const out = [];
    let cur = null, key = null;
    for (const b of bars) {
      const k = keyOf(b);
      if (k !== key) {
        if (cur) out.push(cur);
        key = k;
        cur = [k, b[O], b[H], b[L], b[C], b[V]];
      } else {
        cur[H] = Math.max(cur[H], b[H]);
        cur[L] = Math.min(cur[L], b[L]);
        cur[C] = b[C];
        cur[V] += b[V];
      }
    }
    if (cur) out.push(cur);
    return out;
  }

  // ---------- 지표 ----------
  function sma(values, n) {
    const out = new Array(values.length).fill(null);
    let sum = 0;
    for (let i = 0; i < values.length; i++) {
      sum += values[i];
      if (i >= n) sum -= values[i - n];
      if (i >= n - 1) out[i] = sum / n;
    }
    return out;
  }

  function rsi(values, n = 14) {
    const out = new Array(values.length).fill(null);
    if (values.length <= n) return out;
    let gain = 0, loss = 0;
    for (let i = 1; i <= n; i++) {
      const d = values[i] - values[i - 1];
      if (d > 0) gain += d; else loss -= d;
    }
    gain /= n; loss /= n;
    out[n] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
    for (let i = n + 1; i < values.length; i++) {
      const d = values[i] - values[i - 1];
      gain = (gain * (n - 1) + Math.max(d, 0)) / n;
      loss = (loss * (n - 1) + Math.max(-d, 0)) / n;
      out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
    }
    return out;
  }

  function bollingerPctB(values, n = 20, k = 2) {
    if (values.length < n) return null;
    const win = values.slice(-n);
    const mean = win.reduce((a, b) => a + b, 0) / n;
    const sd = Math.sqrt(win.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
    const upper = mean + k * sd, lower = mean - k * sd;
    if (upper === lower) return { pctB: 0.5, upper, lower, mid: mean };
    return { pctB: (values[values.length - 1] - lower) / (upper - lower), upper, lower, mid: mean };
  }

  // 구간 선형 보간: points = [[x, score], ...] (x 오름차순)
  function interp(x, points) {
    if (x <= points[0][0]) return points[0][1];
    for (let i = 1; i < points.length; i++) {
      const [x1, y1] = points[i];
      const [x0, y0] = points[i - 1];
      if (x <= x1) return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
    }
    return points[points.length - 1][1];
  }

  function verdictOf(score) {
    if (score >= 80) return { label: '적극 매수', cls: 'v-strong' };
    if (score >= 60) return { label: '매수 양호', cls: 'v-good' };
    if (score >= 40) return { label: '중립', cls: 'v-neutral' };
    return { label: '관망 (과열)', cls: 'v-hot' };
  }

  // ---------- 종목 분석 ----------
  function analyze(t) {
    const bars = t.bars;
    const closes = bars.map((b) => b[C]);
    const n = bars.length;
    const last = bars[n - 1], prev = bars[n - 2];

    // 전고점(종가 기준)
    let athIdx = 0;
    for (let i = 1; i < n; i++) if (closes[i] > closes[athIdx]) athIdx = i;
    const ath = closes[athIdx];
    const drawdown = last[C] / ath - 1;

    // 장중 최고가 기준 전고점도 참고로
    let athHighIdx = 0;
    for (let i = 1; i < n; i++) if (bars[i][H] > bars[athHighIdx][H]) athHighIdx = i;

    const yr = closes.slice(-252);
    const hi52 = Math.max(...yr), lo52 = Math.min(...yr);
    const pos52 = hi52 === lo52 ? 0.5 : (last[C] - lo52) / (hi52 - lo52);

    const ma20 = sma(closes, 20), ma60 = sma(closes, 60), ma200 = sma(closes, 200);
    const rsiArr = rsi(closes, 14);
    const rsiNow = rsiArr[n - 1];
    const ma200Now = ma200[n - 1];
    const dev200 = ma200Now ? last[C] / ma200Now - 1 : null;
    const bb = bollingerPctB(closes, 20, 2);

    const base = {
      symbol: t.symbol, name: t.name,
      date: last[D], close: last[C],
      prevClose: prev[C], change: last[C] / prev[C] - 1,
      ath, athDate: bars[athIdx][D], drawdown,
      athHigh: bars[athHighIdx][H], athHighDate: bars[athHighIdx][D],
      hi52, lo52, pos52,
      ma20: ma20[n - 1], ma60: ma60[n - 1], ma200: ma200Now, dev200,
      rsi: rsiNow, bb,
    };

    if (t.symbol === 'SGOV') return Object.assign(base, analyzeCashLike(t, last[C]));

    const parts = [
      { key: 'dd', label: '전고점 대비 하락률', weight: 0.30, value: pct(drawdown),
        score: interp(drawdown * 100, [[-30, 100], [-20, 90], [-10, 65], [-5, 40], [0, 10]]),
        note: drawdown > -0.03 ? '고점 부근' : drawdown > -0.1 ? '소폭 조정' : drawdown > -0.2 ? '조정 구간' : '약세장 수준 하락' },
      { key: 'rsi', label: 'RSI(14)', weight: 0.25, value: rsiNow.toFixed(1),
        score: interp(rsiNow, [[25, 100], [30, 90], [50, 50], [70, 10], [80, 0]]),
        note: rsiNow <= 30 ? '과매도' : rsiNow >= 70 ? '과매수' : rsiNow < 45 ? '약세 우위' : rsiNow > 55 ? '강세 우위' : '중립' },
      { key: 'ma200', label: '200일선 괴리율', weight: 0.25, value: dev200 == null ? '-' : pct(dev200, true),
        score: dev200 == null ? 50 : interp(dev200 * 100, [[-10, 100], [0, 75], [5, 55], [10, 35], [15, 15], [25, 0]]),
        note: dev200 == null ? '데이터 부족' : dev200 < 0 ? '장기 추세선 아래 (저평가 구간)' : dev200 > 0.15 ? '장기 추세 대비 과열' : '장기 상승 추세 위' },
      { key: 'bb', label: '볼린저밴드 %B(20,2)', weight: 0.10, value: bb ? bb.pctB.toFixed(2) : '-',
        score: bb ? interp(bb.pctB, [[0, 100], [0.5, 50], [1, 0]]) : 50,
        note: !bb ? '-' : bb.pctB < 0 ? '하단 이탈 (단기 과매도)' : bb.pctB > 1 ? '상단 돌파 (단기 과열)' : bb.pctB < 0.3 ? '하단 근접' : bb.pctB > 0.7 ? '상단 근접' : '밴드 중앙' },
      { key: 'pos52', label: '52주 범위 내 위치', weight: 0.10, value: (pos52 * 100).toFixed(0) + '%',
        score: interp(pos52, [[0, 100], [1, 0]]),
        note: pos52 > 0.9 ? '52주 최고가 부근' : pos52 < 0.2 ? '52주 최저가 부근' : '중간대' },
    ];
    const score = parts.reduce((a, p) => a + p.score * p.weight, 0);
    const verdict = verdictOf(score);
    return Object.assign(base, { parts, score, verdict, summary: summarize(base, verdict) });
  }

  function summarize(a, v) {
    const bits = [];
    bits.push(`전고점 대비 ${pct(a.drawdown)}`);
    bits.push(`RSI ${a.rsi.toFixed(0)}`);
    if (a.dev200 != null) bits.push(`200일선 ${a.dev200 >= 0 ? '위' : '아래'} ${pct(Math.abs(a.dev200))}`);
    let tail;
    switch (v.cls) {
      case 'v-strong': tail = '가격 매력도가 높은 구간입니다. 분할매수 비중 확대를 고려할 만합니다.'; break;
      case 'v-good': tail = '조정이 진행된 구간으로 매수하기 괜찮은 편입니다.'; break;
      case 'v-neutral': tail = '특별히 싸지도 비싸지도 않은 구간입니다. 정해진 분할매수를 유지하세요.'; break;
      default: tail = '단기 과열 신호가 있습니다. 일시 매수보다는 원칙적인 분할매수만 권장합니다.';
    }
    return `${bits.join(' · ')} → ${tail}`;
  }

  // SGOV 같은 초단기 국채 ETF: 가격 타이밍 대신 분배금 정보
  function analyzeCashLike(t, price) {
    const divs = t.dividends || [];
    const lastDiv = divs[divs.length - 1] || null;
    const cutoff = new Date(parseDate(t.bars[t.bars.length - 1][D]));
    cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 1);
    const ttm = divs.filter((d) => parseDate(d[0]) > cutoff).reduce((a, d) => a + d[1], 0);
    return {
      cashLike: true,
      lastDiv, ttmDiv: ttm,
      ttmYield: ttm / price,
      runRateYield: lastDiv ? (lastDiv[1] * 12) / price : null,
      verdict: { label: '현금성 자산', cls: 'v-cash' },
      summary: '0~3개월 미국 국채 ETF라 가격이 거의 움직이지 않고, 매달 분배금 지급(배당락) 때만 소폭 내려갑니다. '
        + '매수 타이밍의 영향은 미미하며, 배당락 직후 매수하면 미세하게 유리합니다. 대기 자금 보관용으로 언제든 매수해도 무방합니다.',
    };
  }

  // ---------- 월요일 분할매수 분석 ----------
  // 각 주의 첫 거래일(보통 월요일) 종가에 qty주씩 매수했다고 가정
  function weeklyBuys(bars) {
    const out = [];
    let lastKey = null;
    for (const b of bars) {
      const k = mondayOf(b[D]);
      if (k !== lastKey) { out.push({ date: b[D], price: b[C] }); lastKey = k; }
    }
    return out;
  }

  function dcaAnalysis(t, qty, a, weeks = 52) {
    const buys = weeklyBuys(t.bars).slice(-weeks);
    const shares = buys.length * qty;
    const cost = buys.reduce((s, b) => s + b.price * qty, 0);
    const avgCost = cost / shares;
    const value = shares * a.close;
    const avg4 = mean(buys.slice(-4).map((b) => b.price));
    const avg12 = mean(buys.slice(-12).map((b) => b.price));
    const vs4 = a.close / avg4 - 1, vs12 = a.close / avg12 - 1;

    let action;
    if (a.score >= 60 || vs12 <= -0.03) {
      const why = [];
      if (vs12 < 0) why.push(`현재가가 최근 12주 평균 매수가보다 ${pct(-vs12)} 낮고`);
      else why.push(`현재가가 최근 12주 평균 매수가보다 ${pct(vs12)} 높지만`);
      why.push(`매수 타이밍 점수가 ${a.score.toFixed(0)}점(${a.verdict.label})입니다.`);
      action = { label: '하락 구간 – 추가 매수 고려', cls: 'v-good',
        text: `${why.join(' ')} 정기 매수는 그대로 하고, 여유 자금이 있다면 추가 매수를 고려해 볼 만합니다.` };
    } else if (a.score < 40 && vs12 >= 0.03) {
      action = { label: '과열 구간 – 원칙대로만 매수', cls: 'v-hot',
        text: `최근 12주 평균 매수가보다 ${pct(vs12)} 높고 단기 과열 신호가 있습니다. 정기 매수(${qty}주)는 유지하되 추가 매수는 자제하는 편이 좋습니다.` };
    } else {
      action = { label: '평소대로 매수', cls: 'v-neutral',
        text: `최근 평균 매수가와 큰 차이가 없는 구간입니다. 계획대로 ${qty}주 매수하세요.` };
    }

    return {
      qty, weeks: buys.length, shares, cost, avgCost, value,
      ret: value / cost - 1, avg4, avg12, vs4, vs12, action,
      orderAmount: a.close * qty,
      recentBuys: buys.slice(-8),
    };
  }

  function nextMonday(from = new Date()) {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
    const dow = d.getDay(); // 일=0, 월=1
    const add = dow === 1 ? 0 : (8 - dow) % 7;
    d.setDate(d.getDate() + add);
    return d;
  }

  // ---------- 공통 ----------
  function mean(arr) { return arr.reduce((a, b) => a + b, 0) / arr.length; }
  function pct(x, signed) {
    const s = (x * 100).toFixed(2) + '%';
    return signed && x > 0 ? '+' + s : s;
  }

  global.Analysis = { aggregate, sma, rsi, analyze, dcaAnalysis, nextMonday, pct, IDX: { D, O, H, L, C, V } };
})(window);
