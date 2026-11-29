import React, { useEffect, useRef, useState } from 'react';

interface Props {
  /** 镜头开始推近门洞，此时提前挂载三维场景 */
  onZoom: () => void;
  /** 转场完成，切到圣诞树场景 */
  onFinish: () => void;
}

const WALK_FRAMES = [
  '/assets/char/char-walk-1.png',
  '/assets/char/char-walk-2.png',
  '/assets/char/char-walk-3.png',
  '/assets/char/char-walk-4.png',
];

/**
 * 开场：先用视频模型生成好的成片（门开 + 小人走路进门 + 镜头推进）播放；
 * 视频缺失/被拦截时退回 CSS 逐帧版，保证页面永远有开场。
 *
 * 视频：public/assets/cutscene/intro.mp4（首帧带着指门的小人，静止即待机画面）
 */
const IntroOverlay: React.FC<Props> = ({ onZoom, onFinish }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const startedRef = useRef(false);
  const finishedRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const [flash, setFlash] = useState(false);
  const [useCss, setUseCss] = useState(false);
  const [playing, setPlaying] = useState(false);
  const videoFailedRef = useRef(false);

  // CSS 兜底版的时间轴
  const [step, setStep] = useState(0);
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    if (step !== 1) return;
    const id = window.setInterval(() => setFrame(f => (f + 1) % WALK_FRAMES.length), 150);
    return () => window.clearInterval(id);
  }, [step]);

  useEffect(() => () => { timersRef.current.forEach(t => window.clearTimeout(t)); }, []);

  const finish = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    setFlash(true);
    onZoom();
    timersRef.current.push(window.setTimeout(() => onFinish(), 780));
  };

  const startCssFallback = () => {
    setUseCss(true);
    const add = (ms: number, fn: () => void) => timersRef.current.push(window.setTimeout(fn, ms));
    add(650, () => setStep(1));
    add(2850, () => setStep(2));
    add(3200, () => setStep(3));
    add(5200, () => setStep(4));
    add(5900, finish);
  };

  const start = () => {
    if (startedRef.current) return;
    startedRef.current = true;
    setPlaying(true);

    if (videoFailedRef.current) { startCssFallback(); return; }

    const v = videoRef.current;
    if (v) {
      try { v.currentTime = 0; } catch { /* ignore */ }
      const p = v.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => startCssFallback());
      }
      // 视频万一卡住，8 秒后兜底推进转场
      timersRef.current.push(window.setTimeout(finish, 8200));
    } else {
      startCssFallback();
    }
  };

  const stepZoomed = step >= 3;
  const stepFlash = step >= 4;
  const walking = step >= 1 && step < 4;

  return (
    <div
      className="fixed inset-0 z-40 bg-black overflow-hidden select-none cursor-pointer"
      onPointerDown={start}
    >
      {/* CSS 兜底场景（视频正常时被视频盖住） */}
      <div
        className="absolute inset-0"
        style={{
          transformOrigin: '50% 56%',
          transform: stepZoomed ? 'scale(2.6)' : walking ? 'scale(1.08)' : 'scale(1.02)',
          transition: stepZoomed
            ? 'transform 2000ms cubic-bezier(0.5, 0, 0.3, 1)'
            : 'transform 2400ms cubic-bezier(0.4, 0, 0.2, 1)',
        }}
      >
        <img
          src="/assets/house/house-closed.png"
          alt=""
          className="absolute inset-0 w-full h-full object-cover"
          style={{ opacity: step >= 1 ? 0 : 1, transition: 'opacity 1200ms ease-in-out' }}
          draggable={false}
        />
        <img
          src="/assets/house/house-open.png"
          alt=""
          className="absolute inset-0 w-full h-full object-cover"
          style={{ opacity: step >= 1 ? 1 : 0, transition: 'opacity 1200ms ease-in-out' }}
          draggable={false}
        />

        <img
          src="/assets/char/char-point.png"
          alt=""
          className="absolute pointer-events-none origin-bottom"
          style={{
            left: '30%',
            bottom: '1%',
            height: '52%',
            transform: 'translate(-50%, 0) scaleX(-1)',
            opacity: step === 0 ? 1 : 0,
            transition: 'opacity 320ms ease',
            filter: 'drop-shadow(0 6px 22px rgba(0,0,0,0.45))',
            animation: step === 0 ? 'charFloat 4.2s ease-in-out infinite' : undefined,
          }}
          draggable={false}
        />

        {walking && (
          <div
            className="absolute pointer-events-none"
            style={{
              left: '30%',
              bottom: '1%',
              height: '52%',
              aspectRatio: '1254 / 1881',
              transform: 'translate(-50%, -1%)',
              animation: step === 1
                ? 'walkToDoor 2200ms cubic-bezier(0.4, 0, 0.35, 1) forwards'
                : 'walkInside 700ms ease-in forwards',
              filter: 'drop-shadow(0 6px 22px rgba(0,0,0,0.45))',
            }}
          >
            <div
              className="h-full w-full"
              style={{
                opacity: step >= 2 ? 0 : 1,
                transform: step >= 2 ? 'scale(0.78)' : 'scale(0.97)',
                animation: step === 1 ? 'walkShrink 2200ms cubic-bezier(0.4, 0, 0.35, 1) forwards' : undefined,
                transition: 'opacity 640ms ease, transform 640ms ease-in',
              }}
            >
              {WALK_FRAMES.map((src, i) => (
                <img
                  key={src}
                  src={src}
                  alt=""
                  className="absolute inset-0 h-full w-full object-contain"
                  style={{ opacity: i === frame ? 1 : 0 }}
                  draggable={false}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 视频成片：首帧自带待机画面，点一下就播 */}
      <video
        ref={videoRef}
        src="/assets/cutscene/intro.mp4"
        poster="/assets/cutscene/intro-poster.jpg"
        className="absolute inset-0 z-10 w-full h-full object-cover"
        muted
        playsInline
        preload="auto"
        onEnded={finish}
        onError={() => { videoFailedRef.current = true; }}
        style={{ pointerEvents: 'none' }}
      />

      {/* 白光 */}
      <div
        className="absolute inset-0 z-20 pointer-events-none"
        style={{
          background: 'radial-gradient(circle at 50% 56%, #fffdf6 0%, #fff3d6 45%, #ffd9a1 100%)',
          opacity: flash || stepFlash ? 1 : 0,
          transition: 'opacity 700ms ease-in',
        }}
      />

      {/* 轻触开始 */}
      <div
        className="absolute inset-x-0 bottom-16 z-30 flex justify-center pointer-events-none"
        style={{ opacity: !playing && step === 0 ? 1 : 0, transition: 'opacity 300ms ease' }}
      >
        <div className="px-5 py-2 rounded-full border border-cyan-400/40 bg-black/30 backdrop-blur-sm text-cyan-200 text-xs tracking-[0.3em] font-mono animate-pulse">
          轻触开始 · TAP TO BEGIN
        </div>
      </div>
    </div>
  );
};

export default IntroOverlay;
