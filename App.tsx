import React, { useState, Suspense, useCallback, useEffect, useMemo, useRef } from 'react';
import { AppMode, Gesture, HandData, AudioData, SceneConfig } from './types';
import Experience from './components/Experience';
import UIOverlay from './components/UIOverlay';
import HandController from './components/HandController';
import AudioHandler from './components/AudioHandler';
import IntroOverlay from './components/IntroOverlay';
import TreeCharacter from './components/TreeCharacter';
import TreeEntrance from './components/TreeEntrance';
import VeilTransition from './components/VeilTransition';
import PhotoCaption from './components/PhotoCaption';
import ErrorBoundary from './components/ErrorBoundary';
import { PARTICLE_COUNT, COLOR_PALETTE, GALLERY_IMAGES } from './constants';

// 默认不再挂任何外链音频：wikimedia 的 ogg 在国内基本拉不到，
// 每次进树场景都会刷 ERR_TIMED_OUT / NotSupportedError 并拖慢首帧。
// 想要音乐就在右上「配置」里上传本地音频（或把文件放进 public/assets/audio/ 后改这里）。
const DEFAULT_AUDIO = "";

// 鼠标模式下，滚轮向前滚多少格就自动炸成"满天星"
const WHEEL_BURST_THRESHOLD = 6;

