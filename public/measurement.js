// The tag records the first page. Keep Enhanced Measurement off for route changes.
(() => {
  const script = document.currentScript;
  const {measurementId: id, host} = script.dataset;
  if (!/^G-[A-Z0-9]+$/.test(id) || location.origin !== 'https://' + host ||
      window.top !== window || document.getElementById('optional-analytics')) return;

  const key = 'analytics-consent-v1';
  const lifetime = 180 * 86400;
  const disable = 'ga-disable-' + id;
  const ads = {ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied'};
  let loaded = false;
  let previous = '';
  let choice;

  function forgetCookies() {
    for (const name of ['_ga', '_ga_' + id.slice(2)]) {
      const expiry = name + '=; Path=/; Max-Age=0; Secure; SameSite=Lax';
      document.cookie = expiry;
      document.cookie = expiry + '; Domain=' + host;
    }
  }

  if (navigator.globalPrivacyControl || navigator.doNotTrack === '1' || window.doNotTrack === '1') {
    window[disable] = true;
    try { localStorage.removeItem(key); } catch {}
    forgetCookies();
    return;
  }

  function gtag() { window.dataLayer.push(arguments); }

  function view(url) {
    if (previous === url) return;
    const page = {
      page_location: url,
      page_title: document.title,
      page_referrer: previous || (document.referrer.match(/^https?:\/\/[^/]+/)?.[0] ?? ''),
    };
    if (!loaded) {
      window.dataLayer ||= [];
      gtag('consent', 'default', {...ads, analytics_storage: 'granted'});
      gtag('set', {...page, allow_google_signals: false, allow_ad_personalization_signals: false});
      gtag('js', new Date());

      gtag('config', id, {
        ...page, cookie_domain: host, cookie_expires: lifetime, cookie_update: false,
        allow_google_signals: false, allow_ad_personalization_signals: false,
      });
      const tag = document.createElement('script');
      tag.async = true;
      tag.referrerPolicy = 'no-referrer';
      if (script.nonce) tag.nonce = script.nonce;
      tag.src = 'https://www.googletagmanager.com/gtag/js?id=' + id;
      loaded = true;
      document.head.append(tag);
    } else {
      gtag('set', page);
      gtag('event', 'page_view', {...page, send_to: id});
    }
    previous = url;
  }

  function start() {
    if (document.getElementById('optional-analytics')) return;
    const box = document.createElement('aside');
    box.id = 'optional-analytics';
    box.setAttribute('aria-label', 'Analytics cookies');
    box.innerHTML = `
      <button type="button" class="adjust" aria-label="Change analytics cookie settings" hidden>cookies</button>
      <div>
        <p><span>May we use Google Analytics cookies to count page visits?</span> <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer" aria-label="How Google uses data from sites like this (opens in a new tab)">Details</a></p>
        <button type="button" value="allow">Allow</button>
        <button type="button" value="decline">Decline</button>
      </div>`;
    const adjust = box.querySelector('.adjust');
    const panel = box.querySelector('div');
    box.hidden = true;
    (document.getElementById('analytics-root') || document.body).append(box);

    // Every router updates the canonical link on navigation. Count only public
    // URLs, excluding map selections, query parameters, hashes and form values.
    function sync() {
      const link = document.head.querySelector('link[rel="canonical"][href]');
      const canonical = link?.href.startsWith(location.origin + '/') ? new URL(link.href) : null;
      const robots = document.head.querySelector('meta[name="robots"]')?.content || '';
      const publicPage = canonical && !/noindex/i.test(robots) &&
        !/^\/(?:embed|(?:mobile-|desktop-)?preview|404)(?:\.|\/|$)/i.test(location.pathname);
      box.hidden = !publicPage;
      const active = publicPage && choice === 'allow';
      window[disable] = !active;
      if (active) view(canonical.origin + canonical.pathname);
      else previous = '';
    }

    function apply(next) {
      if (choice !== next) {
        if (next !== 'allow') {
          window[disable] = true;
          if (choice === 'allow') forgetCookies();
        }
        if (loaded) gtag('consent', 'update', {...ads, analytics_storage: next === 'allow' ? 'granted' : 'denied'});
        choice = next;
      }
      panel.hidden = !!choice;
      adjust.hidden = !choice;
      sync();
    }

    function restore() {
      let saved;
      try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
      apply(saved?.until > Date.now() && ['allow', 'decline'].includes(saved.value) ? saved.value : null);
    }

    adjust.onclick = () => {
      panel.querySelector('span').textContent = choice === 'allow'
        ? 'Google Analytics cookies are on. Decline to stop counting your visits.'
        : 'Google Analytics cookies are off. Allow to help us count page visits.';
      panel.hidden = false;
      adjust.hidden = true;
      panel.querySelector('button').focus({preventScroll: true});
    };
    for (const button of panel.querySelectorAll('button')) {
      button.onclick = () => {
        const value = button.value;
        try { localStorage.setItem(key, JSON.stringify({value, until: Date.now() + lifetime * 1000})); } catch {}
        apply(value);
        adjust.focus({preventScroll: true});
      };
    }
    window.addEventListener('storage', event => {
      if (event.key === key || event.key === null) restore();
    });
    window.addEventListener('pageshow', event => {
      if (event.persisted) { previous = ''; restore(); }
    });
    new MutationObserver(sync).observe(document.head, {
      subtree: true, childList: true, attributes: true, attributeFilter: ['href', 'content'],
    });
    restore();
  }
  // Wait for the routers to resolve legacy addresses before the initial hit.
  if (document.readyState === 'complete') start();
  else {
    document.addEventListener('DOMContentLoaded', start, {once: true});
    if (document.readyState === 'interactive') window.addEventListener('load', start, {once: true});
  }
})();
