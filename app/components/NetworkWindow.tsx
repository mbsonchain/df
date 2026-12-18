import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import type {Artwork, Folder, NetworkItem, Reading} from '~/content/network-files';
import {FileButton} from './NetworkDesktop';
import {NetworkProject} from './NetworkProject';

type Close = () => void;

function CloseButton({label, close}: {label: string; close: Close}) {
  return <button type="button" className="file-close" aria-label={label} onClick={close}>×</button>;
}

function Photo({file, close, folder, index = 0, select}: {
  file: Artwork; close: Close; folder?: Folder; index?: number; select?: (index: number) => void;
}) {
  const swipe = useRef<{x: number; y: number} | null>(null);
  const total = folder?.files.length ?? 1;
  const previous = folder?.files[index - 1];
  const next = folder?.files[index + 1];

  useEffect(() => {
    // Decode the neighbors while this exposure is on screen.
    for (const neighbor of [previous, next]) {
      if (neighbor) new Image().src = neighbor.src;
    }
  }, [previous, next]);

  return <div className="file-photo" onTouchStart={event => {
    const touch = event.touches[0];
    swipe.current = event.touches.length === 1 ? {x: touch.clientX, y: touch.clientY} : null;
  }} onTouchCancel={() => {swipe.current = null;}} onTouchEnd={event => {
    const start = swipe.current;
    swipe.current = null;
    if (!start || !select || event.touches.length) return;
    const dx = event.changedTouches[0].clientX - start.x;
    const dy = event.changedTouches[0].clientY - start.y;
    if (Math.abs(dx) > Math.max(42, Math.abs(dy) * 1.3)) select(index + (dx < 0 ? 1 : -1));
  }}>
    <figure className="network-preview">
      <div className={'network-image network-image-' + file.kind}>
        <img key={file.id} data-file={file.id} src={file.src} alt={file.alt} draggable={false}/>
        <CloseButton label={folder ? 'Back to ' + folder.name : 'Close photo'} close={close}/>
      </div>
      <figcaption className="preview-title" aria-live="polite">{file.title}</figcaption>
    </figure>
    {folder && select && <div className="photo-controls">
      <button type="button" aria-label="Previous file" aria-disabled={!previous} onClick={() => select(index - 1)}>←</button>
      <span>{index + 1} / {total}</span>
      <button type="button" aria-label="Next file" aria-disabled={!next} onClick={() => select(index + 1)}>→</button>
    </div>}
  </div>;
}

function Reader({file, close}: {file: Reading; close: Close}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(1);
  function go(number: number) {
    const viewport = scroller.current;
    const target = viewport?.children[number - 1];
    if (viewport && target instanceof HTMLElement) {
      viewport.scrollTop = target.offsetTop;
      setPage(number);
    }
  }
  return <div className="desk-window file-reader" onKeyDown={event => {
    if (event.target instanceof HTMLSelectElement) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      go(page + (event.key === 'ArrowRight' ? 1 : -1));
    }
  }}>
    <header>
      <CloseButton label="Close document" close={close}/>
      <h2>{file.name}</h2>
      <div className="page-controls">
        <button type="button" aria-label="Previous page" disabled={page === 1} onClick={() => go(page - 1)}>←</button>
        <select aria-label="Page" value={page} onChange={event => go(Number(event.target.value))}>
          {Array.from({length: file.pages}, (_, i) => <option key={i} value={i + 1}>{i + 1} / {file.pages}</option>)}
        </select>
        <button type="button" aria-label="Next page" disabled={page === file.pages} onClick={() => go(page + 1)}>→</button>
      </div>
    </header>
    <div className="reader-pages" ref={scroller} tabIndex={0} role="region" aria-label={file.title} onScroll={event => {
      const viewport = event.currentTarget;
      const second = viewport.children[1];
      if (second instanceof HTMLElement && second.offsetTop > 0) {
        const position = viewport.scrollTop + Math.min(viewport.clientHeight / 2, second.offsetTop / 2);
        const atEnd = viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 1;
        setPage(atEnd ? file.pages : Math.min(file.pages, Math.floor(position / second.offsetTop) + 1));
      }
    }}>
      {Array.from({length: file.pages}, (_, i) =>
        <img key={i} src={'/network-files/pages/' + file.id + '/' + (i + 1) + '.svg'}
          alt={file.title + ', page ' + (i + 1)} width={file.width} height={file.height}
          draggable={false} loading={i === 0 ? 'eager' : 'lazy'}/>)}
    </div>
  </div>;
}

