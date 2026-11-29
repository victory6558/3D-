import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Gesture, HandData } from '../types';
import { Camera, ChevronUp, ChevronDown } from 'lucide-react';
import { analyze, classify, GestureStabilizer, GestureGate, OneEuro, GestureAction } from './gesture';

declare global {
  interface Window {
    Hands: any;
    Camera: any;
    drawConnectors?: any;
    drawLandmarks?: any;
    HAND_CONNECTIONS?: any;
  }
}

interface Props {
  onHandUpdate: (data: HandData) => void;
  /** 手势触发的离散动作（一次手势只发一次） */
  onGestureAction?: (action: GestureAction, x: number, y: number) => void;
  showCamera: boolean;
  /** 摄像头链路状态：ready=已出画面，可走手势；error=没有摄像头，走鼠标 */
  onStreamState?: (state: 'starting' | 'ready' | 'error') => void;
}

type Status = 'BOOT' | 'MODEL_LOADING' | 'MODEL_READY' | 'STREAM_STARTING' | 'NO_HAND' | 'TRACKING' | 'ERROR';

// 光标增益：把手在画面中间的活动范围放大到全屏，减少边缘够不到的死角
const GAIN_X = 1.6;
const GAIN_Y = 1.4;
const LOST_GRACE_MS = 300; // 丢手后的保持时间，避免闪断

// 提交节流：以前每帧 setState + 往 App 推，整棵树每秒重渲染 30~60 次。
// 这么密的 commit 里，只要有外部力量动过 DOM（浏览器自动翻译、扩展注入、摄像头驱动），
// React 卸载节点时就会抛 removeChild 并把整页打黑。压到 20fps 后这个窗口基本消失。
const HAND_EMIT_MS = 50;
const HUD_EMIT_MS = 120;

const clamp01 = (v: number, lo = 0.02, hi = 0.98) => Math.min(hi, Math.max(lo, v));

const GESTURE_CN: Record<string, string> = {
  IDLE: '未检测',
  HOVER: '中性',
  POINT: '指向',
  PINCH: '捏合',
  OPEN: '张手',
  FIST: '握拳',
};

const ACTION_CN: Record<GestureAction, string> = {
  CONFIRM: '确认',
  CLOSE: '返回',
  BURST: '满天星',
};

