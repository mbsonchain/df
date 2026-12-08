import {useEffect, useRef, useState} from 'react';
import {identity} from '~/content/site';
import {mediaLibrary} from '~/content/media';
import {FormalVideo} from './FormalVideo';
import {NetworkSignup} from './NetworkSignup';

const introKey = 'formal:desert-intro:v2';

export function DesertArchive() {
  const [entered, setEntered] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [signupOpened, setSignupOpened] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const archive = useRef<HTMLElement>(null);
  const intro = mediaLibrary.carlosVideo;

  useEffect(() => {
    if (!intro) return;
    try {setEntered(sessionStorage.getItem(introKey) === intro.src);} catch { /* Watching works without storage. */ }
  }, [intro]);

  useEffect(() => {
    if (joinOpen) dialog.current?.showModal();
    else dialog.current?.close();
  }, [joinOpen]);

  function enterArchive() {
    if (intro) {
      try {sessionStorage.setItem(introKey, intro.src);} catch { /* Keep access for this page visit. */ }
    }
    setEntered(true);
    requestAnimationFrame(() => archive.current?.focus());
  }

  function openJoin(event: React.MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    setSignupOpened(true);
    setJoinOpen(true);
  }

  return <div className={`desert-room ${entered ? 'is-open' : ''}`}>
    {!entered ? <div className="desert-introduction">
      <img className="desert-bloom bloom-one" src={identity.flowerTransparent} alt="" width="110" height="118"/>
      <img className="desert-bloom bloom-two" src={identity.flowerTransparent} alt="" width="110" height="118"/>
      <div className="desert-intro-content">
        <p className="desert-intro-eyebrow">find your desert</p>
        {intro ? <FormalVideo video={intro} title="Carlos — introducing desert FORMAL" minimal suspended={joinOpen} requireComplete onEnded={enterArchive}/> : <p role="status">the film is temporarily unavailable.</p>}
        <h1>introducing desert FORMAL</h1>
        <a className="desert-join-link" href="/join" aria-haspopup="dialog" onClick={openJoin}>join</a>
      </div>
      <img className="desert-bloom bloom-three" src={identity.flowerTransparent} alt="" width="110" height="118"/>
    </div> : <section className="desert-archive" aria-label="The desert archive" tabIndex={-1} ref={archive}>
      <div className="desert-desktop">
        <a href="https://www.visitconamore.com/" className="archive-widget widget-conamore" aria-label="Visit Conamore">
          <span className="archive-object archive-object-folder" aria-hidden="true"/>
          <span className="archive-widget-label">conamore</span>
        </a>
        <a href="/join" className="archive-widget widget-join desert-join-link" onClick={openJoin} aria-label="Join the desert FORMAL network" aria-haspopup="dialog">
          <span className="archive-object archive-object-flower" aria-hidden="true"><img src={identity.flowerTransparent} alt="" width="110" height="118"/></span>
          <span className="archive-widget-label">join</span>
        </a>
      </div>
    </section>}
    <dialog className="archive-window is-signup" ref={dialog} onClose={() => setJoinOpen(false)} aria-labelledby="archive-window-title">
      {signupOpened && <header><h2 id="archive-window-title">join</h2><button type="button" onClick={() => setJoinOpen(false)} aria-label="Close signup">×</button></header>}
      {signupOpened && <NetworkSignup/>}
    </dialog>
  </div>;
}
