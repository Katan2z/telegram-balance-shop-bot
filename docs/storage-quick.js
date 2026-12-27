// Quick selections use the same catalog modes and print payload as the manual calculator.
const storageQuickGroups = {
  defrost: [
    {key:'tortilla', label:'Тортилья 9″', names:['Тортилья 9"']},
    {key:'crispy-defrost', label:'Хрустящий лук (Корона Фуд)'},
    {key:'buns', label:'Булочки в ассортименте'}
  ],
  closing: [
    {key:'jalapeno-brine', label:'Халапеньо с рассолом', names:['Халапеньо','Халапеньо (Oliveto)']},
    {key:'jalapeno-dry', label:'Халапеньо без рассола', names:['Халапеньо','Халапеньо (Oliveto)']},
    {key:'tomato', label:'Томаты нарезанные', names:['Помидоры нарезанные']},
    {key:'cucumber', label:'Огурцы без рассола', names:['Огурцы маринованные']},
    {key:'salad', label:'Салат Айсберг'},
    {key:'cheddar', label:'Сыр Чеддер', names:['Сыр ломтики Хохланд/Чеддер','Сыр ломтики Чеддер']},
    {key:'hohland', label:'Сыр Хохланд', names:['Сыр ломтики Хохланд/Чеддер','Сыр ломтики Хохланд']},
    {key:'parmesan', label:'Сыр Пармезан'},
    {key:'onion', label:'Лук нарезанный', names:['Лук нарезанный полукольцами','Лук нарезанный']},
    {key:'crispy', label:'Хрустящий лук', names:['Хрустящий лук','Хрустящий лук (Корона Фуд)']}
  ]
};

function storageQuickPrintDate(group, now = new Date()) {
  const date = new Date(now.getTime());
  if (group === 'closing') date.setDate(date.getDate() + 1);
  date.setHours(group === 'closing' ? 8 : 20, 0, 0, 0);
  return date;
}

function storageQuickItem(entry, items) {
  const normalize = name => storageClean(name).toLowerCase().replace(/ё/g,'е')
    .replace(/[″”]/g,'"').replace(/aйсберг/g,'айсберг').replace(/\s+/g,' ');
  // Current imported names first. Older catalog versions can still contain the branded rows.
  for (const name of entry.names || [entry.label]) {
    const matches = items.filter(item => normalize(item?.name) === normalize(name));
    if (matches.length > 1) throw new Error('В каталоге несколько записей для «' + name + '». Уточните продукт.');
    if (matches.length) return matches[0];
  }
  throw new Error('Нет продукта «' + entry.label + '» в актуальном каталоге.');
}

function storageQuickMode(item, group, key, dryState) {
  const modes = storageModesForItem(item);
  const positive = n => Number.isFinite(n) && n > 0;
  const bad = reason => { throw new Error(item.name + ': ' + reason + ' Печать недоступна.'); };
  if (group === 'defrost') {
    const mode = modes.find(m => m.id === 'defrost');
    const conflicts = (raw, hours) => storageClean(raw) && storageParseHours(raw) !== hours;
    if (!mode || ![mode.hours,mode.defrostHours,mode.storageHours].every(positive) ||
        conflicts(item.defrostRaw, mode.defrostHours) || conflicts(item.storageRaw, mode.storageHours) ||
        conflicts(item.prepRaw, mode.hours) ||
        Math.abs(mode.hours - mode.defrostHours - mode.storageHours) > 0.001) {
      bad('проверьте общий срок, разморозку и хранение после неё.');
    }
    return mode;
  }

  const production = modes.filter(m => /^production(?:-\d+)?$/.test(m.id));
  const condition = {
    'jalapeno-brine': /с\s+рассолом/i,
    'jalapeno-dry': /без\s+рассола|с\s+реш[её]тк/i,
    cucumber: /без\s+рассола/i
  }[key];
  const applies = m => !condition || condition.test(m?.label);
  const matches = production.filter(applies);
  if (matches.length !== 1 || !positive(matches[0].hours) ||
      storageProductionVariants(item).filter(applies).length !== 1)
    bad('нет однозначного срока для выбранного условия.');
  const mode = {...matches[0], endLabel:'Списать до'};
  const label = storageClean(mode.label);
  const rawHours = storageParseHours(label.split('(')[0]);
  if (!label || rawHours !== mode.hours || (label.match(/ТД\s*=/ig) || []).length > 1 ||
      (!Array.isArray(item.productionVariants) && production.length === 1 &&
        item.productionHours != null && item.productionHours !== mode.hours)) {
    bad('условие и расчётный срок в каталоге не совпадают.');
  }
  const hold = mode.temperingHours;
  if ((/выдерж|темперир/i.test(label) || ['salad','onion','jalapeno-brine','jalapeno-dry'].includes(key)) &&
      (!positive(hold) || hold >= mode.hours)) bad('не указан корректный срок выдержки.');

  if (key === 'salad') {
    // The restaurant specified 08:00 → 09:00 → 10:00 → 11:00 for iceberg only.
    if (mode.hours !== 3 || hold !== 1) bad('сроки изменились. Уточните время начала использования салата.');
    mode.readyHours = 2;
  }
  if (key === 'jalapeno-brine') {
    // One hour of tempering is INCLUDED, not added to the 12-hour shelf life.
    if (mode.hours !== 12 || hold !== 1) bad('проверьте условие с рассолом: 12 часов, включая час выдержки.');
    mode.readyHours = hold;
  }
  if (key === 'jalapeno-dry') {
    if (!['held','fresh'].includes(dryState)) throw new Error('Укажите, прошёл ли продукт выдержку.');
    if (!/не\s+выдержан/i.test(label)) bad('нет условия для продукта без предварительной выдержки.');
    if (dryState === 'held') mode.temperingHours = null;
    else mode.readyHours = hold;
  }
  if (mode.readyHours) mode.readyLabel = 'Использовать с';
  return mode;
}

