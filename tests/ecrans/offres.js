// Verifications : offres (gratuit / pro / equipe), encart partenaire, conseils par e-mail, espace super-admin « Offres ».
// Vrai navigateur, faux client de demonstration (aucune donnee reelle).
const { chromium } = require('playwright'); const fs = require('fs'); const { ROOT, SITE, SHOTS } = require('./lieux.js');
const S = SHOTS, fake = fs.readFileSync(ROOT + '/promo/fake-supabase.js', 'utf8') + '\nwindow.__db = db; window.__offers = offers;\n';
const MOB = { width: 390, height: 844 }, DESK = { width: 1280, height: 900 };
(async () => {
  const b = await chromium.launch(); const errs = []; let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
  const open = async (role, { vp = MOB, out = false, url = '', label = role, ls = {} } = {}) => {
    const ctx = await b.newContext({ viewport: vp, locale: 'fr-FR', colorScheme: 'dark', hasTouch: vp.width < 500, isMobile: vp.width < 500, serviceWorkers: 'block', acceptDownloads: true });
    await ctx.addInitScript(([r, o, extra]) => { localStorage.setItem('fake.role', r); localStorage.setItem('gc.theme', 'dark'); localStorage.setItem('gc.push.later', String(Date.now() + 9e9));
      Object.entries(extra).forEach(([k, v]) => localStorage.setItem(k, v)); if (o) localStorage.setItem('fake.out', '1'); }, [role, out, ls]);
    await ctx.route(/vendor\/supabase\.js/, r => r.fulfill({ contentType: 'application/javascript', body: fake }));
    const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(label + ': ' + e.message));
    p.on('console', m => { if (m.type() === 'error' && !/serviceWorker|ServiceWorker/.test(m.text())) errs.push(label + ' console: ' + m.text()); }); p.on('dialog', d => d.accept());
    await p.clock.setFixedTime(new Date('2027-03-10T10:00:00')); await p.goto(SITE + '/app.html' + url);
    await p.waitForSelector(out ? 'form[data-form="login"]' : '#page > *'); await p.waitForTimeout(900); return p; };
  const title = p => p.textContent('[data-bind="page-title"]');
  const more = async (p, sel) => { await p.click('.tabbar [data-action="more"]'); await p.waitForSelector('.sheet'); await p.waitForTimeout(300); if (sel) { await p.click('.sheet ' + sel); await p.waitForTimeout(700); } };
  const noOverflow = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  const toast = async p => (await p.locator('#toast').innerText()).replace(/\s+/g, ' ');
  const txt = async loc => (await loc.innerText()).replace(/\s+/g, ' ');
  const closeAll = p => p.evaluate(() => document.querySelectorAll('[data-modal]').forEach(m => m.remove()));
  const shot = (p, n) => p.screenshot({ path: `${S}/of-${n}.png` });

  // ================= PATRON EN OFFRE GRATUITE (telephone) =================
  { const p = await open('admin', { label: 'patron gratuit', ls: { 'fake.plan': 'gratuit' } });
    const sp = p.locator('[data-bind="sponsor-card"]'); await sp.waitFor({ state: 'visible' });
    const t = await txt(sp);
    ok(/publicité · partenaire/i.test(t) && /Négoce du Sud/.test(t) && /-10 % sur le placo/.test(t), 'accueil gratuit : encart partenaire, signalé comme publicité : ' + t.slice(0, 90));
    const a = sp.locator('a[data-sponsor-click]').first();
    ok(await a.getAttribute('href') === 'https://example.com/promo' && await a.getAttribute('target') === '_blank' && /noopener/.test(await a.getAttribute('rel')) && /sponsored/.test(await a.getAttribute('rel')), 'le lien partenaire s\'ouvre à part, sans donner accès à l\'appli');
    ok((await sp.locator('a[href^="tel:"]').getAttribute('href')) === 'tel:0467000000', 'bouton Appeler : ' + await sp.locator('a[href^="tel:"]').getAttribute('href'));
    await p.evaluate(() => { const x = document.querySelector('[data-sponsor-click]'); x.addEventListener('click', e => e.preventDefault()); x.click(); }); await p.waitForTimeout(200);
    ok(await p.evaluate(() => window.__sponsorClicks) === 1, 'un appui sur le lien est compté');
    await p.click('.tabbar [data-page="projects"]'); await p.waitForTimeout(500);
    ok(await p.locator('#page .contractors').count() === 0, 'chantiers : pas de bouton Intervenants en gratuit');
    await p.click('.tabbar [data-page="dashboard"]'); await p.waitForTimeout(700);
    ok(await p.evaluate(() => window.__sponsorViews) === 1 && await sp.isVisible(), 'revenir sur l\'accueil ne recompte pas une vue (1 seule en 10 minutes)');
    await shot(p, 'accueil-gratuit');

    await more(p);
    const rows = (await p.locator('.sheet .sheet-row').allInnerTexts()).map(x => x.trim()).join('|');
    ok(/Messages\|Mon offre\|Rappels\|Mon compte/.test(rows), 'menu Plus du patron : ' + rows);
    await p.click('.sheet [data-do="offer"]'); await p.waitForSelector('[data-plan-card]'); await p.waitForTimeout(300);
    const cur = await txt(p.locator('[data-bind="current"]'));
    ok(/Gratuit/.test(cur) && /Personnes 4 \/ 1/.test(cur) && /Chantiers actifs \d+ \/ 2/.test(cur), 'mon offre : offre en cours et ce qui est utilisé : ' + cur.slice(0, 120));
    ok(/Tu dépasses les limites/.test(cur) && /rien n'est retiré/.test(cur), 'au-delà des limites : rien n\'est retiré, c\'est dit clairement');
    ok(await p.locator('[data-plan-card]').count() === 3, 'les trois offres sont présentées');
    const pro = await txt(p.locator('[data-plan-card="pro"]')), eq = await txt(p.locator('[data-plan-card="equipe"]')), gr = await txt(p.locator('[data-plan-card="gratuit"]'));
    ok(/19 € HT \/ mois/.test(pro) && /Jusqu'à 5 personnes/.test(pro) && /Intervenants/.test(pro) && /Rappels/.test(pro) && /Sans publicité/.test(pro) && /Passer à Pro/.test(pro), 'Pro : ' + pro.slice(0, 150));
    ok(/39 € HT \/ mois/.test(eq) && /15 personnes/.test(eq) && /Plusieurs chefs/.test(eq) && /à venir/.test(eq), 'Équipe : ' + eq.slice(0, 150));
    ok(/0 €/.test(gr) && /C'est ton offre/.test(gr) && /encart partenaire/.test(gr) && /2 chantiers actifs/.test(gr), 'Gratuit : ' + gr.slice(0, 140));
    ok(/aucun paiement n'est demandé/i.test(await txt(p.locator('[data-modal]'))), 'il est écrit qu\'aucun paiement n\'est demandé');
    ok(await noOverflow(p), 'mon offre : pas de débordement sur téléphone'); await shot(p, 'mon-offre');
    await p.click('[data-plan-card="pro"] [data-do="ask"]'); await p.waitForTimeout(500);
    ok(await p.evaluate(() => window.__planAsked) === 'pro' && /Demande envoyée/.test(await txt(p.locator('[data-plan-card="pro"]'))), 'demander Pro : la demande part et reste affichée');
    ok(await p.locator('[data-plan-card="equipe"] [data-do="ask"]').count() === 1, 'on peut encore changer d\'avis pour une autre offre');
    await p.click('[data-plan-card="pro"] [data-do="cancel"]'); await p.waitForTimeout(500);
    ok(await p.evaluate(() => window.__planAsked) === null && /Passer à Pro/.test(await txt(p.locator('[data-plan-card="pro"]'))), 'annuler la demande');
    await closeAll(p);

    await more(p, '[data-go="contractors"]');
    const lock = await txt(p.locator('#page [data-locked]'));
    ok(/Les intervenants font partie de l'offre Pro/.test(lock) && /Voir les offres/.test(lock) && /est gardé/.test(lock), 'intervenants en gratuit : écran expliqué : ' + lock.slice(0, 90));
    await p.click('#page [data-action="offer"]'); await p.waitForSelector('[data-plan-card]'); ok(true, '« Voir les offres » ouvre Mon offre'); await closeAll(p);
    await more(p, '[data-do="reminders"]');
    ok(/Les rappels font partie de l'offre Pro/.test(await txt(p.locator('[data-modal] [data-locked]'))), 'rappels en gratuit : expliqué'); await closeAll(p);

    await p.click('.tabbar [data-page="projects"]'); await p.waitForTimeout(400);
    const before = await p.evaluate(() => window.__db.projects.length);
    await p.click('[data-action="new-project"]'); await p.waitForSelector('form[data-form="project"]'); await p.waitForTimeout(500);
    await p.fill('form[data-form="project"] [name="name"]', 'Chantier de trop'); await p.click('form[data-form="project"] button[type=submit]'); await p.waitForTimeout(500);
    ok(/limitée à 2 chantiers actifs/.test(await toast(p)) && /Mon offre/.test(await toast(p)) && await p.evaluate(() => window.__db.projects.length) === before, 'chantier actif au-delà de la limite : refusé avec l\'explication : ' + (await toast(p)).slice(0, 110));
    await p.selectOption('form[data-form="project"] [name="status"]', 'devis'); await p.click('form[data-form="project"] button[type=submit]'); await p.waitForTimeout(600);
    ok(await p.evaluate(() => window.__db.projects.length) === before + 1, 'le même chantier en « Devis » : accepté');
    await closeAll(p);

    await more(p, '[data-go="team"]');
    const usage = await txt(p.locator('[data-bind="plan-usage"]'));
    ok(/Offre Gratuit : 4 \/ 1 personnes/.test(usage) && /change d'offre/.test(usage), 'équipe : places utilisées : ' + usage);
    await p.click('[data-action="invite"]'); await p.waitForSelector('form[data-form="invite"]');
    await p.fill('form[data-form="invite"] [name="email"]', 'nouveau@exemple.fr'); await p.click('form[data-form="invite"] button[type=submit]'); await p.waitForTimeout(500);
    ok(/limitée à 1 personne/.test(await toast(p)), 'inviter au-delà de la limite : ' + (await toast(p)).slice(0, 90)); await closeAll(p);

    await more(p, '[data-do="account"]'); await p.waitForTimeout(400);
    const acc = await txt(p.locator('[data-modal]'));
    ok(/Mon offre/.test(acc) && /offre Gratuit/.test(acc) && /Conseils par e-mail/.test(acc), 'mon compte : offre et conseils par e-mail');
    const box = p.locator('[data-bind="conseils"]');
    ok(!(await box.isChecked()) && await box.isEnabled(), 'conseils par e-mail : jamais coché d\'avance');
    await box.check(); await p.waitForTimeout(300);
    ok(await p.evaluate(() => window.__mailPref) === true && /Tu recevras nos conseils/.test(await toast(p)), 'cocher la case enregistre l\'accord');
    await box.uncheck(); await p.waitForTimeout(300); ok(await p.evaluate(() => window.__mailPref) === false, 'décocher le retire');
  }

  // ================= GRATUIT SANS PARTENAIRE =================
  { const p = await open('admin', { label: 'patron gratuit sans partenaire', ls: { 'fake.plan': 'gratuit', 'fake.sponsor': '0' } });
    const t = await txt(p.locator('[data-bind="sponsor-card"]'));
    ok(/Offre Pro/i.test(t) && /Voir les offres/.test(t) && !/publicité/i.test(t), 'sans partenaire : le patron voit la présentation de l\'offre Pro : ' + t.slice(0, 100));
    const c = await open('ouvrier', { label: 'compagnon gratuit sans partenaire', ls: { 'fake.plan': 'gratuit', 'fake.sponsor': '0' } });
    ok(await c.locator('[data-bind="sponsor-card"]').isHidden(), 'sans partenaire : rien pour le compagnon'); }

  // ================= COMPAGNON ET CHEF EN GRATUIT =================
  { const p = await open('ouvrier', { label: 'compagnon gratuit', ls: { 'fake.plan': 'gratuit' } });
    const t = await txt(p.locator('[data-bind="sponsor-card"]'));
    ok(/Négoce du Sud/.test(t) && !/Retirer la publicité/.test(t), 'compagnon : encart visible, sans bouton réservé au patron');
    await more(p); ok(!/Mon offre/.test(await txt(p.locator('.sheet'))), 'compagnon : pas de « Mon offre » dans le menu');
    await p.click('.sheet [data-do="reminders"]'); await p.waitForTimeout(500);
    const l = await txt(p.locator('[data-modal] [data-locked]'));
    ok(/Parles-en à ton patron/.test(l) && !/Voir les offres/.test(l), 'compagnon : rappels verrouillés, renvoyé vers son patron');
    const c = await open('chef', { label: 'chef gratuit', ls: { 'fake.plan': 'gratuit' } });
    await more(c, '[data-go="contractors"]');
    ok(/Parles-en à ton patron/.test(await txt(c.locator('#page [data-locked]'))) && await c.evaluate(() => !window.__refus), 'chef : intervenants verrouillés, aucune lecture tentée'); }

  // ================= OFFRE ÉQUIPE (par defaut) ET OFFRE AVEC DATE =================
  { const p = await open('admin', { label: 'patron equipe' });
    ok(await p.locator('[data-bind="sponsor-card"]').isHidden() && await p.evaluate(() => window.__sponsorViews === undefined), 'offre Équipe : aucune publicité, et aucun partenaire demandé');
    await more(p, '[data-go="contractors"]'); ok(await p.locator('#page [data-locked]').count() === 0 && /Martin Électricité/.test(await txt(p.locator('#page'))), 'offre Équipe : intervenants ouverts');
    await more(p, '[data-do="offer"]'); await p.waitForSelector('[data-plan-card]');
    ok(/C'est ton offre/.test(await txt(p.locator('[data-plan-card="equipe"]'))) && /Revenir à Pro/.test(await txt(p.locator('[data-plan-card="pro"]'))) && /Personnes 4 \/ 15/.test(await txt(p.locator('[data-bind="current"]'))), 'mon offre en Équipe : 4 / 15 personnes, retour possible');
    const t = await open('admin', { label: 'patron pro avec date', ls: { 'fake.plan': 'pro', 'fake.until': '2027-03-24' } });
    await more(t, '[data-do="offer"]'); await t.waitForSelector('[data-plan-card]');
    ok(/Active jusqu'au 24/.test(await txt(t.locator('[data-bind="current"]'))) && /jusqu'au 24/.test(await txt(t.locator('[data-plan-card="pro"]'))), 'essai : la date de fin est affichée');
    const e = await open('admin', { label: 'patron essai termine', ls: { 'fake.plan': 'pro', 'fake.until': '2027-03-01' } });
    ok(await e.locator('[data-bind="sponsor-card"]').isVisible(), 'essai terminé : retour en gratuit (encart visible)');
    await more(e, '[data-do="offer"]'); await e.waitForSelector('[data-plan-card]');
    ok(/Ton offre Pro s'est terminée le 0?1 mars/.test(await txt(e.locator('[data-bind="current"]'))) && /Rien n'est supprimé/.test(await txt(e.locator('[data-bind="current"]'))), 'essai terminé : expliqué, rien n\'est supprimé'); }

  // ================= INSCRIPTION ET LIEN DE DESINSCRIPTION =================
  { const p = await open('admin', { out: true, label: 'inscription' });
    const box = p.locator('form[data-form="signup"] [name="conseils"]');
    ok(await box.count() === 1 && !(await box.isChecked()), 'inscription : case « conseils par e-mail » présente et non cochée');
    const u = await open('admin', { out: true, label: 'desinscription', url: '?stop=11111111-2222-4333-8444-555555555555' }); await u.waitForTimeout(900);
    ok(await u.evaluate(() => window.__stop) === '11111111-2222-4333-8444-555555555555' && /tu ne recevras plus/.test(await txt(u.locator('[data-modal]'))), 'lien de désinscription : fonctionne sans être connecté');
    ok(!/stop=/.test(u.url()), 'le lien est nettoyé de la barre d\'adresse');
    const x = await open('admin', { out: true, label: 'desinscription invalide', url: '?stop=nimportequoi' }); await x.waitForTimeout(800);
    ok(await x.evaluate(() => window.__stop === undefined) && await x.locator('[data-modal]').count() === 0, 'lien de désinscription abîmé : ignoré'); }

  // ================= SUPER-ADMIN (telephone) =================
  { const p = await open('super', { label: 'super-admin' });
    const tabs = (await p.locator('.tabbar .tab-btn:visible').allInnerTexts()).map(x => x.trim()).join('|');
    ok(tabs === 'Pilotage|Entreprises|Utilisateurs|Offres|Annonces', 'onglets du bas : ' + tabs);
    const top = await txt(p.locator('#page .glass').first());
    ok(/Demandes d'offre \(1\)/.test(top) && /Maçonnerie Vidal/.test(top) && /demande l'offre Pro/.test(top) && /aujourd'hui en Gratuit/.test(top), 'pilotage : la demande d\'offre est en haut : ' + top.slice(0, 120));
    await p.click('#page [data-do="plan-accept"]'); await p.waitForTimeout(700);
    ok(await p.evaluate(() => window.__planSet.p_company_id === 'c-5' && window.__planSet.p_plan === 'pro' && window.__planSet.p_until === null) && !/Demandes d'offre/.test(await txt(p.locator('#page'))), 'Activer : l\'offre demandée est appliquée, la demande disparaît');
    await p.click('#page [data-do="goto"][data-page="log"]'); await p.waitForTimeout(500);
    ok(await title(p) === 'Journal' && /Offre : Pro/.test(await txt(p.locator('#page'))), 'journal accessible depuis Pilotage, et l\'action y est notée');

    await p.click('.tabbar [data-page="companies"]'); await p.waitForTimeout(500);
    const roux = p.locator('#page .glass', { hasText: 'Toitures Roux' }).first();
    ok(/Pro/.test(await txt(roux.locator('.badge').nth(1))), 'entreprises : l\'offre est affichée sur la fiche : ' + await txt(roux.locator('.badge').nth(1)));
    ok(await p.locator('#page .glass', { hasText: 'Babtech' }).first().locator('[data-do="plan"]').count() === 0, 'pas de bouton Offre pour une entreprise pas encore validée');
    await roux.locator('[data-do="plan"]').click(); await p.waitForSelector('form[data-form="company-plan"]'); await p.waitForTimeout(400);
    ok(await p.isChecked('form[data-form="company-plan"] [name="plan"][value="pro"]'), 'fenêtre Offre : l\'offre actuelle est cochée');
    await p.check('form[data-form="company-plan"] [name="plan"][value="equipe"]'); await p.click('form[data-form="company-plan"] [data-days="14"]');
    ok(await p.inputValue('form[data-form="company-plan"] [name="until"]') === '2027-03-24', '« 14 jours d\'essai » remplit la date : ' + await p.inputValue('form[data-form="company-plan"] [name="until"]'));
    await shot(p, 'offre-entreprise');
    await p.click('form[data-form="company-plan"] button[type=submit]'); await p.waitForTimeout(700);
    ok(await p.evaluate(() => window.__planSet.p_company_id === 'c-3' && window.__planSet.p_plan === 'equipe' && window.__planSet.p_until === '2027-03-24'), 'offre Équipe appliquée jusqu\'au 24 mars');
    ok(/Équipe · jusqu'au 24/.test(await txt(p.locator('#page .glass', { hasText: 'Toitures Roux' }).first())), 'la fiche affiche l\'offre et sa date de fin');
    ok(await noOverflow(p), 'entreprises : pas de débordement'); }

  { const p = await open('super', { label: 'super-admin offres' });
    await p.click('.tabbar [data-page="offers"]'); await p.waitForSelector('[data-bind="revenue"]'); await p.waitForTimeout(300);
    ok(await title(p) === 'Offres', 'page Offres');
    const chips = (await p.locator('[data-offers-tab]').allInnerTexts()).map(x => x.replace(/\s+/g, ' ').trim()).join('|');
    ok(chips === 'Offres 1|Partenaires 1|Conseils e-mail 2', 'trois volets : ' + chips);
    ok(/58 €/.test(await txt(p.locator('[data-bind="revenue"]'))), 'revenu simulé (Équipe 39 + Pro 19, sans les suspendues) : ' + await txt(p.locator('[data-bind="revenue"]')));
    ok(await p.locator('form[data-form="plan"][data-key="gratuit"] [name="price"]').isDisabled(), 'le prix du Gratuit ne se change pas');
    const f = p.locator('form[data-form="plan"][data-key="pro"]');
    ok(await f.locator('[name="price"]').inputValue() === '19' && await f.locator('[name="members"]').inputValue() === '5' && await f.locator('[name="projects"]').inputValue() === '' && await f.locator('[name="contractors"]').isChecked() && !(await f.locator('[name="ads"]').isChecked()), 'Pro : prix, limites et options affichés');
    await shot(p, 'offres');
    await f.locator('[name="price"]').fill('24'); await f.locator('[name="members"]').fill('6'); await f.locator('button[type=submit]').click(); await p.waitForTimeout(700);
    ok(await p.evaluate(() => { const a = window.__planSaved; return a.p_key === 'pro' && a.p_price === 24 && a.p_max_members === 6 && a.p_max_open_projects === null && a.p_max_chefs === 1 && a.p_contractors && a.p_reminders && !a.p_ads; }), 'changer le prix et la limite de Pro');
    ok(/63 €/.test(await txt(p.locator('[data-bind="revenue"]'))), 'le revenu simulé suit : ' + await txt(p.locator('[data-bind="revenue"]')));
    ok(await noOverflow(p), 'offres : pas de débordement');

    await p.click('[data-offers-tab="sponsors"]'); await p.waitForSelector('form[data-form="sponsor"]'); await p.waitForTimeout(300);
    const r1 = await txt(p.locator('[data-sponsor-row]').first());
    ok(/Négoce du Sud/.test(r1) && /En ligne/.test(r1) && /128 vue\(s\), 9 clic\(s\)/.test(r1) && /Tous les métiers/.test(r1), 'partenaires : état et chiffres : ' + r1.slice(0, 130));
    const sf = p.locator('form[data-form="sponsor"]');
    await sf.locator('[name="name"]').fill('Loc Matériel 34'); await sf.locator('[name="title"]').fill('Nacelle à la journée'); await sf.locator('[name="url"]').fill('http://exemple.fr/offre');
    await sf.locator('button[type=submit]').click(); await p.waitForTimeout(600);
    ok(/doit commencer par https/.test(await toast(p)) && await p.locator('[data-sponsor-row]').count() === 1, 'lien non sécurisé (http) : refusé');
    await sf.locator('[name="name"]').fill('Loc Matériel 34'); await sf.locator('[name="title"]').fill('Nacelle à la journée'); await sf.locator('[name="url"]').fill('https://exemple.fr/offre');
    await sf.locator('[name="trade"]').selectOption('Couvreur'); await sf.locator('button[type=submit]').click(); await p.waitForTimeout(700);
    ok(await p.locator('[data-sponsor-row]').count() === 2 && /Loc Matériel 34/.test(await txt(p.locator('[data-sponsor-row]').first())) && /Couvreur/.test(await txt(p.locator('[data-sponsor-row]').first())), 'nouveau partenaire mis en ligne, ciblé couvreurs');
    await p.locator('[data-sponsor-row]').first().locator('[data-do="sponsor-toggle"]').click(); await p.waitForTimeout(700);
    ok(/En pause/.test(await txt(p.locator('[data-sponsor-row]').first())) && /Remettre en ligne/.test(await txt(p.locator('[data-sponsor-row]').first())), 'mise en pause');
    await p.locator('[data-sponsor-row]').first().locator('[data-do="sponsor-edit"]').click(); await p.waitForTimeout(500);
    ok(await p.locator('form[data-form="sponsor"] [name="name"]').inputValue() === 'Loc Matériel 34' && await p.locator('form[data-form="sponsor"] [name="trade"]').inputValue() === 'Couvreur', 'modifier : le formulaire est rempli');
    await p.locator('form[data-form="sponsor"] [name="title"]').fill('Nacelle : -20 %'); await p.locator('form[data-form="sponsor"] button[type=submit]').click(); await p.waitForTimeout(700);
    ok(/Nacelle : -20 %/.test(await txt(p.locator('[data-sponsor-row]').first())) && /En pause/.test(await txt(p.locator('[data-sponsor-row]').first())) && await p.locator('[data-sponsor-row]').count() === 2, 'modification enregistrée, sans doublon, la pause est gardée');
    await p.locator('[data-sponsor-row]').first().locator('[data-do="sponsor-delete"]').click(); await p.waitForTimeout(700);
    ok(await p.locator('[data-sponsor-row]').count() === 1, 'suppression'); await shot(p, 'partenaires');
    ok(await noOverflow(p), 'partenaires : pas de débordement');

    await p.click('[data-offers-tab="contacts"]'); await p.waitForTimeout(500);
    const ct = await txt(p.locator('#page'));
    ok(/Ils ont demandé les conseils \(2\)/.test(ct) && /julien@dupont-platrerie\.fr/.test(ct) && /à l'inscription/.test(ct) && /dans Mon compte/.test(ct) && /règles à respecter/i.test(ct), 'conseils : la liste, l\'origine de l\'accord et les règles');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-do="contacts-csv"]')]);
    const csv = fs.readFileSync(await dl.path(), 'utf8');
    ok(/^\ufeff"email";"prenom";"nom";"entreprise";"metier";"role";"accord_le";"origine";"lien_desinscription"/.test(csv) && csv.split('\r\n').length === 3, 'fichier : en-tête et 2 lignes (' + dl.suggestedFilename() + ')');
    ok(/app\.html\?stop=11111111-2222-4333-8444-555555555555"/.test(csv), 'chaque ligne porte son lien de désinscription');
    ok(/"'=Marc"/.test(csv), 'un nom piégé (formule de tableur) est neutralisé');
    await shot(p, 'conseils'); ok(await noOverflow(p), 'conseils : pas de débordement'); }

  // ================= SUPER-ADMIN (ordinateur) =================
  { const p = await open('super', { vp: DESK, label: 'super-admin ordinateur' });
    const side = (await p.locator('aside .nav-btn:visible').allInnerTexts()).map(x => x.trim()).join('|');
    ok(side === 'Pilotage|Entreprises|Utilisateurs|Offres|Annonces|Journal', 'ordinateur : menu = ' + side);
    await p.click('aside [data-page="offers"]'); await p.waitForSelector('[data-bind="revenue"]'); await p.waitForTimeout(700); ok(await p.locator('aside [data-page="offers"]').evaluate(x => x.classList.contains('text-brand-400')), 'ordinateur : Offres est surligné dans le menu'); await shot(p, 'bureau-offres'); }

  console.log(errs.length ? 'ERREURS JS:\n' + [...new Set(errs)].join('\n') : 'aucune erreur JS');
  console.log(fails ? `${fails} ECHEC(S)` : 'TOUT PASSE'); await b.close(); process.exit(fails || errs.length ? 1 : 0);
})();
