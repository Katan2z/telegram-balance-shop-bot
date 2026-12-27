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

  const fields = ['hours','temperingHours','readyHours','readyLabel','endLabel'];
  function label({product, start, mode}) {
    stages(start, mode);
    if (!product.trim()) throw new Error('Выберите продукт.');
    const data = {product, start:start.toISOString(), mode:mode.title};
    for (const key of fields) if (mode[key] != null) data[key] = mode[key];
    return data;
  }

  function checkCount(count) {
    if (!Number.isInteger(count) || count < 1 || count > 100)
      throw new Error('Укажите от 1 до 100 копий.');
  }

  function url(base, jobs, count) {
    checkCount(count);
    const target = new URL('print/index.html', base);
    const params = target.searchParams;
    params.set('count', String(count));
    if (jobs.length === 1) {
      // Preserve the single-label URL used by the manual calculator and older links.
      for (const [key,value] of Object.entries(label(jobs[0]))) params.set(key, String(value));
    } else if (jobs.length === 2) {
      // An older print page must reject this link, not silently print just half a set.
      params.set('pair', JSON.stringify(jobs.map(label)));
    } else throw new Error('Выберите один или два таймера.');
    return target.href;
  }

  function read(params) {
    checkCount(Number(params.get('count') ?? 1));
    const paired = params.has('pair');
    const data = paired ? JSON.parse(params.get('pair')) : [Object.fromEntries(params)];
    if (!Array.isArray(data) || data.length !== (paired ? 2 : 1) ||
        (paired && (params.has('product') || params.getAll('pair').length !== 1))) {
      throw new Error('Проверьте оба таймера.');
    }
    return data.map(item => {
      if (typeof item?.product !== 'string' || !item.product.trim() || typeof item.start !== 'string')
        throw new Error('Проверьте продукт и дату.');
      const mode = {};
      for (const key of fields) {
        if (item[key] != null) mode[key] = key.endsWith('Label') ? String(item[key]) : Number(item[key]);
      }
      return {product:item.product.trim(), rows:stages(new Date(item.start), mode)};
    });
  }
  root.BK8Label = {format, stages, url, read};
})(globalThis);
