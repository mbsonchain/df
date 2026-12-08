import {useEffect, useRef, useState} from 'react';
import {identity} from '~/content/site';
import {mediaLibrary} from '~/content/media';
import type {getCollectiveAccess} from '~/lib/collective-auth.server';
import {CollectiveLogin} from './CollectiveLogin';
import {FormalVideo} from './FormalVideo';
import {NetworkSignup} from './NetworkSignup';

type Access = Awaited<ReturnType<typeof getCollectiveAccess>>;
type EntranceProps = {access?: Access; embedded?: boolean; showLogin?: boolean; returnTo?: string};

export function DesertArchive({access = 'guest', embedded, showLogin, returnTo = '/network'}: EntranceProps) {
  const [selected, setSelected] = useState<'enter' | 'join' | null>(showLogin ? 'enter' : null);
  const [signupOpened, setSignupOpened] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const intro = mediaLibrary.carlosVideo;

  useEffect(() => {
    const element = dialog.current;
    if (selected && element && !element.open) element.showModal();
  }, [selected]);

  return <div className="desert-room">
    <div className="desert-introduction">
      <img className="desert-bloom bloom-one" src={identity.flowerTransparent} alt="" width="110" height="118"/>
      <img className="desert-bloom bloom-two" src={identity.flowerTransparent} alt="" width="110" height="118"/>
      <div className="desert-intro-content">
        {intro
          ? <FormalVideo video={intro} title="Carlos — introducing desert FORMAL" minimal suspended={Boolean(selected)}/>
          : <p role="status">the film is temporarily unavailable.</p>}
        <div className="network-entrance-actions">
          <button type="button" className="desert-join-link" aria-haspopup="dialog" onClick={() => {setSignupOpened(true); setSelected('join');}}>join</button>
          {embedded
            ? <a className="desert-join-link" href="/network?enter=1" target="_blank" rel="noopener noreferrer" aria-label="Enter the network in a new tab">enter</a>
            : <button type="button" className="desert-join-link" aria-haspopup="dialog" onClick={() => setSelected('enter')}>enter</button>}
        </div>
      </div>
      <img className="desert-bloom bloom-three" src={identity.flowerTransparent} alt="" width="110" height="118"/>
    </div>
    <dialog
      className={`archive-window${selected === 'join' ? ' is-signup' : ' is-login'}`}
      ref={dialog} onClose={() => setSelected(null)} aria-labelledby="archive-window-title"
    >
      <header>
        <h2 id="archive-window-title">{selected === 'join' ? 'join' : 'member sign-in'}</h2>
        <button type="button" onClick={() => dialog.current?.close()} aria-label="Close dialog">×</button>
      </header>
      {selected === 'enter' && <CollectiveLogin access={access} returnTo={returnTo}/>}
      <div hidden={selected !== 'join'}>{signupOpened && <NetworkSignup/>}</div>
    </dialog>
  </div>;
}
