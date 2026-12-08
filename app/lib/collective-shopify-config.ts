declare global {
  interface Env {
    FORMAL_SHOPIFY_SHOP?: string;
    FORMAL_SHOPIFY_CLIENT_ID?: string;
    FORMAL_SHOPIFY_CLIENT_SECRET?: string;
  }
}

export function collectiveShop(env: Env) {
  const domain = (env.FORMAL_SHOPIFY_SHOP || env.PUBLIC_STORE_DOMAIN || '').trim().toLowerCase();
  return /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(domain) ? domain : null;
}

export function shopifyRosterConfigured(env: Env) {
  return Boolean(collectiveShop(env) && env.FORMAL_SHOPIFY_CLIENT_ID && env.FORMAL_SHOPIFY_CLIENT_SECRET);
}
