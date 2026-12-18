import {archiveWorks} from '~/content/desert';
import type {Project} from '~/content/network-files';
import {networkImage} from '~/lib/network-images';

// The collapsed and open layouts share the same center cell and media dimensions.
export function NetworkProject({file, expanded, active = expanded, onToggle}: {
  file: Project; expanded: boolean; active?: boolean; onToggle: () => void;
}) {
  const work = archiveWorks.find(entry => entry.id === file.id)!;
  const image = <>
    <img {...{fetchpriority: active ? 'high' : 'auto'}} {...networkImage(file.src)} data-file={file.id}
      loading={active ? 'eager' : 'lazy'} alt="" draggable={false}/>
    {file.kind === 'app' && <b aria-hidden="true">CONAMORE</b>}
  </>;
  const style = 'network-image network-image-' + file.kind;
  return <div className={'network-project' + (expanded ? ' is-open' : '')}>
    {expanded && <div className="project-heading">
      <button type="button" className="file-close" aria-label="Close project" onClick={onToggle}>×</button>
      <span>from strikeout studios</span>
    </div>}
    {!expanded
      ? <button type="button" className={style} aria-label={'Open ' + file.title} aria-haspopup="dialog" onClick={onToggle}>{image}</button>
      : <a className={style} href={work.href} aria-label={work.linkLabel}>{image}</a>}
    <div className="project-copy">
      <h2 id={(expanded ? 'open-' : 'title-') + file.id}>{expanded ? work.title : file.title}</h2>
      {expanded && <p>{work.description}</p>}
    </div>
  </div>;
}
