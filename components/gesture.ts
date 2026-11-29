import { Gesture } from '../types';

/**
 * 手势判定 —— 原则：一个手势只对应一个明确动作，且必须"摆稳"才触发。
 *
 * 判定只输出四种姿态，其余全部归为 HOVER（不产生任何动作）：
 *   POINT 仅食指伸直            → 只移动光标，不做任何操作
 *   PINCH 拇指尖与食指尖贴合    → 确认（点开照片 / 点空白收起）
 *   OPEN  五指全部张开          → 返回（收起当前照片、退出查看）
 *   FIST  四指握拢且拇指收着    → 触发满天星
 *
 * 动作类手势（PINCH / OPEN / FIST）统一要求：连续帧稳定 → 保持满时长 → 才发一次事件；
 * 事件后必须回到 POINT / HOVER 才重新上膛，杜绝"抬手顺带触发"。
 */

type LM = { x: number; y: number; z?: number };

const dist = (a: LM, b: LM) => Math.hypot(a.x - b.x, a.y - b.y);

/** 在 b 点处的夹角（度数，180° = 三点共线且伸直） */
const angleAt = (a: LM, b: LM, c: LM) => {
  const v1 = { x: a.x - b.x, y: a.y - b.y };
  const v2 = { x: c.x - b.x, y: c.y - b.y };
  const dot = v1.x * v2.x + v1.y * v2.y;
  const n1 = Math.hypot(v1.x, v1.y) || 1e-6;
  const n2 = Math.hypot(v2.x, v2.y) || 1e-6;
  const cos = Math.max(-1, Math.min(1, dot / (n1 * n2)));
  return (Math.acos(cos) * 180) / Math.PI;
};

// [mcp, pip, dip, tip]
const FINGERS: { name: string; idx: number[] }[] = [
  { name: 'index', idx: [5, 6, 7, 8] },
  { name: 'middle', idx: [9, 10, 11, 12] },
  { name: 'ring', idx: [13, 14, 15, 16] },
  { name: 'pinky', idx: [17, 18, 19, 20] },
];

// 伸直阈值：食指最严（它是光标，必须真的指出去），其余四指略宽
const INDEX_STRAIGHT_DEG = 155;
const INDEX_REACH_RATIO = 1.02;
const FINGER_STRAIGHT_DEG = 142;
const FINGER_REACH_RATIO = 0.98;

// 捏合阈值（带滞回：进入 0.30，退出 0.42）
export const PINCH_ENTER = 0.30;
export const PINCH_EXIT = 0.42;

export interface HandMetrics {
  palm: number;
  pinchRatio: number;
  /** index/middle/ring/pinky 里伸直的数量 0-4 */
  extendedCount: number;
  fingers: boolean[];
  /** 每根手指 PIP 处的夹角（度） */
  angles: number[];
  /** 每根指尖到腕关节的距离（以掌长为 1） */
  reaches: number[];
  /** 拇指尖到食指根的距离（以掌长为 1），拇指张开时变大 */
  thumbGap: number;
  thumbAngle: number;
  thumbOut: boolean;
  /** 中途无手指伸直但拇指收着 = 握拳候选 */
  curled: boolean;
}

export function analyze(landmarks: LM[]): HandMetrics {
  const wrist = landmarks[0];
  const middleMcp = landmarks[9];
  const palm = Math.max(dist(wrist, middleMcp), 1e-4);

  const fingers: boolean[] = [];
  const angles: number[] = [];
  const reaches: number[] = [];

  FINGERS.forEach((f, i) => {
    const [mcp, pip, , tip] = f.idx.map((k) => landmarks[k]);
    const straight = angleAt(mcp, pip, tip);
    const reach = dist(wrist, tip) / Math.max(dist(wrist, pip), 1e-6);
    const deg = i === 0 ? INDEX_STRAIGHT_DEG : FINGER_STRAIGHT_DEG;
    const ratio = i === 0 ? INDEX_REACH_RATIO : FINGER_REACH_RATIO;
    fingers.push(straight > deg && reach > ratio);
    angles.push(straight);
    reaches.push(dist(wrist, tip) / palm);
  });

  const extendedCount = fingers.filter(Boolean).length;

  const thumbTip = landmarks[4];
  const thumbAngle = angleAt(landmarks[2], landmarks[3], thumbTip);
  const thumbGap = dist(thumbTip, landmarks[5]) / palm;
  const thumbOut = thumbAngle > 132 && thumbGap > 0.55;

  return {
    palm,
    pinchRatio: dist(thumbTip, landmarks[8]) / palm,
    extendedCount,
    fingers,
    angles,
    reaches,
    thumbGap,
    thumbAngle,
    thumbOut,
    curled: extendedCount === 0 && !thumbOut,
  };
}

/** 单帧原始判定（严格版：只产出四种姿态） */
export function classify(m: HandMetrics, prevPinch = false): Gesture {
  const pinchTh = prevPinch ? PINCH_EXIT : PINCH_ENTER;

  // 1. 捏合：拇指尖与食指尖贴合，且食指是伸出去的
  if (m.pinchRatio < pinchTh && m.reaches[0] > 1.0) return Gesture.PINCH;

  // 2. 握拳：四指全弯、拇指收拢（捏合已在前面判掉，这里不必再用 pinchRatio 排除）
  if (m.curled) return Gesture.FIST;

  // 3. 五指张开：四指伸直 + 拇指张开
  if (m.extendedCount === 4 && m.thumbOut) return Gesture.OPEN;

  // 4. 仅食指伸直：光标指向
  if (m.fingers[0] && !m.fingers[1] && !m.fingers[2] && !m.fingers[3]) return Gesture.POINT;

  // 其余一律中性，不产生动作
  return Gesture.HOVER;
}

