const { chromium } = require('playwright'); const fs = require('fs'); const { ROOT, SITE, SHOTS } = require('./lieux.js');
const S = SHOTS, fake = fs.readFileSync(ROOT + '/promo/fake-supabase.js', 'utf8');
const MOB = { width: 390, height: 844 }, DESK = { width: 1280, height: 900 };
(async () => { const b = await chromium.launch(); const errs = []; let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
  const open = async (role, theme, vp, label) => { const ctx = await b.newContext({ viewport: vp, locale: 'fr-FR', colorScheme: theme, hasTouch: vp.width < 500, isMobile: vp.width < 500 });
    await ctx.addInitScript(([r, t]) => { localStorage.setItem('fake.role', r); localStorage.setItem('gc.theme', t); }, [role, theme]);
    await ctx.route(/vendor\/supabase\.js/, r => r.fulfill({ contentType: 'application/javascript', body: fake }));
    const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(label + ': ' + e.message));
    p.on('console', m => { if (m.type() === 'error') errs.push(label + ' console: ' + m.text()); }); p.on('dialog', d => d.accept());
    await p.clock.setFixedTime(new Date('2027-03-10T10:00:00')); await p.goto(SITE + '/app.html'); await p.waitForSelector('#page > *'); await p.waitForTimeout(800); return p; };
  const vis = (p, sel) => p.locator(sel).evaluateAll(l => l.filter(e => e.offsetParent !== null || getComputedStyle(e).position === 'fixed' && getComputedStyle(e).display !== 'none').length);
  const tabs = p => p.locator('.tabbar .tab-btn span').allTextContents();
  const title = p => p.textContent('[data-bind="page-title"]');

  // ---------- Patron, telephone ----------
  { const p = await open('admin', 'dark', MOB, 'patron-mobile');
    ok((await tabs(p)).join('|') === 'Accueil|Chantiers|Planning|Plus', 'patron mobile: onglets = ' + (await tabs(p)).join('|'));
    ok(await p.locator('.tabbar .fab').isVisible(), 'bouton photo visible');
    ok(!(await p.locator('aside').isVisible()), 'barre laterale cachee sur telephone');
    ok(await p.locator('header [data-action="refresh"]').isHidden() && await p.locator('header [data-action="theme"]').isHidden(), 'en-tete allege (rafraichir/theme dans Plus)');
    ok(await p.locator('.tabbar [data-page="dashboard"]').evaluate(e => e.classList.contains('on')), 'Accueil actif');
    ok(/Message de GestChantier/.test(await p.textContent('[data-bind="notices"]')) && !/Maintenance terminée/.test(await p.textContent('#page')), 'accueil: annonce en cours affichee, annonce expiree absente');
    await p.screenshot({ path: S + '/n-accueil.png' });
    const box = await p.locator('.tabbar').boundingBox(); ok(Math.round(box.y + box.height) === 844, 'barre collee en bas (' + Math.round(box.y + box.height) + ')');
    // le dernier element de la page n'est pas cache par la barre
    await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(200);
    const last = await p.evaluate(() => { const els = [...document.querySelectorAll('#page *')].filter(e => e.children.length === 0 && e.getBoundingClientRect().height > 0); return Math.max(...els.map(e => e.getBoundingClientRect().bottom)); });
    ok(last <= box.y - 8, 'bas de page degage de la barre (' + Math.round(last) + ' <= ' + Math.round(box.y) + ')');
    await p.click('header [data-action="bell"]'); await p.waitForSelector('[data-modal]'); ok(/Message de GestChantier/.test(await p.textContent('[data-modal]')), 'cloche: annonce listee'); await p.click('[data-modal] [data-action="close"]');
    await p.click('[data-read]'); ok(await p.locator('[data-bind="notices"]').isHidden(), 'annonce: « J\'ai lu » la retire'); await p.waitForTimeout(300); await p.click('header [data-action="bell"]'); await p.waitForSelector('[data-modal]'); ok(!/Message de GestChantier/.test(await p.textContent('[data-modal]')), 'cloche: une annonce lue n\'y revient pas'); await p.click('[data-modal] [data-action="close"]');
    await p.click('.tabbar [data-page="projects"]'); await p.waitForTimeout(400); ok(await title(p) === 'Chantiers', 'onglet Chantiers');
    await p.click('.tabbar [data-page="planning"]'); await p.waitForTimeout(400); ok(await title(p) === 'Planning', 'onglet Planning');
    await p.click('.tabbar [data-action="more"]'); await p.waitForSelector('.sheet'); await p.waitForTimeout(350); await p.screenshot({ path: S + '/n-plus.png' });
    const rows = (await p.locator('.sheet .sheet-row span').allTextContents()).join('|');
    ok(rows === 'Équipe|Intervenants|Comptabilité|Outillage|Trophées|Toutes les tâches|Matériel|Messages|Mon offre|Rappels|Mon compte|Passer en thème clair|Rafraîchir|Déconnexion', 'menu Plus (patron): ' + rows);
    await p.click('.sheet [data-go="materials"]'); await p.waitForTimeout(400);
    ok(await title(p) === 'Matériel' && await p.locator('.sheet').count() === 0, 'Plus -> Matériel');
    ok(await p.locator('.tabbar [data-action="more"]').evaluate(e => e.classList.contains('on')), 'onglet Plus actif sur une page rangee dedans');
    await p.click('.tabbar [data-action="more"]'); await p.waitForSelector('.sheet'); await p.click('.sheet [data-do="theme"]'); await p.waitForTimeout(200);
    ok(await p.evaluate(() => document.documentElement.classList.contains('light')), 'Plus -> theme clair'); await p.screenshot({ path: S + '/n-clair.png' });
    await p.click('.tabbar [data-action="more"]'); await p.waitForSelector('.sheet'); await p.click('.sheet [data-do="account"]'); await p.waitForSelector('[data-modal]');
    ok(/Mon compte/.test(await p.textContent('[data-modal]')), 'Plus -> Mon compte'); await p.click('[data-modal] [data-action="close"]');
    // photo en un geste
    await p.click('.tabbar [data-page="dashboard"]'); await p.waitForTimeout(400);
    const fab = p.locator('.tabbar [data-bind="quick-photo"]');
    ok(await fab.getAttribute('capture') === 'environment' && await fab.getAttribute('accept') === 'image/*', 'bouton photo: ouvre l\'appareil photo');
    await fab.setInputFiles(ROOT + '/public/icons/icon-192.png'); await p.waitForSelector('.sheet form'); await p.waitForTimeout(400); await p.screenshot({ path: S + '/n-photo.png' });
    ok(/Ton chantier du jour est déjà choisi/.test(await p.textContent('.sheet')) && await p.locator('.sheet select[name=project]').inputValue() === 'p-3', 'photo: chantier du jour preselectionne (' + await p.locator('.sheet select[name=project] option:checked').textContent() + ')');
    ok(await p.locator('.sheet select[name=project] option').count() === 4, 'photo: seuls les chantiers ouverts sont proposes');
    await p.fill('.sheet textarea', 'Bandes terminées dans le salon'); await p.click('.sheet button[type=submit]'); await p.waitForSelector('[data-modal] img.photo'); await p.waitForTimeout(400);
    ok(/Photo ajoutée au journal/.test(await p.textContent('#toast')), 'photo: confirmation'); 
    ok(/Bandes terminées dans le salon/.test(await p.textContent('[data-modal] [data-bind="list"]')), 'photo: la note apparait dans le journal du chantier'); await p.screenshot({ path: S + '/n-journal.png' });
    const t = await p.locator('#toast').boundingBox(); ok(!t || t.y < 200, 'message de confirmation en haut, loin de la barre');
    await p.context().close(); }

  // ---------- Compagnon, telephone ----------
  { const p = await open('ouvrier', 'light', MOB, 'compagnon-mobile');
    ok((await tabs(p)).join('|') === 'Accueil|Chantiers|Planning|Plus', 'compagnon: onglets');
    await p.click('.tabbar [data-action="more"]'); await p.waitForSelector('.sheet'); const rows = (await p.locator('.sheet .sheet-row span').allTextContents()).join('|');
    ok(!/Équipe/.test(rows) && /Outillage/.test(rows), 'compagnon: pas d\'Équipe dans Plus (' + rows + ')');
    await p.click('.sheet [data-action="close"]');
    await p.evaluate(() => document.querySelector('.tabbar [data-page="dashboard"]').dataset.page = 'companies'); await p.click('.tabbar [data-page="companies"]'); await p.waitForTimeout(400);
    ok(await title(p) === 'Accueil', 'compagnon: page super-admin refusee -> ' + await title(p));
    await p.context().close(); }

  // ---------- Patron, ordinateur ----------
  { const p = await open('admin', 'light', DESK, 'patron-ordi');
    ok(!(await p.locator('.tabbar').isVisible()), 'ordinateur: pas de barre du bas');
    const side = (await p.locator('aside .nav-btn').allTextContents()).map(s => s.trim()).join('|');
    ok(side === 'Accueil|Chantiers|Planning|Équipe|Intervenants|Comptabilité|Outillage|Trophées|Toutes les tâches|Matériel|Messages', 'ordinateur patron: menu = ' + side);
    ok(await p.locator('header [data-action="refresh"]').isVisible() && await p.locator('header [data-action="theme"]').isVisible(), 'ordinateur: rafraichir/theme dans l\'en-tete');
    await p.click('aside [data-page="todos"]'); await p.waitForTimeout(400); ok(await title(p) === 'Toutes les tâches', 'ordinateur: navigation');
    await p.context().close(); }

  // ---------- Super-admin, telephone ----------
  { const p = await open('super', 'dark', MOB, 'super-mobile');
    ok((await tabs(p)).join('|') === 'Pilotage|Entreprises|Utilisateurs|Offres|Annonces', 'super-admin: onglets = ' + (await tabs(p)).join('|'));
    ok(await p.locator('.tabbar .fab').count() === 0 && await p.locator('.tabbar [data-action="more"]').count() === 0, 'super-admin: ni bouton photo ni Plus');
    ok(await title(p) === 'Pilotage', 'titre Pilotage'); const txt = await p.textContent('#page');
    ok(/À valider/.test(txt) && /Babtech/.test(txt) && /Fréquentation/.test(txt), 'pilotage: demandes + frequentation');
    ok(/À relancer/.test(txt) && /Maçonnerie Vidal/.test(txt) && /pas vue depuis 1[89] jours/.test(txt), 'pilotage: entreprise a relancer');
    ok(/Inscriptions non terminées/.test(txt) && /paul\.durand/.test(txt), 'pilotage: inscriptions non finies');
    await p.screenshot({ path: S + '/s-pilotage.png', fullPage: true });
    const w = await p.evaluate(() => document.documentElement.scrollWidth); ok(w <= 390, 'pilotage: pas de defilement horizontal (' + w + ')');
    await p.click('#page [data-do="goto"][data-filter="pending"]'); await p.waitForTimeout(500);
    ok(await title(p) === 'Entreprises' && await p.locator('.chip-btn.on').textContent().then(t => /À valider/.test(t)), 'tuile « À valider » -> Entreprises filtrees');
    ok(await p.locator('[data-bind="list"] > .glass').count() === 1, 'filtre À valider: 1 entreprise');
    await p.click('[data-do="approve"]'); await p.waitForTimeout(600); ok(/Entreprise validée/.test(await p.textContent('#toast')), 'valider une entreprise');
    ok(await p.locator('.chip-btn.on').textContent().then(t => /À valider\s*0/.test(t)), 'filtre garde, compteur a 0');
    await p.click('.chip-btn[data-filter="all"]'); await p.waitForTimeout(200); ok(await p.locator('[data-bind="list"] > .glass').count() === 5, 'toutes: 5 entreprises');
    await p.screenshot({ path: S + '/s-entreprises.png', fullPage: true });
    ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, 'entreprises: pas de defilement horizontal');
    ok(await p.locator('a[href^="mailto:"]').count() >= 4 && await p.locator('a[href^="tel:"]').count() >= 3, 'liens Écrire / Appeler');
    await p.fill('#page input[type=search]', 'roux'); await p.waitForTimeout(200); ok(await p.locator('[data-bind="list"] > .glass').count() === 1, 'recherche « roux »: 1 resultat');
    await p.click('[data-do="view-company"]'); await p.waitForSelector('[data-modal]'); await p.waitForTimeout(300); ok(/Équipe \(/.test(await p.textContent('[data-modal]')), 'fiche entreprise'); await p.screenshot({ path: S + '/s-fiche.png' });
    ok(await p.locator('[data-modal] > div').evaluate(e => e.scrollWidth <= e.clientWidth + 1), 'fiche: tient dans l\'ecran');
    await p.click('[data-modal] [data-action="close"]');
    await p.click('[data-do="suspend-company"]'); await p.waitForTimeout(600); ok(/suspendue/.test(await p.textContent('#toast')), 'suspendre'); 
    ok(await p.locator('#page input[type=search]').inputValue() === 'roux' && await p.locator('[data-do="activate-company"]').count() === 1, 'recherche gardee, bouton Réactiver');
    await p.click('[data-do="activate-company"]'); await p.waitForTimeout(600);
    await p.click('[data-do="notice-to"]'); await p.waitForTimeout(600); ok(await title(p) === 'Annonces', 'bouton Annonce -> ecran Annonces');
    ok(await p.locator('select[name=company] option:checked').textContent() === 'Toitures Roux', 'annonce: entreprise preselectionnee');
    await p.screenshot({ path: S + '/s-annonces.png', fullPage: true });
    await p.fill('input[name=title]', 'Bienvenue sur GestChantier'); await p.fill('textarea[name=body]', 'Appelez-moi si besoin.'); await p.click('form[data-form=notice] button[type=submit]'); await p.waitForTimeout(700);
    ok(/Annonce envoyée/.test(await p.textContent('#toast')) && /Bienvenue sur GestChantier/.test(await p.textContent('#page')) && /Pour Toitures Roux/.test(await p.textContent('#page')), 'annonce envoyee et listee');
    ok(/Terminées/.test(await p.textContent('#page')), 'annonces terminees listees a part');
    await p.locator('[data-do="delete-notice"]').first().click(); await p.waitForTimeout(600); ok(!/Bienvenue sur GestChantier/.test(await p.textContent('#page')), 'annonce retiree');
    await p.click('.tabbar [data-page="users"]'); await p.waitForTimeout(500); await p.screenshot({ path: S + '/s-utilisateurs.png', fullPage: true });
    ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, 'utilisateurs: pas de defilement horizontal');
    const nUsers = await p.locator('[data-bind="list"] > .glass').count(); ok(nUsers >= 7, 'utilisateurs: ' + nUsers + ' fiches');
    await p.click('.chip-btn[data-filter="nocompany"]'); await p.waitForTimeout(200); ok(await p.locator('[data-bind="list"] > .glass').count() === 1, 'filtre Sans entreprise: 1');
    await p.click('.chip-btn[data-filter="all"]'); await p.fill('#page input[type=search]', 'julien'); await p.waitForTimeout(200);
    await p.click('[data-do="reset-password"]'); await p.waitForSelector('[data-modal] input[readonly]'); ok(await p.inputValue('[data-modal] input[readonly]') === 'Xk7mPq2wRt9Z', 'nouveau mot de passe affiche'); await p.click('[data-modal] [data-action="close"]');
    ok(await p.locator('[data-bind="list"] > .glass').filter({ hasText: '(toi)' }).count() === 0, 'recherche filtre bien');
    await p.fill('#page input[type=search]', 'gestchantier'); await p.waitForTimeout(200); ok(await p.locator('[data-bind="list"] [data-do]').count() === 0, 'aucune action possible sur son propre compte super-admin');
    await p.click('.tabbar [data-page="dashboard"]'); await p.waitForTimeout(500); await p.click('#page [data-do="goto"][data-page="log"]'); await p.waitForTimeout(500); const log = await p.textContent('#page');
    ok(/Annonce envoyée/.test(log) && /Annonce retirée/.test(log) && /Entreprise suspendue/.test(log) && /Entreprise approuvée/.test(log), 'journal: les actions faites a l\'instant y sont');
    await p.screenshot({ path: S + '/s-journal.png', fullPage: true });
    await p.fill('#page input[type=search]', 'mot de passe'); await p.waitForTimeout(200); ok(await p.locator('[data-bind="list"] > .glass').count() === 1, 'journal: recherche');
    ok(await p.locator('header [data-action="logout"]').isVisible() && await p.locator('header [data-action="theme"]').isVisible(), 'super-admin mobile: deconnexion + theme dans l\'en-tete');
    await p.context().close(); }

  // ---------- Super-admin, ordinateur ----------
  { const p = await open('super', 'light', DESK, 'super-ordi');
    const side = (await p.locator('aside .nav-btn').allTextContents()).map(s => s.trim()).join('|');
    ok(side === 'Pilotage|Entreprises|Utilisateurs|Offres|Annonces|Journal', 'ordinateur super-admin: menu = ' + side);
    await p.screenshot({ path: S + '/s-ordi-pilotage.png', fullPage: true });
    await p.click('aside [data-page="companies"]'); await p.waitForTimeout(500); await p.screenshot({ path: S + '/s-ordi-entreprises.png', fullPage: true });
    ok(await p.locator('aside [data-page="companies"]').evaluate(e => e.classList.contains('text-brand-400')), 'ordinateur: entree active');
    await p.context().close(); }

  console.log(errs.length ? 'ERREURS JS:\n' + errs.join('\n') : 'aucune erreur JS'); console.log(fails ? fails + ' ECHEC(S)' : 'TOUT PASSE'); await b.close(); })();
