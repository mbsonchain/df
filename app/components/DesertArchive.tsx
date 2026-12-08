import {useEffect, useRef, useState} from 'react';
import {identity} from '~/content/site';
import {mediaLibrary} from '~/content/media';
import {FormalVideo} from './FormalVideo';
import {NetworkSignup} from './NetworkSignup';

export function DesertArchive({embedded = false}: {embedded?: boolean}) {
  const [joinOpen, setJoinOpen] = useState(false);
  const [signupOpened, setSignupOpened] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const intro = mediaLibrary.carlosVideo;

  useEffect(() => {
    if (joinOpen) dialog.current?.showModal();
    else dialog.current?.close();
  }, [joinOpen]);

  function openJoin(event: React.MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    setSignupOpened(true);
    setJoinOpen(true);
  }

  return <div className="desert-room">
    <div className="desert-introduction">
      <img className="desert-bloom bloom-one" src={identity.flowerTransparent} alt="" width="110" height="118"/>
      <img className="desert-bloom bloom-two" src={identity.flowerTransparent} alt="" width="110" height="118"/>
      <div className="desert-intro-content">
        {intro
          ? <FormalVideo video={intro} title="Carlos — introducing desert FORMAL" minimal suspended={joinOpen}/>
          : <p role="status">the film is temporarily unavailable.</p>}
        <div className="network-entrance-actions">
          <a className="desert-join-link" href="/join" aria-haspopup="dialog" onClick={openJoin}>join</a>
          <a className="desert-join-link" href="/network/archive" target={embedded ? '_blank' : undefined}
            rel={embedded ? 'noopener noreferrer' : undefined} aria-label={embedded ? 'Enter the network in a new tab' : undefined}>enter</a>
        </div>
      </div>
      <img className="desert-bloom bloom-three" src={identity.flowerTransparent} alt="" width="110" height="118"/>
    </div>
    <dialog className="archive-window is-signup" ref={dialog} onClose={() => setJoinOpen(false)} aria-labelledby="archive-window-title">
      {signupOpened && <header><h2 id="archive-window-title">join</h2><button type="button" onClick={() => setJoinOpen(false)} aria-label="Close signup">×</button></header>}
      {signupOpened && <NetworkSignup/>}
    </dialog>
  </div>;
}
