import {useEffect, useRef, useState} from 'react';
import {Link} from 'react-router';
import {identity} from '~/content/site';
import {mediaLibrary} from '~/content/media';
import {FormalVideo} from './FormalVideo';
import {FormalWordmark} from './FormalWordmark';
import {NetworkSignup} from './NetworkSignup';

export function DesertArchive({embedded = false}: {embedded?: boolean}) {
  const [filmState, setFilmState] = useState<'playing' | 'fading' | 'finished'>('playing');
  const [joinOpen, setJoinOpen] = useState(false);
  const [signupOpened, setSignupOpened] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const filmLayer = useRef<HTMLDivElement>(null);
  const intro = mediaLibrary.carlosVideo;

  useEffect(() => {
    if (joinOpen) dialog.current?.showModal();
    else dialog.current?.close();
  }, [joinOpen]);

  useEffect(() => {
    if (filmState !== 'fading') return;
    const fade = filmLayer.current?.animate?.([{opacity: 1}, {opacity: 0}], {
      duration: 360, easing: 'ease-in-out', fill: 'forwards',
    });
    if (!fade) {
      setFilmState('finished');
      return;
    }
    fade.onfinish = () => setFilmState('finished');
    return () => fade.cancel();
  }, [filmState]);

  function finishFilm() {
    setFilmState(window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'finished' : 'fading');
  }

  function openJoin(event: React.MouseEvent<HTMLAnchorElement>) {
    event.preventDefault();
    setSignupOpened(true);
    setJoinOpen(true);
  }

  return <div className="desert-room">
    <div className={`desert-introduction${filmState !== 'playing' ? ' film-ended' : ''}`}>
      <img className="desert-bloom bloom-one" src={identity.flowerTransparent} alt="" width="110" height="118"/>
      <img className="desert-bloom bloom-two" src={identity.flowerTransparent} alt="" width="110" height="118"/>
      <div className="desert-intro-content">
        {intro ? <div className="network-intro-stage">
          {filmState !== 'playing' && <div className="network-end-card" role="img" aria-label="FORMAL">
            <span className="formal-wordmark network-film-wordmark"><FormalWordmark/></span>
          </div>}
          {filmState !== 'finished' && <div ref={filmLayer} className={filmState === 'fading' ? 'network-film-out' : undefined}>
            <FormalVideo video={intro} title="Carlos — introducing desert FORMAL" minimal
              suspended={joinOpen || filmState === 'fading'} onEnded={finishFilm}/>
          </div>}
        </div> : <p role="status">the film is temporarily unavailable.</p>}
        <div className="network-entrance-actions">
          <a className="desert-join-link" href="/join" aria-haspopup="dialog" onClick={openJoin}>join</a>
          <Link className="desert-join-link" to="/network/archive" target={embedded ? '_blank' : undefined}
            rel={embedded ? 'noopener noreferrer' : undefined} aria-label={embedded ? 'Enter the network in a new tab' : undefined}>enter</Link>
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
