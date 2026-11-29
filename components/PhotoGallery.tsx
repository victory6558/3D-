import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { Gesture, HandData } from '../types';
import { treeRadiusAt } from './SolidTree';

/** 相纸内页尺寸（3:4 竖幅） */
const PHOTO_W = 0.6;
const PHOTO_H = 0.76;

/** 单张照片：自己算 cover 裁切，保证图片填满相纸框、不拉伸不变形 */
const PhotoCard: React.FC<{ url: string }> = ({ url }) => {
  const texture = useTexture(url);

  const { repeat, offset } = useMemo(() => {
    const img = texture.image as { width?: number; height?: number } | undefined;
    const iw = img?.width || 3;
    const ih = img?.height || 4;
    const imgAspect = iw / ih;
    const boxAspect = PHOTO_W / PHOTO_H;
    let rx = 1;
    let ry = 1;
    if (imgAspect > boxAspect) rx = boxAspect / imgAspect;
    else ry = imgAspect / boxAspect;
    return { repeat: new THREE.Vector2(rx, ry), offset: new THREE.Vector2((1 - rx) / 2, (1 - ry) / 2) };
  }, [texture]);

  useEffect(() => {
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.repeat.copy(repeat);
    texture.offset.copy(offset);
    texture.needsUpdate = true;
  }, [texture, repeat, offset]);

  return (
    <mesh position={[0, 0.075, 0.008]}>
      <planeGeometry args={[PHOTO_W, PHOTO_H]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  );
};

interface Props {
  handData: HandData;
  setHovered: (hovered: boolean) => void;
  images: string[];
  /** 当前被放大查看的照片索引（由 App 持有，点空白处收回） */
  focusIndex: number | null;
  /** 每次鼠标点击 +1，用于在点击位置做一次射线判定 */
  clickSignal: number;
  onFocus: (index: number | null) => void;
}

const PhotoGallery: React.FC<Props> = ({ handData, setHovered, images, focusIndex, clickSignal, onFocus }) => {
  const { camera } = useThree();
  const groupRef = useRef<THREE.Group>(null);
  
  // 照片浮贴在树表面：沿锥面螺旋分布，越往上半径越小，朝向径向外侧
  const photoConfig = useMemo(() => {
    const n = Math.max(1, images.length);
    const GOLDEN = 2.399963;
    return images.map((url, i) => {
      const t = n === 1 ? 0.4 : i / (n - 1);
      const y = -4.9 + t * 4.2;                      // 从树下部到上部
      const rad = treeRadiusAt(y) * 1.12 + 0.09;     // 略微浮出锥面
      const angle = i * GOLDEN;
      const x = Math.cos(angle) * rad;
      const z = Math.sin(angle) * rad;
      return {
        url,
        initialPos: new THREE.Vector3(x, y, z),
        // 绕 y 转到面向径向，再按锥面倾角后仰贴上去（否则大框两侧会切进树里）
        rotation: new THREE.Euler(-0.32, Math.atan2(x, z), 0),
      };
    });
  }, [images]);

  // 上一次已处理的点击信号
  const lastClickRef = useRef(0);

  // 让某张照片（本地坐标）朝向摄像机的本地欧拉角
  const billboardEuler = (localPos: THREE.Vector3) => {
    if (!groupRef.current) return new THREE.Euler();
    const dummy = new THREE.Object3D();
    dummy.position.copy(groupRef.current.localToWorld(localPos.clone()));
    dummy.lookAt(camera.position);
    const parentQuat = new THREE.Quaternion();
    groupRef.current.getWorldQuaternion(parentQuat);
    return new THREE.Euler().setFromQuaternion(parentQuat.clone().invert().multiply(dummy.quaternion));
  };

  useFrame((state, delta) => {
    if (!groupRef.current) return;

    // 触发瞬间（PINCH/OPEN）：照片向外飞散、放大、正面朝向镜头
    const burst = handData.gesture === Gesture.PINCH || handData.gesture === Gesture.OPEN;
    
    // Raycasting logic using hand coordinates
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2((handData.x * 2) - 1, -(handData.y * 2) + 1);
    
    raycaster.setFromCamera(pointer, camera);
    
    const photos = groupRef.current.children.filter(c => c.name === "photo_container");
    const intersects = raycaster.intersectObjects(photos, true);

    if (intersects.length > 0) {
       setHovered(true);
    } else {
        setHovered(false);
    }

    // 鼠标/手势确认：按"照片在屏幕上的实际大小"判定命中，不再用固定的 130px 大圆
    if (clickSignal !== lastClickRef.current) {
        lastClickRef.current = clickSignal;

        const px = handData.x * state.size.width;
        const py = handData.y * state.size.height;
        let best = -1;
        let bestRatio = Infinity;

        const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);

        groupRef.current.children.forEach((child, i) => {
            if (child.name !== 'photo_container') return;
            const w = child.getWorldPosition(new THREE.Vector3());
            const ndc = w.clone().project(camera);
            if (ndc.z > 1) return; // 在相机背后
            const sx = (ndc.x * 0.5 + 0.5) * state.size.width;
            const sy = (-ndc.y * 0.5 + 0.5) * state.size.height;

            // 相纸半宽 0.36（外框 0.72），按实际缩放算屏幕半径，再给 1.25 倍容错
            const halfW = 0.36 * child.scale.x;
            const edge = w.clone().addScaledVector(camRight, halfW).project(camera);
            const ex = (edge.x * 0.5 + 0.5) * state.size.width;
            const ey = (-edge.y * 0.5 + 0.5) * state.size.height;
            const radius = Math.max(40, Math.hypot(ex - sx, ey - sy) * 1.25);

            const d = Math.hypot(sx - px, sy - py);
            const ratio = d / radius;
            if (ratio <= 1 && ratio < bestRatio) { bestRatio = ratio; best = i; }
        });

        if (best >= 0) onFocus(best === focusIndex ? null : best); // 再确认一次同一张 = 收起
        else onFocus(null); // 确认在空白处 → 收回照片
    }

    // Animate each photo
    groupRef.current.children.forEach((child, i) => {
        if (child.name !== "photo_container") return;
        
        // Safety check if config changed faster than children unmount
        const config = photoConfig[i];
        if (!config) return;

        const isGrabbed = i === focusIndex;
        
        let targetPos = config.initialPos.clone();
        let targetRot = config.rotation.clone();
        let targetScale = 1;

        if (isGrabbed && groupRef.current) {
            // 放大查看时：照片居中偏上，正面朝向镜头（正下方留给介绍框，右侧留给小人）
            const forward = new THREE.Vector3(0, 0, -4.6).applyQuaternion(camera.quaternion);
            const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);

            const worldTargetPos = camera.position.clone()
                .add(forward)
                .addScaledVector(up, 0.55);

            targetPos = groupRef.current.worldToLocal(worldTargetPos.clone());

            targetRot = billboardEuler(targetPos);
            targetScale = 2.35;
        } else if (focusIndex !== null) {
            // 有照片被放大时，其余照片退到外围并缩小，避免抢视线
            targetPos.multiplyScalar(1.06);
            targetRot = billboardEuler(targetPos);
            targetScale = 0.5;
        } else if (burst) {
            // 飞散：整体外扩，逐张放大并正面朝镜头，像照片铺开在你面前
            targetPos.multiplyScalar(1.9);
            targetPos.y += Math.sin(state.clock.elapsedTime * 0.9 + i * 1.7) * 0.5;
            targetRot = billboardEuler(targetPos);
            targetScale = 1.85;
        } else {
            // Idle float
            targetPos.y += Math.sin(state.clock.elapsedTime + i) * 0.01;
        }

        // Smooth transition（慢机器上 delta 会很大，限制插值系数避免过冲）
        const k = Math.min(delta * 5, 1);
        child.position.lerp(targetPos, k);
        
        // Handle rotation lerp (Euler is tricky for full rotations, but sufficient here)
        // Check for 2PI jumps to prevent spinning wrong way
        if (Math.abs(child.rotation.y - targetRot.y) > Math.PI) {
            if (targetRot.y > child.rotation.y) child.rotation.y += Math.PI * 2;
            else child.rotation.y -= Math.PI * 2;
        }

        child.rotation.x = THREE.MathUtils.lerp(child.rotation.x, targetRot.x, k);
        child.rotation.y = THREE.MathUtils.lerp(child.rotation.y, targetRot.y, k);
        child.rotation.z = THREE.MathUtils.lerp(child.rotation.z, targetRot.z, k);
        
        const currentScale = child.scale.x;
        const newScale = THREE.MathUtils.lerp(currentScale, targetScale, k);
        child.scale.set(newScale, newScale, newScale);
    });

  });

  return (
    <group ref={groupRef}>
      {photoConfig.map((config, i) => (
        <group 
            key={`${config.url}-${i}`} 
            name="photo_container" 
            position={config.initialPos} 
            rotation={config.rotation}
            userData={{ index: i }}
        >
            {/* 立拍得相纸：白卡 + 上方照片区 + 下方留白，形体一眼能认出是照片 */}
            <mesh>
                <planeGeometry args={[0.72, 0.96]} />
                <meshStandardMaterial color="#f6efe0" roughness={0.62} metalness={0.06} />
            </mesh>
            <mesh position={[0, 0, 0.003]}>
                <planeGeometry args={[0.72, 0.96]} />
                <meshStandardMaterial
                    color="#fffdf7"
                    roughness={0.36}
                    metalness={0.06}
                    emissive="#ffecca"
                    emissiveIntensity={0.34}
                />
            </mesh>
            <PhotoCard url={config.url} />
            {/* 顶部金线压边 */}
            <mesh position={[0, 0.462, 0.006]}>
                <planeGeometry args={[0.72, 0.014]} />
                <meshBasicMaterial color="#e8c07a" toneMapped={false} />
            </mesh>
            <mesh position={[0, -0.462, 0.006]}>
                <planeGeometry args={[0.72, 0.014]} />
                <meshBasicMaterial color="#e8c07a" toneMapped={false} />
            </mesh>
        </group>
      ))}
    </group>
  );
};

export default PhotoGallery;