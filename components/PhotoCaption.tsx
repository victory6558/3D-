import React from 'react';

interface Props {
  title: string;
  desc: string;
  index: number;
  total: number;
}

/**
 * 照片放大时，在照片**正下方居中**弹出的介绍框（比之前更小）。
 * 文字来自 public/assets/photos/index.json 里每张照片的 title / description。
 */
const PhotoCaption: React.FC<Props> = ({ title, desc, index, total }) => (
  <div
    className="absolute z-20 pointer-events-none"
    style={{ left: '50%', top: '63%', width: 'min(34%, 360px)', transform: 'translateX(-50%)' }}
  >
    <div
      className="rounded-lg border backdrop-blur-md px-4 py-3"
      style={{
        borderColor: 'rgba(0,243,255,0.42)',
        background: 'linear-gradient(160deg, rgba(2,12,22,0.94) 0%, rgba(4,20,32,0.84) 100%)',
        boxShadow: '0 8px 30px rgba(0,0,0,0.55), inset 0 0 20px rgba(0,243,255,0.08)',
        animation: 'captionIn 420ms cubic-bezier(0.2, 0.9, 0.3, 1) both',
      }}
    >
      <div className="flex items-center gap-2 mb-1.5">
        <span
          className="text-[9px] font-mono tracking-[0.2em] px-1.5 py-0.5 rounded"
          style={{ color: '#00f3ff', background: 'rgba(0,243,255,0.12)' }}
        >
          {String(index + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
        </span>
        <div className="h-px flex-1" style={{ background: 'linear-gradient(90deg, rgba(0,243,255,0.45), rgba(0,243,255,0))' }} />
      </div>

      <div className="text-[14px] font-semibold tracking-wide text-white/95 mb-1 leading-snug">
        {title || '未命名照片'}
      </div>

      <div
        className="text-[11.5px] leading-relaxed text-cyan-100/80 whitespace-pre-line"
        style={{ maxHeight: 76, overflow: 'hidden' }}
      >
        {desc || '这张照片还没有写介绍。在 public/assets/photos/index.json 里给对应文件加上 description 即可。'}
      </div>

      <div className="mt-2 text-[9px] font-mono tracking-[0.18em] text-cyan-300/55">
        点一下屏幕收回 · TAP TO CLOSE
      </div>
    </div>
  </div>
);

export default PhotoCaption;
