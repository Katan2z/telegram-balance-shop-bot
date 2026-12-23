// Delegate to the document so re-rendered controls and modal dialogs work too.
(() => {
  const controls = 'button, a[href], summary, [role="button"], [data-edit-cell], .employee-v2-main[onclick], input[type="submit"], input[type="button"]';
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const animations = new WeakMap();
  function feedback(event) {
    if (event.type === 'pointerdown' && (event.button !== 0 || !event.isPrimary)) return;
    if (event.type === 'click' && event.detail !== 0) return;
    const target = event.target.closest?.(controls);
    if (!target?.animate || target.closest(':disabled, [aria-disabled="true"], [inert]')) return;
    animations.get(target)?.cancel();
    const frames = [
      {filter:'brightness(.79)', offset:0},
      {filter:'brightness(.84)', offset:.35},
      {filter:'brightness(1)', offset:1}
    ];
    if (!reduced.matches) {
      frames[0].scale = '1';
      frames[1].scale = '.96';
      frames[2].scale = '1';
    }
    animations.set(target, target.animate(frames, {duration:190, easing:'ease-out'}));
  }
  document.addEventListener('pointerdown', feedback, {capture:true, passive:true});
  document.addEventListener('click', feedback, {capture:true, passive:true});
})();
