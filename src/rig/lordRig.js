/**
 * 領主 (lord-idle.webp) 2D 骨架定義與區域蒙皮權重
 * 座標採正規化 UV [0..1]，(0,0) 為左上角、(1,1) 為右下角
 */
export const LORD_BONES = [
  { id: 'pelvis', name: '骨盆 (Root)', parent: null, x: 0.52, y: 0.44, tipX: 0.52, tipY: 0.36 },
  { id: 'torso', name: '軀幹', parent: 'pelvis', x: 0.52, y: 0.40, tipX: 0.51, tipY: 0.17 },
  { id: 'head', name: '頭部', parent: 'torso', x: 0.51, y: 0.16, tipX: 0.51, tipY: 0.03 },
  { id: 'armR', name: '持劍臂+長劍', parent: 'torso', x: 0.33, y: 0.22, tipX: 0.14, tipY: 0.42 },
  { id: 'armL', name: '左臂', parent: 'torso', x: 0.70, y: 0.22, tipX: 0.76, tipY: 0.52 },
  { id: 'legR', name: '右腿', parent: 'pelvis', x: 0.42, y: 0.48, tipX: 0.36, tipY: 0.92 },
  { id: 'legL', name: '左腿', parent: 'pelvis', x: 0.62, y: 0.48, tipX: 0.73, tipY: 0.95 }
];

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * 計算每個頂點 (u, v) 對各骨骼的權重（總和為 1）
 * 回傳 { indices: [i0, i1, i2, i3], weights: [w0, w1, w2, w3] }
 */
export function computeLordVertexWeights(u, v) {
  // 0:pelvis, 1:torso, 2:head, 3:armR(含劍), 4:armL, 5:legR, 6:legL
  const w = new Array(7).fill(0);

  // 頭部 (v < 0.18, 中央區域)
  const headMask = (1 - smoothstep(0.14, 0.19, v)) * (1 - smoothstep(0.14, 0.24, Math.abs(u - 0.51)));
  w[2] = headMask;

  // 持劍臂＋長劍 (畫面左側：劍身 u < 0.25, v > 0.28；右臂 u < 0.36, 0.17 < v < 0.48)
  const swordBladeMask = (1 - smoothstep(0.21, 0.26, u)) * smoothstep(0.28, 0.33, v);
  const rightArmMask = (1 - smoothstep(0.28, 0.38, u)) * smoothstep(0.16, 0.21, v) * (1 - smoothstep(0.42, 0.50, v));
  w[3] = Math.max(swordBladeMask, rightArmMask);

  // 左臂 (畫面右側：u > 0.66, 0.17 < v < 0.56)
  const leftArmMask = smoothstep(0.64, 0.73, u) * smoothstep(0.16, 0.21, v) * (1 - smoothstep(0.50, 0.58, v));
  w[4] = leftArmMask;

  // 雙腿 (v > 0.46，排除最左側長劍)
  const legArea = smoothstep(0.45, 0.53, v) * smoothstep(0.22, 0.27, u);
  const leftRightSplit = smoothstep(0.47, 0.55, u);
  w[5] = legArea * (1 - leftRightSplit); // 右腿 (畫面左)
  w[6] = legArea * leftRightSplit;       // 左腿 (畫面右)

  // 軀幹與骨盆填補剩餘權重
  const assigned = w[2] + w[3] + w[4] + w[5] + w[6];
  const core = Math.max(0, 1 - assigned);
  const torsoBlend = 1 - smoothstep(0.36, 0.48, v);
  w[1] = core * torsoBlend;
  w[0] = core * (1 - torsoBlend);

  // 取權重最高的 4 根骨骼並正規化
  const ranked = w
    .map((val, idx) => ({ idx, val }))
    .sort((a, b) => b.val - a.val)
    .slice(0, 4);

  const sum = ranked.reduce((s, item) => s + item.val, 0) || 1;
  return {
    indices: ranked.map((r) => r.idx),
    weights: ranked.map((r) => r.val / sum)
  };
}

/**
 * 預設動畫曲線（t 為秒數）
 */
export function sampleLordPresetPose(preset, t) {
  const pose = {
    pelvis: { dx: 0, dy: 0, rot: 0 },
    torso: { dx: 0, dy: 0, rot: 0 },
    head: { dx: 0, dy: 0, rot: 0 },
    armR: { dx: 0, dy: 0, rot: 0 },
    armL: { dx: 0, dy: 0, rot: 0 },
    legR: { dx: 0, dy: 0, rot: 0 },
    legL: { dx: 0, dy: 0, rot: 0 }
  };

  if (preset === 'idle') {
    const breath = Math.sin(t * 2.4);
    const sway = Math.sin(t * 1.2);
    pose.pelvis.dy = breath * 0.006;
    pose.torso.dy = breath * 0.008;
    pose.torso.rot = sway * 0.025;
    pose.head.rot = -sway * 0.03 + Math.sin(t * 1.8) * 0.025;
    pose.armR.rot = breath * 0.035;
    pose.armL.rot = -breath * 0.045;
  } else if (preset === 'walk') {
    const cycle = t * 5.2;
    const stride = Math.sin(cycle);
    const bob = Math.abs(Math.cos(cycle));
    pose.pelvis.dy = -bob * 0.018;
    pose.pelvis.dx = Math.sin(cycle * 0.5) * 0.008;
    pose.torso.rot = 0.05 + Math.cos(cycle) * 0.03;
    pose.head.rot = -0.04;
    pose.legR.rot = stride * 0.22;
    pose.legL.rot = -stride * 0.22;
    pose.armR.rot = -stride * 0.14 + 0.06;
    pose.armL.rot = stride * 0.20;
  } else if (preset === 'attack') {
    // 1.4 秒循環：蓄力後傾 -> 猛力揮斬 -> 收劍
    const p = (t % 1.4) / 1.4;
    if (p < 0.35) {
      const k = p / 0.35;
      pose.torso.rot = -0.14 * k;
      pose.armR.rot = -0.55 * k;
      pose.armL.rot = 0.25 * k;
      pose.head.rot = 0.08 * k;
    } else if (p < 0.55) {
      const k = (p - 0.35) / 0.20;
      pose.pelvis.dx = -0.03 * k;
      pose.pelvis.dy = 0.015 * k;
      pose.torso.rot = -0.14 + 0.32 * k;
      pose.armR.rot = -0.55 + 1.05 * k;
      pose.armL.rot = 0.25 - 0.50 * k;
      pose.legR.rot = 0.12 * k;
    } else {
      const k = 1 - (p - 0.55) / 0.45;
      pose.pelvis.dx = -0.03 * k;
      pose.pelvis.dy = 0.015 * k;
      pose.torso.rot = 0.18 * k;
      pose.armR.rot = 0.50 * k;
      pose.armL.rot = -0.25 * k;
      pose.legR.rot = 0.12 * k;
    }
  } else if (preset === 'hurt') {
    const p = (t % 1.0) / 1.0;
    const hit = p < 0.25 ? p / 0.25 : Math.max(0, 1 - (p - 0.25) / 0.75);
    pose.pelvis.dx = 0.03 * hit;
    pose.pelvis.dy = 0.02 * hit;
    pose.torso.rot = -0.18 * hit;
    pose.head.rot = -0.22 * hit;
    pose.armR.rot = -0.25 * hit;
    pose.armL.rot = 0.32 * hit;
    pose.legR.rot = -0.10 * hit;
    pose.legL.rot = 0.10 * hit;
  }

  return pose;
}
