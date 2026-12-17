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
  const awaitingAutoplay = useRef(false);
  const phase = useRef<Playback>('starting');
  const [mode, setMode] = useState<Playback>('starting');
  const [muted, setMuted] = useState(true);
  const [caption, setCaption] = useState('');
  const [hidden, setHidden] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [requestedPlayback, setRequestedPlayback] = useState(false);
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
    awaitingAutoplay.current = false;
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
    const revealNative = () => {
      if (!active) return;
      if (suspendedNow || document.hidden) {
        element.pause();
        return;
      }
      if (element.paused || element.seeking || element.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
      if (phase.current === 'frames' && !takingOver.current) {
        if (!awaitingAutoplay.current) {
          element.pause();
          return;
        }
        // Keep the last drawn fallback frame visible until the MP4 reaches it.
        if (Math.abs(element.currentTime - clock.current) > 0.17) {
          takingOver.current = true;
          setSwitching(true);
          element.currentTime = clock.current;
          return;
        }
      }
      takingOver.current = false;
      awaitingAutoplay.current = false;
      setSwitching(false);
      setFailed(false);
      changeMode('native');
      const text = track.current?.track;
      const cues = text?.mode === 'hidden' ? Array.from(text.activeCues ?? []) : [];
      setCaption(cues.map(cue => (cue as VTTCue).text).join(' '));
    };
    const checkProgress = () => {
      if (phase.current !== 'native' && element.currentTime > 0) revealNative();
    };
    const start = () => {
      if (suspendedNow || document.hidden) {
        element.pause();
      } else if ((phase.current !== 'frames' || awaitingAutoplay.current) && !element.ended) {
        if (!element.paused) {
          checkProgress();
          return;
        }
        void element.play().then(revealNative).catch(error => {
          if (active && !document.hidden && !(error instanceof DOMException && error.name === 'AbortError')) useFrames();
        });
      }
    };
    element.addEventListener('playing', revealNative);
    element.addEventListener('seeked', revealNative);
    element.addEventListener('timeupdate', checkProgress);
    element.addEventListener('canplay', start);
    window.addEventListener('pageshow', start);
    start();
    // Pending autoplay is distinct from denied autoplay: show moving frames
    // while the first segment buffers, and let the native decoder keep working.
    const timeout = window.setTimeout(() => {
      if (!suspendedNow && !document.hidden && phase.current === 'starting') {
        awaitingAutoplay.current = true;
        changeMode('frames');
      }
    }, 1800);
    return () => {
      active = false;
      window.clearTimeout(timeout);
      window.removeEventListener('pageshow', start);
      element.removeEventListener('playing', revealNative);
      element.removeEventListener('seeked', revealNative);
      element.removeEventListener('timeupdate', checkProgress);
      element.removeEventListener('canplay', start);
    };
  }, [suspendedNow, useFrames]);

  const toggleSound = useCallback(() => {
    const element = player.current;
    if (!element) return;
    setRequestedPlayback(true);
    if (phase.current === 'frames' && !takingOver.current) {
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
  }, [useFrames]);

  useEffect(() => {
    if (suspendedNow || !player.current?.closest('.network-intro-stage')) return;
    function onPageTap(event: MouseEvent) {
      if (event.defaultPrevented || !(event.target instanceof Element)) return;
      // The film button already handles its own tap. Leave navigation and forms alone.
      if (event.target.closest('a, button, input, select, textarea, label, dialog, [role="button"], [role="link"], [contenteditable]')) return;
      toggleSound();
    }
    document.body.addEventListener('click', onPageTap);
    return () => document.body.removeEventListener('click', onPageTap);
  }, [suspendedNow, toggleSound]);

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
        autoPlay={mode !== 'frames' || awaitingAutoplay.current} muted={muted} playsInline disablePictureInPicture preload="auto" poster={opening}
        onVolumeChange={({currentTarget}) => setMuted(currentTarget.muted)}
        onLoadedMetadata={({currentTarget}) => {
          if (takingOver.current) currentTarget.currentTime = clock.current;
          else if (phase.current === 'starting' && currentTarget.paused && currentTarget.currentTime > 0) currentTarget.currentTime = 0;
        }}
        onError={useFrames} onEnded={() => {if (phase.current === 'native') onEnded?.();}}>
        {video.captions && <track ref={track} src={video.captions.src} kind="captions"
          srcLang={video.captions.language} label={video.captions.label}/>}
      </video>
      {mode !== 'native' && <img className={mode === 'starting' ? 'formal-film-opening formal-film-paused-mask' : 'formal-film-opening'}
        src={opening} alt="" aria-hidden="true"/>}
      {mode === 'frames' && <CarlosFrames clock={clock} paused={suspendedNow || (reducedMotion && !requestedPlayback) || switching || failed}
        track={track} onCaption={setCaption} onEnded={onEnded} onError={framesFailed}/>}
    </button>
    {caption && <>
      <span className="formal-film-caption formal-film-caption-top" aria-hidden="true">{caption}</span>
      <span className="formal-film-caption" aria-hidden="true">{caption}</span>
    </>}
    {failed && <p className="formal-video-error" role="status">the film couldn’t load. <button type="button"
      onClick={() => setFailed(false)}>try again</button></p>}
  </div>;
}
