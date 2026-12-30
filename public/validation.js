'use strict';
(() => {
 const toast = document.getElementById('validationToast');
 const message = document.getElementById('validationMessage');
 const progress = toast.querySelector('.validation-progress');
 const duration = 10000;
 let timer, activeDialog, exitAnimation, countdown;
 const stopCountdown = () => {
  clearTimeout(timer);
  if (countdown) {
   progress.style.transform = getComputedStyle(progress).transform;
   countdown.cancel();
   countdown = null;
  }
 };
 const syncCountdown = () => {
  if (!countdown) return;
  if (toast.matches(':hover, :focus-within')) countdown.pause();
  else countdown.play();
 };
 for (const event of ['pointerenter','pointerleave','focusin','focusout']) {
  toast.addEventListener(event, () => queueMicrotask(syncCountdown));
 }
 const resetToast = () => {
  stopCountdown();
  progress.style.transform = '';
  exitAnimation?.cancel();
  exitAnimation = null;
  if (toast.hidePopover && toast.matches(':popover-open')) toast.hidePopover();
  toast.hidden = true;
 };
 const hide = () => {
  stopCountdown();
  if (toast.hidden || exitAnimation) return;
  if (!toast.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
   resetToast();
   return;
  }
  const current = getComputedStyle(toast);
  const animation = toast.animate([
   {opacity: current.opacity, transform: current.transform},
   {opacity: 0, transform: 'translateX(32px)'}
  ], {duration: 140, easing: 'ease-in', fill: 'forwards'});
  exitAnimation = animation;
  animation.onfinish = () => {
   if (exitAnimation === animation) resetToast();
  };
 };
 document.getElementById('dismissValidation').onclick = hide;
 window.hideValidation = hide;
 window.showValidation = text => {
  resetToast();
  activeDialog = [...document.querySelectorAll('dialog[open]')].at(-1);
  (activeDialog || document.body).append(toast);
  message.textContent = text;
  toast.hidden = false;
  toast.showPopover?.();
  if (!progress.animate) {
   timer = setTimeout(hide, duration);
   return;
  }
  const animation = progress.animate(
   [{transform:'scaleX(1)'},{transform:'scaleX(0)'}],
   {duration, fill:'forwards'}
  );
  countdown = animation;
  animation.onfinish = () => {
   if (countdown === animation) hide();
  };
  syncCountdown();
 };
 let invalidQueued = false;
 document.addEventListener('invalid', event => {
  if (invalidQueued) return;
  invalidQueued = true;
  queueMicrotask(() => { invalidQueued = false; });
  const field = event.target;
  const label = field.labels?.[0];
  const name = label?.querySelector('span')?.textContent || label?.childNodes[0]?.textContent.trim() || field.name;
  const instruction = field.validity.valueMissing ? 'Preencha' : 'Confira';
  window.showValidation(name ? instruction + ' o campo “' + name + '”.' : 'Confira o preenchimento do formulário.');
 }, true);
 document.addEventListener('close', event => {
  if (event.target === activeDialog) resetToast();
 }, true);
})();
