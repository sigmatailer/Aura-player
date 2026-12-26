import { readAudio } from "./localAudio";
import { useFade } from "./fade";
import { createSpace } from './space';
import { open } from '@tauri-apps/plugin-dialog';
import { readFile, writeFile, mkdir } from '@tauri-apps/plugin-fs';
import { appDataDir, join } from '@tauri-apps/api/path';
import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import * as mm from 'music-metadata-browser';
import { planNext, usePlayerStore } from '../store/usePlayerStore';
import { useCacheStore } from '../store/useCacheStore';
import { Track } from '../types';
import { fetchMoreWaveTracks } from './WaveRecommendationService';
import { waveAnalyticsService } from './WaveAnalyticsService';
import { pocketBaseService } from './PocketBaseService';

export const isIOS = typeof navigator !== 'undefined' && (
  /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
  /iPhone|iPad|iPod/i.test(navigator.platform || '')
);
export const isAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
export const isMobile = isIOS || isAndroid || (typeof navigator !== 'undefined' && /Mobi|Tablet|iPad|iPhone|Android/i.test(navigator.userAgent));

async function resolveStream(command:string, args:Record<string,string|number>) {
  let timer=0;
  try {
    return await Promise.race([
      invoke<string>(command,args),
      new Promise<never>((_,reject)=>{
        timer=window.setTimeout(()=>reject(Error("Stream timeout")),command==="get_yandex_stream"?24000:35000);
      })
    ]);
  } finally {clearTimeout(timer)}
}

// The cache extension can be .mp3 even for a different container.
function audioMime(bytes:Uint8Array) {
  const magic=String.fromCharCode(...bytes.subarray(0,12));
  if(magic.slice(4,8)==="ftyp")return "audio/mp4";
  if(magic.startsWith("RIFF"))return "audio/wav";
  if(magic.startsWith("fLaC"))return "audio/flac";
  if(magic.startsWith("OggS"))return "audio/ogg";
  if(bytes[0]===0x1a && bytes[1]===0x45)return "audio/webm";
  return "audio/mpeg";
}

export class AudioService {
  private audio: HTMLAudioElement;
  private heard = 0;
  private lastPosition = 0;
  private currentLoadId: number = 0;
  private isLoadingTrack: boolean = false;
  private isFallingBack: boolean = false;
  private fallbackFor = -1;
  private assignedLoad = -1;
  private notifiedFallback = -1;
  private failedLoad = false;
  private invalidSource = false;

  private playbackFailed(load: number, error: unknown) {
    if (load !== this.currentLoadId) return;
    this.isLoadingTrack = false;
    const reason = error instanceof Error ? error.message : String(error);
    const blocked = (error as Error)?.name === "NotAllowedError";
    this.failedLoad = !blocked;
    usePlayerStore.getState().setIsPlaying(false);
    window.dispatchEvent(new CustomEvent("aura-audio-error", {detail: blocked
      ? "Нажмите ▶ для запуска звука"
      : reason === "auth_required" ? "Войдите в Яндекс Музыку заново в настройках Aura"
      : reason === "both_denied" ? "Яндекс отклонил оба запроса (403). Резервная запись недоступна"
      : reason === "file_info_denied" ? "Яндекс вернул 403 для file-info. Другую запись найти не удалось"
      : reason === "download_denied" ? "Яндекс вернул 403 для download-info. Другую запись найти не удалось"
      : reason === "rate_limit" ? "Слишком много запросов к Яндекс Музыке. Попробуйте позже"
      : this.invalidSource ? "Вместо песни пришёл другой файл. Совпадающую версию найти не удалось"
      : "Не удалось загрузить трек. Нажмите ▶ для повтора"}));
  }

  private startSource(load: number) {
    this.resumeAudioContext();
    this.audio.play().catch((e) => {
      if (e.name !== "AbortError" && e.name !== "NotSupportedError")
        this.playbackFailed(load, e);
    });
  }

  private loadTrack(track: Track, play: boolean, resume = false) {
    const job = this._loadTrack(track, play, resume);
    const load = this.currentLoadId;
    void job.catch((e) => this.playbackFailed(load, e));
  }

  // Equalizer & Audio Graph
  private setSpace?: ReturnType<typeof createSpace>;
  private ownedUrl?: string;
  private audioCtx: AudioContext | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private gainNode: GainNode | null = null;
  private volumeNode: GainNode | null = null;
  private eqBands: BiquadFilterNode[] = [];
  public eqFrequencies = [60, 150, 400, 1000, 2400, 15000];

  // Only the active deck drives the store, media session and listening statistics.
  private standby = document.createElement("audio");
  private mix?: GainNode;
  private spareMix?: GainNode;
  private pending?: {
    track: Track;
    url?: string;
    ready?: boolean;
    fading?: boolean;
    blocked?: boolean;
  };
  private listen(event: string, handler: () => void) {
    for (const deck of [this.audio, this.standby]) {
      deck.addEventListener(event, () => {
        if (this.audio === deck) handler();
      });
    }
  }

  private upcoming() {
    const s = usePlayerStore.getState();
    if (s.repeatMode === "one" || s.currentTrackIndex < 0) return;
    const next = s.queue[planNext(s).currentTrackIndex ?? -1];
    return next?.id !== s.queue[s.currentTrackIndex]?.id ? next : undefined;
  }

  private resetMix() {
    for (const node of [this.mix, this.spareMix]) {
      if (!node) continue;
      node.gain.cancelScheduledValues(0);
      node.gain.value = 1;
    }
  }

  private cancelOverlap() {
    if (!this.pending?.fading) return;
    this.pending.fading = false;
    this.standby.pause();
    this.standby.currentTime = 0;
    this.resetMix();
  }

  private discardNext() {
    const p = this.pending;
    if (!p) return;
    this.cancelOverlap();
    this.pending = undefined;
    this.standby.removeAttribute("src");
    this.standby.load();
    if (p.url) URL.revokeObjectURL(p.url);
  }

  // A skip during preload should join the native download, not launch another one.
  private inFlight?: { id: string; token: string; request: Promise<string> };
  private yandexStream(id: string, token: string, duration: number) {
    if (this.inFlight?.id === id && this.inFlight.token === token)
      return this.inFlight.request;
    const request = resolveStream("get_yandex_stream", {
      trackId: id,
      token,
      duration,
    }).finally(() => {
      if (this.inFlight?.request === request) this.inFlight = undefined;
    });
    this.inFlight = { id, token, request };
    return request;
  }

  private async prepare(track: Track) {
    this.pending = { track };
    const job = this.pending;
    const ya = this.yandexId(track);
    const token = localStorage.getItem("yandex_access_token");
    const path = track.filePath?.startsWith("device:") ? null :
      (!ya &&
        (track.cachedFilePath ||
          useCacheStore.getState().cachedTracks[track.id]?.cachedPath)) ||
      (await invoke<string>("get_cached_track_path", {
        trackId: track.id,
        duration: track.duration,
      }).catch(() => null));
    if (job !== this.pending) return;
    let file = path ? "local:" + path : track.filePath;
    if (!path && ya) {
      if (!token) return;
      file = await this.yandexStream(ya, token, track.duration);
    }
    if (!file || this.pending !== job) return;
    const media = await this.mediaSource(file, this.currentLoadId);
    if (!media) return;
    if (this.pending !== job) {
      if (media.owned) URL.revokeObjectURL(media.owned);
      return;
    }
    job.url = media.owned;
    this.standby.preload = "auto";
    this.standby.src = media.src;
    this.standby.load();
    job.ready = true;
  }

