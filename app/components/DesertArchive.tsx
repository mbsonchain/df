import {useEffect, useRef, useState} from 'react';
import type {CollectiveAccess} from '~/lib/collective-paths';
import {CollectiveLogin} from './CollectiveLogin';
import {identity} from '~/content/site';
import {mediaLibrary} from '~/content/media';
import {FormalVideo} from './FormalVideo';
import {FormalWordmark} from './FormalWordmark';
import {NetworkSignup} from './NetworkSignup';

type EntranceProps = {embedded?: boolean; access?: CollectiveAccess; returnTo?: string; showLogin?: boolean};
export function DesertArchive({embedded = false, access = 'guest', returnTo, showLogin}: EntranceProps) {
  const [filmState, setFilmState] = useState<'playing' | 'fading' | 'finished'>('playing');
  const [panel, setPanel] = useState<'enter' | 'join' | null>(showLogin ? 'enter' : null);
  const [signupOpened, setSignupOpened] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const filmLayer = useRef<HTMLDivElement>(null);
  const intro = mediaLibrary.carlosVideo;

  useEffect(() => {
    if (panel && !dialog.current?.open) dialog.current?.showModal();
    else if (!panel) dialog.current?.close();
  }, [panel]);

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
    setPanel('join');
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
              suspended={Boolean(panel) || filmState === 'fading'} onEnded={finishFilm}/>
          </div>}
        </div> : <p role="status">the film is temporarily unavailable.</p>}
        <div className="network-entrance-actions">
          <a className="desert-join-link" href="/join" aria-haspopup="dialog" onClick={openJoin}>join</a>
          <a className="desert-join-link" href={embedded || access === 'owner-security' ? '/network?' + new URLSearchParams({enter: '1', next: returnTo || '/network/archive'}) : returnTo || '/network/archive'}
            target={embedded ? '_blank' : undefined} rel={embedded ? 'noopener noreferrer' : undefined}
            aria-label={embedded ? 'Enter the network in a new tab' : undefined}
            aria-haspopup={!embedded && access !== 'member' && access !== 'owner-security' ? 'dialog' : undefined}
            onClick={event => {
              if (embedded || access === 'member' || access === 'owner-security' || event.metaKey || event.ctrlKey) return;
              event.preventDefault();
              setPanel('enter');
            }}>enter</a>
        </div>
      </div>
      <img className="desert-bloom bloom-three" src={identity.flowerTransparent} alt="" width="110" height="118"/>
    </div>
    <dialog className={`archive-window ${panel === 'enter' ? 'is-login' : 'is-signup'}`} ref={dialog} onClose={() => setPanel(null)} aria-labelledby="archive-window-title">
      <header><h2 id="archive-window-title">{panel === 'enter' ? 'member sign-in' : 'join'}</h2><button type="button" onClick={() => setPanel(null)} aria-label="Close dialog">×</button></header>
      {panel === 'enter' && <CollectiveLogin access={access} returnTo={returnTo}/>}
      {signupOpened && <div hidden={panel !== 'join'}><NetworkSignup/></div>}
    </dialog>
  </div>;
}
