// Optional, cookieless page counts. There is no UI and nothing waits for Google.
(() => {
  const script = document.currentScript;
  const {measurementId: id, host} = script.dataset;
  if (!/^G-[A-Z0-9]+$/.test(id) || location.origin !== 'https://' + host ||
      window.top !== window || navigator.globalPrivacyControl ||
      navigator.doNotTrack === '1' || window.doNotTrack === '1') return;

  // Respect an earlier refusal. Retire only our previous opt-in and its cookies.
  // Never create a new consent record, analytics cookie, or persistent ID.
  try {
    const key = 'analytics-consent-v1';
    const old = JSON.parse(localStorage.getItem(key));
    if (old?.value === 'decline') return;
    if (old?.value === 'allow') {
      for (const name of ['_ga', '_ga_' + id.slice(2)]) {
        const remove = name + '=; Path=/; Max-Age=0; Secure; SameSite=Lax';
        document.cookie = remove;
        document.cookie = remove + '; Domain=' + host;
      }
      localStorage.removeItem(key);
    }
  } catch {
    // When storage is blocked, skip measurement and leave the site alone.
    return;
  }

  let initialized = false;
  let previous = '';
  const disable = 'ga-disable-' + id;
  function gtag() { window.dataLayer.push(arguments); }
  function count() {
    const link = document.head.querySelector('link[rel="canonical"][href]');
    const robots = document.head.querySelector('meta[name="robots"]')?.content || '';
    if (!link?.href.startsWith(location.origin + '/') || /noindex/i.test(robots) ||
        /^\/(?:embed|(?:mobile-|desktop-)?preview|404)(?:\.|\/|$)/i.test(location.pathname)) {
      window[disable] = true;
      previous = '';
      return;
    }
    const canonical = new URL(link.href);
    const url = canonical.origin + canonical.pathname;
    if (url === previous) return;
    const page = {page_title: document.title, page_location: url, page_referrer: previous};
    previous = url;
    window[disable] = false;
    if (initialized) {
      gtag('set', page);
      gtag('event', 'page_view', {...page, send_to: id});
      return;
    }

    initialized = true;
    window.dataLayer ||= [];
    gtag('consent', 'default', {
      analytics_storage: 'denied', ad_storage: 'denied',
      ad_user_data: 'denied', ad_personalization: 'denied',
      personalization_storage: 'denied', functionality_storage: 'denied'
    });
    const options = {
      allow_google_signals: false, allow_ad_personalization_signals: false,
      ads_data_redaction: true, url_passthrough: false, cookie_update: false,
    };
    gtag('set', {...page, ...options});
    gtag('js', new Date());
    // The configuration records the initial view. Enhanced Measurement is off.
    gtag('config', id, {...page, ...options});
    const tag = document.createElement('script');
    tag.async = true;
    tag.referrerPolicy = 'no-referrer';
    if (script.nonce) tag.nonce = script.nonce;
    tag.src = 'https://www.googletagmanager.com/gtag/js?id=' + id;
    document.head.append(tag);
  }

  function start() {
    const observer = new MutationObserver(sync);
    function sync() {
      try { count(); } catch { observer.disconnect(); }
    }
    observer.observe(document.head, {
      subtree: true, childList: true, attributes: true, attributeFilter: ['href', 'content'],
    });
    window.addEventListener('pageshow', event => {
      if (event.persisted) { previous = ''; sync(); }
    });
    sync();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once: true});
  else start();
})();
