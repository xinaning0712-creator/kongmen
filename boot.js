/* 孔門男團：啟動、記住進度、清除進度 */
(function () {
  'use strict';
  var KEY = 'kongmen-progress-v1';
  var KEEP = ['collected', 'badges', 'zy', 'vol'];

  var standalone = window.navigator.standalone === true ||
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
    (window.matchMedia && window.matchMedia('(display-mode: fullscreen)').matches);
  if (standalone) document.documentElement.classList.add('standalone');

  function readSaved() {
    try { return JSON.parse(window.localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function save(state) {
    var out = {};
    KEEP.forEach(function (k) { if (state[k] !== undefined) out[k] = state[k]; });
    try { window.localStorage.setItem(KEY, JSON.stringify(out)); } catch (e) {}
  }

  try {
    var app = document.getElementById('app');
    app.innerHTML = '';
    window.DCLite.mount('Main', app, {
      onCreate: function (inst) {
        var saved = readSaved();
        KEEP.forEach(function (k) { if (saved[k] !== undefined) inst.state[k] = saved[k]; });
      },
      afterRender: function (inst) { save(inst.state); },
      extra: function (inst) {
        return {
          resetProgress: function (e) {
            if (e && e.stopPropagation) e.stopPropagation();
            if (!window.confirm('要清除這台平板的圖鑑和稱號，讓下一位同學重新開始嗎？')) return;
            try { window.localStorage.removeItem(KEY); } catch (err) {}
            inst.setState({ collected: {}, badges: {}, badgeOpen: false, unlocked: {}, screen: 'title' });
          }
        };
      }
    });
  } catch (err) {
    var box = document.getElementById('boot-error');
    box.style.display = 'flex';
    box.textContent = '網頁載入時出了點問題，請重新整理再試一次。（' + (err && err.message ? err.message : err) + '）';
  }
})();
