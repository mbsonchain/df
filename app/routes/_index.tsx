import {Link} from 'react-router';
import {FormalWordmark} from '~/components/FormalWordmark';
import {homeOnly} from '~/lib/launch';

export function meta() {return [{title:'FORMAL'}];}

export default function Home() {
  return <section className="landing" aria-label="FORMAL">{homeOnly
    ? <span className="formal-wordmark locked-entry" role="link" aria-disabled="true" aria-label="FORMAL"><FormalWordmark /></span>
    : <>
        <Link to="/gallery" className="formal-wordmark" aria-label="FORMAL — enter the gallery"><FormalWordmark /></Link>
        <nav className="landing-policies" aria-label="SMS policies">
          <Link to="/sms-privacy">SMS privacy</Link>
          <Link to="/sms-terms">SMS terms</Link>
        </nav>
      </>}
  </section>;
}