  private usable(track: Track) {
    const dur = this.standby.duration;
    return (
      this.pending?.track.id === track.id &&
      this.pending.ready &&
      !this.standby.error &&
      this.standby.readyState >= 2 &&
      Number.isFinite(dur) &&
      dur > 0 &&
      (!this.yandexId(track) ||
        (track.duration > 0
          ? Math.abs(dur - track.duration) <=
            Math.max(4, track.duration * 0.025)
          : dur > 35))
    );
  }

  private transition() {
    if (
      this.isLoadingTrack ||
      this.audio.paused ||
      this.audio.seeking ||
      this.audio.ended ||
      this.assignedLoad !== this.currentLoadId ||
      !Number.isFinite(this.audio.duration)
    )
      return;
    const left =
      (this.audio.duration - this.audio.currentTime) / this.audio.playbackRate;
    const seconds = useFade.getState().seconds;
    if (!this.pending && left > 30 + seconds) return;
    const track = this.upcoming();
    if (this.pending && this.pending.track.id !== track?.id) this.discardNext();
    if (!track) return;
    if (!this.pending) {
      // A speculative failure must never interrupt playback or suppress the normal retry.
      void this.prepare(track).catch(() => {});
      return;
    }
    const job = this.pending,
      ctx = this.audioCtx,
      a = this.mix,
      b = this.spareMix;
    if (
      !seconds ||
      !job ||
      job.blocked ||
      job.fading ||
      !a ||
      !b ||
      ctx?.state !== "running" ||
      left <= 0 ||
      left > seconds ||
      !this.usable(track) ||
      this.standby.readyState < 3 ||
      left > this.standby.duration / (2 * this.audio.playbackRate)
    )
      return;
    job.fading = true;
    this.standby.playbackRate = this.audio.playbackRate;
    b.gain.value = 0;
    void this.standby
      .play()
      .then(() => {
        if (job !== this.pending || !job.fading) return;
        const now = ctx.currentTime;
        const end =
          now +
          Math.max(
            0.01,
            (this.audio.duration - this.audio.currentTime) /
              this.audio.playbackRate,
          );
        a.gain.setValueAtTime(1, now).linearRampToValueAtTime(0, end);
        b.gain.setValueAtTime(0, now).linearRampToValueAtTime(1, end);
      })
      .catch(() => {
        if (job !== this.pending) return;
        job.blocked = true;
        this.cancelOverlap();
      });
  }

  private adopt(track: Track, play: boolean) {
    if (!this.usable(track)) return false;
    const job = this.pending!;
    this.pending = undefined;
    this.assignedLoad = ++this.currentLoadId;
    this.isLoadingTrack =
      this.failedLoad =
      this.invalidSource =
      this.isFallingBack =
        false;
    // Keep the gesture-authorized element on iOS unless the second deck is already playing.
    if ((isIOS && this.standby.paused) || (this.source && !this.mix)) {
      this.audio.src = this.standby.src;
      this.audio.load();
    } else {
      [this.audio, this.standby] = [this.standby, this.audio];
      [this.mix, this.spareMix] = [this.spareMix, this.mix];
    }
    this.standby.pause();
    this.standby.removeAttribute("src");
    this.standby.load();
    this.resetMix();
    if (this.ownedUrl) URL.revokeObjectURL(this.ownedUrl);
    this.ownedUrl = job.url;
    this.syncSound();
    this.applyVolume(usePlayerStore.getState().volume);
    this.heard = this.lastPosition = this.audio.currentTime;
    usePlayerStore.getState().setProgress(this.lastPosition);
    if (play && this.audio.paused) this.startSource(this.currentLoadId);
    if (!play) this.audio.pause();
    return true;
  }

  private yandexId(track: Track) {
    const file = track.filePath || "";
    if (file.startsWith("yandex:")) return file.split(":")[1];
    if (file.startsWith("blob:") && track.album === "Yandex Music")
      return track.id.replace(/^ya_/, "");
    if (!/^(https?:|data:|blob:)/.test(file))
      return /^ya_(\d+)/.exec(track.id)?.[1];
  }

  private lastRemote?: { command:string; from:string; at:number };
  private remote(command:string,from:"web"|"native") {
    const at=performance.now(), last=this.lastRemote;
    if(last && last.command===command && last.from!==from && at-last.at<200) return;
    this.lastRemote={command,from,at};
    const store=usePlayerStore.getState();
    if(command==="pause"){store.setIsPlaying(false);return}
    this.resumeAudioContext();
    if(command==="next") store.nextTrack(false);
    else if(command==="prev") store.prevTrack(true);
    else if(command==="play"){
      if(!store.isPlaying) store.setIsPlaying(true);
      else if(this.audio.paused && !this.isLoadingTrack && this.audio.src) this.startSource(this.currentLoadId);
    }
  }

  public get mediaDuration(){
    return !this.isLoadingTrack && this.assignedLoad===this.currentLoadId && Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
  }

