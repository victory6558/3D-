import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

export const TREE_BASE_Y = -6;
export const TREE_TOP_Y = 1.15;
const TREE_BASE_R = 2.5;

/** 树在任意高度的外轮廓半径：底 2.5，往上递减到 0 */
export function treeRadiusAt(y: number): number {
  const t = THREE.MathUtils.clamp((y - TREE_BASE_Y) / (TREE_TOP_Y - TREE_BASE_Y), 0, 1);
  return TREE_BASE_R * Math.pow(1 - t, 0.9);
}

/* ---------------- 树冠 ---------------- */

/**
 * 枝层按"树轮廓"反推半径：每层底部半径卡在 treeRadiusAt(该高度) 的 0.95，
 * 上层底边永远藏在下层里面，外形是连续的锥，不会出现上百层层叠的台阶感。
 */
const LAYER_DEFS = [
  { yb: -6.5, yt: -3.0, color: '#123f2a' },
  { yb: -4.7, yt: -2.0, color: '#16472f' },
  { yb: -3.2, yt: -1.0, color: '#123f2a' },
  { yb: -1.9, yt: 0.2, color: '#16472f' },
  { yb: -0.7, yt: TREE_TOP_Y, color: '#123f2a' },
];

/**
 * 把圆锥侧面沿角度方向做径向抖动，做出"枝层蓬松"的轮廓。
 * 直接上标准圆锥会像塑料蛋糕，加了噪声才有真实圣诞树的毛边感。
 */
function makeFoliageGeometry(r: number, h: number): THREE.BufferGeometry {
  const geo = new THREE.ConeGeometry(r, h, 26, 5, true);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const rad = Math.hypot(x, z);
    if (rad < 1e-4) continue; // 顶点不动，保持尖
    const ang = Math.atan2(z, x);
    const t = (y + h / 2) / h; // 0 底 → 1 顶
    const wobble =
      Math.sin(ang * 6 + i * 0.9) * 0.08 + Math.sin(ang * 13 + i * 0.31) * 0.05 + Math.sin(ang * 23) * 0.028;
    const k = 1 + wobble * (1 - t) * 1.4;
    pos.setX(i, x * k);
    pos.setZ(i, z * k);
    // 让每层下缘向下垂一点，层次之间才有阴影缝
    pos.setY(i, y - Math.abs(Math.sin(ang * 6 + 0.6)) * 0.09 * h * (1 - t));
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

const Trunk: React.FC = () => (
  <mesh position={[0, TREE_BASE_Y + 0.5, 0]}>
    <cylinderGeometry args={[0.34, 0.5, 1.7, 12]} />
    <meshStandardMaterial color="#35251a" roughness={0.95} metalness={0.02} />
  </mesh>
);

const Foliage: React.FC = () => {
  const layers = useMemo(
    () =>
      LAYER_DEFS.map((d) => ({
        ...d,
        h: d.yt - d.yb,
        y: (d.yb + d.yt) / 2,
        r: treeRadiusAt(d.yb) * 0.95,
      })),
    []
  );
  const geometries = useMemo(() => layers.map((l) => makeFoliageGeometry(l.r, l.h)), [layers]);
  return (
    <group>
      {layers.map((l, i) => (
        <mesh key={i} geometry={geometries[i]} position={[0, l.y, 0]} castShadow>
          <meshStandardMaterial color={l.color} roughness={0.92} metalness={0.02} flatShading />
        </mesh>
      ))}
    </group>
  );
};

/* ---------------- 螺旋灯串 ---------------- */

const LightString: React.FC<{ color?: string; glow?: number }> = ({ color = '#fff4d4', glow = 2.6 }) => {
  const { geometry, coreGeometry } = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    const N = 300;
    const turns = 7.6;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const y = TREE_BASE_Y + 0.25 + t * (TREE_TOP_Y - TREE_BASE_Y - 0.35);
      const r = treeRadiusAt(y) * 1.04 + 0.02;
      const a = t * turns * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    return {
      geometry: new THREE.TubeGeometry(curve, 360, 0.013, 6, false),
      coreGeometry: new THREE.TubeGeometry(curve, 360, 0.032, 6, false),
    };
  }, []);

  return (
    <group>
      {/* 外层柔光壳：靠 bloom 出光晕 */}
      <mesh geometry={coreGeometry}>
        <meshBasicMaterial color={color} transparent opacity={0.09} depthWrite={false} toneMapped={false} />
      </mesh>
      {/* 灯芯 */}
      <mesh geometry={geometry}>
        <meshStandardMaterial
          color={color}
          emissive={new THREE.Color(color)}
          emissiveIntensity={glow}
          roughness={0.4}
          metalness={0}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
};

/* ---------------- 彩球 ---------------- */

const BULB_COLORS = ['#d8382f', '#f2c14e', '#3f7fd0', '#f7f4ec', '#c0392b', '#e8b04b'];

const OrnamentBalls: React.FC<{ count?: number }> = ({ count = 54 }) => {
  const balls = useMemo(() => {
    const list: { pos: [number, number, number]; color: string; s: number }[] = [];
    const golden = 2.399963;
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const y = TREE_BASE_Y + 0.45 + t * (TREE_TOP_Y - TREE_BASE_Y - 0.85);
      const rad = treeRadiusAt(y) * (0.9 + Math.random() * 0.1);
      const a = i * golden + Math.random() * 0.3;
      const size = 0.075 + Math.random() * 0.06;
      list.push({
        pos: [Math.cos(a) * rad, y + (Math.random() - 0.5) * 0.14, Math.sin(a) * rad],
        color: BULB_COLORS[i % BULB_COLORS.length],
        s: size,
      });
    }
    return list;
  }, [count]);

  return (
    <group>
      {balls.map((b, i) => (
        <mesh key={i} position={b.pos}>
          <sphereGeometry args={[b.s, 14, 12]} />
          <meshStandardMaterial
            color={b.color}
            roughness={0.18}
            metalness={0.85}
            envMapIntensity={1.6}
            emissive={new THREE.Color(b.color)}
            emissiveIntensity={0.22}
          />
        </mesh>
      ))}
    </group>
  );
};

