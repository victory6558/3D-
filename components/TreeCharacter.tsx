import React, { useEffect, useRef, useState } from 'react';

interface Props {
  /** 触发瞬间：小人伸手指向圣诞树 */
  burst: boolean;
  /** 有照片被放大查看：小人举手做"讲解"状 */
  focused?: boolean;
}

/**
 * 树场景里站在树左侧的小人。
 * 待机 = char-greet，触发 = char-point（镜像后指树），
 * 看照片 = 视频模型生成的"举手讲解"透明底成片（public/assets/cutscene/present.webm），
 * 该视频不可用时退回 char-present 贴图。
 */
const TreeCharacter: React.FC<Props> = ({ burst, focused = false }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [presentFallback, setPresentFallback] = useState(false);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (focused && !burst) {
      try { v.currentTime = 0; } catch { /* ignore */ }
      const p = v.play();
      if (p && typeof p.catch === 'function') p.catch(() => setPresentFallback(true));
    } else {
      v.pause();
      try { v.currentTime = 0; } catch { /* ignore */ }
    }
  }, [focused, burst]);

  const showPresent = focused && !burst;

  return (
    <div
      className="absolute z-10 pointer-events-none"
      style={{
        left: showPresent ? '9%' : '13%',
        bottom: '4%',
        height: showPresent ? '54%' : '46%',
        transition: 'left 700ms cubic-bezier(0.34,1.1,0.64,1), height 700ms cubic-bezier(0.34,1.1,0.64,1)',
      }}
    >
      {/* 背后光晕 */}
      <div
        className="absolute"
        style={{
          left: '50%',
          top: '52%',
          width: '150%',
          height: '120%',
          transform: 'translate(-50%, -50%)',
          background: 'radial-gradient(ellipse at center, rgba(0,243,255,0.18) 0%, rgba(0,243,255,0.06) 45%, rgba(0,0,0,0) 72%)',
          filter: 'blur(8px)',
          opacity: burst ? 0.9 : 0.55,
          transition: 'opacity 600ms ease',
        }}
      />

      <div
        className="relative h-full"
        style={{ aspectRatio: showPresent ? '3 / 4' : '1330 / 1773', transition: 'none' }}
      >
        {/* 待机：正面招手 */}
        <img
          src="/assets/char/char-greet.png"
          alt=""
          className="absolute inset-0 h-full w-full object-contain"
          draggable={false}
          style={{
            opacity: burst || showPresent ? 0 : 1,
            transition: 'opacity 320ms ease',
            filter: 'drop-shadow(0 8px 30px rgba(0,0,0,0.6)) saturate(1.05)',
            animation: burst || showPresent ? 'none' : 'charFloat 4.2s ease-in-out infinite',
          }}
        />

        {/* 看照片：视频成片（透明底），失败时退回贴图 */}
        {showPresent && !presentFallback && (
          <video
            ref={videoRef}
            src="/assets/cutscene/present.webm"
            className="absolute inset-0 h-full w-full object-contain"
            muted
            playsInline
            preload="auto"
            onError={() => setPresentFallback(true)}
            style={{
              opacity: showPresent ? 1 : 0,
              filter: 'drop-shadow(0 8px 26px rgba(0,0,0,0.55))',
            }}
          />
        )}

        {showPresent && presentFallback && (
          <img
            src="/assets/char/char-present.png"
            alt=""
            className="absolute inset-0 h-full w-full object-contain origin-bottom"
            draggable={false}
            style={{
              transform: 'scaleX(-1) scale(1.02)',
              animation: 'presentRise 1.1s cubic-bezier(0.34,1.2,0.64,1) both',
              filter: 'drop-shadow(0 8px 30px rgba(0,0,0,0.6)) saturate(1.05)',
            }}
          />
        )}

        {/* 触发：侧身伸手，水平翻转后指向右侧的树 */}
        <img
          src="/assets/char/char-point.png"
          alt=""
          className="absolute inset-0 h-full w-full object-contain"
          draggable={false}
          style={{
            opacity: burst ? 1 : 0,
            transform: burst ? 'scaleX(-1) scale(1.06)' : 'scaleX(-0.65) scale(1)',
            transition: 'opacity 260ms ease, transform 700ms cubic-bezier(0.34,1.2,0.64,1)',
            filter: 'drop-shadow(0 8px 30px rgba(0,0,0,0.6)) saturate(1.05)',
          }}
        />
      </div>
    </div>
  );
};

export default TreeCharacter;
