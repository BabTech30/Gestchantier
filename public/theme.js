// Theme clair / sombre : choix enregistre, sinon celui du telephone ou de l'ordinateur
(function () {
  var t = null;
  try { t = localStorage.getItem('gc.theme'); } catch (e) {}
  if (!t) t = window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.classList.toggle('light', t === 'light');
})();
