let storageQuickGroups = Object.create(null)
function configureQuick(rows){
  const groups=Object.create(null)
  for(const tile of rows){
    if(!tile.active)continue
    tile.products=tile.products.filter(p=>p.active).sort((a,b)=>a.position-b.position||a.key.localeCompare(b.key))
    quickValidate(tile)
    groups[tile.id]=tile.products
  }
  storageQuickGroups=groups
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
    return storageQuickGroups[group].filter(e => e.include_all).flatMap(entry =>
      storageQuickJobs(items, group, entry.key, dryState, now).map(job =>
        entry.batch_label ? {...job, product:entry.batch_label} : job));
  }
  const entry = storageQuickGroups[group].find(value => value.key === key);
  if (!entry) throw new Error('Выберите продукт.');
  // The first timer of a pair is preparation, the second is production.
  // Durations in the preset are checks on the catalog, never replacement values.
  const paired = entry.timers?.length === 2;
  const jobs = [];
  for (const [index,timer] of (entry.timers || [{}]).entries()) {
    if (paired && selection !== 'both' && selection !== String(index + 1)) continue;
    const start=quickStart(timer,now);
    const custom=timer.kind==='custom';
    const item=custom?null:storageQuickItem({label:entry.label,names:timer.catalog.split('|')},items);
    const mode = custom
      ? {id:'production', label: timer.hold ? 'Темперирование' : 'Хранение', hours:timer.hours,
          temperingHours:timer.hold || null, readyHours:timer.hold || null,
          readyLabel:timer.hold ? 'Использовать с' : null, endLabel:'Списать до'}
      : storageQuickMode(item,timer.kind,entry.rule,dryState,timer.kind==='prep');
    // For drained jalapeños the selected state, not a static hold, controls tempering.
    const conditional = entry.rule==='jalapeno-dry' && timer.kind==='production';
    const expectedHold = conditional && dryState==='held' ? 0 : timer.hold;
    const catalogHold = conditional && timer.hold===0 && dryState==='fresh';
    if (mode.hours !== timer.hours || (!catalogHold && (mode.temperingHours ?? 0) !== expectedHold)) {
      throw new Error(entry.label + ': срок в каталоге не совпадает с таймером №' + (index+1) +
        '. Проверьте каталог перед печатью.');
    }
    const product=timer.product;
    if(timer.start!=='fixed')mode.relativeMinutes=timer.start==='now'?0:timer.offset;
    jobs.push({product, start, mode, rows:BK8Label.stages(start, mode)});
  }
  if (!jobs.length) throw new Error('Выберите таймер.');
  return jobs;
}

function storageBuildQuickPrint(rows) {
  const panel = document.getElementById('storageQuickPrint');
  if (!panel) return;
  const manual = document.getElementById('storageManual');
  panel.innerHTML = `
    <div class="storage-shortcuts">
      ${rows.filter(t=>t.active).map(t=>'<button type="button" data-quick-group="'+storageSafeText(t.id)+'" aria-expanded="false" aria-controls="storageQuickEditor"><span>'+storageSafeText(t.description)+'</span>'+storageSafeText(t.title)+'</button>').join('')}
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
    byId('storageDry').hidden = !storageQuickGroups[group].some(p=>p.rule==='jalapeno-dry'&&(all?p.include_all:p.key===product.value));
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
    const total=storageQuickGroups[group].filter(p=>p.include_all).reduce((n,p)=>n+p.timers.length,0);
    if(total<=20)product.prepend(new Option('Все продукты','all'));
    product.selectedIndex = 0;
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
  panel.refresh=render;
  send.addEventListener('click', () => {
    if(panel.loading){status.textContent='Обновляем сроки, повторите через секунду.';return;}
    if (!count.reportValidity()) return;
    try {
      const jobs = current();
      if (!displayed || JSON.stringify(jobs.map(j=>[j.product,j.mode])) !== JSON.stringify(JSON.parse(displayed).map(j=>[j.product,j.mode])) || jobs.some((j,i)=>j.mode.relativeMinutes==null&&j.start.toISOString()!==JSON.parse(displayed)[i].start)) {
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

async function refreshQuick(){
  const panel=document.getElementById('storageQuickPrint')
  if(!panel||panel.loading)return
  panel.loading=true
  try{
    const {SUPABASE_URL:url,SUPABASE_ANON_KEY:key}=window.APP_CONFIG
    const response=await fetch(url+'/rest/v1/rpc/quick_list',{
      cache:'no-store',signal:AbortSignal.timeout(10000),headers:{apikey:key,Authorization:'Bearer '+key}})
    if(!response.ok)throw Error()
    const rows=await response.json()
    configureQuick(rows)
    const snapshot=JSON.stringify(rows)
    if(panel.snapshot!==snapshot){
      document.getElementById('storageManual').hidden=false
      storageBuildQuickPrint(rows)
      panel.snapshot=snapshot
    }else panel.refresh?.()
  }catch{
    panel.snapshot=null
    panel.textContent='Не удалось проверить быстрые плашки. Быстрая печать отключена. Обновите страницу.'
    document.getElementById('storageManual').hidden=false
  }finally{panel.loading=false}
}
if(document.getElementById('storageQuickPrint')){
  document.addEventListener('bk8:storage-updated',refreshQuick)
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshQuick()})
  refreshQuick()
}
