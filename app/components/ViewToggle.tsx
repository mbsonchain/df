import {Link} from 'react-router';
import {FormalText} from './FormalText';

export function ViewToggle({section, labels, links, active, state}: {
  section: 'gallery' | 'network';
  labels: readonly [string, string];
  links: readonly [string, string];
  active: number;
  state?: {archiveWork: string};
}) {
  return <nav className={`view-toggle view-toggle-${section}`} aria-label={`${section} views`}>
    <Link className="view-toggle-label" to={links[0]} state={state} aria-current={active === 0 ? 'page' : undefined}>
      <FormalText>{labels[0]}</FormalText>
    </Link>
    <Link className={`view-toggle-switch ${active === 1 ? 'is-second' : ''}`}
      to={links[active === 0 ? 1 : 0]} state={state}
      aria-label={`Switch to ${labels[active === 0 ? 1 : 0]}`}>
      <span className="view-toggle-track" aria-hidden="true"><span/></span>
    </Link>
    <Link className="view-toggle-label" to={links[1]} state={state} aria-current={active === 1 ? 'page' : undefined}>
      <FormalText>{labels[1]}</FormalText>
    </Link>
  </nav>;
}
