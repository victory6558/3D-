import React, { useState, useRef, useEffect } from 'react';
import {
  Music, Hand, Maximize2, Minimize2, Settings, X, Upload, Image as ImageIcon,
  Trash2, Plus, Volume2, Snowflake, Sparkles,
} from 'lucide-react';
import { AppMode, Gesture, HandData, SceneConfig } from '../types';

interface Props {
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  gesture: Gesture;
  isPlaying: boolean;
  setIsPlaying: (playing: boolean) => void;
  handData: HandData;
  config: SceneConfig;
  setConfig: React.Dispatch<React.SetStateAction<SceneConfig>>;
  onImageUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  galleryImages: string[];
  onRemoveImage: (index: number) => void;
  audioName?: string;
  onAudioUpload?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  /** 手势总开关状态 */
  gestureOn?: boolean;
  onToggleGesture?: () => void;
}

const SERIF = '"Georgia", "Songti SC", "SimSun", serif';

/** 圣诞倒计时：目标 2026-12-25 00:00 (UTC+8) */
const TARGET_TIME = new Date('2026-12-25T00:00:00+08:00').getTime();

function useCountdown() {
  const calc = () => {
    const diff = Math.max(0, TARGET_TIME - Date.now());
    return {
      days: Math.floor(diff / 86400000),
      hours: Math.floor((diff / 3600000) % 24),
      minutes: Math.floor((diff / 60000) % 60),
      seconds: Math.floor((diff / 1000) % 60),
    };
  };
  const [value, setValue] = useState(calc);
  useEffect(() => {
    const id = window.setInterval(() => setValue(calc()), 1000);
    return () => window.clearInterval(id);
  }, []);
  return value;
}

const pad = (n: number) => String(n).padStart(2, '0');

const GlassButton: React.FC<{
  onClick?: () => void;
  active?: boolean;
  title?: string;
  children: React.ReactNode;
}> = ({ onClick, active, title, children }) => (
  <button
    onClick={onClick}
    title={title}
    className={`w-11 h-11 rounded-full flex items-center justify-center border transition-all duration-300 backdrop-blur-md
      ${active
        ? 'border-[#e8c07a]/80 bg-[#e8c07a]/20 text-[#ffe0a3] shadow-[0_0_18px_rgba(232,192,122,0.35)]'
        : 'border-white/15 bg-black/30 text-white/60 hover:text-[#ffe0a3] hover:border-[#e8c07a]/60'}`}
  >
    {children}
  </button>
);

