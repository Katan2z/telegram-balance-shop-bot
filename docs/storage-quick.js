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
    {key:'tomato', label:'Томаты', names:['Помидоры нарезанные'], timers:[
      {at:9, hours:12, name:'Помидоры (мытые дез.)', product:'Томаты мытые (дез.)'},
      {at:10, hours:3, product:'Томаты нарезанные'}]},
    {key:'salad', label:'Салат Айсберг', timers:[{at:8, hours:12},{at:8, hours:3, hold:1}]},
    {key:'onion', label:'Лук нарезанный', names:['Лук нарезанный полукольцами','Лук нарезанный'],
      timers:[{at:8, hours:16},{at:8, hours:3, hold:1}]},
    {key:'crispy', label:'Хрустящий лук', names:['Хрустящий лук','Хрустящий лук (Корона Фуд)'],
      timers:[{at:10, hours:8}]},
    {key:'cheddar', label:'Сыр Чеддер', names:['Сыр ломтики Хохланд/Чеддер','Сыр ломтики Чеддер'],
      timers:[{at:10, hours:12},{at:10, hours:2}]},
    {key:'hohland', label:'Сыр Хохланд', names:['Сыр ломтики Хохланд/Чеддер','Сыр ломтики Хохланд'],
      timers:[{at:10, hours:12},{at:10, hours:2}]},
    {key:'parmesan', label:'Сыр Пармезан', timers:[{at:10, hours:12},{at:10, hours:4}]},
    {key:'cucumber', label:'Огурцы маринованные', timers:[
      {at:9, hours:24, product:'Огурцы с рассолом'},
      {at:9, hours:24, product:'Огурцы без рассола'}]}
  ],
  tube: [
    {key:'sauce', label:'Соус', timers:[{at:9, hours:24, custom:true, product:'Соус'}]},
    {key:'sauce-temper', label:'Темперирование соуса', timers:[{at:9, hours:24, hold:1, custom:true, product:'Соус'}]},
    {key:'parmesan-tube', label:'Пармезан', timers:[{at:9, hours:12, custom:true, product:'Пармезан'}]},
    {key:'parmesan-temper', label:'Темперирование Пармезана', timers:[{at:9, hours:12, hold:1, custom:true, product:'Пармезан'}]}
  ],
  dip: [
    {key:'dip-cheese', label:'Сырный', timers:[{at:9, hours:120, custom:true, product:'Сырный'}]},
    {key:'dip-sweet-chili', label:'Кисло-сладкий чили', timers:[{at:9, hours:120, custom:true, product:'Кисло-сладкий чили'}]},
    {key:'dip-bbq', label:'Барбекю', timers:[{at:9, hours:120, custom:true, product:'Барбекю'}]},
    {key:'dip-honey-mustard', label:'Горчичный мёд', timers:[{at:9, hours:120, custom:true, product:'Горчичный мёд'}]},
    {key:'dip-tomato', label:'Томатный', timers:[{at:9, hours:120, custom:true, product:'Томатный'}]},
    {key:'dip-parmesana', label:'Соус Пармеджана', timers:[{at:9, hours:120, custom:true, product:'Соус Пармеджана'}]},
    {key:'dip-curry', label:'Соус Карри', timers:[{at:9, hours:120, custom:true, product:'Соус Карри'}]},
    {key:'dip-thousand-islands', label:'Соус Тысяча островов', timers:[{at:9, hours:120, custom:true, product:'Соус Тысяча островов'}]}
  ]
};