function storageQuickJob(items, group, key, dryState, now = new Date()) {
  const entry = storageQuickGroups[group].find(value => value.key === key);
  if (!entry) throw new Error('Выберите продукт.');
  const item = storageQuickItem(entry, items);
  const mode = storageQuickMode(item, group, key, dryState);
  const start = storageQuickPrintDate(group, now);
  const rows = BK8Label.stages(start, mode);
  const product = group === 'defrost' ? item.name : entry.label;
  return {product, start, mode, rows, source:item.name};
}

function storageBuildQuickPrint() {
  const panel = document.getElementById('storageQuickPrint');
  if (!panel) return;
  const manual = document.getElementById('storageManual');
  panel.innerHTML = `
    <div class="storage-shortcuts">
      <button type="button" data-quick-group="defrost" aria-expanded="false" aria-controls="storageQuickEditor">
        <span>Сегодня · 20:00</span>Быстрая печать разморозки</button>
      <button type="button" data-quick-group="closing" aria-expanded="false" aria-controls="storageQuickEditor">
        <span>Завтра · 08:00</span>Таймеры на закрытие</button>
    </div>
    <div id="storageQuickEditor" hidden>
      <label for="storageQuickProduct">Продукт</label>
      <select id="storageQuickProduct"></select>
      <div id="storageDry" hidden>
        <label for="storageDryState">Халапеньо без рассола · на решётке</label>
        <select id="storageDryState">
          <option value="">Выберите условие</option>
          <option value="fresh">Выдержка нужна</option>
          <option value="held">Уже выдержан</option>
        </select>
      </div>
      <div id="storageQuickPreview" aria-live="polite"></div>
      <p id="storageQuickStatus" role="status"></p>
      <div class="storage-quick-actions">
        <label>Этикеток<input id="storageQuickCount" type="number" inputmode="numeric" min="1" max="100" step="1" value="1" required></label>
        <button id="storageQuickSend" type="button" disabled>Печать 30 × 20 мм</button>
      </div>
      <button id="storageBack" type="button">Обычный калькулятор</button>
    </div>`;
  const byId = id => document.getElementById(id);
  const editor = byId('storageQuickEditor'), product = byId('storageQuickProduct');
  const dry = byId('storageDryState'), preview = byId('storageQuickPreview');
  const count = byId('storageQuickCount'), send = byId('storageQuickSend'), status = byId('storageQuickStatus');
  const buttons = panel.querySelectorAll('[data-quick-group]');
  let group = '', displayed = '';

  function current() {
    if (window.STORAGE_CATALOG_BLOCKED) throw new Error('Печать недоступна, пока каталог сроков не проверен.');
    return storageQuickJob(window.STORAGE_ITEMS, group, product.value, dry.value);
  }
  function render() {
    if (!group) return;
    byId('storageDry').hidden = product.value !== 'jalapeno-dry';
    try {
      const job = current();
      const signature = JSON.stringify(job);
      if (signature === displayed) return;
      displayed = signature;
      preview.innerHTML = '<strong translate="no">' + storageSafeText(job.product) + '</strong>' +
        job.rows.map(row => storageDateRow(row.label, row.value, row.kind)).join('');
      status.textContent = '';
      send.disabled = false;
    } catch (error) {
      displayed = '';
      preview.replaceChildren();
      status.textContent = error.message;
      send.disabled = true;
    }
  }
  function selectGroup(next) {
    group = next;
    editor.hidden = !group;
    manual.hidden = !!group;
    buttons.forEach(button => button.setAttribute('aria-expanded', String(button.dataset.quickGroup === group)));
    if (!group) return;
    product.replaceChildren(...storageQuickGroups[group].map(entry => new Option(entry.label,entry.key)));
    dry.value = '';
    displayed = '';
    render();
  }
  buttons.forEach(button => button.addEventListener('click', () =>
    selectGroup(button.dataset.quickGroup === group ? '' : button.dataset.quickGroup)));
  byId('storageBack').addEventListener('click', () => selectGroup(''));
  product.addEventListener('change', () => { dry.value = ''; render(); });
  dry.addEventListener('change', render);
  document.addEventListener('bk8:storage-updated', render);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
  send.addEventListener('click', () => {
    if (!count.reportValidity()) return;
    try {
      const job = current();
      if (JSON.stringify(job) !== displayed) {
        render();
        status.textContent = 'Дата или сроки изменились. Проверьте предпросмотр и нажмите «Печать» ещё раз.';
        return;
      }
      storageOpenPrint(job.product, job.start, job.mode, Number(count.value));
    } catch (error) {
      render();
      status.textContent = error.message;
    }
  });
}

storageBuildQuickPrint();
