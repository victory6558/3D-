import React, { useEffect, useRef, useState } from 'react';

interface Props {
  /** 转场播完（黑色溶出结束） */
  onDone: () => void;
}

/**
 * 白光占满 → 画面中间黑色展开 → 黑色溶出露出树场景。
 * 用 requestAnimationFrame 自己驱动时间轴，不依赖 CSS 过渡，
 * 掉帧时也能按时间单调推进。
 */
const VeilTransition: React.FC<Props> = ({ onDone }) => {
  const [t, setT] = useState(0);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    const start = performance.now();
    let raf = 0;
    let finished = false;
    // 兜底：即使 rAF 被浏览器暂停（切后台、显卡卡顿、权限弹窗），也强制在 2.2s 结束，
    // 避免黑色圆停在满屏不透明度上，把整个页面盖死
    const hard = window.setTimeout(() => {
      if (!finished) { finished = true; doneRef.current(); }
    }, 2200);

    const loop = (now: number) => {
      if (finished) return;
      const e = now - start;
      setT(e);
      if (e < 1880) raf = requestAnimationFrame(loop);
      else { finished = true; window.clearTimeout(hard); doneRef.current(); }
    };
    raf = requestAnimationFrame(loop);

    // 从隐藏状态回来时立刻对齐时间，如果早就超时就直接结束转场
    const onVisible = () => {
      if (finished) return;
      if (performance.now() - start >= 1880) { finished = true; setT(1880); doneRef.current(); }
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      finished = true;
      window.clearTimeout(hard);
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
  const easeOut = (v: number) => 1 - Math.pow(1 - v, 3);

  // 黑色圆：150ms 起从画面中间铺满，560ms 完成
  const grow = easeOut(clamp01((t - 150) / 560));
  // 880ms 起黑色溶出，1000ms 完成
  const blackFade = 1 - clamp01((t - 880) / 1000);

  return (
    <>
      {/* 白光 */}
      <div
        className="fixed inset-0 z-[70] pointer-events-none"
        style={{
          background: 'radial-gradient(circle at 50% 56%, #fffdf6 0%, #fff3d6 45%, #ffd9a1 100%)',
          opacity: t < 700 ? 1 : 0,
        }}
      />
      {/* 黑色从中间展开，再溶出 */}
      <div
        className="fixed z-[71] pointer-events-none"
        style={{
          left: '50%',
          top: '50%',
          width: '260vmax',
          height: '260vmax',
          marginLeft: '-130vmax',
          marginTop: '-130vmax',
          borderRadius: '50%',
          background: '#000',
          transform: `scale(${grow})`,
          opacity: blackFade,
        }}
      />
    </>
  );
};

export default VeilTransition;
