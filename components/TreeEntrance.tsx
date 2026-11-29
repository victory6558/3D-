import React, { useEffect, useRef, useState } from 'react';

interface Props {
  /** 落地完成，后续交给 TreeCharacter */
  onDone: () => void;
}

/**
 * 树场景的开场：小人从屏幕最上沿松手，垂直落到树旁站位。
 * 播放视频模型生成的透明底成片 public/assets/cutscene/drop2.webm：
 * 首帧双手扣在画面上沿（y≈1.7%）、脚底 47.9%，末帧脚底 97.7%、角色高 48.0% 画面高。
 * 页面按"站稳后身高 = 屏高 46%、脚底离底 4vh"换算：画面高度 95.8vh、顶边 2.4vh。
 * 视频不可用时退回逐帧贴图版。
 */
const TreeEntrance: React.FC<Props> = ({ onDone }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  const [useSprite, setUseSprite] = useState(false);
  const [phase, setPhase] = useState<'hang' | 'fall' | 'land'>('hang');

  // 视频优先
  useEffect(() => {
    const v = videoRef.current;
    if (!v) { setUseSprite(true); return; }
    const p = v.play();
    if (p && typeof p.catch === 'function') p.catch(() => setUseSprite(true));
  }, []);

  // 逐帧兜底时间轴（只有视频失败才跑）
  useEffect(() => {
    if (!useSprite) return;
    const t1 = window.setTimeout(() => setPhase('fall'), 620);
    const t2 = window.setTimeout(() => setPhase('land'), 1120);
    const t3 = window.setTimeout(() => doneRef.current(), 1780);
    return () => { window.clearTimeout(t1); window.clearTimeout(t2); window.clearTimeout(t3); };
  }, [useSprite]);

  // 视频兜底：成片卡住（不触发 ended）时最迟 6.5 秒也要交棒，避免人一直挂在屏幕上方
  useEffect(() => {
    if (useSprite) return;
    const id = window.setTimeout(() => doneRef.current(), 6500);
    return () => window.clearTimeout(id);
  }, [useSprite]);

  const falling = phase !== 'hang';

  if (!useSprite) {
    return (
      <div
        className="absolute z-10 pointer-events-none"
        style={{
          // 位移/缩放按成片实测值换算，保证末帧小人正好落在待机站位
          left: 'calc(13vw - 18vh)',
          bottom: '1.8vh',
          height: '95.8vh',
          aspectRatio: '3 / 4',
          overflow: 'hidden',
        }}
      >
        <video
          ref={videoRef}
          src="/assets/cutscene/drop2.webm"
          className="absolute inset-0 w-full h-full object-contain"
          muted
          playsInline
          preload="auto"
          onEnded={() => doneRef.current()}
          onError={() => setUseSprite(true)}
        />
      </div>
    );
  }

  return (
    <div
      className="absolute z-10 pointer-events-none"
      style={{
        left: '13%',
        bottom: '4%',
        height: '46%',
        aspectRatio: '1254 / 1881',
        transition: 'none',
      }}
    >
      <div
        className="absolute"
        style={{
          left: '-6%',
          width: '132%',
          top: '-96%',
          height: 9,
          borderRadius: 4,
          background: 'linear-gradient(180deg, #6d7f88 0%, #3d4a52 58%, #1b2228 100%)',
          boxShadow: '0 6px 16px rgba(0,0,0,0.55), 0 1px 2px rgba(255,255,255,0.25)',
          opacity: phase === 'hang' ? 1 : 0.55,
          transition: 'opacity 500ms ease',
        }}
      />
      <img
        src="/assets/char/char-hang.png"
        alt=""
        className="absolute inset-0 h-full w-full object-contain origin-bottom"
        draggable={false}
        style={{
          opacity: phase === 'land' ? 0 : 1,
          transform: falling
            ? 'translateY(0) rotate(0deg) scaleY(1.04)'
            : 'translateY(-100%) rotate(-2deg) scaleY(0.97)',
          transition: falling
            ? 'transform 500ms cubic-bezier(0.45, 0, 0.9, 0.5)'
            : 'none',
          filter: 'drop-shadow(0 8px 26px rgba(0,0,0,0.6))',
        }}
      />
      <img
        src="/assets/char/char-greet.png"
        alt=""
        className="absolute inset-0 h-full w-full object-contain origin-bottom"
        draggable={false}
        style={{
          opacity: phase === 'land' ? 1 : 0,
          transition: 'opacity 120ms linear',
          animation: phase === 'land' ? 'landSquash 420ms cubic-bezier(0.3, 0.9, 0.3, 1) both' : undefined,
          filter: 'drop-shadow(0 8px 26px rgba(0,0,0,0.6))',
        }}
      />
    </div>
  );
};

export default TreeEntrance;