export function NetworkWindow({item, onClose, initialIndex}: {
  item: NetworkItem; onClose: Close; initialIndex?: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const lastThumb = useRef<number | undefined>(initialIndex);
  const [index, setIndex] = useState(initialIndex ?? -1);
  const folder = item.kind === 'folder' ? item : undefined;
  const selected = folder?.files[index];
  function select(n: number) {
    if (folder?.files[n]) {
      lastThumb.current = n;
      setIndex(n);
    }
  }
  function close() {
    if (selected) setIndex(-1);
    else onClose();
  }

  useLayoutEffect(() => {
    const el = dialog.current!;
    const main = el.closest('main')!;
    const icon = item.kind === 'picture'
      ? main.querySelector('.network-desktop img[data-file="' + CSS.escape(item.id) + '"]')
      : null;
    // Match the exact viewport occupied by View One, including Safari's browser insets.
    function align() {
      const box = main.getBoundingClientRect();
      el.style.setProperty('--stage-top', box.top + 'px');
      el.style.setProperty('--stage-left', box.left + 'px');
      el.style.setProperty('--stage-width', box.width + 'px');
      el.style.setProperty('--stage-height', box.height + 'px');
      if (icon) {
        const thumb = icon.getBoundingClientRect();
        el.style.setProperty('--file-x', thumb.left + thumb.width / 2 - box.left + 'px');
        el.style.setProperty('--file-y', thumb.top + thumb.height / 2 - box.top + 'px');
      }
    }
    align();
    el.showModal();
    const observer = new ResizeObserver(align);
    observer.observe(main);
    window.addEventListener('scroll', align, {passive: true});
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', align);
      el.close();
    };
  }, [item.id, item.kind]);

  const inPhoto = !!selected;
  useLayoutEffect(() => {
    if (inPhoto) dialog.current?.querySelector<HTMLButtonElement>('.file-photo .file-close')?.focus({preventScroll: true});
    else if (lastThumb.current !== undefined) {
      const button = grid.current?.children[lastThumb.current];
      if (button instanceof HTMLElement) {
        button.focus({preventScroll: true});
        button.scrollIntoView({block: 'nearest'});
      }
    }
  }, [inPhoto]);

  return <dialog ref={dialog} className="network-window" aria-label={item.name} data-view={selected ? 'inside' : item.kind}
    onCancel={event => {event.preventDefault(); close();}}
    onClick={event => {if (event.target === event.currentTarget) close();}}
    onKeyDown={event => {
      if (!selected || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        select(index + (event.key === 'ArrowRight' ? 1 : -1));
      }
    }}>
    {folder && <div className="desk-window file-folder" hidden={!!selected}>
      <header><CloseButton label="Close folder" close={onClose}/><h2>{folder.name}</h2></header>
      <div className="desk-contents" ref={grid}>{folder.files.map((file, i) =>
        <FileButton key={file.id} item={file} open={() => select(i)}/>)}</div>
    </div>}
    {selected && <Photo file={selected} folder={folder} index={index} select={select} close={close}/>}
    {(item.kind === 'picture' || item.kind === 'sketch') && <Photo file={item} close={close}/>}
    {item.kind === 'pdf' && <Reader file={item} close={onClose}/>}
    {(item.kind === 'film' || item.kind === 'app') &&
      <NetworkProject file={item} expanded onToggle={onClose}/>}
  </dialog>;
}
