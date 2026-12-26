function storageFormatDate(date) {
  const time = date.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const dayMonth = date.toLocaleDateString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
  });
  return `${time}, ${dayMonth}`;
}

function storageAddHours(date, hours) {
  return new Date(date.getTime() + Number(hours) * 60 * 60 * 1000);
}

function storageHoursText(hours) {
  if (hours === null || hours === undefined || Number.isNaN(Number(hours))) return "—";
  const totalMinutes = Math.round(Number(hours) * 60);
  const days = Math.floor(totalMinutes / 1440);
  const remAfterDays = totalMinutes % 1440;
  const h = Math.floor(remAfterDays / 60);
  const m = remAfterDays % 60;
  const parts = [];
  if (days) parts.push(`${days} дн.`);
  if (h) parts.push(`${h} ч.`);
  if (m) parts.push(`${m} мин.`);
  return parts.join(" ") || "0 мин.";
}

function storageSafeText(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function storageClean(value) {
  const text = String(value ?? "").trim();
  if (!text || text === "-" || text === " - ") return "";
  return text;
}

function storageParseHours(text) {
  const value = storageClean(text).toLowerCase().replaceAll(",", ".");
  if (!value || value.includes("согласно")) return null;
  let total = 0;
  const dayMatch = value.match(/(\d+(?:\.\d+)?)\s*(?:день|дня|дней|сутки|суток|сут)/);
  const hourMatch = value.match(/(\d+(?:\.\d+)?)\s*(?:час|часа|часов|ч\.?)/);
  const minuteMatch = value.match(/(\d+(?:\.\d+)?)\s*(?:мин|минут|минуты)/);
  if (dayMatch) total += Number(dayMatch[1]) * 24;
  if (hourMatch) total += Number(hourMatch[1]);
  if (minuteMatch) total += Number(minuteMatch[1]) / 60;
  return total > 0 ? total : null;
}

function storageTemperingHours(text) {
  const value = storageClean(text).toLowerCase().replaceAll(",", ".");
  if (!value || !value.includes("выдерж")) return null;

  const beforeHold = value.match(/(\d+(?:\.\d+)?)\s*(?:час|часа|часов|ч\.?)\s*(?:время\s*)?выдерж/);
  if (beforeHold) return Number(beforeHold[1]);

  const includingHold = value.match(/(?:включая|вкл\.?)[^\d]*(\d+(?:\.\d+)?)\s*(?:час|часа|часов|ч\.?)/);
  if (includingHold) return Number(includingHold[1]);

  return 1;
}

function storageModeLabel(text, fallback) {
  return storageClean(text) || fallback || "—";
}

function storageModesForItem(item) {
  const modes = [];
  const hasDefrost = Boolean(item.defrostHours || item.defrostRaw || item.defrostType);
  if (hasDefrost) {
    const totalHours = item.prepHours || ((item.defrostHours || 0) + (item.storageHours || 0));
    if (totalHours) {
      modes.push({
        id: "defrost",
        title: "Дефрост / подготовка",
        badge: "П/Т/Д",
        hours: totalHours,
        defrostHours: item.defrostHours || storageParseHours(item.defrostRaw),
        storageHours: item.storageHours,
        temperingHours: storageTemperingHours(item.prepLabel),
        label: storageModeLabel(item.prepLabel, item.prepRaw),
        place: storageModeLabel(item.prepPlace, item.storageRaw),
      });
    }
  } else {
    const movedHours = item.prepHours || storageParseHours(item.prepRaw);
    if (movedHours) {
      modes.push({
        id: "moved",
        title: "Перемещено в пэн / тубу",
        badge: "ТД",
        hours: movedHours,
        temperingHours: storageTemperingHours(item.prepRaw),
        label: storageModeLabel(item.prepRaw, "ТД"),
        place: storageModeLabel(item.storageRaw, item.prepPlace),
      });
    }
    const openedHours = item.openedHours || storageParseHours(item.prepLabel);
    if (openedHours) {
      modes.push({
        id: "opened",
        title: "Вскрытый сливс / упаковка",
        badge: "ТД",
        hours: openedHours,
        temperingHours: storageTemperingHours(item.prepLabel),
        label: storageModeLabel(item.prepLabel, "ТД"),
        place: storageModeLabel(item.prepPlace, "—"),
      });
    }
  }
  if (Array.isArray(item.productionVariants)) {
    item.productionVariants.forEach((variant, index) => {
      if (!variant.hours) return;
      modes.push({id: `production-${index}`, title: item.productionVariants.length > 1 ? `Производство / условие ${index+1}` : 'Производство / на борту',
        badge: 'ТД', hours: variant.hours, temperingHours: storageTemperingHours(variant.label),
        label: variant.label, place: storageModeLabel(item.productionPlace, '—')});
    });
    return modes;
  }
  const productionHours = storageParseHours(item.productionLabel) || item.productionHours;
  if (productionHours) {
    modes.push({
      id: "production",
      title: "Производство / на борту",
      badge: "ТД",
      hours: productionHours,
      temperingHours: storageTemperingHours(item.productionLabel),
      label: storageModeLabel(item.productionLabel, "ТД"),
      place: storageModeLabel(item.productionPlace, "—"),
    });
  }
  return modes;
}

function storageDetail(label, value) {
  const cleanValue = storageClean(value);
  if (!cleanValue) return "";
  return `<div class="storage-detail"><span>${storageSafeText(label)}</span><strong>${storageSafeText(cleanValue)}</strong></div>`;
}

function storageDateRow(label, value, kind = "") {
  return `
    <div class="storage-date ${kind}" style="padding:10px 12px;">
      <small>${storageSafeText(label)}</small>
      <strong style="font-size:clamp(17px, 2.2vw, 23px); line-height:1.05; white-space:nowrap;">${storageSafeText(value)}</strong>
    </div>
  `;
}

function storageModeCard(item, mode, startDate) {
  const endDate = storageAddHours(startDate, mode.hours);
  const readyDate = mode.id === "defrost" && mode.defrostHours ? storageAddHours(startDate, mode.defrostHours) : null;
  const temperingDate = mode.temperingHours ? storageAddHours(startDate, mode.temperingHours) : null;

  return `
    <div class="storage-mode-card storage-${storageSafeText(mode.id)}">
      <div class="storage-mode-head">
        <div>
          <small>${storageSafeText(mode.title)}</small>
          <strong>${storageHoursText(mode.hours)}</strong>
        </div>
        <span>${storageSafeText(mode.badge)}</span>
      </div>

      ${storageDateRow("Старт", storageFormatDate(startDate), "start")}
      ${temperingDate ? storageDateRow("Темперирование до", storageFormatDate(temperingDate), "ready") : ""}
      ${readyDate ? storageDateRow("Можно использовать с", storageFormatDate(readyDate), "ready") : ""}
      ${storageDateRow("Годно до", storageFormatDate(endDate), "expire")}
      <div class="storage-print-controls" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:12px 0">
      <label style="display:flex;align-items:center;gap:6px;font-size:14px">Этикеток
        <input class="storage-print-count" type="number" min="1" max="100" step="1" value="1" style="width:64px;padding:8px;border:1px solid #aaa;border-radius:8px">
      </label>
      <button type="button" class="storage-print" data-mode="${storageSafeText(mode.id)}" style="background:#b91c1c;color:white;border:0;border-radius:10px;padding:10px 16px;font-weight:600;cursor:pointer">🖨 Печать</button>
    </div>

      <div class="storage-details">
        ${mode.temperingHours ? storageDetail("Выдержка", storageHoursText(mode.temperingHours)) : ""}
        ${mode.defrostHours ? storageDetail("Дефрост", `${storageHoursText(mode.defrostHours)} ${item.defrostType || ""}`) : ""}
        ${mode.storageHours ? storageDetail("После дефроста", storageHoursText(mode.storageHours)) : ""}
        ${storageDetail("Маркировка", mode.label)}
        ${storageDetail("Место", mode.place)}
      </div>
    </div>
  `;
}

function storageBuildCalculator() {
  const tabs = document.getElementById("tabs");
  const app = document.querySelector("main.app");
  const items = window.STORAGE_ITEMS || [];
  if (!tabs || !app || !items.length) return;
  if (!tabs.querySelector('[data-tab="storage"]')) {
    tabs.insertAdjacentHTML("beforeend", '<button class="tab" data-tab="storage">Сроки</button>');
    tabs.querySelector('[data-tab="storage"]').addEventListener("click", () => switchTab("storage"));
  }
  if (!document.getElementById("tab-storage")) {
    app.insertAdjacentHTML("beforeend", `
      <section class="tab-page" id="tab-storage">
        <article class="card storage-panel">
          <h2>⏱️ Калькулятор сроков</h2>
          <p id="storageCatalogStatus" role="status"></p>
          <div class="admin-form storage-form">
            <label>Поиск продукта</label>
            <input id="storageSearch" type="text" placeholder="Например: булочки" />
            <label>Продукт</label>
            <select id="storageProduct"></select>
            <label>Дата и время старта</label>
            <input id="storageStart" type="datetime-local" />
            <details><summary>Размер этикетки</summary><label>Ширина (мм) <input id="storageLabelWidth" type="number" min="15" max="100" value="30"></label><label>Высота (мм) <input id="storageLabelHeight" type="number" min="10" max="100" value="20"></label></details>
            <div id="storageResult" class="storage-result"></div>
          </div>
        </article>
      </section>
    `);
  }
  const search = document.getElementById("storageSearch");
  const product = document.getElementById("storageProduct");
  const start = document.getElementById("storageStart");
  const result = document.getElementById("storageResult");
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  if (!start.value) start.value = now.toISOString().slice(0, 16);

  function filteredItems() {
    const q = search.value.trim().toLowerCase();
    if (!q) return items;
    return items.filter(item => item.name.toLowerCase().includes(q));
  }
  function renderProducts(keepValue = true) {
    const previous = keepValue ? product.value : "";
    const rows = filteredItems();
    product.innerHTML = rows.map(item => `<option value="${items.indexOf(item)}">${storageSafeText(item.name)}</option>`).join("");
    if (previous && [...product.options].some(option => option.value === previous)) product.value = previous;
    calculateResult();
  }
  function calculateResult() {
    const catalogStatus = document.getElementById('storageCatalogStatus');
    if (catalogStatus) catalogStatus.textContent = window.STORAGE_CATALOG_STATUS || 'Встроенные сроки';
    if (window.STORAGE_CATALOG_BLOCKED) {
      result.textContent = 'Необходимо проверить актуальность сроков. Подожди загрузку или обнови страницу.';
      return;
    }
    const item = items[Number(product.value)];
    const startDate = new Date(start.value);
    if (!item || !start.value || Number.isNaN(startDate.getTime())) {
      result.innerHTML = `<p>Выбери продукт и дату/время старта.</p>`;
      return;
    }
    const modes = storageModesForItem(item);
    if (!modes.length) {
      result.innerHTML = `<p>Для этого продукта нет доступного срока в таблице.</p>`;
      return;
    }
    result.innerHTML = `
      <div class="storage-summary">
        <small>Старт</small>
        <strong>${storageFormatDate(startDate)}</strong>
        <span>${storageSafeText(item.name)}</span>
      </div>
      <div class="storage-modes-grid">
        ${modes.map(mode => storageModeCard(item, mode, startDate)).join("")}
      </div>
    `;
  }
  result.addEventListener("click", event => {
    const button = event.target.closest(".storage-print");
    if (!button || window.STORAGE_CATALOG_BLOCKED) return;
    const item = items[Number(product.value)];
    const mode = item && storageModesForItem(item).find(m => m.id === button.dataset.mode);
    const date = new Date(start.value);
    const w = document.getElementById("storageLabelWidth");
    const h = document.getElementById("storageLabelHeight");
    if (!mode || !start.value || Number.isNaN(date.getTime()) || !w.reportValidity() || !h.reportValidity()) return;
    const count = button.parentElement.querySelector(".storage-print-count");
    if (!count.reportValidity()) return;
    if (Number(w.value) !== 30 || Number(h.value) !== 20) {
      alert("Печать через RP215 поддерживает этикетку 30 × 20 мм.");
      return;
    }
    const labelUrl = new URL("print/index.html", window.location.href);
    labelUrl.searchParams.set("product", item.name);
    labelUrl.searchParams.set("start", date.toISOString());
    labelUrl.searchParams.set("hours", String(mode.hours));
    if (mode.defrostHours) labelUrl.searchParams.set("readyHours", String(mode.defrostHours));
    if (mode.temperingHours) labelUrl.searchParams.set("temperingHours", String(mode.temperingHours));
    labelUrl.searchParams.set("mode", mode.title);
    labelUrl.searchParams.set("count", String(Number(count.value)));
    const telegram = window.Telegram?.WebApp;
    if (telegram?.openLink) telegram.openLink(labelUrl.toString());
    else {
      const opened = window.open(labelUrl.toString(), "_blank", "noopener");
      if (!opened) alert("Разреши открытие новой вкладки и открой BK8 Print в Chrome на Android.");
    }
  });
  search.addEventListener("input", () => renderProducts(false));
  product.addEventListener("change", calculateResult);
  start.addEventListener("change", calculateResult);
  document.addEventListener('bk8:storage-updated', () => renderProducts(true));
  renderProducts(false);
}


function storageQuickPrintDate(hour, dayOffset) {
  const date = new Date();
  date.setDate(date.getDate() + dayOffset);
  date.setHours(hour, 0, 0, 0);
  return date;
}

function storageBuildQuickPrint() {
  if (typeof document === "undefined" || typeof document.getElementById !== "function") return;
  const panel = document.getElementById("tab-storage");
  if (!panel || document.getElementById("storageQuickPrint")) return;
  const items = window.STORAGE_ITEMS || [];
  const findItem = name => items.find(item => item.name === name);
  const defs = [
    {key:"tortilla", group:"defrost", item:"Тортилья 9\"", label:"Тортилья 9\""},
    {key:"crispy-defrost", group:"defrost", item:"Хрустящий лук (Корона Фуд)", label:"Хрустящий лук"},
    {key:"buns", group:"defrost", item:"Булочки в ассортименте", label:"Булочки"}
  ];
  const closings = [
    {key:"jalapeno-brine", label:"Халапеньо с рассолом — темперирование", item:"Халапеньо (Oliveto)", hours:3, tempering:1, ready:1, readyLabel:"Можно использовать с"},
    {key:"jalapeno-dry", label:"Халапеньо без рассола — темперирование", item:"Халапеньо (Oliveto)", hours:3, tempering:1, ready:1, readyLabel:"Можно использовать с"},
    {key:"tomato", label:"Томаты нарезанные", item:"Помидоры нарезанные"},
    {key:"cucumber", label:"Огурцы без рассола", item:"Огурцы маринованные", hours:24},
    {key:"salad", label:"Салат Айсберг", item:"Салат Aйсберг", hours:3, tempering:1, ready:2, readyLabel:"Можно использовать с"},
    {key:"cheddar", label:"Сыр Чеддер", item:"Сыр ломтики Чеддер"},
    {key:"hohland", label:"Сыр Хохланд", item:"Сыр ломтики Хохланд"},
    {key:"parmesan", label:"Сыр Пармезан", item:"Сыр Пармезан"},
    {key:"onion", label:"Лук нарезанный", item:"Лук нарезанный", hours:3, tempering:1, ready:2, readyLabel:"Можно использовать с"},
    {key:"crispy", label:"Хрустящий лук", item:"Хрустящий лук (Корона Фуд)", hours:8}
  ];
  panel.insertAdjacentHTML("beforeend", `
    <article class="card storage-panel" id="storageQuickPrint" style="margin-top:16px">
      <h2>⚡ Быстрая печать</h2>
      <p>Выбери продукт — дата и время старта установятся автоматически. Перед печатью проверь сроки на этикетке.</p>
      <label for="storageQuickCount">Количество этикеток</label>
      <input id="storageQuickCount" type="number" min="1" max="100" step="1" value="1" style="max-width:100px">
      <h3>Разморозка · сегодня в 20:00</h3>
      <div class="storage-modes-grid" id="storageQuickDefrost"></div>
      <h3 style="margin-top:18px">Таймеры на закрытие · завтра в 08:00</h3>
      <div class="storage-modes-grid" id="storageQuickClosing"></div>
      <p id="storageQuickStatus" role="status" aria-live="polite"></p>
    </article>`);
  const button = (entry, group) => `<button type="button" class="storage-quick-button" data-quick-group="${group}" data-quick-key="${entry.key}" style="width:100%;padding:12px;border:1px solid #d5d5d5;border-radius:12px;background:#fff;color:inherit;text-align:left;font-weight:600;cursor:pointer">${storageSafeText(entry.label)}<span style="display:block;font-size:12px;font-weight:400;opacity:.7;margin-top:4px">🖨 Быстрая печать</span></button>`;
  document.getElementById("storageQuickDefrost").innerHTML = defs.map(entry => button(entry,"defrost")).join("");
  document.getElementById("storageQuickClosing").innerHTML = closings.map(entry => button(entry,"closing")).join("");
  const all = [...defs, ...closings];
  document.getElementById("storageQuickPrint").addEventListener("click", event => {
    const btn = event.target.closest("[data-quick-key]");
    if (!btn) return;
    const entry = all.find(item => item.key === btn.dataset.quickKey);
    const status = document.getElementById("storageQuickStatus");
    const count = Number(document.getElementById("storageQuickCount").value);
    if (!entry || !Number.isInteger(count) || count < 1 || count > 100) {
      status.textContent = "Укажи количество от 1 до 100.";
      return;
    }
    if (window.STORAGE_CATALOG_BLOCKED) {
      status.textContent = "Каталог сроков ещё проверяется. Печать временно недоступна.";
      return;
    }
    const item = findItem(entry.item);
    if (!item) {
      status.textContent = "Продукт отсутствует в актуальном каталоге: " + entry.item;
      return;
    }
    let mode;
    if (btn.dataset.quickGroup === "defrost") {
      mode = storageModesForItem(item).find(value => value.id === "defrost");
      if (!mode) {
        status.textContent = "Для продукта не найден режим дефростации в каталоге.";
        return;
      }
    } else {
      mode = storageModesForItem(item).find(value => value.id === "production");
      if (!mode && !entry.hours) {
        status.textContent = "В каталоге нет срока производства для этого продукта.";
        return;
      }
      mode = {...(mode || {}), hours: entry.hours || mode.hours,
        temperingHours: entry.tempering ?? mode.temperingHours,
        readyHours: entry.ready ?? null,
        readyLabel: entry.readyLabel || "Можно использовать с",
        endLabel: "Списать до",
        title: entry.label};
    }
    const startDate = btn.dataset.quickGroup === "defrost"
      ? storageQuickPrintDate(20, 0) : storageQuickPrintDate(8, 1);
    const url = new URL("print/index.html", window.location.href);
    url.searchParams.set("product", entry.label);
    url.searchParams.set("start", startDate.toISOString());
    url.searchParams.set("hours", String(mode.hours));
    if (mode.defrostHours) url.searchParams.set("readyHours", String(mode.defrostHours));
    if (mode.temperingHours) url.searchParams.set("temperingHours", String(mode.temperingHours));
    if (mode.readyHours !== null && mode.readyHours !== undefined) url.searchParams.set("readyHours", String(mode.readyHours));
    if (mode.readyLabel) url.searchParams.set("readyLabel", mode.readyLabel);
    if (mode.endLabel) url.searchParams.set("endLabel", mode.endLabel);
    url.searchParams.set("mode", mode.title || entry.label);
    url.searchParams.set("count", String(count));
    const telegram = window.Telegram?.WebApp;
    if (telegram?.openLink) telegram.openLink(url.toString());
    else if (!window.open(url.toString(), "_blank", "noopener")) {
      status.textContent = "Разреши открытие новой вкладки и открой BK8 Print в Chrome на Android.";
    }
  });
}

storageBuildCalculator();
storageBuildQuickPrint();

function storageRp215Job(canvas, count) {
  if (canvas.width !== 240 || canvas.height !== 160 || !Number.isInteger(count) || count < 1 || count > 100)
    throw new Error("Для RP215 выберите 30 × 20 мм и от 1 до 100 копий.");
  const pixels = canvas.getContext("2d").getImageData(0, 0, 240, 160).data;
  const raster = new Uint8Array(30 * 160).fill(255);
  for (let i = 0; i < 240 * 160; i++) {
    if (pixels[i * 4] < 160) raster[i >> 3] &= ~(128 >> (i & 7));
  }
  const header = "SIZE 30 mm,20 mm\r\nCLS\r\nBITMAP 0,0,30,160,0,";
  return "rawbt:base64," + btoa(header + String.fromCharCode(...raster) + "\r\nPRINT 1," + count + "\r\n");
}

function storageLabelImage(name, start, end, width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width * 8;
  canvas.height = height * 8;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "black";
  ctx.textBaseline = "top";
  const usable = canvas.width - 12;
  const dates = ["Начало: " + storageFormatDate(start), "До: " + storageFormatDate(end)];
  for (let size = Math.min(42, Math.floor(canvas.height / 4)); size >= 12; size--) {
    ctx.font = "bold " + size + "px Arial";
    if (dates.some(line => ctx.measureText(line).width > usable)) continue;
    const lines = [];
    let line = "";
    for (const char of String(name).trim().replace(/\s+/g, " ")) {
      if (ctx.measureText(line + char).width > usable) {
        lines.push(line.trim());
        line = "";
      }
      line += char;
    }
    lines.push(line.trim(), ...dates);
    const step = Math.floor((canvas.height - 12) / lines.length);
    if (step < size * 1.18) continue;
    lines.forEach((value, i) => ctx.fillText(value, 6, 6 + i * step));
    return canvas;
  }
  throw new Error("Текст не помещается. Увеличьте размер этикетки.");
}

/* Print in the top-level document: embedded iframe printing is unreliable on mobile. */
// Legacy PNG/system-print helpers are retained for backward compatibility.
function storagePrintLabel(item, mode, start, width, height, count = 1) {
  const end = storageAddHours(start, mode.hours);
  document.getElementById("storagePrintFrame")?.remove();
  document.getElementById("storagePrintStyle")?.remove();
  const style = document.createElement("style");
  style.id = "storagePrintStyle";
  style.textContent = `
    @page { size: ${width}mm ${height}mm; margin: 0; }
    #storagePrintFrame { position:fixed; inset:0; z-index:2147483647; overflow:auto; background:#fff; color:#111; font-family:Arial,sans-serif; }
    #storagePrintFrame * { box-sizing:border-box; }
    #storagePrintFrame .toolbar { padding:16px; background:#f3f4f6; display:flex; gap:12px; align-items:center; flex-wrap:wrap; }
    #storagePrintFrame button { padding:10px 16px; border:0; border-radius:8px; cursor:pointer; font-size:16px; }
    #storagePrintFrame #go { background:#b91c1c; color:white; }
    #storagePrintFrame .label { width:${width}mm; height:${height}mm; padding:1mm; display:flex; flex-direction:column; justify-content:space-between; overflow:hidden; break-after:page; page-break-after:always; }
    #storagePrintFrame .label:last-child { break-after:auto; page-break-after:auto; }
    #storagePrintFrame .name { font-weight:bold; font-size:9pt; line-height:1; overflow-wrap:anywhere; }
    #storagePrintFrame .line { font-size:7pt; line-height:1.05; }
    #storagePrintFrame .end { font-weight:bold; font-size:9pt; }
    @media screen { #storagePrintFrame .label { margin:12px; border:1px solid #aaa; } }
    @media print {
      html, body { margin:0 !important; padding:0 !important; background:white !important; }
      body.storage-printing > :not(#storagePrintFrame) { display:none !important; }
      #storagePrintFrame { position:static !important; display:block !important; overflow:visible !important; color:black !important; }
      #storagePrintFrame .toolbar { display:none !important; }
      #storagePrintFrame .label { margin:0 !important; border:0 !important; }
    }
  `;
  document.head.appendChild(style);
  const panel = document.createElement("div");
  panel.id = "storagePrintFrame";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Предпросмотр этикеток");
  const label = `<div class="label"><div class="name">${storageSafeText(item.name)}</div>
    <div class="line">Начало: ${storageSafeText(storageFormatDate(start))}</div>
    <div class="line end">До: ${storageSafeText(storageFormatDate(end))}</div></div>`;
  panel.innerHTML = `<div class="toolbar"><strong>Этикеток: ${count}</strong>
    <button id="go" type="button">Печать</button><button id="close" type="button">Закрыть</button>
    <button id="labelShare" type="button" disabled>Поделиться этикеткой</button>
    <a id="labelDownload" hidden download="BK8.png">Скачать PNG</a>
    <small>Для Bluetooth откройте PNG в приложении принтера. Размер ${width} × ${height} мм, копий в приложении укажите ${count}.</small>
    <span id="printStatus" role="status"></span></div>${label.repeat(count)}`;
  document.body.appendChild(panel);
  const share = panel.querySelector("#labelShare");
  const download = panel.querySelector("#labelDownload");
  const status = panel.querySelector("#printStatus");
  try {
    const canvas = storageLabelImage(item.name, start, end, width, height);
    if (/Android/i.test(navigator.userAgent) && width === 30 && height === 20) {
      const print = document.createElement("button");
      print.type = "button";
      print.textContent = "Bluetooth · RP215 × " + count;
      share.before(print);
      print.onclick = () => {
        status.textContent = "Если RawBT не открылся, откройте калькулятор в Chrome или передайте PNG. Перед повтором проверьте очередь.";
        window.location.href = storageRp215Job(canvas, count);
      };
    }
    canvas.toBlob(blob => {
      if (!panel.isConnected) return;
      if (!blob) { status.textContent = "Не удалось создать PNG."; return; }
      download.href = URL.createObjectURL(blob);
      download.hidden = false;
      if (!navigator.share || !navigator.canShare || typeof File === "undefined") { share.hidden = true; return; }
      const data = {files: [new File([blob], "BK8.png", {type:"image/png"})]};
      if (!navigator.canShare(data)) { share.hidden = true; return; }
      share.disabled = false;
      share.onclick = async () => {
        try { await navigator.share(data); }
        catch (error) { if (error.name !== "AbortError") status.textContent = "Скачайте PNG и откройте его в приложении принтера."; }
      };
    }, "image/png");
  } catch (error) { status.textContent = error.message; }
  const close = () => {
    if (download.href) URL.revokeObjectURL(download.href);
    document.body.classList.remove("storage-printing");
    panel.remove();
    style.remove();
  };
  panel.querySelector("#close").onclick = close;
  panel.querySelector("#go").onclick = () => {
    if (typeof window.print !== "function") {
      panel.querySelector("#printStatus").textContent = "Печать недоступна в этом браузере.";
      return;
    }
    document.body.classList.add("storage-printing");
    try { window.print(); }
    catch (e) { panel.querySelector("#printStatus").textContent = "Не удалось открыть печать. Попробуй обычный браузер."; }
    finally { document.body.classList.remove("storage-printing"); }
  };
}