  constructor() {
    this.audio = new Audio();
    this.standby.setAttribute("playsinline", "true");
    useFade.subscribe(({ seconds }) => {
      this.cancelOverlap();
      if (seconds) this.initEqualizer();
    });
    for (const deck of [this.audio, this.standby]) {
      const stop = () => {
        if (deck === this.standby && this.pending?.fading) {
          this.pending.blocked = true;
          this.cancelOverlap();
        }
      };
      deck.addEventListener("error", stop);
      deck.addEventListener("waiting", stop);
    }
    this.listen("seeking", () => this.cancelOverlap());
    this.listen("waiting", () => this.cancelOverlap());
    this.listen("playing", () => {
      if (
        this.assignedLoad !== this.currentLoadId ||
        this.fallbackFor !== this.currentLoadId ||
        this.notifiedFallback === this.currentLoadId
      )
        return;
      this.notifiedFallback = this.currentLoadId;
      if (localStorage.getItem("yandex_access_token")) {
        window.dispatchEvent(
          new CustomEvent("aura-audio-notice", {
            detail: "Играет резервный источник",
          }),
        );
      }
    });
    this.audio.setAttribute("playsinline", "true");
    this.audio.setAttribute("webkit-playsinline", "true");
    (this.audio as any).playsInline = true;
    this.audio.removeAttribute("crossorigin");
    this.audio.crossOrigin = null;

    if (typeof navigator !== "undefined" && "audioSession" in navigator) {
      try {
        (navigator as any).audioSession.type = "playback";
      } catch (e) {}
    }

    // Mobile user-gesture unlock for AudioContext
    if (typeof window !== "undefined") {
      const unlockAudio = () => {
        if (useFade.getState().seconds && !this.audioCtx) this.initEqualizer();
        if (this.audioCtx && this.audioCtx.state !== "running") {
          this.audioCtx.resume().catch(() => {});
        }
      };
      window.addEventListener("touchstart", unlockAudio, { passive: true });
      window.addEventListener("touchend", unlockAudio, { passive: true });
      window.addEventListener("click", unlockAudio, { passive: true });
      window.addEventListener("keydown", unlockAudio, { passive: true });
    }

    // Инициализируем громкость с учетом кривой
    this.applyVolume(usePlayerStore.getState().volume ?? 1);

    this.syncSound();
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && usePlayerStore.getState().isPlaying) {
        this.resumeAudioContext();
        if (this.audio.ended) this.audio.dispatchEvent(new Event("ended"));
      }
    });
    // Подписываемся на события аудио
    this.listen("timeupdate", () => {
      if (this.isLoadingTrack || this.assignedLoad !== this.currentLoadId) return;
      this.transition();
      const delta = this.audio.currentTime - this.lastPosition;
      if (!this.audio.seeking && delta > 0 && delta < 2) this.heard += delta;
      this.lastPosition = this.audio.currentTime;
      usePlayerStore.getState().setProgress(this.audio.currentTime);
      const curSec = Math.floor(this.audio.currentTime);
      if (curSec % 4 === 0) {
        this.updateMediaSessionPosition();
      }
      if (curSec > 0 && curSec % 10 === 0) {
        const curTrack =
          usePlayerStore.getState().queue[
            usePlayerStore.getState().currentTrackIndex
          ];
        if (curTrack) {
          pocketBaseService.updateDevicePresence(
            curTrack,
            this.audio.currentTime,
            true,
          );
        }
      }
    });

    this.listen("play", () => {
      if (typeof window !== "undefined" && "mediaSession" in navigator) {
        navigator.mediaSession.playbackState = "playing";
      }
      const curTrack =
        usePlayerStore.getState().queue[
          usePlayerStore.getState().currentTrackIndex
        ];
      if (curTrack) {
        pocketBaseService.updateDevicePresence(
          curTrack,
          this.audio.currentTime,
          true,
        );
      }
    });

    this.listen("pause", () => {
      if (!this.audio.paused || this.isLoadingTrack || this.audio.ended) return;
      this.cancelOverlap();
      if (typeof window !== "undefined" && "mediaSession" in navigator) {
        navigator.mediaSession.playbackState = "paused";
      }
      const curTrack =
        usePlayerStore.getState().queue[
          usePlayerStore.getState().currentTrackIndex
        ];
      if (curTrack) {
        pocketBaseService.updateDevicePresence(
          curTrack,
          this.audio.currentTime,
          false,
        );
      }
    });

    this.listen("durationchange", () => {
      this.updateMediaSessionPosition();
    });

    this.listen("seeked", () => {
      this.updateMediaSessionPosition();
      const state = usePlayerStore.getState();
      if (
        !this.isLoadingTrack &&
        state.isPlaying &&
        this.audio.paused &&
        this.audio.src
      ) {
        this.resumeAudioContext();
        const playPromise = this.audio.play();
        if (playPromise !== undefined) {
          playPromise.catch((e) => {
            if (e.name !== "AbortError")
              console.error("Auto-resume after seek error:", e);
          });
        }
      }
    });

    // Регистрируем обработчики управления для экрана блокировки / шторки уведомлений / гарнитуры
    if (typeof window !== "undefined" && "mediaSession" in navigator) {
      // Support varies between WebViews. One unsupported action must not disable the rest.
      for (const [action,command] of [["nexttrack","next"],["previoustrack","prev"],["play","play"],["pause","pause"]] as const) {
        try { navigator.mediaSession.setActionHandler(action,()=>this.remote(command,"web")); } catch {}
      }
      try {
        navigator.mediaSession.setActionHandler("seekto", (details) => {
          if (details.seekTime !== undefined) {
            usePlayerStore.getState().setProgress(details.seekTime);
          }
        });
        navigator.mediaSession.setActionHandler("seekbackward", (details) => {
          const skipTime = details.seekOffset || 10;
          usePlayerStore
            .getState()
            .setProgress(Math.max(this.audio.currentTime - skipTime, 0));
        });
        navigator.mediaSession.setActionHandler("seekforward", (details) => {
          const skipTime = details.seekOffset || 10;
          usePlayerStore
            .getState()
            .setProgress(
              Math.min(
                this.audio.currentTime + skipTime,
                this.audio.duration || 0,
              ),
            );
        });
      } catch (e) {
        console.warn("MediaSession action handler registration error:", e);
      }
    }

    // Global listener for Android native media notification actions
    if (typeof window !== "undefined") {
      (window as any).__AURA_ON_MEDIA_ACTION__ = (
        action: string,
        val?: number,
      ) => {
        const store = usePlayerStore.getState();
        if (action === "play_pause") {
          this.remote(store.isPlaying ? "pause" : "play","native");
        } else if (["play","pause","next","prev"].includes(action)) {
          this.remote(action,"native");
        } else if (action === "repeat") {
          store.toggleRepeat();
        } else if (action === "seek" && typeof val === "number") {
          store.setProgress(val);
        }
      };
    }

    this.listen("stalled", () => {
      const state = usePlayerStore.getState();
      if (
        !this.isLoadingTrack &&
        state.isPlaying &&
        this.audio.paused &&
        this.audio.src &&
        this.audio.readyState >= 2
      ) {
        this.resumeAudioContext();
        this.audio.play().catch(() => {});
      }
    });

    this.listen("loadedmetadata", () => {
      const dur = this.audio.duration;
      const state = usePlayerStore.getState();
      const currentTrack =
        state.currentTrackIndex >= 0
          ? state.queue[state.currentTrackIndex]
          : null;

      // Intercept 29-30s preview tracks (when song is supposed to be full track)
      if (
        this.assignedLoad === this.currentLoadId &&
        !this.failedLoad &&
        !this.isLoadingTrack &&
        !this.isFallingBack &&
        currentTrack &&
        Number.isFinite(dur) &&
        dur > 0 &&
        currentTrack.filePath?.startsWith("yandex:") &&
        (currentTrack.duration > 0
          ? Math.abs(dur - currentTrack.duration) >
            Math.max(4, currentTrack.duration * 0.025)
          : dur <= 35)
      ) {
        const generation = this.currentLoadId;
        this.audio.pause();
        console.warn(
          `[AudioService] Detected 29-30s preview (${dur.toFixed(1)}s vs expected ${currentTrack.duration}s). Automatically replacing with full track...`,
        );
        void this.handlePreviewFallback(currentTrack).then((ok) => {
          if (!ok) this.playbackFailed(generation, Error("wrong_audio"));
        });
      }
    });

    this.listen("error", async () => {
      if (this.failedLoad || this.assignedLoad !== this.currentLoadId) return;
      console.warn("Audio element error:", this.audio.error);
      // If error happened with crossOrigin, retry without crossOrigin first
      if (this.audio.crossOrigin) {
        console.warn(
          "[AudioService] Retrying audio load without crossOrigin...",
        );
        this.audio.crossOrigin = null;
        const currentSrc = this.audio.src;
        if (currentSrc && currentSrc !== window.location.href) {
          this.audio.src = currentSrc;
          this.audio.load();
          this.audio.play().catch(() => {});
          return;
        }
      }

      const state = usePlayerStore.getState();
      const currentTrack =
        state.currentTrackIndex >= 0
          ? state.queue[state.currentTrackIndex]
          : null;
      if (
        currentTrack &&
        !this.isLoadingTrack &&
        !this.isFallingBack &&
        this.audio.getAttribute("src")
      ) {
        const load = this.currentLoadId;
        if (!(await this.handlePreviewFallback(currentTrack)))
          this.playbackFailed(load, this.audio.error);
      }
    });

    this.listen("ended", async () => {
      if(!this.audio.ended || !usePlayerStore.getState().isPlaying) return;
      // Защита от ложных срабатываний ended при сбросе src или во время переключения
      if (
        this.failedLoad ||
        this.isLoadingTrack ||
        this.assignedLoad !== this.currentLoadId
      )
        return;
      if (!this.audio.src || this.audio.src === window.location.href) return;
      if (isNaN(this.audio.duration) || this.audio.duration <= 0) return;
      if (Math.abs(this.audio.currentTime - this.audio.duration) > 2) return;

      const state = usePlayerStore.getState();
      const currentTrack =
        state.currentTrackIndex >= 0
          ? state.queue[state.currentTrackIndex]
          : null;

      // PREVENT PREMATURE SKIP ON 29-30 SECOND PREVIEWS!
      if (
        this.audio.duration > 0 &&
        this.audio.duration <= 35 &&
        currentTrack &&
        (currentTrack.duration > 45 || !currentTrack.duration)
      ) {
        console.warn(
          "[AudioService] Track ended at preview length (<35s). Attempting full stream fallback instead of skipping...",
        );
        const recovered = await this.handlePreviewFallback(currentTrack);
        if (recovered) {
          return;
        }
      }

      if (currentTrack) {
        waveAnalyticsService.logTrackEvent({
          track: currentTrack,
          listenedSeconds: this.heard,
          totalDuration: this.audio.duration || currentTrack.duration,
          isSkipped: false,
          isCompleted: true,
        });
      }

      // Immediately pause old track to prevent any audio bleed
      this.audio.pause();

      this.heard = this.lastPosition = 0;
      state.nextTrack(true);

      // Background timers may be suspended while the screen is locked.
      const next = usePlayerStore.getState();
      if (next.isPlaying && next.currentTrackIndex === state.currentTrackIndex && next.queue[next.currentTrackIndex]?.id===currentTrack?.id) {
        this.audio.currentTime = 0;
        this.startSource(this.currentLoadId);
      }
    });

    // Подписываемся на изменения в Zustand store
    usePlayerStore.subscribe(async (state, prevState) => {
      // Sync Volume
      if (state.volume !== prevState.volume) {
        this.applyVolume(state.volume);
      }

      if (
        state.sound !== prevState.sound ||
        state.eqBands !== prevState.eqBands ||
        state.eqPreAmp !== prevState.eqPreAmp
      )
        this.syncSound();
      if (this.audioCtx) {
        if (state.eqBands !== prevState.eqBands) {
          state.eqBands.forEach((val, i) => this.setEqBand(i, val));
        }
        if (state.eqPreAmp !== prevState.eqPreAmp) {
          this.setPreAmp(state.eqPreAmp);
        }
      }

      // Sync Repeat Mode change to native Android notification & MediaSession
      if (state.repeatMode !== prevState.repeatMode) {
        const curTrack =
          state.currentTrackIndex >= 0
            ? state.queue[state.currentTrackIndex]
            : null;
        if (curTrack) {
          this.updateMediaSession(curTrack, state.isPlaying);
        }
      }

      // Трек изменился (индекс изменился или сама очередь поменялась так, что трек стал другим)
      const currentTrack =
        state.currentTrackIndex >= 0
          ? state.queue[state.currentTrackIndex]
          : null;
      const prevTrack =
        prevState.currentTrackIndex >= 0
          ? prevState.queue[prevState.currentTrackIndex]
          : null;

      let trackChanged = false;
      if (currentTrack?.id !== prevTrack?.id || (state.currentTrackIndex !== prevState.currentTrackIndex && this.audio.ended)) {
        trackChanged = true;
        this.isLoadingTrack = true;
        this.audio.pause();
        this.audio.currentTime = 0;
        this.resumeAudioContext();
        if (prevTrack && this.heard > 0) {
          const listened = this.heard;
          this.heard = this.lastPosition = 0;
          const dur = prevTrack.duration || 0;
          const isCompleted = dur > 5 && listened >= dur * 0.75;
          const isSkipped = !isCompleted && listened < 25;
          waveAnalyticsService.logTrackEvent({
            track: prevTrack,
            listenedSeconds: listened,
            totalDuration: dur,
            isSkipped,
            isCompleted,
          });
        }

        if (!currentTrack) {
          this.discardNext();
          this.currentLoadId++;
          this.isLoadingTrack = false;
          this.audio.removeAttribute("src");
          this.audio.load();
          if (this.ownedUrl) URL.revokeObjectURL(this.ownedUrl);
          this.ownedUrl = undefined;
          this.updateMediaSession(null, false);
          pocketBaseService.updateDevicePresence(null, 0, false);
          return;
        }
        if (!this.adopt(currentTrack, state.isPlaying))
          this.loadTrack(currentTrack, state.isPlaying);
        this.updateMediaSession(currentTrack, state.isPlaying);
        state.addToHistory(currentTrack);
        pocketBaseService.updateDevicePresence(
          currentTrack,
          0,
          state.isPlaying,
        );

        // Infinite Wave: if playing wave tracks and near end of queue, fetch next batch from Yandex Wave
        if (currentTrack.id.startsWith("vibe_")) {
          const remaining = state.queue.length - 1 - state.currentTrackIndex;
          if (remaining <= 3) {
            const lastTrack = state.queue[state.queue.length - 1];
            const lastId = lastTrack?.filePath?.replace("yandex:", "");
            fetchMoreWaveTracks(lastId).catch(() => {});
          }
        }
      }

      if (
        this.pending &&
        (state.queue !== prevState.queue ||
          state.isShuffle !== prevState.isShuffle ||
          state.repeatMode !== prevState.repeatMode) &&
        this.upcoming()?.id !== this.pending.track.id
      )
        this.discardNext();
      if (!state.isPlaying || state.sound !== prevState.sound)
        this.cancelOverlap();
      // Play/Pause изменилось
      if (!trackChanged && state.isPlaying !== prevState.isPlaying) {
        if(currentTrack) this.updateMediaSession(currentTrack,state.isPlaying);
        if (typeof window !== "undefined" && "mediaSession" in navigator) {
          navigator.mediaSession.playbackState = state.isPlaying
            ? "playing"
            : "paused";
        }
        if (state.isPlaying && state.currentTrackIndex >= 0) {
          this.resumeAudioContext();
          if (!currentTrack || this.isLoadingTrack) return;
          if (
            this.failedLoad ||
            this.audio.error ||
            !this.audio.src ||
            this.audio.src === window.location.href
          ) {
            this.loadTrack(currentTrack, true, true);
            return;
          }
          this.startSource(this.currentLoadId);
        } else {
          this.audio.pause();
        }
      }

      // ВАЖНО: не применяем прогресс, если трек только что переключился!
      if (
        !trackChanged &&
        Math.abs(state.progress - this.audio.currentTime) > 1
      ) {
        if (!isNaN(this.audio.duration) && this.audio.duration > 0) {
          try {
            const targetTime = Math.min(
              state.progress,
              Math.max(0, this.audio.duration - 0.2),
            );
            if (targetTime >= 0) {
              this.audio.currentTime = targetTime;
            }
          } catch (e) {
            console.error("Error applying seek time:", e);
          }
        }
      }
    });
  }

  // Открытие диалога выбора аудиофайлов
  public async selectAndLoadFiles() {
    try {
      const selected = await open({
        multiple: true,
        filters: [{
          name: 'Audio',
          extensions: ['mp3', 'flac', 'wav', 'ogg']
        }]
      });

      if (!selected) return;
      
      const filePaths = Array.isArray(selected) ? selected : [selected];
      
      for (const filePath of filePaths) {
        await this.loadAudioFile(filePath);
      }
    } catch (error) {
      console.error("Ошибка при выборе файлов:", error);
    }
  }

  private syncSound() {
    const {sound,eqBands,eqPreAmp}=usePlayerStore.getState();
    const rate=sound.mode==='Slowed'?0.5:sound.mode==='Speed'?1.5:sound.mode==='Своя'?sound.custom:1;
    if (this.audio.defaultPlaybackRate !== rate) this.audio.defaultPlaybackRate = rate;
    if (this.audio.playbackRate !== rate) this.audio.playbackRate = rate;
    // Keep the native pipeline until a processing effect is actually requested.
    if(sound.space || sound.reverb || eqBands.some(Boolean) || eqPreAmp) this.initEqualizer();
    this.setSpace?.(sound.space,sound.reverb);
  }

  public initEqualizer() {
    if (this.audioCtx) {
      this.resumeAudioContext();
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      this.audioCtx = new AudioCtx({
        latencyHint: "playback",
      });
      this.resumeAudioContext();
      this.source = this.audioCtx.createMediaElementSource(this.audio);

      // CRITICAL FIX: The audio element must pass unity gain (1.0) into Web Audio,
      // so volume is NOT multiplied twice (audio.volume * volumeNode.gain)!
      try {
        this.audio.volume = 1.0;
      } catch {}

      // Pre-amp node
      this.gainNode = this.audioCtx.createGain();
      const currentPreAmp = usePlayerStore.getState().eqPreAmp || 0;
      this.gainNode.gain.value = Math.pow(10, currentPreAmp / 20);

      let lastNode: AudioNode = this.gainNode;
      this.mix = this.audioCtx.createGain();
      this.spareMix = this.audioCtx.createGain();
      this.source.connect(this.mix).connect(lastNode);
      this.audioCtx
        .createMediaElementSource(this.standby)
        .connect(this.spareMix)
        .connect(lastNode);

      // Create 6 bands with musical Q for punchy, audible sound shaping
      this.eqBands = [];
      const currentBands = usePlayerStore.getState().eqBands || [
        0, 0, 0, 0, 0, 0,
      ];
      this.eqFrequencies.forEach((freq, index) => {
        const filter = this.audioCtx!.createBiquadFilter();
        if (index === 0) {
          filter.type = "lowshelf";
        } else if (index === this.eqFrequencies.length - 1) {
          filter.type = "highshelf";
        } else {
          filter.type = "peaking";
          filter.Q.value = 1.0; // Musical curve to eliminate dead gaps between bands
        }

        filter.frequency.value = freq;
        filter.gain.value = currentBands[index] || 0;

        lastNode.connect(filter);
        lastNode = filter;
        this.eqBands.push(filter);
      });

      // 1. Dedicated Master Volume Gain Node (Linear volume matching standard media players)
      this.volumeNode = this.audioCtx.createGain();
      const currentVol = usePlayerStore.getState().volume ?? 1;
      const volumeGain = Math.max(0, Math.min(1, currentVol));
      this.volumeNode.gain.value = volumeGain;

      // 2. Final transparent peak safety limiter at final output (protects DAC/speakers from clipping without squashing quiet music)
      const antiClipLimiter = this.audioCtx.createDynamicsCompressor();
      antiClipLimiter.threshold.value = -0.3; // Only acts on actual digital 0dBFS peaks
      antiClipLimiter.knee.value = 1.0;
      antiClipLimiter.ratio.value = 20.0;
      antiClipLimiter.attack.value = 0.001; // 1ms peak catch
      antiClipLimiter.release.value = 0.04; // 40ms fast transparent release

      this.setSpace = createSpace(this.audioCtx, lastNode, this.volumeNode);
      this.volumeNode.connect(antiClipLimiter);
      antiClipLimiter.connect(this.audioCtx.destination);
    } catch (e) {
      // Keep direct playback if the WebView lacks an effects node.
      if (this.source && this.audioCtx) {
        this.mix = this.spareMix = undefined;
        this.source.disconnect();
        this.source.connect(this.audioCtx.destination);
        this.volumeNode = null;
        this.applyVolume(usePlayerStore.getState().volume);
      }
      console.error("Equalizer initialization failed:", e);
    }
  }

  public applyVolume(volume: number) {
    const volumeGain = Math.max(0, Math.min(1, volume));
    if (this.volumeNode && this.audioCtx) {
      // AudioContext active: pass unity gain from audio element, let volumeNode control volume linearly
      try {
        this.audio.volume = 1.0;
      } catch {}
      if (this.audioCtx.state === 'running') {
        this.volumeNode.gain.setValueAtTime(volumeGain, this.audioCtx.currentTime);
      } else {
        this.volumeNode.gain.value = volumeGain;
      }
    } else {
      // AudioContext not active yet: audio element controls volume directly
      try {
        this.audio.volume = volumeGain;
      } catch {}
    }
  }

  public setEqBand(index: number, gainDb: number) {
    if (!this.audioCtx) {
      this.initEqualizer();
    }
    this.resumeAudioContext();
    if (this.eqBands[index]) {
      this.eqBands[index].gain.setTargetAtTime(
        gainDb,
        this.audioCtx!.currentTime,
        0.015,
      );
    }
  }

  public setPreAmp(gainDb: number) {
    if (!this.audioCtx) {
      this.initEqualizer();
    }
    this.resumeAudioContext();
    if (this.gainNode) {
      const multiplier = Math.pow(10, gainDb / 20);
      this.gainNode.gain.value = multiplier;
    }
  }

  public stop() {
    this.discardNext();
    if(this.ownedUrl) URL.revokeObjectURL(this.ownedUrl);
    this.ownedUrl = undefined;
    this.currentLoadId++;
    try {
      this.audio.pause();
      this.audio.currentTime = 0;
      this.audio.src = '';
    } catch {}
    this.updateMediaSession(null, false);
    pocketBaseService.updateDevicePresence(null, 0, false);
  }

  public get lyricTime() { return this.audio.paused ? undefined : this.audio.currentTime; }

  public resumeAudioContext() {
    if (this.audioCtx && this.audioCtx.state !== 'running') {
      this.audioCtx.resume().catch(() => {});
    }
  }

  // Чтение метаданных и добавление в очередь
  public async parseLocalTrack(filePath: string): Promise<Track> {
    const normalizedPath = filePath.replace(/\\/g, '/');
    let title = normalizedPath.split('/').pop()?.replace(/\.[^/.]+$/, "") || 'Unknown Title';
    let artist = 'Unknown Artist';
    let album = 'Unknown Album';
    let duration = 0;
    let coverUrl = '';

    try {
      const fileData = await readFile(filePath);
      const metadata = await mm.parseBuffer(fileData);
      
      title = metadata?.common?.title || title;
      artist = metadata?.common?.artist || artist;
      album = metadata?.common?.album || album;
      duration = metadata?.format?.duration || 0;
      
      if (metadata.common.picture && metadata.common.picture.length > 0) {
        try {
          const picture = metadata.common.picture[0];
          const format = picture.format || 'image/jpeg';
          
          let base64 = "";
          if (typeof window !== 'undefined' && window.Buffer) {
            base64 = window.Buffer.from(picture.data).toString('base64');
          } else {
            const uint8Array = new Uint8Array(picture.data);
            let binary = '';
            for (let i = 0; i < uint8Array.byteLength; i++) {
              binary += String.fromCharCode(uint8Array[i]);
            }
            base64 = btoa(binary);
          }
          
          coverUrl = `data:${format};base64,${base64}`;
        } catch (e) {
          console.error("Cover extraction failed", e);
        }
      }
    } catch (e) {
      console.warn("Failed to parse metadata for", filePath, e);
    }

    if (!coverUrl && title !== 'Unknown Title') {
      try {
        const searchQuery = artist !== 'Unknown Artist' ? `${artist} ${title}` : title;
        const query = encodeURIComponent(searchQuery);
        const response = await fetch(`https://itunes.apple.com/search?term=${query}&media=music&limit=1`);
        const data = await response.json();
        if (data.results && data.results.length > 0) {
          coverUrl = data.results[0].artworkUrl100.replace('100x100bb', '600x600bb');
        }
      } catch (e) {
        console.error("iTunes API error", e);
      }
    }

    return {
      id: await this.generateId(filePath),
      title,
      artist,
      album,
      duration,
      filePath: convertFileSrc(normalizedPath),
      originalCoverUrl: coverUrl,
      customCoverPath: ''
    };
  }

  private async loadAudioFile(filePath: string) {
    try {
      let metadata: mm.IAudioMetadata | null = null;
      let originalCoverUrl: string | null = null;
      let title = filePath.split(/[\\/]/).pop()?.replace(/\.[^/.]+$/, "") || 'Unknown Title';
      let artist = 'Unknown Artist';
      let album = 'Unknown Album';
      let duration = 0;
      let genre = undefined;

      try {
        const fileData = await readFile(filePath);
        metadata = await mm.parseBuffer(fileData);
        
        title = metadata?.common?.title || title;
        artist = metadata?.common?.artist || artist;
        album = metadata?.common?.album || album;
        duration = metadata?.format?.duration || 0;
        genre = metadata?.common?.genre ? metadata.common.genre[0] : undefined;
        
        if (metadata.common.picture && metadata.common.picture.length > 0) {
          try {
            const picture = metadata.common.picture[0];
            const format = picture.format || 'image/jpeg';
            
            let base64 = "";
            if (typeof window !== 'undefined' && window.Buffer) {
              base64 = window.Buffer.from(picture.data).toString('base64');
            } else {
              const uint8Array = new Uint8Array(picture.data);
              let binary = '';
              for (let i = 0; i < uint8Array.byteLength; i++) {
                binary += String.fromCharCode(uint8Array[i]);
              }
              base64 = btoa(binary);
            }
            
            originalCoverUrl = `data:${format};base64,${base64}`;
          } catch (e) {
            console.error("Cover extraction failed", e);
          }
        }
      } catch (err) {
        console.warn('Не удалось прочитать метаданные для', filePath, err);
      }

      // Если нет локальной обложки, пробуем получить из iTunes API
      if (!originalCoverUrl && title !== 'Unknown Title') {
        try {
          const searchQuery = artist !== 'Unknown Artist' ? `${artist} ${title}` : title;
          const query = encodeURIComponent(searchQuery);
          
          const res = await fetch(`https://itunes.apple.com/search?term=${query}&entity=song&limit=1`);
          const data = await res.json();
          if (data.results && data.results.length > 0) {
            originalCoverUrl = data.results[0].artworkUrl100.replace('100x100bb', '500x500bb');
            
            if (artist === 'Unknown Artist') artist = data.results[0].artistName;
            if (title === filePath.split(/[\\/]/).pop()?.replace(/\.[^/.]+$/, "")) title = data.results[0].trackName;
            if (album === 'Unknown Album') album = data.results[0].collectionName;
          }
        } catch (e) {
          console.warn('Не удалось загрузить обложку из iTunes', e);
        }
      }

      if (duration === 0) {
         duration = await new Promise((resolve) => {
           const tempAudio = new Audio(convertFileSrc(filePath));
           tempAudio.addEventListener('loadedmetadata', () => resolve(tempAudio.duration));
           tempAudio.addEventListener('error', () => resolve(0));
         });
      }

      const track: Track = {
        id: await this.generateId(filePath),
        filePath: filePath,
        title,
        artist,
        album,
        duration,
        genre,
        originalCoverUrl,
        customCoverPath: null
      };

      usePlayerStore.getState().addTrack(track);
    } catch (error) {
      console.error(`Ошибка при загрузке трека ${filePath}:`, error);
    }
  }

  // Генерация ID на основе пути
  private async generateId(path: string): Promise<string> {
    let hash = 0;
    for (let i = 0; i < path.length; i++) {
      const char = path.charCodeAt(i);
      hash = (hash << 5) - hash + char;
      hash = hash & hash;
    }
    return Math.abs(hash).toString(16);
  }

  // Выбор и сохранение кастомной обложки
  public async setCustomCover(trackId: string) {
    try {
      const selected = await open({
        multiple: false,
        filters: [{
          name: 'Images',
          extensions: ['jpg', 'jpeg', 'png', 'gif']
        }]
      });

      if (!selected) return;
      const actualPath = Array.isArray(selected) ? selected[0] : selected;

      const imageData = await readFile(actualPath);
      
      const appDataDirPath = await appDataDir();
      const coversDirPath = await join(appDataDirPath, 'covers');
      
      try {
        await mkdir(coversDirPath, { recursive: true });
      } catch (e) {
        // Игнорируем ошибку, если папка уже существует
      }

      const ext = actualPath.split('.').pop()?.toLowerCase() || 'jpg';
      const newCoverFileName = `cover_${trackId}.${ext}`;
      const newCoverPath = await join(coversDirPath, newCoverFileName);

      // Write file to local disk for persistence
      try {
        await writeFile(newCoverPath, imageData);
      } catch (e) {
        console.warn('Failed to write cover to disk:', e);
      }

      // Convert to Base64 Data URL for instant, reliable display across all platforms (no 403 / question mark icon)
      let dataUrl = '';
      try {
        const uint8Array = new Uint8Array(imageData);
        let binary = '';
        const chunkSize = 8192;
        for (let i = 0; i < uint8Array.length; i += chunkSize) {
          binary += String.fromCharCode.apply(null, Array.from(uint8Array.subarray(i, i + chunkSize)));
        }
        const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' :
                     ext === 'png' ? 'image/png' :
                     ext === 'gif' ? 'image/gif' :
                     ext === 'webp' ? 'image/webp' : 'image/jpeg';
        dataUrl = `data:${mime};base64,${btoa(binary)}`;
      } catch (convErr) {
        dataUrl = convertFileSrc(newCoverPath);
      }

      usePlayerStore.getState().setCustomCover(trackId, dataUrl);
      
      try {
        const formData = new FormData();
        formData.append('reqtype', 'fileupload');
        
        const blob = new Blob([imageData], { type: `image/${ext}` });
        formData.append('fileToUpload', blob, newCoverFileName);
        
        const response = await fetch('https://catbox.moe/user/api.php', {
          method: 'POST',
          body: formData
        });
        
        const publicUrl = await response.text();
        if (publicUrl.startsWith('http')) {
          usePlayerStore.getState().setCustomCover(trackId, publicUrl);
        }
      } catch (uploadError) {
        console.warn('Не удалось загрузить обложку для Discord RPC:', uploadError);
      }
      
      const currentTrack = usePlayerStore.getState().queue[usePlayerStore.getState().currentTrackIndex];
      if (currentTrack && currentTrack.id === trackId) {
        this.updateMediaSession(currentTrack, usePlayerStore.getState().isPlaying);
      }
    } catch (error) {
      console.error("Ошибка при установке кастомной обложки:", error);
    }
  }

  private async handlePreviewFallback(currentTrack: Track): Promise<boolean> {
    const generation=this.currentLoadId;
    if (this.isFallingBack || this.fallbackFor===generation) return false;
    this.fallbackFor=generation;
    this.isFallingBack = true;
    try {
      console.warn(`[AudioService] Handling full audio fallback for: ${currentTrack.artist} - ${currentTrack.title}`);
      const query = `${currentTrack.artist} - ${currentTrack.title}`;
      const cleanTrackId = (currentTrack.id || `${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '_');
      const fallbackUrl = await resolveStream('get_full_audio_stream', { query, trackId: cleanTrackId, artist:currentTrack.artist, title:currentTrack.title, duration:currentTrack.duration });
      
      const state = usePlayerStore.getState();
      const activeTrack = state.currentTrackIndex >= 0 ? state.queue[state.currentTrackIndex] : null;
      if (generation!==this.currentLoadId) return false;
      if (!activeTrack || activeTrack.id !== currentTrack.id) {
        this.isFallingBack = false;
        return false;
      }

      const wasPlaying = state.isPlaying;


      this.audio.removeAttribute('crossorigin');
      this.audio.crossOrigin = null;

      if (!(await this.assignSource(fallbackUrl, this.currentLoadId))) {
        this.isFallingBack = false;
        return false;
      }

      if (wasPlaying && usePlayerStore.getState().isPlaying) this.startSource(generation);
      this.isFallingBack = false;
      return true;
    } catch (e) {
      console.warn('[AudioService] Fallback to full stream failed:', e);
      this.isFallingBack = false;
      return false;
    }
  }

  // A cross-origin media element can play directly but feeds silence into Web Audio.
  private async mediaSource(path: string, loadId: number) {
    if(path.startsWith("device:")){
      const blob=await readAudio(path);
      if(loadId!==this.currentLoadId)return false;
      if(!blob)throw new Error("Файл удалён из скачанных");
      const owned=URL.createObjectURL(blob);
      return {owned,src:owned};
    }
    const file = path.replace(/^local:/, "");
    const remote = /^https?:/i.test(file);
    const direct = /^(blob:|data:|asset:|https?:\/\/asset.localhost\/)/i.test(
      file,
    );
    let src = remote || direct ? file : convertFileSrc(file);
    let owned: string | undefined;
    if ((isMobile || path.startsWith("local:")) && !direct) {
      try {
        const bytes = remote
          ? new Uint8Array(
              await invoke<number[]>("download_audio_temp", { url: file }),
            )
          : await readFile(file);
        if (loadId !== this.currentLoadId) return false;
        owned = URL.createObjectURL(
          new Blob([bytes], { type: audioMime(bytes) }),
        );
        src = owned;
      } catch {
        // Fall back to the original source if the file is outside the app's cache.
      }
    }
    if (loadId !== this.currentLoadId) return false;
    return { owned, src };
  }

  private async assignSource(path: string, loadId: number) {
    const media = await this.mediaSource(path, loadId);
    if (!media) return false;
    const { owned, src } = media;
    if (loadId !== this.currentLoadId) {
      if (owned) URL.revokeObjectURL(owned);
      return false;
    }
    this.audio.crossOrigin = null;
    this.audio.src = src;
    if (isIOS) this.audio.load();
    if (this.ownedUrl) URL.revokeObjectURL(this.ownedUrl);
    this.assignedLoad = this.currentLoadId;
    this.ownedUrl = owned;
    return true;
  }

  private async _loadTrack(
    track: Track,
    play: boolean,
    isResume: boolean = false,
  ) {
    this.discardNext();
    // Increment load generation ID for concurrency/race condition protection
    const loadId = ++this.currentLoadId;
    this.failedLoad = false;
    this.invalidSource = false;
    this.isFallingBack = false;
    this.isLoadingTrack = true;

    // Stop old audio without destroying the native media session pipeline on iOS!
    this.audio.pause();
    this.audio.currentTime = 0;
    if (!isIOS) {
      this.audio.removeAttribute("src");
      this.audio.load();
    }

    // Start the media element inside the gesture, before asynchronous native IO on iOS.
    if (isIOS && play && !this.audio.getAttribute("src")) {
      this.audio.src =
        "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQQAAAAAAAAA";
      void this.audio.play().catch(() => {});
    }
    const trackId = this.yandexId(track) || "";
    const isYandex = !!trackId;

    // Check if track is already cached locally (for offline playback or deleted local file)
    let cachedLocalPath = track.cachedFilePath;
    if (isYandex) {
      // iOS container paths change after an update. Resolve the file in the current sandbox.
      cachedLocalPath = await invoke<string>("get_cached_track_path", {
        trackId: track.id,
        duration: track.duration,
      }).catch(() => undefined);
    } else if (!cachedLocalPath && !track.filePath?.startsWith("device:")) {
      const cacheInfo = useCacheStore.getState().cachedTracks[track.id];
      if (cacheInfo?.cachedPath) {
        cachedLocalPath = cacheInfo.cachedPath;
      } else {
        try {
          const diskPath = await invoke<string | null>(
            "get_cached_track_path",
            { trackId: track.id },
          );
          if (diskPath) {
            cachedLocalPath = diskPath;
          }
        } catch {}
      }
    }

    if (loadId !== this.currentLoadId) return;
    if (cachedLocalPath) {
      this.audio.removeAttribute("crossorigin");
      this.audio.crossOrigin = null;
      if (
        !(await this.assignSource(
          isYandex ? "local:" + cachedLocalPath : cachedLocalPath,
          loadId,
        ))
      )
        return;
    } else if (isYandex) {
      try {
        const yaToken = localStorage.getItem("yandex_access_token");
        let audioUrl: string | null = null;
        let denial: string | undefined;

        if (yaToken) {
          try {
            audioUrl = await this.yandexStream(
              trackId,
              yaToken,
              track.duration,
            );
          } catch (yaErr: unknown) {
            const reason =
              yaErr instanceof Error ? yaErr.message : String(yaErr);
            if (["auth_required", "rate_limit"].includes(reason)) throw yaErr;
            if (
              ["both_denied", "file_info_denied", "download_denied"].includes(
                reason,
              )
            )
              denial = reason;
            if (
              loadId === this.currentLoadId &&
              String(yaErr).includes("wrong_audio")
            )
              this.invalidSource = true;
          }
        }

        // Only try the existing alternate source for ordinary media failures.
        if (loadId !== this.currentLoadId) return;
        if (!audioUrl) {
          const query = `${track.artist} - ${track.title}`;
          const cleanTrackId = (track.id || `${Date.now()}`).replace(
            /[^a-zA-Z0-9_-]/g,
            "_",
          );
          this.fallbackFor = loadId;
          try {
            audioUrl = await resolveStream("get_full_audio_stream", {
              query,
              trackId: cleanTrackId,
              artist: track.artist,
              title: track.title,
              duration: track.duration,
            });
          } catch (error) {
            throw denial ?? error;
          }
        }

        // Race condition check: If a newer track load started while waiting, abort!
        if (loadId !== this.currentLoadId) {
          return;
        }

        // Verify current track in store is still this track
        const currentStoreTrack =
          usePlayerStore.getState().queue[
            usePlayerStore.getState().currentTrackIndex
          ];
        if (!currentStoreTrack || currentStoreTrack.id !== track.id) {
          return;
        }

        this.audio.removeAttribute("crossorigin");
        this.audio.crossOrigin = null;
        if (!(await this.assignSource(audioUrl, loadId))) return;
      } catch (err) {
        if (loadId === this.currentLoadId) {
          this.playbackFailed(loadId, err);
        }
        return;
      }
    } else {
      if (!(await this.assignSource(track.filePath, loadId))) return;
    }

    // Final check before playback
    if (loadId !== this.currentLoadId) return;
    const currentStoreTrack =
      usePlayerStore.getState().queue[
        usePlayerStore.getState().currentTrackIndex
      ];
    if (!currentStoreTrack || currentStoreTrack.id !== track.id) {
      return;
    }

    this.isLoadingTrack = false;

    if (!play || isResume) {
      const progress = usePlayerStore.getState().progress || 0;
      const onCanPlay = () => {
        if (loadId === this.currentLoadId) {
          this.audio.currentTime = progress;
        }
      };
      this.audio.addEventListener("loadedmetadata", onCanPlay, { once: true });
    } else {
      this.audio.currentTime = 0;
    }

    const shouldPlay = usePlayerStore.getState().isPlaying;
    if (shouldPlay && loadId === this.currentLoadId) this.startSource(loadId);
    this.updateMediaSession(track, shouldPlay);
  }

  public updateMediaSession(track: Track | null, isPlaying: boolean = true) {
    if (typeof window === 'undefined') return;
    const session=navigator.mediaSession;
    if (!track) {
      if(session){session.metadata=null;session.playbackState='none'}
      if (typeof window !== 'undefined' && (window as any).AuraAndroidBridge) {
        try { (window as any).AuraAndroidBridge.stopMedia(); } catch (e) {}
      }
      return;
    }

    if(session) session.playbackState = isPlaying ? 'playing' : 'paused';

    const rawCover = track.customCoverPath || track.originalCoverUrl || '';
    const artworks: MediaImage[] = [];

    if (rawCover) {
      // Ensure absolute URL or data URL
      const finalSrc = rawCover.startsWith('/') && !rawCover.startsWith('//')
        ? window.location.origin + rawCover
        : rawCover;

      artworks.push(
        { src: finalSrc, sizes: '96x96', type: 'image/png' },
        { src: finalSrc, sizes: '128x128', type: 'image/png' },
        { src: finalSrc, sizes: '192x192', type: 'image/png' },
        { src: finalSrc, sizes: '256x256', type: 'image/png' },
        { src: finalSrc, sizes: '384x384', type: 'image/png' },
        { src: finalSrc, sizes: '512x512', type: 'image/png' }
      );
    }

    try {
      if(session) session.metadata = new MediaMetadata({
        title: track.title || 'Unknown Title',
        artist: track.artist || 'Unknown Artist',
        album: track.album || 'Aura',
        artwork: artworks
      });
    } catch (e) {
      console.warn('Failed to update MediaMetadata:', e);
    }

    // Update native Android notification bridge if running on Android
    if (typeof window !== 'undefined' && (window as any).AuraAndroidBridge) {
      try {
        const repeatMode = usePlayerStore.getState().repeatMode || 'off';
        const dur = this.audio.duration || track.duration || 0;
        const pos = this.audio.currentTime || 0;
        (window as any).AuraAndroidBridge.updateMedia(
          track.title || 'Unknown Title',
          track.artist || 'Unknown Artist',
          rawCover,
          isPlaying,
          dur,
          pos,
          repeatMode
        );
      } catch (e) {
        console.warn('AuraAndroidBridge call error:', e);
      }
    }

    this.updateMediaSessionPosition();
  }

  public updateMediaSessionPosition() {
    if (typeof window === 'undefined' || !('mediaSession' in navigator)) return;
    if ('setPositionState' in navigator.mediaSession && !isNaN(this.audio.duration) && this.audio.duration > 0) {
      try {
        navigator.mediaSession.setPositionState({
          duration: this.audio.duration,
          playbackRate: this.audio.playbackRate || 1.0,
          position: Math.min(Math.max(0, this.audio.currentTime), this.audio.duration)
        });
      } catch (e) {
        // Ignored during seek / track transitions
      }
    }
  }
}

export const audioService = new AudioService();
