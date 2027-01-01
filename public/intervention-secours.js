// Si la page de l'intervenant ne démarre pas (un fichier perdu en route, réseau trop faible) : le dire, et proposer de recommencer.
(function () {
  function help() {
    var page = document.getElementById('page');
    if (!page || document.documentElement.dataset.parti) return;
    page.innerHTML = '<section class="glass iv-card text-center"><h1 class="iv-h1">Pas assez de réseau</h1><p class="iv-p">La page n\'a pas pu s\'ouvrir en entier.</p><button type="button" class="et-main">Réessayer</button></section>';
    page.querySelector('button').onclick = function () { location.reload(); };
  }
  addEventListener('error', function (e) { if (e.target && e.target.type === 'module') help(); }, true);
  setTimeout(help, 20000);
})();
