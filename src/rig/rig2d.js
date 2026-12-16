/**
 * WebGL2 2D 骨骼蒙皮渲染器 (Linear Blend Skinning) + 2D 骨架覆蓋層
 */
function mat3Identity() {
  return [1, 0, 0, 0, 1, 0, 0, 0, 1];
}

function mat3Multiply(a, b) {
  return [
    a[0] * b[0] + a[3] * b[1] + a[6] * b[2],
    a[1] * b[0] + a[4] * b[1] + a[7] * b[2],
    a[2] * b[0] + a[5] * b[1] + a[8] * b[2],
    a[0] * b[3] + a[3] * b[4] + a[6] * b[5],
    a[1] * b[3] + a[4] * b[4] + a[7] * b[5],
    a[2] * b[3] + a[5] * b[4] + a[8] * b[5],
    a[0] * b[6] + a[3] * b[7] + a[6] * b[8],
    a[1] * b[6] + a[4] * b[7] + a[7] * b[8],
    a[2] * b[6] + a[5] * b[7] + a[8] * b[8]
  ];
}

function mat3PivotTransform(px, py, dx, dy, rot) {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  // T(px+dx, py+dy) * R(rot) * T(-px, -py)
  const tx = px + dx - (c * px - s * py);
  const ty = py + dy - (s * px + c * py);
  return [c, s, 0, -s, c, 0, tx, ty, 1];
}

function transformPoint(m, x, y) {
  return {
    x: m[0] * x + m[3] * y + m[6],
    y: m[1] * x + m[4] * y + m[7]
  };
}

/**
 * 依父子階層計算每根骨骼的世界變換矩陣（作用於正規化 [0..1] 空間）
 */
export function computeBoneWorldMatrices(bones, pose, aspect) {
  const map = new Map();
  const matrices = [];

  for (let i = 0; i < bones.length; i++) {
    const b = bones[i];
    const p = pose[b.id] ?? { dx: 0, dy: 0, rot: 0 };
    // 旋轉時以等比例空間計算，避免長寬比拉伸
    const px = b.x * aspect;
    const py = b.y;
    const localIso = mat3PivotTransform(px, py, p.dx * aspect, p.dy, p.rot);
    const parentIso = b.parent ? map.get(b.parent) : mat3Identity();
    const worldIso = mat3Multiply(parentIso, localIso);
    map.set(b.id, worldIso);
    matrices.push(worldIso);
  }
  return matrices;
}