const UIOverlay: React.FC<Props> = ({
  mode, setMode, gesture, isPlaying, setIsPlaying, handData, config, setConfig,
  onImageUpload, galleryImages, onRemoveImage, audioName, onAudioUpload,
  gestureOn = true, onToggleGesture,
}) => {
  const [showSettings, setShowSettings] = useState(false);
  const [showGallery, setShowGallery] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);

  const countdown = useCountdown();

  const handleConfigChange = (key: keyof SceneConfig, value: string | number) => {
    setConfig((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <div className="absolute inset-0 pointer-events-none z-10">

      {/* ============ 左上：品牌 + 大标题 + 倒计时 ============ */}
      <div className="absolute left-[3.2vw] top-[4.2vh] select-none pointer-events-auto">
        {/* Logo 行 */}
        <div className="flex items-center gap-2 mb-3 opacity-90">
          <Snowflake size={15} className="text-[#e8c07a]" />
          <span
            className="text-[13px] tracking-[0.42em] text-[#e8c07a] uppercase"
            style={{ fontFamily: SERIF }}
          >
            Noël&nbsp;2026
          </span>
        </div>

        {/* 衬线大标题 */}
        <h1
          className="text-white leading-[0.92] drop-shadow-[0_4px_24px_rgba(0,0,0,0.65)]"
          style={{ fontFamily: SERIF, fontSize: 'clamp(38px, 5.2vw, 76px)', letterSpacing: '-0.01em' }}
        >
          Merry
          <br />
          <span className="italic text-[#ffe8c2]">Christmas</span>
        </h1>

        {/* 问候语 */}
        <p
          className="mt-4 text-white/70 text-[14px] tracking-wide"
          style={{ fontFamily: SERIF, fontStyle: 'italic' }}
        >
          愿这一年的雪，落在你心里的都是温柔。
        </p>

        {/* 倒计时 */}
        <div className="mt-6 flex items-end gap-3">
          {[
            { v: countdown.days, l: 'DAYS', c: '天' },
            { v: countdown.hours, l: 'HRS', c: '时' },
            { v: countdown.minutes, l: 'MIN', c: '分' },
            { v: countdown.seconds, l: 'SEC', c: '秒' },
          ].map((item, i) => (
            <div key={item.l} className="flex items-end gap-3">
              <div className="flex flex-col items-center">
                <span
                  className="text-[#ffe8c2] tabular-nums leading-none"
                  style={{ fontFamily: SERIF, fontSize: 'clamp(22px, 2.2vw, 32px)' }}
                >
                  {pad(item.v)}
                </span>
                <span className="mt-1 text-[9px] tracking-[0.22em] text-white/40">{item.c}</span>
              </div>
              {i < 3 && <span className="text-[#e8c07a]/40 text-lg leading-none mb-4">·</span>}
            </div>
          ))}
        </div>
      </div>

      {/* ============ 右侧竖排圆形按钮 ============ */}
      <div className="absolute right-[1.6vw] top-1/2 -translate-y-1/2 flex flex-col gap-3 pointer-events-auto">
        <GlassButton
          onClick={() => setIsPlaying(!isPlaying)}
          active={isPlaying}
          title={isPlaying ? '暂停音乐' : '播放音乐'}
        >
          <Music size={17} className={isPlaying ? 'animate-pulse' : ''} />
        </GlassButton>

        <GlassButton onClick={() => setShowGallery((v) => !v)} active={showGallery} title="照片库">
          <ImageIcon size={17} />
        </GlassButton>

        <GlassButton onClick={() => setShowSettings((v) => !v)} active={showSettings} title="配置">
          <Settings size={17} />
        </GlassButton>

        {onToggleGesture && (
          <GlassButton onClick={onToggleGesture} active={gestureOn} title="手势总开关">
            <Hand size={17} />
          </GlassButton>
        )}

        <GlassButton
          onClick={() => setMode(mode === AppMode.TREE ? AppMode.FLOAT : AppMode.TREE)}
          title="切换视角模式"
        >
          {mode === AppMode.TREE ? <Maximize2 size={17} /> : <Minimize2 size={17} />}
        </GlassButton>
      </div>

      {/* ============ 右上极简状态 ============ */}
      <div className="absolute right-[1.6vw] top-[4vh] flex flex-col items-end gap-1 pointer-events-none">
        <span className="text-[10px] tracking-[0.3em] text-white/35 uppercase">
          {mode === AppMode.TREE ? 'Tree Scene' : 'Float Scene'}
        </span>
        <span
          className={`text-[10px] tracking-[0.24em] uppercase transition-colors ${
            gesture === Gesture.PINCH || gesture === Gesture.FIST || gesture === Gesture.OPEN
              ? 'text-[#ffe0a3]'
              : 'text-white/30'
          }`}
        >
          {handData.isPresent ? `Gesture · ${gesture}` : 'Gesture · Standby'}
        </span>
      </div>

      {/* ============ 照片库面板 ============ */}
      {showGallery && (
        <div className="absolute top-[15vh] right-[1.6vw] w-[19rem] rounded-2xl p-4 pointer-events-auto
          bg-[#060d1a]/92 backdrop-blur-2xl border border-[#e8c07a]/25 shadow-[0_20px_60px_rgba(0,0,0,0.8)]">
          <div className="flex justify-between items-center mb-3 pb-2 border-b border-white/10">
            <h3 className="text-[#ffe0a3] text-[11px] tracking-[0.28em] uppercase" style={{ fontFamily: SERIF }}>
              Memories
            </h3>
            <div className="flex items-center gap-2">
              <span className="text-white/30 text-[10px]">{galleryImages.length} 张</span>
              <button onClick={() => setShowGallery(false)} className="text-white/40 hover:text-white">
                <X size={14} />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2 max-h-[280px] overflow-y-auto pr-1">
            <input
              type="file"
              ref={fileInputRef}
              onChange={onImageUpload}
              className="hidden"
              multiple
              accept="image/*"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="aspect-square flex items-center justify-center border border-dashed border-white/25 rounded-lg text-white/40 hover:text-[#ffe0a3] hover:border-[#e8c07a]/70 transition-colors"
            >
              <Plus size={16} />
            </button>

            {galleryImages.map((img, idx) => (
              <div key={idx} className="relative group aspect-square rounded-lg overflow-hidden border border-white/10 bg-black/40">
                <img src={img} alt={`img-${idx}`} className="w-full h-full object-cover opacity-80 group-hover:opacity-100 transition-opacity" />
                <button
                  onClick={() => onRemoveImage(idx)}
                  className="absolute inset-0 flex items-center justify-center bg-black/65 opacity-0 group-hover:opacity-100 transition-opacity text-red-400"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
          <div className="mt-3 text-[10px] text-white/25 text-center tracking-wide">JPG / PNG / WEBP</div>
        </div>
      )}

      {/* ============ 配置面板 ============ */}
      {showSettings && (
        <div className="absolute top-[12vh] right-[1.6vw] w-[20rem] max-h-[72vh] overflow-y-auto rounded-2xl p-5 pointer-events-auto
          bg-[#060d1a]/94 backdrop-blur-2xl border border-[#e8c07a]/25 shadow-[0_20px_60px_rgba(0,0,0,0.8)]">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-[#ffe0a3] text-[11px] tracking-[0.28em] uppercase" style={{ fontFamily: SERIF }}>
              Settings
            </h3>
            <button onClick={() => setShowSettings(false)} className="text-white/40 hover:text-white">
              <X size={15} />
            </button>
          </div>

          <div className="space-y-6">
            <div className="space-y-3">
              <div className="text-[10px] text-white/35 uppercase tracking-[0.2em] border-b border-white/10 pb-1">视角</div>
              <div className="flex gap-2">
                <button
                  onClick={() => setMode(AppMode.TREE)}
                  className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-[11px] border transition-all
                    ${mode === AppMode.TREE ? 'bg-[#e8c07a]/20 border-[#e8c07a]/70 text-[#ffe0a3]' : 'border-white/15 text-white/50 hover:text-white'}`}
                >
                  <Minimize2 size={13} /> 树
                </button>
                <button
                  onClick={() => setMode(AppMode.FLOAT)}
                  className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-[11px] border transition-all
                    ${mode === AppMode.FLOAT ? 'bg-[#e8c07a]/20 border-[#e8c07a]/70 text-[#ffe0a3]' : 'border-white/15 text-white/50 hover:text-white'}`}
                >
                  <Maximize2 size={13} /> 漫游
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <div className="text-[10px] text-white/35 uppercase tracking-[0.2em] border-b border-white/10 pb-1">音乐</div>
              <button
                onClick={() => setIsPlaying(!isPlaying)}
                className={`w-full flex items-center justify-center gap-2 py-2 rounded-lg text-[11px] border transition-all
                  ${isPlaying ? 'bg-[#e8c07a]/20 border-[#e8c07a]/70 text-[#ffe0a3]' : 'border-white/15 text-white/50 hover:text-white'}`}
              >
                <Music size={13} className={isPlaying ? 'animate-pulse' : ''} />
                {isPlaying ? '暂停' : '播放'}
              </button>

              <div className="bg-white/5 rounded-lg p-2.5 border border-white/10">
                <div className="flex items-center gap-2 mb-2">
                  <Volume2 size={12} className="text-[#e8c07a]" />
                  <div className="text-[10px] text-white/60 truncate max-w-[190px]">
                    {audioName || '未设置（可上传本地音频）'}
                  </div>
                </div>
                <input
                  type="file"
                  ref={audioInputRef}
                  onChange={onAudioUpload}
                  className="hidden"
                  accept="audio/*"
                />
                <button
                  onClick={() => audioInputRef.current?.click()}
                  className="w-full text-[10px] bg-white/8 hover:bg-[#e8c07a]/20 text-white/60 hover:text-[#ffe0a3] py-1.5 rounded flex items-center justify-center gap-1 transition-colors"
                >
                  <Upload size={10} /> 上传 MP3 / OGG
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <div className="text-[10px] text-white/35 uppercase tracking-[0.2em] border-b border-white/10 pb-1">装饰密度</div>
              <label className="flex justify-between text-[11px] text-white/60">
                <span>彩球 / 灯珠</span>
                <span className="text-[#ffe0a3]">{config.bellCount}</span>
              </label>
              <input
                type="range" min="0" max="1000" step="10"
                value={config.bellCount}
                onChange={(e) => handleConfigChange('bellCount', parseInt(e.target.value))}
                className="w-full accent-[#e8c07a] h-1 bg-white/15 rounded-lg appearance-none cursor-pointer"
              />
              <label className="flex justify-between text-[11px] text-white/60">
                <span>礼物盒</span>
                <span className="text-[#ffe0a3]">{config.boxCount}</span>
              </label>
              <input
                type="range" min="0" max="1000" step="10"
                value={config.boxCount}
                onChange={(e) => handleConfigChange('boxCount', parseInt(e.target.value))}
                className="w-full accent-[#e8c07a] h-1 bg-white/15 rounded-lg appearance-none cursor-pointer"
              />
            </div>

            <div className="space-y-2">
              <div className="text-[10px] text-white/35 uppercase tracking-[0.2em] border-b border-white/10 pb-1">色板</div>
              <div className="flex gap-2">
                {([
                  ['bellColor', '灯'],
                  ['boxColor1', '礼 1'],
                  ['boxColor2', '礼 2'],
                ] as [keyof SceneConfig, string][]).map(([key, label]) => (
                  <div key={String(key)} className="flex-1">
                    <label className="block text-[9px] text-white/35 mb-1">{label}</label>
                    <input
                      type="color"
                      value={String(config[key])}
                      onChange={(e) => handleConfigChange(key, e.target.value)}
                      className="w-full h-8 rounded border border-white/15 bg-transparent cursor-pointer"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-start gap-2 pt-1 text-[10px] leading-relaxed text-white/30">
              <Sparkles size={12} className="mt-0.5 shrink-0 text-[#e8c07a]/60" />
              <span>手势：食指指向移动 · 捏合保持确认 · 五指张开返回 · 握拳满天星</span>
            </div>
          </div>
        </div>
      )}

      {/* ============ 手势光标 ============ */}
      {handData.isPresent && (() => {
        const hold = Math.min(1, Math.max(0, handData.hold ?? 0));
        const isAction = gesture === Gesture.PINCH || gesture === Gesture.FIST || gesture === Gesture.OPEN;
        const ringColor =
          gesture === Gesture.PINCH ? 'border-[#ffd28a]'
            : gesture === Gesture.FIST ? 'border-[#ff9a6a]'
              : gesture === Gesture.OPEN ? 'border-[#8fe9ff]'
                : gesture === Gesture.POINT ? 'border-white/80'
                  : 'border-white/35';
        const label =
          gesture === Gesture.PINCH ? '确认'
            : gesture === Gesture.FIST ? '满天星'
              : gesture === Gesture.OPEN ? '返回'
                : gesture === Gesture.POINT ? '指向'
                  : '';
        const size = gesture === Gesture.PINCH ? 52 : gesture === Gesture.FIST ? 56 : gesture === Gesture.OPEN ? 64 : 34;
        const R = size / 2 - 3;

        return (
          <div
            className="absolute pointer-events-none transition-all duration-75 ease-out"
            style={{
              left: `${handData.x * 100}%`,
              top: `${handData.y * 100}%`,
              transform: 'translate(-50%, -50%)',
            }}
          >
            <div className="relative flex items-center justify-center" style={{ width: size, height: size, transition: 'width 200ms, height 200ms' }}>
              <div className={`absolute inset-0 rounded-full border-2 ${ringColor} ${gesture === Gesture.OPEN ? 'border-dashed' : ''} opacity-80`} />
              {isAction && (
                <svg width={size} height={size} className="absolute inset-0">
                  <circle
                    cx={size / 2} cy={size / 2} r={R}
                    fill="none"
                    stroke={gesture === Gesture.PINCH ? '#ffd28a' : '#8fe9ff'}
                    strokeWidth={4}
                    strokeDasharray={`${2 * Math.PI * R}`}
                    strokeDashoffset={`${2 * Math.PI * R * (1 - hold)}`}
                    strokeLinecap="round"
                    transform={`rotate(-90 ${size / 2} ${size / 2})`}
                  />
                </svg>
              )}
              <div className="w-1 h-1 bg-white rounded-full" />
              {label && (
                <div className={`absolute -top-6 whitespace-nowrap text-[10px] font-bold tracking-widest ${gesture === Gesture.PINCH ? 'text-[#ffd28a]' : 'text-[#8fe9ff]'}`}>
                  {label}{isAction ? ` ${Math.round(hold * 100)}%` : ''}
                </div>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
};

export default UIOverlay;