const HandController: React.FC<Props> = ({ onHandUpdate, onGestureAction, showCamera, onStreamState }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [isExpanded, setIsExpanded] = useState(true);
  const [status, setStatus] = useState<Status>('BOOT');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [handCount, setHandCount] = useState(0);
  const [fps, setFps] = useState(0);
  const [gestureLabel, setGestureLabel] = useState('IDLE');
  const [progress, setProgress] = useState(0);
  const [armed, setArmed] = useState(true);
  const [metrics, setMetrics] = useState('');
  const [lastAction, setLastAction] = useState<string>('');

  const onHandUpdateRef = useRef(onHandUpdate);
  useEffect(() => { onHandUpdateRef.current = onHandUpdate; }, [onHandUpdate]);

  const onGestureActionRef = useRef(onGestureAction);
  useEffect(() => { onGestureActionRef.current = onGestureAction; }, [onGestureAction]);

  const onStreamStateRef = useRef(onStreamState);
  useEffect(() => { onStreamStateRef.current = onStreamState; }, [onStreamState]);

  const stabilizerRef = useRef(new GestureStabilizer());
  const gateRef = useRef(new GestureGate());
  const fxRef = useRef(new OneEuro(1.5, 0.045, 1.0));
  const fyRef = useRef(new OneEuro(1.5, 0.045, 1.0));
  const lastSeenRef = useRef(0);
  const fpsRef = useRef({ frames: 0, last: performance.now() });
  // 光标只在"指向 / 中性"时更新；捏合、握拳、张手期间全部冻结，保证确认点就是瞄准点
  const cursorRef = useRef({ x: 0.5, y: 0.5 });
  const prevGestureRef = useRef<Gesture>(Gesture.IDLE);
  const emitRef = useRef({ hand: 0, hud: 0, lastX: -1, lastY: -1 });

  const waitForScript = useCallback(async (key: string, timeout = 25000) => {
    const t0 = performance.now();
    while (performance.now() - t0 < timeout) {
      if ((window as any)[key]) return true;
      await new Promise((r) => setTimeout(r, 150));
    }
    return false;
  }, []);

  const draw = useCallback((landmarks: any[] | null) => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;

    const w = video.videoWidth || 640;
    const h = video.videoHeight || 480;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    // 视频镜像显示，骨架也镜像才和人手对齐
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    ctx.clearRect(0, 0, w, h);

    if (landmarks && window.drawConnectors && window.drawLandmarks && window.HAND_CONNECTIONS) {
      window.drawConnectors(ctx, landmarks, window.HAND_CONNECTIONS, { color: '#00FF00', lineWidth: 3 });
      window.drawLandmarks(ctx, landmarks, { color: '#FF4444', lineWidth: 2, radius: 2 });
    }
    ctx.restore();
  }, []);

  const handleResults = useCallback((results: any) => {
    const video = videoRef.current;
    if (!video) return;

    const ts = performance.now();

    // FPS
    const f = fpsRef.current;
    f.frames += 1;
    if (ts - f.last >= 1000) {
      setFps(Math.round((f.frames * 1000) / (ts - f.last)));
      f.frames = 0;
      f.last = ts;
    }

    const landmarks: any[] | null = results?.multiHandLandmarks?.[0] ?? null;
    draw(landmarks);

    // 丢手：超过宽限才真正退出，并清空手势状态
    if (!landmarks) {
      if (ts - lastSeenRef.current > LOST_GRACE_MS) {
        stabilizerRef.current.reset();
        gateRef.current.reset();
        fxRef.current.reset();
        fyRef.current.reset();
        prevGestureRef.current = Gesture.IDLE;
        emitRef.current.lastX = -1;
        emitRef.current.lastY = -1;
        setStatus('NO_HAND');
        setGestureLabel('IDLE');
        setHandCount(0);
        setProgress(0);
        setMetrics('');
        onHandUpdateRef.current({ x: cursorRef.current.x, y: cursorRef.current.y, gesture: Gesture.IDLE, isPresent: false });
      }
      return;
    }

    lastSeenRef.current = ts;

    const m = analyze(landmarks);
    // 捏合带滞回：已经捏住时用更宽的退出阈值，避免指尖抖动来回切
    const raw = classify(m, prevGestureRef.current === Gesture.PINCH);
    const stable = stabilizerRef.current.update(raw, ts);
    prevGestureRef.current = stable;

    // 食指指尖作为光标，x 取反抵消镜像
    const tip = landmarks[8];
    const cx = clamp01(0.5 + (fxRef.current.filter(1 - tip.x, ts) - 0.5) * GAIN_X);
    const cy = clamp01(0.5 + (fyRef.current.filter(tip.y, ts) - 0.5) * GAIN_Y);

    // 只有指向 / 中性时移动光标；动作手势期间冻结，动作就在冻结的那个点上触发
    if (stable === Gesture.POINT || stable === Gesture.HOVER || stable === Gesture.IDLE) {
      cursorRef.current = { x: cx, y: cy };
    }

    const gate = gateRef.current.update(stable, ts);

    // 离散动作必须即时处理，不参与节流
    if (gate.action) {
      setLastAction(`${ACTION_CN[gate.action]} ${new Date(ts).toLocaleTimeString('zh-CN', { hour12: false })}`);
      onGestureActionRef.current?.(gate.action, cursorRef.current.x, cursorRef.current.y);
    }

    const em = emitRef.current;

    // HUD 文字（状态/手势/保持进度）8fps 够看
    if (ts - em.hud >= HUD_EMIT_MS) {
      em.hud = ts;
      setStatus('TRACKING');
      setHandCount(results?.multiHandLandmarks?.length ?? 0);
      setGestureLabel(stable);
      setProgress(gate.progress);
      setArmed(gate.armed);
      setMetrics(`${GESTURE_CN[stable] ?? stable} ext=${m.extendedCount} pinch=${m.pinchRatio.toFixed(2)} hold=${Math.round(gate.progress * 100)}%`);
    }

    // 光标 20fps + 位移阈值：手几乎不动就不推，省掉大量无意义的整树重渲染
    const moved =
      Math.abs(cursorRef.current.x - em.lastX) > 0.0015 || Math.abs(cursorRef.current.y - em.lastY) > 0.0015;
    const isActionGesture =
      stable === Gesture.PINCH || stable === Gesture.OPEN || stable === Gesture.FIST;

    if (ts - em.hand >= HAND_EMIT_MS && (moved || isActionGesture)) {
      em.hand = ts;
      em.lastX = cursorRef.current.x;
      em.lastY = cursorRef.current.y;
      onHandUpdateRef.current({
        x: cursorRef.current.x,
        y: cursorRef.current.y,
        gesture: stable,
        isPresent: true,
        hold: gate.progress,
      });
    }
  }, [draw]);

  // 自己管摄像头流：不再让第三方组件在 React 卸载瞬间去动 <video> 节点
  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus('ERROR');
        setErrorMsg('浏览器不支持摄像头（需要 https 或 localhost）');
        onStreamStateRef.current?.('error');
        return;
      }
      setStatus('STREAM_STARTING');
      onStreamStateRef.current?.('starting');
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
          audio: false,
        });
      } catch (err) {
        if (cancelled) return;
        setStatus('ERROR');
        setErrorMsg('摄像头打不开：' + String(err));
        onStreamStateRef.current?.('error');
        return;
      }
      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const v = videoRef.current;
      if (v) {
        v.srcObject = stream;
        v.play().catch(() => { /* 自动播放被拦时由用户交互恢复 */ });
      }
    };

    start();

    return () => {
      cancelled = true;
      const v = videoRef.current;
      if (v) v.srcObject = null;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    let handsRef: any = null;
    let camRef: any = null;
    let rafId: number | null = null;
    let videoEl: HTMLVideoElement | null = null;

    const boot = async () => {
      setStatus('MODEL_LOADING');
      const ok = await waitForScript('Hands');
      if (disposed) return;
      if (!ok) {
        setStatus('ERROR');
        setErrorMsg('MediaPipe 脚本未加载（/mediapipe/hands.js 404？）');
        onStreamStateRef.current?.('error');
        return;
      }

      try {
        handsRef = new window.Hands({ locateFile: (file: string) => `/mediapipe/${file}` });
        handsRef.setOptions({
          maxNumHands: 1,
          modelComplexity: 1, // 用完整模型，精度优先；lite 更快但容易漏
          minDetectionConfidence: 0.65,
          minTrackingConfidence: 0.6,
        });
        handsRef.onResults(handleResults);
      } catch (e: any) {
        setStatus('ERROR');
        setErrorMsg('初始化 Hands 失败: ' + (e?.message ?? e));
        return;
      }

      const t0 = performance.now();
      while (!disposed && performance.now() - t0 < 20000) {
        videoEl = videoRef.current;
        if (videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0) break;
        await new Promise((r) => setTimeout(r, 200));
      }
      if (disposed) return;
      if (!videoEl) {
        setStatus('ERROR');
        setErrorMsg('拿不到摄像头画面（权限被拒或摄像头被占用）');
        onStreamStateRef.current?.('error');
        return;
      }

      setStatus('MODEL_READY');
      onStreamStateRef.current?.('ready');

      const startLoop = () => {
        const tick = async () => {
          if (disposed || !videoEl) return;
          try { await handsRef.send({ image: videoEl }); } catch { /* 单帧失败忽略 */ }
          rafId = requestAnimationFrame(tick);
        };
        tick();
      };

      if (window.Camera) {
        try {
          camRef = new window.Camera(videoEl, {
            onFrame: async () => {
              if (disposed || !videoEl) return;
              try { await handsRef.send({ image: videoEl }); } catch { /* 单帧失败忽略 */ }
            },
            width: 1280,
            height: 720,
          });
          await camRef.start();
        } catch (e) {
          console.warn('Camera util 启动失败，回退到手动推帧', e);
          startLoop();
        }
      } else {
        startLoop();
      }
    };

    boot();

    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      try { camRef?.stop?.(); } catch { /* noop */ }
      try { handsRef?.close?.(); } catch { /* noop */ }
    };
  }, [handleResults, waitForScript]);

  if (!showCamera) return null;

  const statusColor =
    status === 'ERROR' ? 'text-red-400'
      : status === 'TRACKING' ? 'text-green-400'
        : status === 'NO_HAND' ? 'text-amber-400'
          : 'text-cyan-400';

  const pct = Math.round(progress * 100);

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col items-end gap-2">
      <div
        className={`
          relative overflow-hidden bg-black/90 border rounded-lg transition-all duration-300 origin-bottom-right
          ${status === 'ERROR' ? 'border-red-500/60' : 'border-[#e8c07a]/30'}
          shadow-[0_0_24px_rgba(232,192,122,0.12)]
          ${isExpanded ? 'w-52 h-[117px] opacity-100 mb-0' : 'w-0 h-0 opacity-0 mb-0 pointer-events-none'}
        `}
      >
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          className="absolute top-0 left-0 w-full h-full object-cover opacity-60"
          style={{ transform: 'scaleX(-1)' }}
        />
        <canvas ref={canvasRef} className="absolute top-0 left-0 w-full h-full object-cover" />

        {/* 手势确认进度条：摆动作时从这里能看到"还要保持多久" */}
        {progress > 0 && (
          <div className="absolute left-2 right-2 top-2 h-1.5 rounded-full bg-black/60 border border-cyan-500/30 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-cyan-400 to-pink-500"
              style={{ width: `${pct}%`, transition: 'width 60ms linear' }}
            />
          </div>
        )}

        <div className="absolute bottom-1 left-2 right-2 text-[8px] font-mono tracking-widest flex justify-between">
          <span className={statusColor}>{status}</span>
          <span className="text-cyan-600">
            {fps}fps {handCount}h {gestureLabel}
            {!armed ? ' ✕' : ''}
          </span>
        </div>
      </div>

      {isExpanded && (errorMsg || metrics) && (
        <div className={`w-52 text-[9px] leading-tight font-mono bg-black/80 border rounded p-1 ${errorMsg ? 'text-red-400 border-red-500/40' : 'text-white/45 border-[#e8c07a]/20'}`}>
          {errorMsg || metrics}
        </div>
      )}

      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className={`
          flex items-center gap-2 px-3 py-2 rounded-full border backdrop-blur-md transition-all duration-300
          ${status === 'ERROR'
            ? 'bg-red-900/40 border-red-500 text-red-400'
            : isExpanded
              ? 'bg-[#e8c07a]/18 border-[#e8c07a]/70 text-[#ffe0a3]'
              : 'bg-black/55 border-white/15 text-white/55 hover:text-[#ffe0a3] hover:border-[#e8c07a]/50'}
        `}
      >
        <div className={`w-2 h-2 rounded-full ${status === 'ERROR' ? 'bg-red-500' : status === 'TRACKING' ? 'bg-green-400' : 'bg-amber-400'} animate-pulse`}></div>
        <Camera size={14} />
        <span className="text-[10px] font-mono tracking-wider font-bold">
          {isExpanded ? (lastAction ? lastAction : 'HIDE FEED') : 'VISION SYSTEM'}
        </span>
        {isExpanded ? <ChevronDown size={12} /> : <ChevronUp size={12} />}
      </button>
    </div>
  );
};

export default HandController;