/**
 * 姿态稳定器：多帧表决 + 滞回，去掉手抖和姿势过渡时的瞬时误判
 * need/votes 按姿态区分：动作类手势要求更长的连续帧（更"稳"）。
 */
export class GestureStabilizer {
  private buf: Gesture[] = [];
  private stable: Gesture = Gesture.IDLE;
  private lastSwitch = 0;
  private readonly window = 6;

  private needOf(g: Gesture) {
    if (g === Gesture.PINCH) return 3;
    if (g === Gesture.FIST) return 4;
    if (g === Gesture.OPEN) return 5;
    if (g === Gesture.POINT) return 3;
    return 4; // HOVER
  }

  update(raw: Gesture, ts: number): Gesture {
    this.buf.push(raw);
    if (this.buf.length > this.window) this.buf.shift();

    if (raw === this.stable) return this.stable;

    const votes = this.buf.filter((g) => g === raw).length;
    const need = this.needOf(raw);
    // 动作手势之间至少隔 200ms 才允许切换，防止边界抖动反复跳
    const gap = 200;

    if (votes >= need && ts - this.lastSwitch >= gap) {
      this.stable = raw;
      this.lastSwitch = ts;
      this.buf = [];
    }
    return this.stable;
  }

  reset() {
    this.buf = [];
    this.stable = Gesture.IDLE;
  }

  get current() {
    return this.stable;
  }
}

export type GestureAction = 'CONFIRM' | 'CLOSE' | 'BURST';

/** 姿态 → 动作（一一对应：一个姿态只对应一个动作，其余姿态不产生动作） */
const ACTION_MAP: Partial<Record<Gesture, GestureAction>> = {
  [Gesture.PINCH]: 'CONFIRM',
  [Gesture.FIST]: 'BURST',
  [Gesture.OPEN]: 'CLOSE',
};

/** 各动作的保持时长（毫秒）——必须摆满才算数 */
const HOLD_MS: Partial<Record<Gesture, number>> = {
  [Gesture.PINCH]: 350,
  [Gesture.FIST]: 300,
  [Gesture.OPEN]: 350,
};

const COOLDOWN_MS = 700;

export interface GateResult {
  gesture: Gesture;
  /** 本次新产生的一次性动作，null = 本帧没有动作 */
  action: GestureAction | null;
  /** 0-1，动作手势的保持进度，用于界面上的确认进度环 */
  progress: number;
  /** 是否已上膛（动作后必须松手才重新武装） */
  armed: boolean;
}

/**
 * 动作闸门：把"持续姿态"变成"一次明确的动作事件"。
 * - 姿态必须保持满 HOLD_MS；
 * - 触发后 armed=false，回到 POINT/HOVER 才允许下一次；
 * - 两次动作之间至少 COOLDOWN_MS。
 */
export class GestureGate {
  private cand: Gesture = Gesture.IDLE;
  private since = 0;
  private armed = true;
  private lastActionAt = 0;

  update(g: Gesture, ts: number): GateResult {
    if (g !== this.cand) {
      this.cand = g;
      this.since = ts;
    }

    const hold = HOLD_MS[g] ?? 0;
    const held = ts - this.since;
    const progress = hold > 0 ? Math.min(1, held / hold) : 0;

    let action: GestureAction | null = null;
    if (hold > 0 && this.armed && held >= hold && ts - this.lastActionAt >= COOLDOWN_MS) {
      action = ACTION_MAP[g] ?? null;
      if (action) {
        this.lastActionAt = ts;
        this.armed = false;
      }
    }

    // 只有回到指向 / 中性姿态才重新上膛：同一手势不能连发
    if (g === Gesture.POINT || g === Gesture.HOVER || g === Gesture.IDLE) this.armed = true;

    return { gesture: g, action, progress, armed: this.armed };
  }

  reset() {
    this.cand = Gesture.IDLE;
    this.since = 0;
    this.armed = true;
    this.lastActionAt = 0;
  }
}

/**
 * One Euro Filter：低速强平滑去抖动，高速弱平滑保跟手
 * 这是手部/鼠标追踪里最常用的方案，比固定 EMA 明显更跟手
 */
export class OneEuro {
  private xPrev: number | null = null;
  private dxPrev = 0;
  private tPrev = 0;

  constructor(private minCutoff = 1.4, private beta = 0.04, private dCutoff = 1.0) {}

  private alpha(cutoff: number, dt: number) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }

  filter(x: number, ts: number) {
    if (this.xPrev === null) {
      this.xPrev = x;
      this.tPrev = ts;
      return x;
    }
    const dt = Math.max((ts - this.tPrev) / 1000, 1 / 120);
    const dx = (x - this.xPrev) / dt;
    const aD = this.alpha(this.dCutoff, dt);
    this.dxPrev = aD * dx + (1 - aD) * this.dxPrev;

    const cutoff = this.minCutoff + this.beta * Math.abs(this.dxPrev);
    const a = this.alpha(cutoff, dt);
    const y = a * x + (1 - a) * this.xPrev;
    this.xPrev = y;
    this.tPrev = ts;
    return y;
  }

  reset() {
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrev = 0;
  }
}
