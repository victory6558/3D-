import React, { useState, useEffect } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, Stars, Environment, Lightformer } from '@react-three/drei';
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing';
import AuroraNight from './AuroraNight';
import SolidTree from './SolidTree';
import PhotoGallery from './PhotoGallery';
import ErrorBoundary from './ErrorBoundary';
import { AppMode, AudioData, HandData, Gesture, SceneConfig } from '../types';
import * as THREE from 'three';

interface Props {
  mode: AppMode;
  audioData: AudioData;
  handData: HandData;
  config: SceneConfig;
  images: string[];
  focusIndex: number | null;
  clickSignal: number;
  onFocus: (index: number | null) => void;
}

/**
 * WebGL 上下文守护：摄像头初始化时 MediaPipe 会额外抢占一个 GL 上下文，
 * 低端显卡上可能导致主场景上下文丢失（画布变全黑）。
 * 这里接管 lost 事件（必须 preventDefault 才允许恢复），并自动尝试恢复。
 */
const GLWatchdog: React.FC = () => {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const canvas = gl.domElement;
    const onLost = (e: Event) => {
      e.preventDefault();
      console.warn('[gl] context lost, trying to restore');
      window.setTimeout(() => {
        try { (gl as unknown as { forceContextRestore?: () => void }).forceContextRestore?.(); } catch { /* noop */ }
      }, 600);
    };
    const onRestored = () => console.warn('[gl] context restored');
    canvas.addEventListener('webglcontextlost', onLost, false);
    canvas.addEventListener('webglcontextrestored', onRestored, false);
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost, false);
      canvas.removeEventListener('webglcontextrestored', onRestored, false);
    };
  }, [gl]);
  return null;
};

const Experience: React.FC<Props> = ({ mode, audioData, handData, config, images, focusIndex, clickSignal, onFocus }) => {
  const [, setHovered] = useState(false);

  // Convert hand 2D [0,1] to normalized device coordinates [-1, 1] for cursor
  const cursorX = (handData.x * 2) - 1;
  const cursorY = -(handData.y * 2) + 1;

  // 灯串跟着音乐轻微呼吸
  const glow = 2.35 + Math.min(1.1, (audioData.averageFrequency || 0) / 90);
  // 装饰密度：沿用配置面板里的数量滑块
  const bulbCount = Math.max(10, Math.round((config.bellCount || 250) / 5));
  const giftCount = Math.max(5, Math.round((config.boxCount || 250) / 14));

  return (
    <div className="w-full h-screen bg-black relative">
        <Canvas
            camera={{ position: [0, -2.35, 14.3], fov: 42 }}
            gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.92 }}
            dpr={[1, 1.5]}
        >
            <color attach="background" args={['#040814']} />
            <fog attach="fog" args={['#0a1526', 30, 105]} />

            <GLWatchdog />

            {/* 夜色基础光：冷蓝压得很低，主光从右上方暖白打亮树冠 */}
            <ambientLight intensity={0.28} color="#7fa8d8" />
            <hemisphereLight args={['#9dc4ff', '#0a1020', 0.42]} />
            <directionalLight position={[10, 15, 9]} intensity={1.05} color="#fff2dc" />
            <directionalLight position={[-12, 5, -6]} intensity={0.5} color="#4f7fc0" />
            {/* 极光给的青色补光 */}
            <pointLight position={[0, 9, -22]} intensity={26} distance={60} decay={2} color="#2ad9b0" />

            {/* 环境反射：本地程序化生成，不依赖外网 HDR，离线也能出画面 */}
            <ErrorBoundary fallback={<directionalLight position={[10, 10, 5]} intensity={2} />}>
                <Environment resolution={128}>
                    <Lightformer form="rect" intensity={2.2} color="#7fe6ff" scale={[12, 8, 1]} position={[0, 8, -10]} target={[0, 0, 0]} />
                    <Lightformer form="rect" intensity={1.2} color="#ffb45c" scale={[10, 6, 1]} position={[-9, -2, 6]} target={[0, 0, 0]} />
                    <Lightformer form="ring" intensity={1.6} color="#ffffff" scale={6} position={[7, 6, 7]} target={[0, 0, 0]} />
                </Environment>
            </ErrorBoundary>

            {/* 背景：极光 + 雪山 + 雪地 */}
            <AuroraNight brightness={mode === AppMode.FLOAT ? 1.15 : 1} />

            {/* 主体：写实圣诞树 + 礼物堆 */}
            <SolidTree lightGlow={glow} bulbCount={bulbCount} giftCount={giftCount} />

            {/* 照片：浮贴在树表面 */}
            <PhotoGallery
                handData={handData}
                setHovered={setHovered}
                images={images}
                focusIndex={focusIndex}
                clickSignal={clickSignal}
                onFocus={onFocus}
            />

            <Stars radius={120} depth={60} count={4200} factor={3.4} saturation={0} fade speed={0.6} />

            {/* Post Processing：让灯串、金星、相框出光晕 */}
            <EffectComposer>
                <Bloom luminanceThreshold={0.55} mipmapBlur intensity={0.75} radius={0.7} />
                <Vignette eskil={false} offset={0.18} darkness={0.95} />
            </EffectComposer>

            <OrbitControls
                target={[0, -1.55, 0]}
                enableZoom={true}
                enablePan={false}
                enableRotate={true}
                minDistance={7}
                maxDistance={24}
                minPolarAngle={Math.PI * 0.28}
                maxPolarAngle={Math.PI * 0.56}
                autoRotate={false}
            />

            {/* 3D Cursor Helper */}
            {handData.isPresent && (
                <mesh position={[cursorX * 6, cursorY * 5 + 1, 6]}>
                    <ringGeometry args={[0.09, 0.11, 32]} />
                    <meshBasicMaterial
                      color={handData.gesture === Gesture.PINCH ? "#ff7ab8" : "#8fe9ff"}
                      transparent
                      opacity={0.85}
                      toneMapped={false}
                    />
                </mesh>
            )}

        </Canvas>
    </div>
  );
};

export default Experience;
