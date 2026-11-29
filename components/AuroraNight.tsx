import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const GROUND_Y = -6.15;

/* ---------------- 极光 ---------------- */

const AURORA_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const AURORA_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform vec3  uColorA;
  uniform vec3  uColorB;
  uniform float uIntensity;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      p *= 2.0;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = vUv;
    float t = uTime;

    // 低频噪声：决定飘带走向
    float n = fbm(vec2(uv.x * 2.2 + t * 0.08, uv.y * 1.4 - t * 0.02));
    // 高频竖丝：极光的"帘幕"质感
    float streak = fbm(vec2(uv.x * 16.0 + t * 0.32, uv.y * 1.6 - t * 0.5));

    // 水平飘带，压暗谷值让形状清晰（周期小一点才看得出带，不是一片雾）
    float ribbon = sin(uv.x * 5.0 + n * 3.0 + t * 0.5) * 0.5 + 0.5;
    ribbon = pow(ribbon, 2.6);

    // 纵向再叠一层缓慢明暗，避免整条带子亮度一致像块幕布
    ribbon *= 0.55 + 0.45 * (sin(uv.y * 2.4 - t * 0.35 + uv.x * 2.0) * 0.5 + 0.5);

    // 垂直包络：底部跟地平线融合，顶部渐隐
    float vband = smoothstep(0.02, 0.3, uv.y) * smoothstep(1.0, 0.6, uv.y);

    // 左右边缘淡出，否则平面边界会在天上留两条硬竖边
    float edge = smoothstep(0.0, 0.13, uv.x) * smoothstep(1.0, 0.87, uv.x);

    float a = vband * ribbon * (0.05 + 0.95 * streak) * edge;
    a *= uIntensity;

    vec3 col = mix(uColorA, uColorB, clamp(uv.y * 1.3 + n * 0.35, 0.0, 1.0));

    gl_FragColor = vec4(col, a);
  }
