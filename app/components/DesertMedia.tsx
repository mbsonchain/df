import type {WorkSummary} from '~/content/network-work.server';

export function DesertMedia({item}: {item: WorkSummary}) {
  if (item.cover) {
    return <div className="desert-frame formal-cover">
      <img src={item.cover} alt="" loading="lazy" width="640" height="360"/>
      {item.kind === 'film' && <span className="formal-cover-play" aria-hidden="true">▷</span>}
    </div>;
  }
  return <div className="desert-frame formal-conamore-cover" aria-hidden="true">
    <span>visit</span><strong>{item.title}</strong><span>the project / the myth</span>
  </div>;
}
