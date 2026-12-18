import {archiveWorks} from '~/content/desert';
import type {Project} from '~/content/network-files';
import {FormalVideo} from './FormalVideo';

// The collapsed and open layouts share the same center cell and media dimensions.
export function NetworkProject({file, expanded, active = expanded, onToggle}: {
  file: Project; expanded: boolean; active?: boolean; onToggle: () => void;
}) {
  const work = archiveWorks.find(entry => entry.id === file.id)!;
  const image = <>
    <img {...{fetchpriority: active ? 'high' : 'auto'}} src={file.src} data-file={file.id}
      loading={active ? 'eager' : 'lazy'} alt="" draggable={false}/>
    {file.kind === 'app' ? <b aria-hidden="true">CONAMORE</b> : <span aria-hidden="true">▷</span>}
  </>;
  const style = 'network-image network-image-' + file.kind;
  return <div className={'network-project' + (expanded ? ' is-open' : '')}>
    {expanded && <div className="project-heading">
      <button type="button" className="file-close" aria-label="Close project" onClick={onToggle}>×</button>
      <span>{work.location} / {work.detail}</span>
    </div>}
    {!expanded
      ? <button type="button" className={style} aria-label={'Open ' + file.title} aria-haspopup="dialog" onClick={onToggle}>{image}</button>
      : work.video
        ? <div className={style}><FormalVideo video={work.video} title={work.title}/></div>
        : <a className={style} href={work.href} aria-label={work.linkLabel}>{image}</a>}
    <div className="project-copy">
      <h2 id={(expanded ? 'open-' : 'title-') + file.id}>{file.title}</h2>
      {expanded && <>
        <p>{work.description}</p>
        {work.video && <a className="network-action" href={work.href}>{work.linkLabel}</a>}
      </>}
    </div>
  </div>;
}
