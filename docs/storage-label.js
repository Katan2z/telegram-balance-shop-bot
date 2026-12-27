// Calculator and BK8 Print share the same offsets, validation and date strings.
(function (root) {
  'use strict';
  function format(date) {
    return date.toLocaleTimeString('ru-RU', {hour:'2-digit',minute:'2-digit'}) + ', ' +
      date.toLocaleDateString('ru-RU', {day:'2-digit',month:'2-digit'});
  }

  function stages(start, mode) {
    const {hours, temperingHours:hold, readyHours:ready} = mode;
    const valid = value => Number.isFinite(value) && value > 0;
    if (!Number.isFinite(start.getTime()) || !valid(hours) ||
        [hold,ready].some(value => value != null && (!valid(value) || value >= hours)) ||
        (hold != null && ready != null && hold > ready)) {
      throw new Error('Проверьте сроки и порядок этапов в каталоге.');
    }
    const rows = [];
    function add(label, offset, kind) {
      const date = new Date(start.getTime() + offset * 3600000);
      if (!Number.isFinite(date.getTime())) throw new Error('Некорректная дата на этикетке.');
      rows.push({label, date, value:format(date), kind});
    }
    add('Начало', 0, 'start');
    if (hold != null) add('Выдержка до', hold, 'ready');
    if (ready != null) add(mode.readyLabel || 'После дефроста', ready, 'ready');
    add(mode.endLabel || 'Годно до', hours, 'expire');
    return rows;
  }

  function url(base, product, start, mode, count) {
    stages(start, mode);
    if (!product.trim() || !Number.isInteger(count) || count < 1 || count > 100)
      throw new Error('Выберите продукт и укажите от 1 до 100 этикеток.');
    const target = new URL('print/index.html', base);
    const params = target.searchParams;
    params.set('product', product);
    params.set('start', start.toISOString());
    params.set('count', String(count));
    params.set('mode', mode.title);
    for (const key of ['hours','temperingHours','readyHours','readyLabel','endLabel']) {
      if (mode[key] != null) params.set(key, String(mode[key]));
    }
    return target.href;
  }
  root.BK8Label = {format, stages, url};
})(globalThis);
