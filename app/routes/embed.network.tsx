import {DesertArchive} from '~/components/DesertArchive';
import embedStyles from '~/styles/catalog-embed.css?url';
import entranceStyles from '~/styles/network-entrance.css?url';

export function meta() { return [{title: 'Network — FORMAL'}]; }
export function links() {
  return [{rel: 'stylesheet', href: embedStyles}, {rel: 'stylesheet', href: entranceStyles}];
}
export function headers() { return {'Cache-Control': 'private, no-store'}; }

export default function CatalogEmbed() {
  return <div className="site-shell catalog-embed catalog-embed-desert">
    <main id="main" tabIndex={-1}>
      <section className="network-page" aria-label="desert"><DesertArchive embedded/></section>
    </main>
  </div>;
}
