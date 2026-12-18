import {desktopItems, type NetworkItem, type OpenFile} from '~/content/network-files';
import {networkImage, prepareFile} from '~/lib/network-images';

function Icon({item}: {item: NetworkItem}) {
  if (item.kind === 'folder') return <span className="desk-folder"/>;
  return <span className={'desk-' + item.kind}>
    <img data-file={item.id} {...networkImage('thumb' in item && item.thumb ? item.thumb : item.src, true)} alt="" draggable={false}/>
    {item.kind === 'app' && <b>CONAMORE</b>}
  </span>;
}

export function FileButton({item, open}: {item: NetworkItem; open: () => void}) {
  const extension = item.name === 'hollywood.pdf' ? '.pdf' : '';
  return <button className="desk-file" type="button" onClick={open} aria-haspopup="dialog" aria-label={item.name}
    onPointerEnter={event => {if (event.pointerType === 'mouse') prepareFile(item);}}
    onFocus={event => {if (event.currentTarget.matches(':focus-visible')) prepareFile(item);}}>
    <span className="desk-art" aria-hidden="true"><Icon item={item}/></span>
    <span className="desk-name">{extension
      ? <>{item.name.slice(0, -extension.length)}<span className="desk-extension">{extension}</span></>
      : item.name}</span>
  </button>;
}

export function NetworkDesktop({onOpen}: {onOpen: OpenFile}) {
  return <div className="network-desktop">
    {desktopItems.map(item => <FileButton key={item.id} item={item} open={() => onOpen(item)}/>)}
  </div>;
}
