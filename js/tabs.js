/* 상단 탭 전환: #etf / #bonus 주소와 동기화 */
(function () {
  'use strict';
  const TABS = ['etf', 'bonus'];
  const TITLES = { etf: '주식 모니터링 · QQQ / SCHD / SGOV', bonus: '삼성전자 DS 성과급 계산기' };

  function current() {
    const h = location.hash.replace('#', '');
    return TABS.includes(h) ? h : 'etf';
  }

  function show(tab) {
    document.querySelectorAll('[data-tab-panel]').forEach((el) => {
      el.hidden = el.dataset.tabPanel !== tab;
    });
    document.querySelectorAll('#mainTabs [data-tab]').forEach((b) => {
      const on = b.dataset.tab === tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.title = TITLES[tab];
    window.dispatchEvent(new CustomEvent('tabshown', { detail: tab }));
  }

  document.getElementById('mainTabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    if (location.hash !== '#' + b.dataset.tab) location.hash = b.dataset.tab;
    else show(b.dataset.tab);
  });
  window.addEventListener('hashchange', () => show(current()));
  show(current());
})();
