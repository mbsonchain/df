import {collectiveShop} from './collective-shopify-config';
import {isProductionSmsOrigin} from './collective-origin';

// AppInstallation metafields belong exclusively to the installed FORMAL app.
// Tokens are request-independent and cached per app/store. Membership is never cached.
type Credentials = {shop: string; clientId: string; secret: string};
let cached: {credentials: Credentials; token: string; until: number} | null = null;

function credentials(env: Env): Credentials {
  const shop = collectiveShop(env);
  if (!shop || !env.FORMAL_SHOPIFY_CLIENT_ID || !env.FORMAL_SHOPIFY_CLIENT_SECRET) throw new Error('Membership storage is not configured.');
  return {shop, clientId: env.FORMAL_SHOPIFY_CLIENT_ID, secret: env.FORMAL_SHOPIFY_CLIENT_SECRET};
}

async function adminToken(config: Credentials, force: boolean) {
  if (!force && cached && cached.credentials.shop === config.shop && cached.credentials.clientId === config.clientId && cached.credentials.secret === config.secret && cached.until > Date.now()) return cached.token;
  const response = await fetch(`https://${config.shop}/admin/oauth/access_token`, {
    method: 'POST', redirect: 'error', headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({grant_type: 'client_credentials', client_id: config.clientId, client_secret: config.secret}).toString(),
  });
  if (!response.ok) throw new Error('Shopify app authentication is unavailable.');
  const result = await response.json() as {access_token?: string; expires_in?: number};
  if (!result.access_token || !result.expires_in) throw new Error('Shopify did not return an app token.');
  cached = {credentials: config, token: result.access_token, until: Date.now() + Math.max(0, result.expires_in - 60) * 1000};
  return cached.token;
}

async function graphql<T>(env: Env, query: string, variables: Record<string, unknown>): Promise<T> {
  const config = credentials(env);
  const endpoint = `https://${config.shop}/admin/api/2026-10/graphql.json`;
  for (const force of [false, true]) {
    const token = await adminToken(config, force);
    const response = await fetch(endpoint, {method: 'POST', redirect: 'error', headers: {
      'X-Shopify-Access-Token': token, 'Content-Type': 'application/json', 'Cache-Control': 'no-store',
    }, body: JSON.stringify({query, variables})});
    if (!force && response.status === 401) continue;
    if (!response.ok) throw new Error('Shopify membership storage is unavailable.');
    const result = await response.json() as {data?: T; errors?: unknown[]};
    if (!result.data || result.errors?.length) throw new Error('Shopify did not complete the membership request.');
    return result.data;
  }
  throw new Error('Shopify did not authorize the membership app.');
}

export type Field<T> = {ownerId: string; namespace: string; key: string; digest: string | null; value: T | null};
interface Metafield {key: string; value: string; compareDigest: string}
const fieldQuery = `query CollectiveField($namespace: String!, $key: String!) {
  currentAppInstallation { id metafield(namespace: $namespace, key: $key) { value compareDigest } }
}`;
const listQuery = (operation: 'CollectiveRosterPage' | 'MessagingFields') => `query ${operation}($namespace: String!, $after: String, $first: Int!) {
  currentAppInstallation { metafields(namespace: $namespace, first: $first, after: $after, reverse: true) {
    edges { cursor node { key value } } pageInfo { hasNextPage endCursor }
  } }
}`;
const setMutation = `mutation WriteCollectiveFields($metafields: [MetafieldsSetInput!]!) {
  metafieldsSet(metafields: $metafields) { userErrors { code field } }
}`;

function namespace(env: Env, kind: string) {
  // An immutable preview must never share production membership or approval state.
  const stage = isProductionSmsOrigin(env.FORMAL_SITE_ORIGIN || '') ? 'live' : 'preview';
  return `formal_${stage}_${kind}`;
}

export async function readField<T>(env: Env, kind: string, key: string): Promise<Field<T>> {
  const ns = namespace(env, kind);
  const {currentAppInstallation: app} = await graphql<{currentAppInstallation: {id: string; metafield: Metafield | null}}>(env, fieldQuery, {namespace: ns, key});
  if (!app?.id) throw new Error('FORMAL app installation was not found.');
  return {ownerId: app.id, namespace: ns, key, digest: app.metafield?.compareDigest ?? null, value: app.metafield ? JSON.parse(app.metafield.value) as T : null};
}

export async function listFieldPage<T>(env: Env, kind: string, after: string | null, first = 25) {
  type Page = {edges: {cursor: string; node: Pick<Metafield, 'key' | 'value'>}[]; pageInfo: {hasNextPage: boolean; endCursor: string | null}};
  const query = listQuery(kind === 'sms_members' ? 'CollectiveRosterPage' : 'MessagingFields');
  const result = await graphql<{currentAppInstallation: {metafields: Page}}>(env, query, {namespace: namespace(env, kind), after, first});
  const page = result.currentAppInstallation.metafields;
  return {rows: page.edges.map(({cursor, node}) => ({cursor, key: node.key, value: JSON.parse(node.value) as T})), ...page.pageInfo};
}

export async function readRosterPage<T>(env: Env, after: string | null) {
  const page = await listFieldPage<T>(env, 'sms_members', after, 50);
  return {...page, rows: page.rows.map(({cursor, value}) => ({cursor, member: value}))};
}

// Shopify can read a set of app-private metafields in one round trip. Keys
// remain GraphQL variables, only numeric aliases are interpolated in the query.
export async function readFieldValues<T>(env: Env, kind: string, keys: string[]): Promise<(T | null)[]> {
  if (!keys.length) return [];
  if (keys.length > 50) throw new Error('Too many metafield keys.');
  const fields = keys.map((_, i) => `v${i}: metafield(namespace: $ns, key: $k${i}) { value }`);
  const declarations = keys.map((_, i) => `$k${i}: String!`);
  const variables: Record<string, unknown> = {ns: namespace(env, kind)};
  keys.forEach((key, i) => { variables[`k${i}`] = key; });
  const result = await graphql<{currentAppInstallation: Record<string, {value: string} | null>}>(env,
    `query MessagingValues($ns: String!, ${declarations.join(',')}) { currentAppInstallation { ${fields.join(' ')} } }`, variables);
  return keys.map((_, i) => {
    const field = result.currentAppInstallation[`v${i}`];
    return field ? JSON.parse(field.value) as T : null;
  });
}

// Every write includes compareDigest, including null for create-only. Shopify applies the batch atomically.
export async function writeFields(env: Env, fields: Field<unknown>[]): Promise<boolean> {
  const metafields = fields.map(field => ({ownerId: field.ownerId, namespace: field.namespace, key: field.key, type: 'json', value: JSON.stringify(field.value), compareDigest: field.digest}));
  const result = await graphql<{metafieldsSet: {userErrors: {code: string}[]}}>(env, setMutation, {metafields});
  const errors = result.metafieldsSet.userErrors;
  if (!errors.length) return true;
  if (errors.every(error => ['STALE_OBJECT', 'INVALID_COMPARE_DIGEST', 'TAKEN'].includes(error.code))) return false;
  throw new Error('Shopify could not save the membership update.');
}

export async function recordKey(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}
