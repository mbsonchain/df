import {useEffect, useRef, useState} from 'react';
import type {CollectiveAccess} from '~/lib/collective-paths';
import {NativeMemberAccount} from './NativeMemberAccount';
import {CollectiveLogin} from './CollectiveLogin';
import {mediaLibrary} from '~/content/media';
import {FormalVideo} from './FormalVideo';
import {FormalWordmark} from './FormalWordmark';
import {NetworkSignup} from './NetworkSignup';
import {PagedContent} from './PagedContent';

type EntranceProps = {embedded?: boolean; access?: CollectiveAccess; returnTo?: string; showLogin?: boolean; nativeAccount?: boolean; nativeReady?: boolean; accountStep?: 'login' | 'reset-start' | 'reset-finish'; notice?: string};
export function DesertArchive({embedded = false, access = 'guest', returnTo, showLogin, nativeAccount, nativeReady, accountStep, notice}: EntranceProps) {
  const [filmState, setFilmState] = useState<'playing' | 'fading' | 'finished'>('playing');
  const [panel, setPanel] = useState<'enter' | 'join' | null>(showLogin ? 'enter' : null);
  const [signupOpened, setSignupOpened] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const filmLayer = useRef<HTMLDivElement>(null);
  const intro = mediaLibrary.carlosVideo;
  const memberEntry = embedded || access === 'owner-security'
    ? '/network?' + new URLSearchParams({enter: '1', next: returnTo || '/network/archive'})
    : returnTo || '/network/archive';

  useEffect(() => {
    const target = dialog.current;
    if (!target) return;
    if (panel && !target.matches(':modal')) {
      // A server-opened login also works before JavaScript is available.
      target.removeAttribute('open');
      target.showModal();
    } else if (!panel) target.close();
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
    <div className="desert-introduction">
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
          {(filmState === 'finished' || !intro) && <>
            <a className="desert-join-link" href="/join" aria-haspopup="dialog" onClick={openJoin}>join</a>
            <a className="desert-join-link" href={memberEntry}
              target={embedded ? '_blank' : undefined} rel={embedded ? 'noopener noreferrer' : undefined}
              aria-label={embedded ? 'Enter the network in a new tab' : undefined}
              aria-haspopup={!embedded && access !== 'member' && access !== 'owner-security' ? 'dialog' : undefined}
              onClick={event => {
                if (embedded || access === 'member' || access === 'owner-security' || event.metaKey || event.ctrlKey) return;
                event.preventDefault();
                setPanel('enter');
              }}>enter</a>
          </>}
          {intro && <noscript>
            <a className="desert-join-link" href="/join">join</a>
            <a className="desert-join-link" href={memberEntry} target={embedded ? '_blank' : undefined}
              rel={embedded ? 'noopener noreferrer' : undefined}>enter</a>
          </noscript>}
        </div>
      </div>
    </div>
    <dialog open={nativeAccount && showLogin && panel === 'enter' ? true : undefined} className={`archive-window ${panel === 'enter' ? 'is-login' : 'is-signup'}`} ref={dialog} onClose={() => setPanel(null)} aria-labelledby="archive-window-title">
      <header><h2 id="archive-window-title">{panel === 'enter' ? 'member sign-in' : 'join'}</h2><button type="button" onClick={() => setPanel(null)} aria-label="Close dialog">×</button></header>
      {panel === 'enter' && <PagedContent>{nativeAccount
        ? nativeReady ? <NativeMemberAccount initial={accountStep} notice={notice} next={returnTo}/> : <p role="status">member sign-in is temporarily unavailable.</p>
        : <CollectiveLogin access={access} returnTo={returnTo}/>}</PagedContent>}
      {signupOpened && <div className="network-join-pages" hidden={panel !== 'join'}><PagedContent><NetworkSignup/></PagedContent></div>}
    </dialog>
  </div>;
}