type Veil = 'none' | 'white' | 'black' | 'reveal';
const App: React.FC = () => {
  // 阶段：intro（石屋开场）→ tree（圣诞树）
  const [phase, setPhase] = useState<'intro' | 'tree'>('intro');
  const [canvasReady, setCanvasReady] = useState(false);
  const [veilOn, setVeilOn] = useState(false);
  // 小人是否已经跳下来站在树旁
  const [entered, setEntered] = useState(false);

  const [mode, setMode] = useState<AppMode>(AppMode.TREE);
  const [isPlaying, setIsPlaying] = useState(false);
  const [galleryImages, setGalleryImages] = useState<string[]>(GALLERY_IMAGES);

  // 每张照片的介绍文字（与 galleryImages 同序）
  const [photoInfo, setPhotoInfo] = useState<{ title: string; desc: string }[]>(
    GALLERY_IMAGES.map((_, i) => ({ title: `照片 ${String(i + 1).padStart(2, '0')}`, desc: '' }))
  );

  // 被放大查看的照片索引（点空白处收回）
  const [focusIndex, setFocusIndex] = useState<number | null>(null);

  // 输入来源：摄像头就绪才走手势，否则走鼠标
  const [cameraReady, setCameraReady] = useState(false);
  // 手势总开关：显卡带不动摄像头 + 三维同时跑时可以直接关掉，退回鼠标操作
  const [gestureEnabled, setGestureEnabled] = useState(true);

  // 手势触发态（2 秒）与鼠标滚轮放大态（持续）
  const [burst, setBurst] = useState(false);
  const [wheelZoom, setWheelZoom] = useState(0);

  const burstTimer = useRef<number | null>(null);
  const lastTrigger = useRef(0);

  const trigger = useCallback(() => {
    const now = Date.now();
    // 正在看某张照片时不重复炸散，先让用户把介绍看完
    if (focusIndex !== null) return;
    if (now - lastTrigger.current < 1500) return;
    lastTrigger.current = now;
    setBurst(true);
    setIsPlaying(true);
    if (burstTimer.current) window.clearTimeout(burstTimer.current);
    burstTimer.current = window.setTimeout(() => setBurst(false), 2000);
  }, [focusIndex]);

  // Audio State
  const [audioUrl, setAudioUrl] = useState<string>(DEFAULT_AUDIO);
  const [audioName, setAudioName] = useState<string>("未设置（可在「配置」里上传本地音频）");

  // Scene Configuration State
  const [config, setConfig] = useState<SceneConfig>({
    particleCount: PARTICLE_COUNT,
    boxCount: 250,
    bellCount: 250,
    particleColor1: COLOR_PALETTE.primary,
    particleColor2: COLOR_PALETTE.secondary,
    boxColor1: '#ff0000',
    boxColor2: '#00ff00',
    bellColor: '#FFD700'
  });

  // Lifted state for audio and hands to share between Canvas and UI
  const [handData, setHandData] = useState<HandData>({
    x: 0.5,
    y: 0.5,
    gesture: Gesture.IDLE,
    isPresent: false
  });

  const [audioData, setAudioData] = useState<AudioData>({
    averageFrequency: 0,
    frequencyData: new Uint8Array(0)
  });

  // 摄像头在跑但画面里没有手时不抢鼠标：只有真正识别到手，才切手势模式
  const [handTracking, setHandTracking] = useState(false);

  // 真实照片：放进 public/assets/photos/，在 index.json 里按顺序写文件名或 {src,title,description}
  useEffect(() => {
    const base = '/';
    fetch(`${base}assets/photos/index.json`)
      .then(r => (r.ok ? r.json() : null))
      .then((list: unknown) => {
        if (!Array.isArray(list) || list.length === 0) return;

        const items = list.map((raw: unknown, i: number) => {
          const obj = typeof raw === 'string' ? { src: raw } : (raw as { src?: string; title?: string; description?: string; desc?: string });
          const src = obj.src || '';
          return {
            src: src.startsWith('/') ? src : `${base}assets/photos/${src}`,
            title: obj.title || `照片 ${String(i + 1).padStart(2, '0')}`,
            desc: obj.description || obj.desc || '',
          };
        }).filter(item => item.src);

        setGalleryImages(items.map(item => item.src));
        setPhotoInfo(items.map(item => ({ title: item.title, desc: item.desc })));
      })
      .catch(() => { /* 没有 index.json 就用内置占位图 */ });
  }, []);

  // 摄像头就绪 ≠ 该用手势：手没进画面时保留鼠标操作，进来后鼠标自动让位
  const cameraOn = cameraReady && gestureEnabled;
  const useHand = cameraOn && handTracking;

  // 鼠标模式下的"满天星"：滚轮放大越过阈值就持续保持炸散
  const wheelBurst = !useHand && wheelZoom >= WHEEL_BURST_THRESHOLD;

  // 传给三维场景的手势：只有"满天星"状态才给炸散信号，其余一律 HOVER，
  // 避免"指向/捏合/张手"这类姿态被场景误读成炸散
  const sceneHand = useMemo<HandData>(() => {
    if (wheelBurst || burst) {
      return { ...handData, gesture: useHand ? Gesture.PINCH : Gesture.OPEN };
    }
    if (useHand) return { ...handData, gesture: Gesture.HOVER };
    return handData;
  }, [handData, burst, wheelBurst, useHand]);

  // 点击信号：鼠标点击 = 点开/收回某张照片（靠屏幕距离命中）
  const [clickSignal, setClickSignal] = useState(0);

  // 手势离散动作：一个手势只对应一个动作（见 components/gesture.ts 的映射表）
  const handleGestureAction = useCallback((action: 'CONFIRM' | 'CLOSE' | 'BURST', x: number, y: number) => {
    if (phase !== 'tree') return;

    if (action === 'BURST') {
      trigger();
      return;
    }

    if (action === 'CLOSE') {
      // 张手 = 返回：收起照片、停下炸散
      setFocusIndex(null);
      setBurst(false);
      return;
    }

    // 捏合 = 确认：把光标锁在该点，走一次命中判定（命中照片→打开，命中空白→收起）
    setHandData(prev => ({ ...prev, x, y, isPresent: true }));
    setClickSignal(n => n + 1);
  }, [phase, trigger]);

  const pointAt = (clientX: number, clientY: number) => {
    setHandData(prev => ({
      ...prev,
      x: clientX / window.innerWidth,
      y: clientY / window.innerHeight,
      isPresent: true,
    }));
  };

  // 点一下屏幕
  const handlePointerDown = (e: React.PointerEvent) => {
    const el = e.target as HTMLElement;
    if (el.closest('button, input, label, .pointer-events-auto')) return;

    if (phase !== 'tree') return;

    if (useHand) {
      // 摄像头模式：鼠标点击只用于"关掉当前照片"，满天星交给握拳手势
      if (focusIndex !== null) setFocusIndex(null);
      return;
    }

    // 鼠标模式：只用于点开/收回照片，炸散交给滚轮
    pointAt(e.clientX, e.clientY);
    setClickSignal(n => n + 1);
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (phase !== 'tree' || useHand) return;
    const dir = e.deltaY < 0 ? 1 : -1;
    setWheelZoom(prev => Math.min(12, Math.max(0, prev + dir)));
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (useHand) return; // 手势优先
    setHandData(prev => ({
      ...prev,
      x: e.clientX / window.innerWidth,
      y: e.clientY / window.innerHeight,
      gesture: Gesture.HOVER,
      isPresent: true
    }));
  };

  const handleMouseLeave = () => {
    if (useHand) return;
    setHandData(prev => ({ ...prev, isPresent: false, gesture: Gesture.IDLE }));
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
        const files = Array.from(e.target.files);
        const newImages = files.map(file => URL.createObjectURL(file));
        setGalleryImages(prev => [...prev, ...newImages]);
        setPhotoInfo(prev => [...prev, ...files.map(file => ({ title: file.name.replace(/\.[^.]+$/, ''), desc: '' }))]);
    }
  };

  const handleRemoveImage = (indexToRemove: number) => {
    setGalleryImages(prev => prev.filter((_, index) => index !== indexToRemove));
    setPhotoInfo(prev => prev.filter((_, index) => index !== indexToRemove));
    setFocusIndex(null);
  };

  const handleAudioUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
        const file = e.target.files[0];
        const newUrl = URL.createObjectURL(file);
        setAudioUrl(newUrl);
        setAudioName(file.name);
        setIsPlaying(true);
    }
  };

  // 开场白光 → 中间黑色 → 溶出树场景
  const enterTree = () => {
    setPhase('tree');
    setIsPlaying(true);
    setVeilOn(true);
  };

  // 转场兜底：任何原因导致转场没报告完成（rAF 被暂停、组件异常），2.6s 后强制撤掉遮罩，
  // 绝不让一层黑色圆把整页盖死
  useEffect(() => {
    if (!veilOn) return;
    const id = window.setTimeout(() => setVeilOn(false), 2600);
    return () => window.clearTimeout(id);
  }, [veilOn]);

  // 全局异常兜底：把真正的错误显示在屏幕上，而不是留下一个无声的黑屏
  const [fatalMsg, setFatalMsg] = useState<string>('');
  useEffect(() => {
    const onErr = (e: ErrorEvent) => setFatalMsg(`${e.message || '运行错误'} @ ${String(e.filename || '').split('/').pop()}:${e.lineno ?? 0}`);
    const onRej = (e: PromiseRejectionEvent) => setFatalMsg(`Promise 错误: ${String((e.reason && (e.reason.message || e.reason)) || '未知')}`);
    window.addEventListener('error', onErr);
    window.addEventListener('unhandledrejection', onRej);
    return () => {
      window.removeEventListener('error', onErr);
      window.removeEventListener('unhandledrejection', onRej);
    };
  }, []);

  return (
    <div
        className="w-full h-screen bg-black text-white overflow-hidden relative"
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        onPointerDown={handlePointerDown}
        onWheel={handleWheel}
    >

      {/* 三维圣诞树：开场推门时提前挂载，先被开场层盖住 */}
      {(canvasReady || phase === 'tree') && (
        <ErrorBoundary fallback={
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center">
            <div className="text-[#7ba7c9] font-mono tracking-[0.25em] text-xs">WEBGL SCENE RECOVERED</div>
            <div className="text-[#8fa8bd] text-xs">三维场景渲染中断，已被拦截；UI 仍然可用。点右侧「重新载入」恢复。</div>
            <button
              className="mt-1 px-5 py-2 rounded-full border border-cyan-400/40 bg-cyan-400/10 text-cyan-200 text-xs tracking-[0.2em] pointer-events-auto"
              onClick={() => window.location.reload()}
            >重新载入</button>
          </div>
        }>
          <Suspense fallback={
            <div className="absolute inset-0 flex items-center justify-center text-cyan-500 font-mono animate-pulse">
                INITIALIZING HOLOGRAM...
            </div>
          }>
            <Experience
                mode={mode}
                audioData={audioData}
                handData={sceneHand}
                config={config}
                images={galleryImages}
                focusIndex={focusIndex}
                clickSignal={clickSignal}
                onFocus={setFocusIndex}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {phase === 'tree' && !veilOn && !entered && (
        <TreeEntrance onDone={() => setEntered(true)} />
      )}

      {phase === 'tree' && entered && (
        <TreeCharacter burst={burst || wheelBurst} focused={focusIndex !== null} />
      )}

      {phase === 'tree' && entered && focusIndex !== null && photoInfo[focusIndex] && (
        <PhotoCaption
          title={photoInfo[focusIndex].title}
          desc={photoInfo[focusIndex].desc}
          index={focusIndex}
          total={galleryImages.length}
        />
      )}

      {phase === 'tree' && (
        <>
          <UIOverlay
            mode={mode}
            setMode={setMode}
            gesture={handData.gesture}
            isPlaying={isPlaying}
            setIsPlaying={setIsPlaying}
            handData={handData}
            config={config}
            setConfig={setConfig}
            onImageUpload={handleImageUpload}
            galleryImages={galleryImages}
            onRemoveImage={handleRemoveImage}
            audioName={audioName}
            onAudioUpload={handleAudioUpload}
            gestureOn={gestureEnabled}
            onToggleGesture={() => {
              setGestureEnabled(v => {
                const next = !v;
                if (!next) setCameraReady(false);
                return next;
              });
            }}
          />

          {/* 摄像头在"小人落地"之后才起：避免和开场视频、转场、三维首帧同时抢显卡 */}
          {entered && (
            <HandController
              onHandUpdate={(d) => { setHandData(d); setHandTracking(d.isPresent); }}
              onGestureAction={handleGestureAction}
              showCamera={gestureEnabled}
              onStreamState={(s) => setCameraReady(s === 'ready')}
            />
          )}

          <AudioHandler
            isPlaying={isPlaying}
            audioUrl={audioUrl}
            onAudioUpdate={setAudioData}
          />

          {/* 鼠标模式提示（看照片时收起）：摄像头已开但没识别到手 → 提示把手放进来，而不是让人以为只能滚轮 */}
          {!useHand && focusIndex === null && (
            <div className="absolute bottom-5 left-[3.2vw] z-10 pointer-events-none">
              <div className="text-[10px] tracking-[0.12em] text-white/35">
                {cameraOn ? '把手放进摄像头画面 → 手势接管 · 无手时鼠标可用' : '滚轮放大 → 满天星 · 点照片查看介绍'}
              </div>
            </div>
          )}

          {/* 手势模式：动作对应表（常驻，看照片时也留着） */}
          {useHand && (
            <div className="absolute bottom-5 left-[3.2vw] z-10 pointer-events-none">
              <div className="px-3.5 py-2.5 rounded-xl border border-[#e8c07a]/25 bg-[#060d1a]/70 backdrop-blur-md text-[10px] leading-relaxed text-white/55">
                <div className="text-[#ffe0a3]/90 mb-1.5 tracking-[0.28em] text-[9px]">GESTURE MAP</div>
                <div className="text-white/70">食指指向 → 移动光标</div>
                <div>捏合保持 0.35s → 确认<span className="text-white/35">（对准照片=打开；对准空白/同一张=收起）</span></div>
                <div>五指张开保持 0.35s → 返回</div>
                <div>握拳保持 0.3s → 满天星</div>
              </div>
            </div>
          )}
        </>
      )}

      {phase === 'intro' && (
        <IntroOverlay
          onZoom={() => setCanvasReady(true)}
          onFinish={enterTree}
        />
      )}

      {/* 转场：白光占满 → 中间黑色出现 → 黑色溶出 */}
      {veilOn && <VeilTransition onDone={() => setVeilOn(false)} />}

      {/* 运行错误提示（不挡住交互，只为把"黑屏"变成能看懂的信息） */}
      {fatalMsg && (
        <div className="fixed left-1/2 top-3 z-[80] -translate-x-1/2 max-w-[82vw] px-4 py-2 rounded border border-red-500/60 bg-black/85 text-red-300 font-mono text-[11px] leading-relaxed pointer-events-none">
          RUNTIME ERROR · {fatalMsg}
        </div>
      )}
    </div>
  );
};

export default App;
