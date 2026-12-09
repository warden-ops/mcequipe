/**
 * Formulaire d'inscription aux infolettres MC Équipe.
 * Le navigateur envoie seulement prénom, courriel, choix et consentement à un relais serveur
 * (api/infolettre.js). Aucun jeton ni identifiant CRM n'est présent dans cette page.
 * Monter avec : <div data-infolettre-form data-variant="page|band"></div>
 */
(function (global) {
  var CONSENT_VERSION = '2026-12-v1';
  var PRIVACY_URL = 'politique-confidentialite.html';
  var THANKS_URL = 'infolettre-merci.html';

  function endpoint() {
    if (global.MC_NEWSLETTER_ENDPOINT) return global.MC_NEWSLETTER_ENDPOINT;
    var cfg = global.MC_SITE_CONFIG && global.MC_SITE_CONFIG.newsletterEndpoint;
    if (cfg) return cfg;
    if (/^(localhost|127\.0\.0\.1)$/.test(global.location.hostname)) return '/api/infolettre';
    return '';
  }

  var CONSENT_TEXT =
    'Je consens à recevoir par courriel, de la part de MC Équipe (Mathieu Michaud, courtier immobilier, ' +
    'eXp Agence immobilière, 1111, boul. Dr-Frederik-Philips, bureau 601, Saint-Laurent (Québec) H4M 2X6), ' +
    'la ou les publications mensuelles choisies ci-dessus : l\u2019infolettre du marché immobilier ou le guide ' +
    'd\u2019actualité financière et hypothécaire. Je peux me désabonner en tout temps, avec le lien au bas de ' +
    'chaque envoi ou en écrivant à info@mcequipe.com.';

  var uid = 0;

  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') n.textContent = attrs[k];
      else n.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { n.appendChild(c); });
    return n;
  }

  function build(mount) {
    var id = 'nl' + (++uid);
    var variant = mount.getAttribute('data-variant') || 'page';
    var heading = mount.getAttribute('data-heading');
    var lead = mount.getAttribute('data-lead');
    var form = el('form', { 'class': 'mc-nl', novalidate: '', 'aria-label': 'Inscription aux infolettres MC Équipe' });
    form.setAttribute('data-version', CONSENT_VERSION);

    if (heading) form.appendChild(el('h2', { 'class': 'mc-nl__title', text: heading }));
    if (lead) form.appendChild(el('p', { 'class': 'mc-nl__lead', text: lead }));

    var fn = el('div', { 'class': 'mc-nl__field' }, [
      el('label', { 'class': 'mc-nl__label', 'for': id + '-fn', text: 'Prénom' }),
      el('input', { type: 'text', id: id + '-fn', name: 'firstName', autocomplete: 'given-name', required: '', maxlength: '60' })
    ]);
    var em = el('div', { 'class': 'mc-nl__field' }, [
      el('label', { 'class': 'mc-nl__label', 'for': id + '-em', text: 'Courriel' }),
      el('input', { type: 'email', id: id + '-em', name: 'email', autocomplete: 'email', required: '', maxlength: '120', inputmode: 'email' })
    ]);
    form.appendChild(el('div', { 'class': 'mc-nl__row' }, [fn, em]));

    var fs = el('fieldset', {});
    fs.appendChild(el('legend', { 'class': 'mc-nl__legend', text: 'Quelle publication souhaitez-vous recevoir?' }));
    [
      ['marche', 'Infolettre du marché immobilier'],
      ['guide', 'Guide d\u2019actualité financière et hypothécaire'],
      ['both', 'Les deux']
    ].forEach(function (o) {
      var input = el('input', { type: 'radio', name: 'choice', value: o[0], required: '' });
      fs.appendChild(el('label', { 'class': 'mc-nl__choice' }, [input, el('span', { text: o[1] })]));
    });
    form.appendChild(fs);

    var cb = el('input', { type: 'checkbox', name: 'consent', required: '' });
    form.appendChild(el('label', { 'class': 'mc-nl__consent' }, [cb, el('span', { text: CONSENT_TEXT })]));

    // Champ piège pour les robots (invisible pour les humains)
    form.appendChild(el('div', { 'class': 'mc-nl__hp', 'aria-hidden': 'true' }, [
      el('label', { 'for': id + '-hp', text: 'Ne pas remplir' }),
      el('input', { type: 'text', id: id + '-hp', name: 'company_website', tabindex: '-1', autocomplete: 'off' })
    ]));

    form.appendChild(el('button', { type: 'submit', 'class': 'mc-nl__btn', text: 'Je m\u2019abonne' }));
    form.appendChild(el('p', { 'class': 'mc-nl__status', role: 'alert', 'aria-live': 'assertive' }));

    var fine = el('p', { 'class': 'mc-nl__fine' });
    fine.appendChild(document.createTextNode('Nous gardons seulement votre prénom et votre courriel. '));
    fine.appendChild(el('a', { href: PRIVACY_URL, text: 'Politique de confidentialité' }));
    fine.appendChild(document.createTextNode('.'));
    form.appendChild(fine);

    form.addEventListener('submit', onSubmit);
    if (variant === 'band') {
      var band = el('div', { 'class': 'mc-nl--band' }, [el('div', { 'class': 'mc-nl__inner' }, [form])]);
      mount.appendChild(band);
    } else {
      mount.appendChild(form);
    }
  }

  function setStatus(form, msg) { form.querySelector('.mc-nl__status').textContent = msg || ''; }

  function validate(form) {
    var fn = form.firstName.value.trim();
    var em = form.email.value.trim();
    if (!fn) return 'Indiquez votre prénom.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return 'Indiquez un courriel valide.';
    if (!form.querySelector('input[name=choice]:checked')) return 'Choisissez une publication.';
    if (!form.consent.checked) return 'Cochez la case de consentement pour vous abonner.';
    return '';
  }

  function onSubmit(ev) {
    ev.preventDefault();
    var form = ev.currentTarget;
    var btn = form.querySelector('button[type=submit]');
    setStatus(form, '');
    var problem = validate(form);
    if (problem) { setStatus(form, problem); return; }

    var url = endpoint();
    var fallback = 'L\u2019inscription n\u2019a pas fonctionné. Réessayez dans un moment ou écrivez-nous à info@mcequipe.com.';
    if (!url) { setStatus(form, fallback); return; }

    var choice = form.querySelector('input[name=choice]:checked').value;
    var payload = {
      firstName: form.firstName.value.trim(),
      email: form.email.value.trim(),
      choice: choice,
      consent: true,
      consentVersion: CONSENT_VERSION,
      pagePath: global.location.pathname,
      company_website: form.company_website.value
    };
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    var ctl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, 15000) : null;
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
      signal: ctl ? ctl.signal : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, body: j }; });
    }).then(function (res) {
      if (timer) clearTimeout(timer);
      if (res.ok && res.body && res.body.ok === true) {
        global.location.href = THANKS_URL + '?p=' + encodeURIComponent(choice);
        return;
      }
      throw new Error('upstream');
    }).catch(function () {
      if (timer) clearTimeout(timer);
      setStatus(form, fallback);
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
    });
  }

  function init() {
    document.querySelectorAll('[data-infolettre-form]').forEach(function (m) {
      if (!m.dataset.nlInit) { m.dataset.nlInit = '1'; build(m); }
    });
  }
  global.MCInfolettre = { consentText: CONSENT_TEXT, version: CONSENT_VERSION };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(window);