export function createRigRenderer(glCanvas, overlayCanvas, bones, computeWeights) {
  const gl = glCanvas.getContext('webgl2', { alpha: true, premultipliedAlpha: false });
  const ctx2d = overlayCanvas.getContext('2d');
  if (!gl) {
    throw new Error('瀏覽器不支援 WebGL2');
  }

  const vsSource = `#version 300 es
    in vec2 a_pos;
    in vec2 a_uv;
    in vec4 a_boneIdx;
    in vec4 a_boneW;

    uniform mat3 u_bones[8];
    uniform float u_aspect;
    uniform float u_zoom;

    out vec2 v_uv;

    void main() {
      vec3 isoPos = vec3(a_pos.x * u_aspect, a_pos.y, 1.0);
      vec2 skinned = vec2(0.0);
      for (int i = 0; i < 4; i++) {
        int idx = int(a_boneIdx[i] + 0.5);
        float w = a_boneW[i];
        vec3 p = u_bones[idx] * isoPos;
        skinned += p.xy * w;
      }
      // 轉回 [-1..1] NDC，y 軸朝上
      float nx = ((skinned.x / u_aspect) * 2.0 - 1.0) * u_zoom;
      float ny = (1.0 - skinned.y * 2.0) * u_zoom;
      gl_Position = vec4(nx, ny, 0.0, 1.0);
      v_uv = a_uv;
    }
  `;

  const fsSource = `#version 300 es
    precision mediump float;
    in vec2 v_uv;
    uniform sampler2D u_tex;
    out vec4 outColor;
    void main() {
      outColor = texture(u_tex, v_uv);
    }
  `;

  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(sh));
    }
    return sh;
  };

  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSource));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSource));
  gl.linkProgram(prog);
  gl.useProgram(prog);

  // 建立 48 x 72 網格
  const cols = 48;
  const rows = 72;
  const posArr = [];
  const uvArr = [];
  const idxArr = [];
  const wArr = [];
  const indices = [];

  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      posArr.push(u, v);
      uvArr.push(u, v);
      const bw = computeWeights(u, v);
      idxArr.push(...bw.indices);
      wArr.push(...bw.weights);
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tl = r * (cols + 1) + c;
      const tr = tl + 1;
      const bl = tl + (cols + 1);
      const br = bl + 1;
      indices.push(tl, bl, tr, tr, bl, br);
    }
  }

  const bindAttrib = (name, data, size) => {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, name);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  };

  bindAttrib('a_pos', posArr, 2);
  bindAttrib('a_uv', uvArr, 2);
  bindAttrib('a_boneIdx', idxArr, 4);
  bindAttrib('a_boneW', wArr, 4);

  const ebo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);

  const tex = gl.createTexture();
  let texReady = false;
  let imgAspect = 0.5;

  function setImage(img) {
    imgAspect = img.naturalWidth / img.naturalHeight;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    texReady = true;
  }

  const uAspectLoc = gl.getUniformLocation(prog, 'u_aspect');
  const uZoomLoc = gl.getUniformLocation(prog, 'u_zoom');
  const uBonesLoc = [];
  for (let i = 0; i < 8; i++) {
    uBonesLoc.push(gl.getUniformLocation(prog, `u_bones[${i}]`));
  }

  function render(pose, showBones = true) {
    if (!texReady) return;
    const w = glCanvas.width;
    const h = glCanvas.height;
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const canvasAspect = w / h;
    // 讓圖片依實際長寬比置中顯示於畫布
    const aspect = imgAspect;
    const zoom = 0.88;

    const matrices = computeBoneWorldMatrices(bones, pose, aspect);
    gl.uniform1f(uAspectLoc, aspect);
    gl.uniform1f(uZoomLoc, zoom);
    for (let i = 0; i < matrices.length; i++) {
      gl.uniformMatrix3fv(uBonesLoc[i], false, matrices[i]);
    }

    // 調整 viewport 符合圖片比例
    const drawW = Math.min(w, h * imgAspect);
    const drawH = drawW / imgAspect;
    const offX = (w - drawW) * 0.5;
    const offY = (h - drawH) * 0.5;
    gl.viewport(offX, offY, drawW, drawH);
    gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);

    // 繪製 2D 骨架覆蓋層
    ctx2d.clearRect(0, 0, w, h);
    if (!showBones) return;

    const toCanvas = (isoX, isoY) => {
      const u = isoX / aspect;
      const v = isoY;
      const nx = (u * 2 - 1) * zoom;
      const ny = (1 - v * 2) * zoom;
      return {
        x: offX + ((nx + 1) * 0.5) * drawW,
        y: offY + ((1 - ny) * 0.5) * drawH
      };
    };

    ctx2d.lineWidth = 2.5;
    bones.forEach((b, i) => {
      const m = matrices[i];
      const pStart = transformPoint(m, b.x * aspect, b.y);
      const pTip = transformPoint(m, b.tipX * aspect, b.tipY);
      const c1 = toCanvas(pStart.x, pStart.y);
      const c2 = toCanvas(pTip.x, pTip.y);

      ctx2d.strokeStyle = b.parent === null ? '#facc15' : '#38bdf8';
      ctx2d.beginPath();
      ctx2d.moveTo(c1.x, c1.y);
      ctx2d.lineTo(c2.x, c2.y);
      ctx2d.stroke();

      ctx2d.fillStyle = '#fef08a';
      ctx2d.beginPath();
      ctx2d.arc(c1.x, c1.y, 4.5, 0, Math.PI * 2);
      ctx2d.fill();

      ctx2d.fillStyle = '#0f172a';
      ctx2d.beginPath();
      ctx2d.arc(c1.x, c1.y, 2, 0, Math.PI * 2);
      ctx2d.fill();
    });
  }

  return { setImage, render };
}
