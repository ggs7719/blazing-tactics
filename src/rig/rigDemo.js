import {
  LORD_BONES,
  computeLordVertexWeights,
  sampleLordPresetPose
} from './lordRig.js';
import { createRigRenderer } from './rig2d.js';

const root = document.getElementById('rig-app');
root.innerHTML = `
  <div class="rig-shell">
    <div class="rig-header">
      <div class="rig-title">領主 2D 骨架 (WebGL2 網格蒙皮 Rig) 效果預覽</div>
      <a class="rig-link" href="./index.html">← 返回戰鬥原型</a>
    </div>
    <div class="rig-main">
      <div class="rig-stage" id="rig-stage">
        <canvas id="gl-canvas"></canvas>
        <canvas id="bone-canvas"></canvas>
      </div>
      <div class="rig-controls">
        <div class="preset-grid">
          <button class="btn active" data-preset="idle">待機呼吸 (Idle)</button>
          <button class="btn" data-preset="walk">行軍步伐 (Walk)</button>
          <button class="btn" data-preset="attack">烈焰斬擊 (Attack)</button>
          <button class="btn" data-preset="hurt">受擊後仰 (Hurt)</button>
          <button class="btn" data-preset="manual" style="grid-column: span 2;">手動調校各關節</button>
        </div>

        <label class="toggle-row">
          <input type="checkbox" id="chk-bones" checked />
          <span>顯示 2D 骨架與關節點（黃點為Root/關節）</span>
        </label>

        <div class="slider-group" id="sliders">
          <div class="slider-row">
            <label>軀幹傾角 (Torso): <span id="val-torso">0</span>°</label>
            <input type="range" id="sl-torso" min="-25" max="25" value="0" />
          </div>
          <div class="slider-row">
            <label>頭部轉角 (Head): <span id="val-head">0</span>°</label>
            <input type="range" id="sl-head" min="-25" max="25" value="0" />
          </div>
          <div class="slider-row">
            <label>持劍臂＋長劍 (Right Arm): <span id="val-armR">0</span>°</label>
            <input type="range" id="sl-armR" min="-45" max="45" value="0" />
          </div>
          <div class="slider-row">
            <label>左臂 (Left Arm): <span id="val-armL">0</span>°</label>
            <input type="range" id="sl-armL" min="-35" max="35" value="0" />
          </div>
          <div class="slider-row">
            <label>右腿 (Right Leg): <span id="val-legR">0</span>°</label>
            <input type="range" id="sl-legR" min="-25" max="25" value="0" />
          </div>
          <div class="slider-row">
            <label>左腿 (Left Leg): <span id="val-legL">0</span>°</label>
            <input type="range" id="sl-legL" min="-25" max="25" value="0" />
          </div>
        </div>

        <div class="rig-note">
          原理：將單張透明背景 <code>lord-idle.webp</code> 建立為 48×72 三角網格，依身體區域計算 7 根骨骼（骨盆→軀幹→頭／雙臂／雙腿）的權重，由 WebGL2 即時執行 2D 骨骼蒙皮變形。
        </div>
      </div>
    </div>
  </div>
`;

const stageEl = document.getElementById('rig-stage');
const glCanvas = document.getElementById('gl-canvas');
const boneCanvas = document.getElementById('bone-canvas');
const chkBones = document.getElementById('chk-bones');

let activePreset = 'idle';
let showBones = true;
const manualDeg = { torso: 0, head: 0, armR: 0, armL: 0, legR: 0, legL: 0 };

const renderer = createRigRenderer(glCanvas, boneCanvas, LORD_BONES, computeLordVertexWeights);

function resizeCanvases() {
  const rect = stageEl.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  glCanvas.width = Math.max(1, Math.floor(rect.width * dpr));
  glCanvas.height = Math.max(1, Math.floor(rect.height * dpr));
  boneCanvas.width = glCanvas.width;
  boneCanvas.height = glCanvas.height;
}

window.addEventListener('resize', resizeCanvases);
resizeCanvases();

document.querySelectorAll('[data-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    activePreset = btn.dataset.preset;
    document.querySelectorAll('[data-preset]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  });
});

chkBones.addEventListener('change', () => {
  showBones = chkBones.checked;
});

['torso', 'head', 'armR', 'armL', 'legR', 'legL'].forEach((key) => {
  const input = document.getElementById(`sl-${key}`);
  const valEl = document.getElementById(`val-${key}`);
  input.addEventListener('input', () => {
    manualDeg[key] = Number(input.value);
    valEl.textContent = input.value;
    if (activePreset !== 'manual') {
      activePreset = 'manual';
      document.querySelectorAll('[data-preset]').forEach((b) => b.classList.remove('active'));
      document.querySelector('[data-preset="manual"]')?.classList.add('active');
    }
  });
});

const img = new Image();
img.onload = () => {
  renderer.setImage(img);
  const start = performance.now();
  function loop(now) {
    const t = (now - start) / 1000;
    const pose =
      activePreset === 'manual'
        ? {
            pelvis: { dx: 0, dy: 0, rot: 0 },
            torso: { dx: 0, dy: 0, rot: (manualDeg.torso * Math.PI) / 180 },
            head: { dx: 0, dy: 0, rot: (manualDeg.head * Math.PI) / 180 },
            armR: { dx: 0, dy: 0, rot: (manualDeg.armR * Math.PI) / 180 },
            armL: { dx: 0, dy: 0, rot: (manualDeg.armL * Math.PI) / 180 },
            legR: { dx: 0, dy: 0, rot: (manualDeg.legR * Math.PI) / 180 },
            legL: { dx: 0, dy: 0, rot: (manualDeg.legL * Math.PI) / 180 }
          }
        : sampleLordPresetPose(activePreset, t);
    renderer.render(pose, showBones);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
};
img.src = './assets/cut/lord-idle.webp';
