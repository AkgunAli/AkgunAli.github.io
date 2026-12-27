// App Store Connect metadata + screenshot + review-video uploader that runs INSIDE a logged-in
// appstoreconnect.apple.com tab (Claude in Chrome: javascript_tool). It uses ASC's own web API
// (/iris/v1, same endpoints as the public App Store Connect API, authenticated by the browser session),
// so no API key and no file picker are needed.
//
// How to use (see store/README.md):
// 1. Publish the files on a public HTTPS host with CORS (GitHub Pages works):
//      <BASE>/listing.json                {code: {name, subtitle, promo, keywords, description}}
//      <BASE>/screenshots/<code>/1.jpg..5.jpg  (1320x2868)
//      <BASE>/review.mp4                  (optional, small: compress first)
// 2. Open https://appstoreconnect.apple.com/apps in the tab (other ASC pages wrap fetch too; the hidden
//    iframe below gets a clean fetch for cross-origin requests).
// 3. Paste this file's text with CONFIG filled in, run it, then poll `JSON.stringify(window.__asc)` until
//    done is true. A javascript_tool call times out after ~45 s, so the work runs in the background.
// 4. The public files may stay (Ali agreed on 2026-11-19).
const CONFIG = {
  appId: '6852810009',                       // numeric App Store Connect app id
  base: 'https://akgunali.github.io/unclaimed/store',
  privacyUrl: 'https://akgunali.github.io/unclaimed/privacy.html',
  supportUrl: 'https://akgunali.github.io/unclaimed/',
  shots: 5,
  displayType: 'APP_IPHONE_67',          // the 6.9"/6.7" set; accepts 1320x2868
  review: {notes: "Unclaimed: Lost Bag Mysteries is a single-player deduction game set in a fictional lost-property office in the New York subway. The player opens a bag, looks at the things inside, and listens to two to four people who all say the bag is theirs. A lie is caught by choosing one sentence and the thing in the bag that proves it false (in later bags, two things). The last person left gets the bag. All characters, stories and businesses are fictional; the game is not affiliated with any transit agency.\n\nSetup: none. No account or login. On first launch choose a language, then tap any bag. A short practice bag plays itself once and then lets the player do the same steps (\"Skip\" ends it).\n\nIn-app purchase: one non-consumable, \"All Bags\" (com.akgunali.unclaimed.allbags). Weeks 1 and 2 (bags 1-10) and the bag of the day are free. To see the purchase: on the home screen scroll down to Week 3 and tap any bag with a lock (11-40). The price comes from StoreKit. \"Restore purchases\" is on that screen and in Settings (top right on the home screen).\n\nGame Center: two leaderboards (total stars, time for the bag of the day). The Game Center sign-in screen is only shown if the player opens Settings > Leaderboards; scores are submitted only when already signed in.\n\nExternal services: none of our own. The app makes no network requests; fonts, art and all texts are bundled. Purchases go through the App Store and leaderboards through Game Center. An optional daily reminder is a local notification scheduled on the device.\n\nRegional differences: none. All content is available in every region; the app is in 12 languages.\n\nData: Data Not Collected. Progress is stored only on the device.", copyContactFromAppId: '6849704280'},                          // e.g. {notes: '...', copyContactFromAppId: '6836359313', video: 'review.mp4'}
  // listing.json code -> App Store Connect locales (ASC uses region codes for some languages)
  map: {'en':['en-US','en-GB','en-AU','en-CA'],'fr':['fr-FR','fr-CA'],'es':['es-ES','es-MX'],'ar':['ar-SA'],'bn':['bn-BD'],
    'ca':['ca'],'zh-Hans':['zh-Hans'],'zh-Hant':['zh-Hant'],'hr':['hr'],'cs':['cs'],'da':['da'],'nl':['nl-NL'],'fi':['fi'],
    'de':['de-DE'],'el':['el'],'gu':['gu-IN'],'he':['he'],'hi':['hi'],'hu':['hu'],'id':['id'],'it':['it'],'ja':['ja'],
    'kn':['kn-IN'],'ko':['ko'],'ms':['ms'],'ml':['ml-IN'],'mr':['mr-IN'],'nb':['no'],'pl':['pl'],'pt-BR':['pt-BR'],
    'pt-PT':['pt-PT'],'pa':['pa-IN'],'ro':['ro'],'ru':['ru'],'sk':['sk'],'sl':['sl-SI'],'sv':['sv'],'ta':['ta-IN'],
    'te':['te-IN'],'th':['th'],'tr':['tr'],'uk':['uk'],'ur':['ur-PK'],'vi':['vi']},
};