/* ---------------- 树顶金星 ---------------- */

const TopStar: React.FC = () => {
  const starRef = useRef<THREE.Group>(null);

  const starGeometry = useMemo(() => {
    const s = new THREE.Shape();
    const spikes = 5;
    const outer = 0.5;
    const inner = 0.21;
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) s.moveTo(x, y);
      else s.lineTo(x, y);
    }
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: 0.12,
      bevelEnabled: true,
      bevelSize: 0.035,
      bevelThickness: 0.035,
      bevelSegments: 2,
    });
    geo.center();
    return geo;
  }, []);

  useFrame((state) => {
    const g = starRef.current;
    if (!g) return;
    g.rotation.y = Math.sin(state.clock.elapsedTime * 0.35) * 0.22;
    const pulse = 1 + Math.sin(state.clock.elapsedTime * 1.5) * 0.03;
    g.scale.setScalar(pulse);
  });

  return (
    <group ref={starRef} position={[0, TREE_TOP_Y + 0.42, 0]}>
      <mesh geometry={starGeometry}>
        <meshStandardMaterial
          color="#ffeab0"
          emissive="#ffc257"
          emissiveIntensity={3.2}
          metalness={0.7}
          roughness={0.22}
          toneMapped={false}
        />
      </mesh>
      {/* 柔光壳 */}
      <mesh scale={1.5}>
        <sphereGeometry args={[0.26, 16, 12]} />
        <meshBasicMaterial
          color="#ffd894"
          transparent
          opacity={0.1}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
      <pointLight color="#ffd08a" intensity={14} distance={14} decay={2} />
    </group>
  );
};

/* ---------------- 树下礼物堆 ---------------- */

const GIFTS_COLORS = ['#c0392b', '#1f8f8f', '#d8a53c', '#e9e9ef', '#2c5f8a', '#a83a56', '#2f7a4f'];

const Gifts: React.FC<{ count?: number }> = ({ count = 18 }) => {
  const gifts = useMemo(() => {
    const list: {
      pos: [number, number, number];
      size: [number, number, number];
      rot: number;
      color: string;
      ribbon: string;
    }[] = [];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.22;
      const rad = 1.85 + Math.random() * 1.55;
      const s = 0.34 + Math.random() * 0.26;
      const h = s * (0.72 + Math.random() * 0.4);
      list.push({
        pos: [Math.cos(a) * rad, TREE_BASE_Y + h / 2 + 0.01, Math.sin(a) * rad * 0.92],
        size: [s, h, s * 0.92],
        rot: Math.random() * Math.PI,
        color: GIFTS_COLORS[i % GIFTS_COLORS.length],
        ribbon: i % 3 === 0 ? '#f6e7b8' : '#f4f4f8',
      });
    }
    return list;
  }, [count]);

  return (
    <group>
      {gifts.map((g, i) => (
        <group key={i} position={g.pos} rotation={[0, g.rot, 0]}>
          <mesh castShadow>
            <boxGeometry args={g.size} />
            <meshStandardMaterial color={g.color} roughness={0.6} metalness={0.14} />
          </mesh>
          {/* 十字丝带：两条薄片 */}
          <mesh>
            <boxGeometry args={[g.size[0] * 1.03, g.size[1] * 1.03, g.size[2] * 0.15]} />
            <meshStandardMaterial
              color={g.ribbon}
              roughness={0.35}
              metalness={0.4}
              emissive={new THREE.Color(g.ribbon)}
              emissiveIntensity={0.15}
            />
          </mesh>
          <mesh>
            <boxGeometry args={[g.size[0] * 0.15, g.size[1] * 1.03, g.size[2] * 1.03]} />
            <meshStandardMaterial
              color={g.ribbon}
              roughness={0.35}
              metalness={0.4}
              emissive={new THREE.Color(g.ribbon)}
              emissiveIntensity={0.15}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
};

/* ---------------- 树底金色圆环台 ---------------- */

const GoldenRing: React.FC = () => (
  <group position={[0, TREE_BASE_Y + 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
    <mesh>
      <ringGeometry args={[2.15, 3.35, 80]} />
      <meshBasicMaterial
        color="#ffd79a"
        transparent
        opacity={0.1}
        side={THREE.DoubleSide}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
      />
    </mesh>
    <mesh position={[0, 0, 0.001]}>
      <ringGeometry args={[3.24, 3.36, 80]} />
      <meshBasicMaterial
        color="#ffdf9f"
        transparent
        opacity={0.55}
        side={THREE.DoubleSide}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
      />
    </mesh>
  </group>
);

/* ---------------- 总装 ---------------- */

interface SolidTreeProps {
  /** 灯串亮度 */
  lightGlow?: number;
  /** 彩球数量 */
  bulbCount?: number;
  /** 礼物盒数量 */
  giftCount?: number;
}

const SolidTree: React.FC<SolidTreeProps> = ({ lightGlow = 2.6, bulbCount = 54, giftCount = 18 }) => (
  <group>
    <Trunk />
    <Foliage />
    <LightString glow={lightGlow} />
    <OrnamentBalls count={bulbCount} />
    <TopStar />
    <Gifts count={giftCount} />
    <GoldenRing />
  </group>
);

export default SolidTree;
