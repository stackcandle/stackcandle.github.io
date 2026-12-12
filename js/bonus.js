/* 삼성전자 DS 성과급 계산기 (TAI · OPI1 · OPI2=특별경영성과급)
 * 근거: BonusCHIP 가이드(보도·노조 안내 기반 모형). 금액 단위는 내부적으로 원.
 */
(function () {
  'use strict';

  // ---------------- 가정값 ----------------
  const MAN = 10000;                       // 만원 → 원
  const BASE_YEAR = 2026;                  // 입력 연봉의 기준연도
  const YEARS = [2027, 2028, 2029];        // 확정연도 (표의 행)
  const UNITS = {
    memory:  { label: '메모리',     tai: [100, 100], special: 'memory' },
    common:  { label: 'DS 공통',    tai: [100, 100], special: 'common' },
    css:     { label: 'CSS',        tai: [100, 100], special: 'common' },
    foundry: { label: '파운드리',   tai: [75, 75],   special: 'nonmem', turn: 2028 },
    slsi:    { label: '시스템LSI',  tai: [75, 75],   special: 'nonmem', turn: 9999 },
  };
  const SPECIAL = {
    refPerf: 300,                 // 보도 기준 사업성과 (조원)
    refSalary: 8000 * MAN,        // 보도 기준 연봉
    memory: 57690 * MAN,          // 300조·8,000만 기준 메모리 1인
    nonmem: 16000 * MAN,          // 300조·8,000만 기준 비메모리 1인
    commonRatio: 0.7,             // DS 공통 = 메모리의 70%
    deficitRatio: 0.6,            // 비메모리 적자 해 60%
    deficitFrom: 2027,            // 2026 실적분은 유예
    threshold: 200,               // 첫 3년 문턱 (조원)
    thresholdUntil: 2028,
    stockTaxRate: 0.495 + 0.04967, // 지급 시 원천공제 모형 (소득세+지방세 49.5%, 보험료 4.967%)
  };
  const DEFAULTS = {
    bSalary: 8000, bUnit: 'memory', bRaise: 3, bOpiStock: 0,
    bRaise2027: 3, bRaise2028: 3, bRaise2029: 3,
    bPerf2026: 383, bPerf2027: 623, bPerf2028: 576,
    bOpi2026: 50, bOpi2027: 50, bOpi2028: 50,
  };
  const OPI_CAP = 50, OPI_STOCK_BONUS = 0.15;

  // 세금·보험 (2026년 기준, 이후 연도도 동일 세율 가정)
  const BRACKETS = [ // [과세표준 상한, 세율, 누진공제]
    [14e6, 0.06, 0], [50e6, 0.15, 1.26e6], [88e6, 0.24, 5.76e6], [150e6, 0.35, 15.44e6],
    [300e6, 0.38, 19.94e6], [500e6, 0.40, 25.94e6], [1000e6, 0.42, 35.94e6], [Infinity, 0.45, 65.94e6],
  ];
  const HEALTH_RATE = 0.040674;            // 건강보험 + 장기요양 (근로자)
  const HEALTH_CAP_ANNUAL = 127730000 * 12; // 보수월액 상한 × 12
  const EMPLOY_RATE = 0.009;
  const PENSION_CAP_ANNUAL = 77760000;     // 기준소득월액 상한 연환산
  const PENSION_RATE = { 2026: 0.0475, 2027: 0.05, 2028: 0.0525, 2029: 0.055, 2030: 0.0575, 2031: 0.06 };

  // ---------------- 세금 ----------------
  function earnedIncomeDeduction(g) {
    let d;
    if (g <= 5e6) d = g * 0.7;
    else if (g <= 15e6) d = 3.5e6 + (g - 5e6) * 0.4;
    else if (g <= 45e6) d = 7.5e6 + (g - 15e6) * 0.15;
    else if (g <= 100e6) d = 12e6 + (g - 45e6) * 0.05;
    else d = 14.75e6 + (g - 100e6) * 0.02;
    return Math.min(d, 20e6);
  }
  function incomeTax(gross) {
    const base = Math.max(0, gross - earnedIncomeDeduction(gross) - 1.5e6); // 기본공제 본인 150만
    for (const [cap, rate, ded] of BRACKETS) if (base <= cap) return base * rate - ded;
    return 0;
  }
  // 연봉에 성과급을 더했을 때 늘어나는 부담
  function bonusBurden(salary, bonus, year) {
    const tax = (incomeTax(salary + bonus) - incomeTax(salary)) * 1.1;
    const health = Math.min(bonus, Math.max(0, HEALTH_CAP_ANNUAL - salary)) * HEALTH_RATE;
    const employ = bonus * EMPLOY_RATE;
    const pension = Math.min(bonus, Math.max(0, PENSION_CAP_ANNUAL - salary)) * (PENSION_RATE[year] || 0.06);
    return { tax, health, employ, pension, total: tax + health + employ + pension };
  }

  // ---------------- 계산 ----------------
  function compute(inp) {
    const unit = UNITS[inp.unit];
    // 연도별 상승률을 차례로 곱함 (2026년 = 입력 연봉)
    const salaryOf = (y) => {
      let s = inp.salary;
      for (let k = BASE_YEAR + 1; k <= y; k++) s *= 1 + (inp.raises[k] || 0) / 100;
      return s;
    };

    function special(perfYear) {
      const perf = inp.perf[perfYear];
      const sal = salaryOf(perfYear);
      if (perfYear <= SPECIAL.thresholdUntil && perf < SPECIAL.threshold) return { amount: 0, note: `실적 ${perf}조 < 문턱 ${SPECIAL.threshold}조` };
      const scale = (perf / SPECIAL.refPerf) * (sal / SPECIAL.refSalary);
      if (unit.special === 'memory') return { amount: SPECIAL.memory * scale, note: '' };
      if (unit.special === 'common') return { amount: SPECIAL.memory * SPECIAL.commonRatio * scale, note: '메모리의 70%' };
      const deficit = perfYear >= SPECIAL.deficitFrom && perfYear < inp.turn;
      return { amount: SPECIAL.nonmem * scale * (deficit ? SPECIAL.deficitRatio : 1), note: deficit ? '적자 해 60%' : (perfYear < SPECIAL.deficitFrom ? '유예(감액 없음)' : '흑자') };
    }

    const rows = YEARS.map((y) => {
      const salary = salaryOf(y);
      const [h1, h2] = inp.tai[y];
      const tai = (salary / 20) * (h1 + h2) / 100;
      const opiRate = Math.min(inp.opi[y - 1], OPI_CAP);
      const prevSalary = salaryOf(y - 1);           // OPI1·OPI2 기준 (실적연도 연봉)
      const opiBase = prevSalary * opiRate / 100;
      const opiStock = opiBase * inp.opiStock / 100;
      const opiExtra = opiStock * OPI_STOCK_BONUS;
      const opi = opiBase + opiExtra;
      const sp = special(y - 1);
      const gross = tai + opi + sp.amount;
      const burden = bonusBurden(salary, gross, y);
      return {
        year: y, salary, prevSalary, tai, taiRates: [h1, h2], opi, opiBase, opiRate, opiStock, opiExtra, opiCash: opiBase - opiStock,
        special: sp.amount, specialNote: sp.note, perf: inp.perf[y - 1],
        gross, burden, net: gross - burden.total,
      };
    });

    // 현금 수령 · 매도 가능 일정 (2027~2031)
    const flowYears = [2027, 2028, 2029, 2030, 2031];
    const flow = flowYears.map((y) => ({ year: y, cash: 0, opiStock: 0, specialStock: 0 }));
    const at = (y) => flow.find((f) => f.year === y);
    rows.forEach((r) => {
      at(r.year).cash += r.tai + r.opiCash;
      const o = at(r.year + 1); if (o) o.opiStock += r.opiStock + r.opiExtra;      // 1년 매도 제한
      const netShares = r.special * (1 - SPECIAL.stockTaxRate);                    // 세후 전액 자사주
      [0, 1, 2].forEach((k) => { const f = at(r.year + k); if (f) f.specialStock += netShares / 3; });
    });
    return { rows, flow };
  }

  // ---------------- 표시 ----------------
  function man(won) {
    const m = Math.round(won / MAN);
    if (m === 0) return '0원';
    const eok = Math.floor(Math.abs(m) / 10000), rest = Math.abs(m) % 10000;
    const sign = m < 0 ? '-' : '';
    if (!eok) return `${sign}${rest.toLocaleString('ko-KR')}만`;
    return `${sign}${eok}억${rest ? ' ' + rest.toLocaleString('ko-KR') + '만' : ''}`;
  }
  const pct = (x, d = 1) => (x * 100).toFixed(d) + '%';
  function raiseText(raises) {
    const vals = YEARS.map((y) => raises[y]);
    if (vals.every((v) => v === vals[0])) return `연 ${vals[0]}% 상승 가정`;
    return '상승률 ' + YEARS.map((y) => `${String(y).slice(2)}년 ${raises[y]}%`).join(' · ');
  }
  const $ = (id) => document.getElementById(id);

  function render(res, inp) {
    const { rows, flow } = res;
    const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
    const totGross = sum('gross'), totNet = sum('net'), totSalary = sum('salary');

    $('bSummary').innerHTML = `
      <div class="stat"><div class="k">3년 성과급 합계 (세전)</div><div class="v">${man(totGross)}</div>
        <div class="k">같은 기간 연봉 합계의 ${(totGross / totSalary).toFixed(1)}배</div></div>
      <div class="stat"><div class="k">3년 세후 추정</div><div class="v">${man(totNet)}</div>
        <div class="k">평균 부담률 ${pct(1 - totNet / totGross)}</div></div>
      <div class="stat"><div class="k">사업부 · 기준 연봉</div><div class="v">${UNITS[inp.unit].label}</div>
        <div class="k">${BASE_YEAR}년 ${man(inp.salary)}, ${raiseText(inp.raises)}</div></div>`;

    const body = rows.map((r) => `
      <tr>
        <th scope="row">${r.year}년<small>연봉 ${man(r.salary)}</small></th>
        <td>${man(r.tai)}<small>상 ${r.taiRates[0]}% · 하 ${r.taiRates[1]}%</small><small>${r.year} 연봉 ${man(r.salary)} 기준</small></td>
        <td>${man(r.opi)}<small>${r.year - 1} 실적 ${r.opiRate}%${r.opiExtra ? ` · 주식추가 ${man(r.opiExtra)}` : ''}</small><small>${r.year - 1} 연봉 ${man(r.prevSalary)} 기준</small></td>
        <td>${man(r.special)}<small>${r.year - 1} 실적 ${r.perf}조${r.specialNote ? ' · ' + r.specialNote : ''}</small><small>${r.year - 1} 연봉 ${man(r.prevSalary)} 기준</small></td>
        <td class="strong">${man(r.gross)}</td>
        <td>${man(r.net)}<small>부담 ${pct(r.burden.total / (r.gross || 1))}</small></td>
      </tr>`).join('');
    $('bTable').innerHTML = `
      <thead><tr><th>확정연도</th><th>TAI</th><th>OPI1</th><th>OPI2<small>특별경영성과급</small></th><th>세전 합계</th><th>세후 추정</th></tr></thead>
      <tbody>${body}</tbody>
      <tfoot><tr><th scope="row">3년 합계</th><td>${man(sum('tai'))}</td><td>${man(sum('opi'))}</td><td>${man(sum('special'))}</td><td class="strong">${man(totGross)}</td><td>${man(totNet)}</td></tr></tfoot>`;
    $('bTableNote').textContent =
      'TAI는 그해 7월·12월, OPI1은 전년 실적분을 1월 말, OPI2는 전년 실적분이 그해 확정되어 세후 자사주로 지급됩니다. 세후는 연봉에 더해 누진세율로 계산한 추정치입니다.';

    const fbody = flow.map((f) => `
      <tr><th scope="row">${f.year}년</th><td>${man(f.cash)}</td><td>${man(f.opiStock)}</td><td>${man(f.specialStock)}</td>
      <td class="strong">${man(f.cash + f.opiStock + f.specialStock)}</td></tr>`).join('');
    $('bFlow').innerHTML = `
      <thead><tr><th>연도</th><th>현금 입금<small>TAI + OPI 현금, 세전</small></th><th>OPI 주식 매도 가능<small>지급 1년 뒤, 세전 기준액</small></th><th>OPI2 주식 매도 가능<small>세후 주식의 1/3씩</small></th><th>합계</th></tr></thead>
      <tbody>${fbody}</tbody>`;
  }

  // ---------------- 입력 ----------------
  const ids = ['bSalary', 'bUnit', 'bRaise', 'bOpiStock', ...YEARS.map((y) => `bRaise${y}`),'bPerf2026', 'bPerf2027', 'bPerf2028',
    'bOpi2026', 'bOpi2027', 'bOpi2028', 'bTurn', ...YEARS.flatMap((y) => [`bTai${y}h1`, `bTai${y}h2`])];
  const STORE_KEY = 'bonusCalc.v1';

  function num(id, fallback) {
    const v = parseFloat($(id).value);
    return Number.isFinite(v) && v >= 0 ? v : fallback;
  }
  function numSigned(id, fallback) { // 상승률은 음수(삭감)도 허용
    const v = parseFloat($(id).value);
    return Number.isFinite(v) && v > -100 ? v : fallback;
  }
  function readInputs() {
    const unit = $('bUnit').value;
    const inp = {
      salary: num('bSalary', DEFAULTS.bSalary) * MAN,
      unit,
      raises: Object.fromEntries(YEARS.map((y) => [y, numSigned(`bRaise${y}`, 0)])),
      opiStock: Math.min(num('bOpiStock', 0), 50),
      perf: { 2026: num('bPerf2026', 0), 2027: num('bPerf2027', 0), 2028: num('bPerf2028', 0) },
      opi: { 2026: num('bOpi2026', 0), 2027: num('bOpi2027', 0), 2028: num('bOpi2028', 0) },
      tai: {},
      turn: parseInt($('bTurn').value, 10),
    };
    YEARS.forEach((y) => { inp.tai[y] = [num(`bTai${y}h1`, 0), num(`bTai${y}h2`, 0)]; });
    return inp;
  }
  function applyUnitDefaults(unit) {
    const u = UNITS[unit];
    YEARS.forEach((y) => { $(`bTai${y}h1`).value = u.tai[0]; $(`bTai${y}h2`).value = u.tai[1]; });
    if (u.turn) $('bTurn').value = String(u.turn);
    $('bTurnWrap').hidden = u.special !== 'nonmem';
  }
  function resetAll() {
    Object.entries(DEFAULTS).forEach(([id, v]) => { $(id).value = v; });
    applyUnitDefaults(DEFAULTS.bUnit);
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(Object.fromEntries(ids.map((id) => [id, $(id).value])))); } catch (e) { /* 저장 불가 무시 */ }
  }
  function restore() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (!s || !UNITS[s.bUnit]) return false;
      ids.forEach((id) => { if (s[id] != null) $(id).value = s[id]; });
      // 연도별 칸이 없던 이전 저장값은 공통 상승률로 채움
      YEARS.forEach((y) => { if (s[`bRaise${y}`] == null) $(`bRaise${y}`).value = $('bRaise').value; });
      $('bTurnWrap').hidden = UNITS[s.bUnit].special !== 'nonmem';
      return true;
    } catch (e) { return false; }
  }
  function update() {
    const inp = readInputs();
    render(compute(inp), inp);
    save();
  }

  if (!$('bSalary')) return;
  if (!restore()) resetAll();
  $('bUnit').addEventListener('change', (e) => applyUnitDefaults(e.target.value));
  // 공통 상승률을 고치면 연도별 칸을 같은 값으로 채움
  $('bRaise').addEventListener('input', (e) => {
    YEARS.forEach((y) => { $(`bRaise${y}`).value = e.target.value; });
  });
  $('bReset').addEventListener('click', () => { resetAll(); update(); });
  $('tab-bonus').addEventListener('input', update);
  $('tab-bonus').addEventListener('change', update);
  update();

  // 검증용으로 노출
  window.BonusCalc = { compute, incomeTax, bonusBurden, man };
})();