(async () => {
  const S = window.__asc = { done: false, log: [], errors: [] };
  const frame = document.createElement('iframe'); frame.style.display = 'none'; document.body.appendChild(frame);
  const nf = (...a) => frame.contentWindow.fetch(...a);               // clean fetch for GitHub Pages + Apple upload hosts
  const api = async (method, url, body) => {
    const r = await fetch(url, { method, credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {}
    if (r.status >= 300) S.errors.push([method, url, r.status, t.slice(0, 300)]);
    return { s: r.status, j };
  };
  const get = async (u) => (await api('GET', u)).j;
  // upload one asset (screenshot or review attachment): reserve, PUT the parts, commit
  const upload = async (type, rel, relType, relId, url, name) => {
    const blob = await (await nf(url)).blob();
    const r = await api('POST', `/iris/v1/${type}`, { data: { type, attributes: { fileName: name, fileSize: blob.size }, relationships: { [rel]: { data: { type: relType, id: relId } } } } });
    if (r.s >= 300) return false;
    const { id } = r.j.data;
    for (const op of r.j.data.attributes.uploadOperations) {
      const h = {}; (op.requestHeaders || []).forEach((x) => { h[x.name] = x.value; });
      if (!(await nf(op.url, { method: op.method, headers: h, body: blob.slice(op.offset, op.offset + op.length) })).ok) return false;
    }
    return (await api('PATCH', `/iris/v1/${type}/${id}`, { data: { type, id, attributes: { uploaded: true } } })).s < 300;
  };
  try {
    const L = await (await nf(CONFIG.base + '/listing.json?' + Date.now())).json();
    const ver = (await get(`/iris/v1/apps/${CONFIG.appId}/appStoreVersions?filter[appStoreState]=PREPARE_FOR_SUBMISSION,DEVELOPER_REJECTED,REJECTED,METADATA_REJECTED`)).data[0];
    const info = (await get(`/iris/v1/apps/${CONFIG.appId}/appInfos`)).data.find((x) => x.attributes.appStoreState !== 'READY_FOR_SALE') || (await get(`/iris/v1/apps/${CONFIG.appId}/appInfos`)).data[0];
    // 1) texts: app info (name, subtitle, privacy) first; creating it also creates the version localization
    const il = (await get(`/iris/v1/appInfos/${info.id}/appInfoLocalizations?limit=200`)).data;
    for (const [code, locs] of Object.entries(CONFIG.map)) for (const loc of locs) {
      const d = L[code]; if (!d) continue;
      const a = { name: d.name, subtitle: d.subtitle, privacyPolicyUrl: CONFIG.privacyUrl };
      const e = il.find((x) => x.attributes.locale === loc);
      if (e) await api('PATCH', `/iris/v1/appInfoLocalizations/${e.id}`, { data: { type: 'appInfoLocalizations', id: e.id, attributes: a } });
      else await api('POST', '/iris/v1/appInfoLocalizations', { data: { type: 'appInfoLocalizations', attributes: { locale: loc, ...a }, relationships: { appInfo: { data: { type: 'appInfos', id: info.id } } } } });
    }
    const vl = (await get(`/iris/v1/appStoreVersions/${ver.id}/appStoreVersionLocalizations?limit=200`)).data;
    const vid = Object.fromEntries(vl.map((x) => [x.attributes.locale, x.id]));
    for (const [code, locs] of Object.entries(CONFIG.map)) for (const loc of locs) {
      const d = L[code]; if (!d || !vid[loc]) continue;
      await api('PATCH', `/iris/v1/appStoreVersionLocalizations/${vid[loc]}`, { data: { type: 'appStoreVersionLocalizations', id: vid[loc], attributes: { description: d.description, keywords: d.keywords, promotionalText: d.promo, supportUrl: CONFIG.supportUrl, marketingUrl: 'https://akgunali.github.io' } } });
      S.log.push(['text', loc]);
    }
    // 2) screenshots (skips ones already there, so it can be rerun)
    for (const [code, locs] of Object.entries(CONFIG.map)) for (const loc of locs) {
      if (!vid[loc]) continue;
      const sj = await get(`/iris/v1/appStoreVersionLocalizations/${vid[loc]}/appScreenshotSets?include=appScreenshots`);
      let set = (sj.data || []).find((s) => s.attributes.screenshotDisplayType === CONFIG.displayType);
      const have = set ? (set.relationships.appScreenshots.data || []).length : 0;
      if (!set) set = (await api('POST', '/iris/v1/appScreenshotSets', { data: { type: 'appScreenshotSets', attributes: { screenshotDisplayType: CONFIG.displayType }, relationships: { appStoreVersionLocalization: { data: { type: 'appStoreVersionLocalizations', id: vid[loc] } } } } })).j.data;
      for (let i = have + 1; i <= CONFIG.shots; i++) await upload('appScreenshots', 'appScreenshotSet', 'appScreenshotSets', set.id, `${CONFIG.base}/screenshots/${code}/${i}.jpg`, `${code}-${i}.jpg`);
      S.log.push(['shots', loc]);
    }
    // 3) review details + video
    if (CONFIG.review) {
      const R = CONFIG.review; let contact = {};
      if (R.copyContactFromAppId) {
        const pv = await get(`/iris/v1/apps/${R.copyContactFromAppId}/appStoreVersions?include=appStoreReviewDetail&limit=1`);
        const a = (pv.included || []).find((x) => x.type === 'appStoreReviewDetails').attributes;
        contact = { contactFirstName: a.contactFirstName, contactLastName: a.contactLastName, contactPhone: a.contactPhone, contactEmail: a.contactEmail };
      }
      const attrs = { ...contact, demoAccountRequired: false, notes: R.notes };
      const ex = await get(`/iris/v1/appStoreVersions/${ver.id}/appStoreReviewDetail`);
      const rd = ex.data ? (await api('PATCH', `/iris/v1/appStoreReviewDetails/${ex.data.id}`, { data: { type: 'appStoreReviewDetails', id: ex.data.id, attributes: attrs } })).j.data
        : (await api('POST', '/iris/v1/appStoreReviewDetails', { data: { type: 'appStoreReviewDetails', attributes: attrs, relationships: { appStoreVersion: { data: { type: 'appStoreVersions', id: ver.id } } } } })).j.data;
      if (R.video) await upload('appStoreReviewAttachments', 'appStoreReviewDetail', 'appStoreReviewDetails', rd.id, `${CONFIG.base}/${R.video}`, R.video);
      S.log.push(['review']);
    }
  } catch (e) { S.errors.push(['exception', String(e)]); }
  S.done = true;
})();
'started: poll JSON.stringify(window.__asc)';