`;

interface BandProps {
  position: [number, number, number];
  rotation: [number, number, number];
  size: [number, number];
  colorA: string;
  colorB: string;
  intensity: number;
  speed: number;
}

const AuroraBand: React.FC<BandProps> = ({ position, rotation, size, colorA, colorB, intensity, speed }) => {
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uIntensity: { value: intensity },
    }),
    [colorA, colorB, intensity]
  );

  useFrame((state) => {
    uniforms.uTime.value = state.clock.elapsedTime * speed;
  });

  return (
    <mesh position={position} rotation={rotation} renderOrder={-2}>
      <planeGeometry args={size} />
      <shaderMaterial
        uniforms={uniforms}
        vertexShader={AURORA_VERT}
        fragmentShader={AURORA_FRAG}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
};

/* ---------------- 雪山 ---------------- */

const Mountains: React.FC = () => {
  // 远近两层，远的一层更暗更平
  const peaks = useMemo(() => {
    const list: { x: number; z: number; h: number; r: number; rot: number; far: boolean }[] = [];
    // 远山
    for (let i = 0; i < 22; i++) {
      const h = 16 + Math.random() * 14;
      list.push({
        x: (Math.random() - 0.5) * 190,
        z: -78 - Math.random() * 40,
        h,
        r: h * (0.55 + Math.random() * 0.3),
        rot: Math.random() * Math.PI,
        far: true,
      });
    }
    // 近山（更矮更细，形成层次）
    for (let i = 0; i < 16; i++) {
      const h = 8 + Math.random() * 8;
      list.push({
        x: (Math.random() - 0.5) * 130,
        z: -44 - Math.random() * 22,
        h,
        r: h * (0.5 + Math.random() * 0.28),
        rot: Math.random() * Math.PI,
        far: false,
      });
    }
    return list;
  }, []);

  return (
    <group>
      {peaks.map((p, i) => (
        <group key={i} position={[p.x, GROUND_Y - 0.4, p.z]} rotation={[0, p.rot, 0]}>
          <mesh>
            <coneGeometry args={[p.r, p.h, p.far ? 5 : 6, 1]} />
            <meshStandardMaterial
              color={p.far ? '#16233f' : '#1f3559'}
              roughness={0.95}
              metalness={0.05}
              flatShading
            />
          </mesh>
          {/* 山尖一点积雪高光 */}
          <mesh position={[0, p.h * 0.31, 0]}>
            <coneGeometry args={[p.r * 0.34, p.h * 0.38, p.far ? 5 : 6, 1]} />
            <meshStandardMaterial
              color={p.far ? '#2e4a78' : '#3f6398'}
              roughness={0.8}
              metalness={0.08}
              flatShading
            />
          </mesh>
        </group>
      ))}
    </group>
  );
};

/* ---------------- 雪地 ---------------- */

const SnowGround: React.FC = () => (
  <group>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, GROUND_Y, -20]}>
      <circleGeometry args={[150, 72]} />
      <meshStandardMaterial color="#08111f" roughness={0.62} metalness={0.42} />
    </mesh>
    {/* 树脚下的暖光地光 */}
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, GROUND_Y + 0.02, 0]}>
      <circleGeometry args={[6.5, 64]} />
      <meshBasicMaterial color="#f0b566" transparent opacity={0.055} blending={THREE.AdditiveBlending} depthWrite={false} />
    </mesh>
  </group>
);

/* ---------------- 星星（前景细雪点） ---------------- */

const SnowFlurry: React.FC<{ count?: number }> = ({ count = 420 }) => {
  const pointsRef = useRef<THREE.Points>(null);

  const { geometry, material } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 70;
      positions[i * 3 + 1] = Math.random() * 26 - 6;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 50 - 4;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: '#cfe6ff',
      size: 0.09,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      sizeAttenuation: true,
    });
    return { geometry: geo, material: mat };
  }, [count]);

  useFrame((state, delta) => {
    const pts = pointsRef.current;
    if (!pts) return;
    const attr = pts.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const t = state.clock.elapsedTime;
    for (let i = 0; i < count; i++) {
      const iy = i * 3 + 1;
      arr[iy] -= delta * 0.55;
      arr[i * 3] += Math.sin(t * 0.6 + i) * 0.0025;
      if (arr[iy] < -6.2) {
        arr[iy] = 19;
        arr[i * 3] = (Math.random() - 0.5) * 70;
        arr[i * 3 + 2] = (Math.random() - 0.5) * 50 - 4;
      }
    }
    attr.needsUpdate = true;
  });

  return <points ref={pointsRef} geometry={geometry} material={material} />;
};

/* ---------------- 背景总装 ---------------- */

interface AuroraNightProps {
  /** 雪地/山体的整体亮度，0~1 */
  brightness?: number;
}

const AuroraNight: React.FC<AuroraNightProps> = ({ brightness = 1 }) => (
  <group>
    {/* 夜空底色 */}
    <mesh position={[0, 6, -110]} renderOrder={-3}>
      <planeGeometry args={[420, 240]} />
      <meshBasicMaterial color="#050a1a" />
    </mesh>

    {/* 极光：三条不同高度/速度的飘带 */}
    <AuroraBand
      position={[0, 14, -58]}
      rotation={[0, 0, -0.05]}
      size={[160, 50]}
      colorA="#1ef0b0"
      colorB="#4d6bff"
      intensity={1.25 * brightness}
      speed={0.9}
    />
    <AuroraBand
      position={[-18, 16, -66]}
      rotation={[0, 0, 0.08]}
      size={[130, 44]}
      colorA="#33d6ff"
      colorB="#2a3fd6"
      intensity={0.95 * brightness}
      speed={0.62}
    />
    <AuroraBand
      position={[22, 10, -50]}
      rotation={[0, 0, 0.12]}
      size={[90, 34]}
      colorA="#b06bff"
      colorB="#25e0c8"
      intensity={0.45 * brightness}
      speed={1.15}
    />

    <Mountains />
    <SnowGround />
    <SnowFlurry />
  </group>
);

export default AuroraNight;
