import {useCallback, useEffect, useRef, useState} from 'react';
import type {HostedVideo} from '~/content/media';
import opening from '~/assets/carlos-opening.webp?url';
import {CarlosFrames} from './CarlosFrames';

type Playback = 'starting' | 'native' | 'frames';

export function EntranceFilm({video, title, suspended, onEnded}: {
  video: HostedVideo; title: string; suspended: boolean; onEnded?: () => void;
}) {
  const player = useRef<HTMLVideoElement>(null);
  const track = useRef<HTMLTrackElement>(null);
  const clock = useRef(0);
  const takingOver = useRef(false);
  const phase = useRef<Playback>('starting');
  const [mode, setMode] = useState<Playback>('starting');
  const [muted, setMuted] = useState(true);
  const [caption, setCaption] = useState('');
  const [hidden, setHidden] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [failed, setFailed] = useState(false);
  const suspendedNow = suspended || hidden;

  function changeMode(value: Playback) {
    phase.current = value;
    setMode(value);
  }

  const useFrames = useCallback(() => {
    const element = player.current;
    if (!element) return;
    if (phase.current === 'native') clock.current = element.currentTime;
    takingOver.current = false;
    setSwitching(false);
    element.pause();
    element.muted = true;
    setMuted(true);
    changeMode('frames');
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotion = () => setReducedMotion(media.matches);
    const syncVisibility = () => setHidden(document.hidden);
    syncMotion();
    syncVisibility();
    media.addEventListener('change', syncMotion);
    document.addEventListener('visibilitychange', syncVisibility);
    return () => {
      media.removeEventListener('change', syncMotion);
      document.removeEventListener('visibilitychange', syncVisibility);
    };
  }, []);

  useEffect(() => {
    const element = player.current;
    const text = track.current?.track;
    if (!element) return;
    element.defaultMuted = true;
    element.muted = true;
    element.playsInline = true;
    if (!text) return;
    text.mode = 'hidden';
    const sync = () => {
      if (phase.current === 'frames') return;
      const cues = text.mode === 'hidden' ? Array.from(text.activeCues ?? []) : [];
      setCaption(cues.map(cue => (cue as VTTCue).text).join(' '));
    };
    sync();
    text.addEventListener('cuechange', sync);
    element.textTracks.addEventListener('change', sync);
    return () => {
      text.removeEventListener('cuechange', sync);
      element.textTracks.removeEventListener('change', sync);
    };
  }, []);

  useEffect(() => {
    const element = player.current;
    if (!element) return;
    let active = true;
    const start = () => {
      if (suspendedNow || document.hidden) {
        element.pause();
      } else if (phase.current !== 'frames' && !element.ended) {
        if (element.paused) {
          void element.play().catch(error => {
            if (active && !document.hidden && !(error instanceof DOMException && error.name === 'AbortError')) useFrames();
          });
        } else if (element.currentTime > 0 && !element.seeking && element.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
          changeMode('native');
        }
      }
    };
    start();
    // Some mobile browsers leave play() pending while the native player stalls.
    const timeout = window.setTimeout(() => {
      if (!suspendedNow && !document.hidden && phase.current === 'starting') useFrames();
    }, 3500);
    element.addEventListener('canplay', start);
    window.addEventListener('pageshow', start);
    return () => {
      active = false;
      window.clearTimeout(timeout);
      window.removeEventListener('pageshow', start);
      element.removeEventListener('canplay', start);
    };
  }, [suspendedNow, useFrames]);

  function nativePlaying() {
    const element = player.current;
    if (!element) return;
    if (suspendedNow || document.hidden || (phase.current === 'frames' && !takingOver.current)) {
      element.pause();
      return;
    }
    takingOver.current = false;
    setSwitching(false);
    setFailed(false);
    changeMode('native');
    const text = track.current?.track;
    const cues = text?.mode === 'hidden' ? Array.from(text.activeCues ?? []) : [];
    setCaption(cues.map(cue => (cue as VTTCue).text).join(' '));
  }

  function toggleSound() {
    const element = player.current;
    if (!element) return;
    if (phase.current === 'frames') {
      // Keep the tap's user activation for play(), even when metadata is pending.
      takingOver.current = true;
      setSwitching(true);
      if (element.error) element.load();
      if (element.readyState >= HTMLMediaElement.HAVE_METADATA) element.currentTime = clock.current;
      element.muted = false;
    } else {
      element.muted = !element.muted;
    }
    setMuted(element.muted);
    void element.play().catch(useFrames);
  }

  useEffect(() => {
    if (!switching) return;
    const timeout = window.setTimeout(() => {
      if (takingOver.current) useFrames();
    }, 5000);
    return () => window.clearTimeout(timeout);
  }, [switching, useFrames]);

  const framesFailed = useCallback(() => setFailed(true), []);
  return <div className="formal-video-wrap formal-video-minimal">
    <button type="button" className="formal-video-surface" data-playback={mode}
      aria-label={`${title} — ${muted ? 'turn sound on' : 'turn sound off'}`}
      aria-pressed={!muted} onClick={toggleSound}>
      {/* Keep the native element in view so WebKit can grant inline autoplay. */}
      <video ref={player} className="formal-video" aria-label={title} src={video.src}
        autoPlay={mode !== 'frames'} muted={muted} playsInline disablePictureInPicture preload="auto" poster={opening}
        onLoadedMetadata={({currentTarget}) => {
          if (takingOver.current) currentTarget.currentTime = clock.current;
          else if (phase.current === 'starting' && currentTarget.currentTime > 0) currentTarget.currentTime = 0;
        }}
        onPlaying={nativePlaying} onError={useFrames} onEnded={() => {if (phase.current === 'native') onEnded?.();}}>
        {video.captions && <track ref={track} src={video.captions.src} kind="captions"
          srcLang={video.captions.language} label={video.captions.label}/>}
      </video>
      {mode !== 'native' && <img className="formal-film-opening" src={opening} alt="" aria-hidden="true"/>}
      {mode === 'frames' && <CarlosFrames clock={clock} paused={suspendedNow || reducedMotion || switching || failed}
        track={track} onCaption={setCaption} onEnded={onEnded} onError={framesFailed}/>}
      {caption && <span className="formal-film-caption" aria-hidden="true">{caption}</span>}
    </button>
    {failed && <p className="formal-video-error" role="status">the film couldn’t load. <button type="button"
      onClick={() => setFailed(false)}>try again</button></p>}
  </div>;
}
