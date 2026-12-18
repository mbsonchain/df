import {useEffect, useRef, useState} from 'react';
import {Link} from 'react-router';
import {desktopItems, type Folder, type NetworkFile} from '~/content/network-files';
import {archiveViewLinks} from '~/content/views';

function Icon({item}: {item: NetworkFile | Folder}) {
  if (item.kind === 'folder') return <span className="desk-folder"/>;
  if (item.kind === 'paper') return <span className="desk-paper">
    <strong>{item.title}</strong>{item.text}
  </span>;
  return <span className={'desk-' + item.kind}>
    <img data-file={item.id} src={'thumb' in item && item.thumb ? item.thumb : item.src} alt="" draggable={false}/>
    {item.kind === 'app' && <b>CONAMORE</b>}
  </span>;
}

function FileIcon({file}: {file: NetworkFile}) {
  const icon = <>
    <span className="desk-art" aria-hidden="true"><Icon item={file}/></span>
    <span className="desk-name">{file.name}</span>
  </>;
  if (file.kind === 'app' || file.kind === 'film') {
    return <Link className="desk-file" to={file.href} state={{fromDesktop: true}}>{icon}</Link>;
  }
  if (file.kind === 'pdf') {
    return <a className="desk-file" href={file.href}>{icon}</a>;
  }
  return <Link className="desk-file" to={archiveViewLinks[0] + '?work=' + encodeURIComponent(file.id)}>{icon}</Link>;
}

export function NetworkDesktop() {
  const [folder, setFolder] = useState<Folder | null>(null);
  const windowRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (folder) windowRef.current?.showModal();
  }, [folder]);

  return <>
    <div className="network-desktop">
      {desktopItems.map(item => item.kind === 'folder'
        ? <button className="desk-file" type="button" key={item.id} onClick={() => setFolder(item)} aria-haspopup="dialog">
            <span className="desk-art" aria-hidden="true"><Icon item={item}/></span>
            <span className="desk-name">{item.name}</span>
          </button>
        : <FileIcon file={item} key={item.id}/>)}
    </div>
    <dialog className="desk-window" ref={windowRef} onClose={() => setFolder(null)}
      aria-labelledby="desk-title" onClick={event => {
        if (event.target === event.currentTarget) windowRef.current?.close();
      }}>
      {folder && <div>
        <header>
          <button type="button" aria-label="Close folder" onClick={() => windowRef.current?.close()}>×</button>
          <h2 id="desk-title">{folder.name}</h2>
        </header>
        <div className="desk-contents">{folder.files.map(file => <FileIcon key={file.id} file={file}/>)}</div>
      </div>}
    </dialog>
  </>;
}