function storageQuickPrintDate(group, now = new Date(), hour = 8) {
  const date = new Date(now.getTime());
  if (group === 'dip') { date.setSeconds(0, 0); return date; }
  if (group !== 'defrost') date.setDate(date.getDate() + 1);
  date.setHours(group === 'defrost' ? 20 : hour, 0, 0, 0);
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

function storageQuickMode(item, group, key, dryState, prep) {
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

  if (prep) {
    const mode = modes.find(m => m.id === 'moved');
    if (!mode || !positive(item.prepHours) || storageParseHours(item.prepRaw) !== mode.hours ||
        (key === 'cucumber' && !/с\s+рассолом/i.test(mode.label))) {
      bad('нет однозначного срока для первого таймера.');
    }
    return {...mode, endLabel:'Списать до'};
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

function storageQuickJobs(items, group, key, dryState, now = new Date(), selection = 'both') {
  if (key === 'all') {
    // One cheese pair, not two identical sets for alternative brands.
    return storageQuickGroups[group].filter(e => e.key !== 'hohland').flatMap(entry =>
      storageQuickJobs(items, group, entry.key, dryState, now).map(job =>
        entry.key === 'cheddar' ? {...job, product:'Сыр'} : job));
  }
  const entry = storageQuickGroups[group].find(value => value.key === key);
  if (!entry) throw new Error('Выберите продукт.');
  // The first timer of a pair is preparation, the second is production.
  // Durations in the preset are checks on the catalog, never replacement values.
  const paired = entry.timers?.length === 2;
  const jobs = [];
  for (const [index,timer] of (entry.timers || [{}]).entries()) {
    if (paired && selection !== 'both' && selection !== String(index + 1)) continue;
    const item = timer.custom ? {name: timer.product || 'Соус'} : storageQuickItem(timer.name ? {label:timer.name} : entry, items);
    const mode = timer.custom
      ? {id:'production', label: timer.hold ? 'Темперирование' : 'Хранение', hours:timer.hours,
          temperingHours:timer.hold || null, readyHours:timer.hold || null,
          readyLabel:timer.hold ? 'Использовать с' : null, endLabel:'Списать до'}
      : storageQuickMode(item, group, key, dryState, paired && index === 0);
    if (timer.hours && (mode.hours !== timer.hours || (mode.temperingHours ?? 0) !== (timer.hold ?? 0))) {
      throw new Error(entry.label + ': срок в каталоге не совпадает с таймером №' + (index+1) +
        '. Проверьте каталог перед печатью.');
    }
    const start = storageQuickPrintDate(group, now, timer.at);
    const product = group === 'defrost' ? item.name :
      timer.product || entry.label;
    jobs.push({product, start, mode, rows:BK8Label.stages(start, mode)});
  }
  if (!jobs.length) throw new Error('Выберите таймер.');
  return jobs;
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
        <span>На завтра · 08:00</span>Таймеры на закрытие</button>
      <button type="button" data-quick-group="tube" aria-expanded="false" aria-controls="storageQuickEditor">
        <span>На завтра · 09:00</span>Таймеры на тубы</button>
      <button type="button" data-quick-group="dip" aria-expanded="false" aria-controls="storageQuickEditor">
        <span>На завтра · 09:00</span>Соусы дип · 5 дней</button>
    </div>
    <div id="storageQuickEditor" hidden>
      <label for="storageQuickProduct">Продукт</label>
      <select id="storageQuickProduct"></select>
      <div id="storagePair" hidden>
        <label for="storageTimer">Что напечатать</label>
        <select id="storageTimer">
          <option value="both">Оба таймера</option>
          <option value="1">Только первый</option>
          <option value="2">Только второй</option>
        </select>
      </div>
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
        <label><span id="storageCountTitle">Этикеток</span><input id="storageQuickCount" type="number" inputmode="numeric" min="1" max="100" step="1" value="1" required></label>
        <button id="storageQuickSend" type="button" disabled>Печать 30 × 20 мм</button>
      </div>
      <button id="storageBack" type="button">Обычный калькулятор</button>
    </div>`;
  const byId = id => document.getElementById(id);
  const editor = byId('storageQuickEditor'), product = byId('storageQuickProduct');
  const timer = byId('storageTimer');
  const dry = byId('storageDryState'), preview = byId('storageQuickPreview');
  const count = byId('storageQuickCount'), send = byId('storageQuickSend'), status = byId('storageQuickStatus');
  const buttons = panel.querySelectorAll('[data-quick-group]');
  let group = '', displayed = '', size = 1;

  function current() {
    if (window.STORAGE_CATALOG_BLOCKED) throw new Error('Печать недоступна, пока каталог сроков не проверен.');
    return storageQuickJobs(window.STORAGE_ITEMS, group, product.value, dry.value, new Date(), timer.value);
  }
  function showCount() {
    const paired = size > 1;
    byId('storageCountTitle').textContent = paired ? 'Комплектов' : 'Этикеток';
    send.textContent = product.value === 'all' && !paired ? 'Печатать всё' : paired && count.validity.valid ? (product.value === 'all' ? 'Печатать всё · ' : 'Печать · ') + (Number(count.value)*size) + ' шт.' : 'Печать 30 × 20 мм';
  }
  function render() {
    if (!group) return;
    const all = product.value === 'all';
    byId('storageDry').hidden = product.value !== 'jalapeno-dry' && !(all && group === 'closing');
    if (all) editor.appendChild(preview);
    else editor.insertBefore(preview,status);
    byId('storagePair').hidden = storageQuickGroups[group].find(e => e.key === product.value)?.timers?.length !== 2;
    try {
      const jobs = current();
      const signature = JSON.stringify(jobs);
      if (signature === displayed) return;
      size = jobs.length;
      showCount();
      displayed = signature;
      preview.innerHTML = jobs.map(job => '<strong translate="no">' + storageSafeText(job.product) + '</strong>' +
        job.rows.map(row => storageDateRow(row.label, row.value, row.kind)).join('')).join('');
      status.textContent = '';
      send.disabled = false;
    } catch (error) {
      displayed = '';
      size = 1;
      showCount();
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
    product.prepend(new Option('Все продукты','all'));
    product.value = 'all';
    timer.value = 'both';
    dry.value = '';
    displayed = '';
    render();
  }
  buttons.forEach(button => button.addEventListener('click', () =>
    selectGroup(button.dataset.quickGroup === group ? '' : button.dataset.quickGroup)));
  byId('storageBack').addEventListener('click', () => selectGroup(''));
  product.addEventListener('change', () => { dry.value = ''; timer.value = 'both'; render(); });
  timer.addEventListener('change', render);
  count.addEventListener('input', showCount);
  dry.addEventListener('change', render);
  document.addEventListener('bk8:storage-updated', render);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
  send.addEventListener('click', () => {
    if (!count.reportValidity()) return;
    try {
      const jobs = current();
      if (JSON.stringify(jobs) !== displayed) {
        render();
        status.textContent = 'Дата или сроки изменились. Проверьте предпросмотр и нажмите «Печать» ещё раз.';
        return;
      }
      storageOpenPrint(jobs, Number(count.value));
    } catch (error) {
      render();
      status.textContent = error.message;
    }
  });
}

storageBuildQuickPrint();
