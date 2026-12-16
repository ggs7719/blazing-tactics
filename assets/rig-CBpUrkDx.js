import"./modulepreload-polyfill-B5Qt9EMX.js";const nt=[{id:"pelvis",name:"骨盆 (Root)",parent:null,x:.52,y:.44,tipX:.52,tipY:.36},{id:"torso",name:"軀幹",parent:"pelvis",x:.52,y:.4,tipX:.51,tipY:.17},{id:"head",name:"頭部",parent:"torso",x:.51,y:.16,tipX:.51,tipY:.03},{id:"armR",name:"持劍臂+長劍",parent:"torso",x:.33,y:.22,tipX:.14,tipY:.42},{id:"armL",name:"左臂",parent:"torso",x:.7,y:.22,tipX:.76,tipY:.52},{id:"legR",name:"右腿",parent:"pelvis",x:.42,y:.48,tipX:.36,tipY:.92},{id:"legL",name:"左腿",parent:"pelvis",x:.62,y:.48,tipX:.73,tipY:.95}];function d(e,n,o){const a=Math.max(0,Math.min(1,(o-e)/(n-e)));return a*a*(3-2*a)}function at(e,n){const o=new Array(7).fill(0),a=(1-d(.14,.19,n))*(1-d(.14,.24,Math.abs(e-.51)));o[2]=a;const t=(1-d(.21,.26,e))*d(.28,.33,n),r=(1-d(.28,.38,e))*d(.16,.21,n)*(1-d(.42,.5,n));o[3]=Math.max(t,r);const c=d(.64,.73,e)*d(.16,.21,n)*(1-d(.5,.58,n));o[4]=c;const g=d(.45,.53,n)*d(.22,.27,e),x=d(.47,.55,e);o[5]=g*(1-x),o[6]=g*x;const p=o[2]+o[3]+o[4]+o[5]+o[6],f=Math.max(0,1-p),y=1-d(.36,.48,n);o[1]=f*y,o[0]=f*(1-y);const R=o.map((v,E)=>({idx:E,val:v})).sort((v,E)=>E.val-v.val).slice(0,4),T=R.reduce((v,E)=>v+E.val,0)||1;return{indices:R.map(v=>v.idx),weights:R.map(v=>v.val/T)}}function rt(e,n){const o={pelvis:{dx:0,dy:0,rot:0},torso:{dx:0,dy:0,rot:0},head:{dx:0,dy:0,rot:0},armR:{dx:0,dy:0,rot:0},armL:{dx:0,dy:0,rot:0},legR:{dx:0,dy:0,rot:0},legL:{dx:0,dy:0,rot:0}};if(e==="idle"){const a=Math.sin(n*2.4),t=Math.sin(n*1.2);o.pelvis.dy=a*.006,o.torso.dy=a*.008,o.torso.rot=t*.025,o.head.rot=-t*.03+Math.sin(n*1.8)*.025,o.armR.rot=a*.035,o.armL.rot=-a*.045}else if(e==="walk"){const a=n*5.2,t=Math.sin(a),r=Math.abs(Math.cos(a));o.pelvis.dy=-r*.018,o.pelvis.dx=Math.sin(a*.5)*.008,o.torso.rot=.05+Math.cos(a)*.03,o.head.rot=-.04,o.legR.rot=t*.22,o.legL.rot=-t*.22,o.armR.rot=-t*.14+.06,o.armL.rot=t*.2}else if(e==="attack"){const a=n%1.4/1.4;if(a<.35){const t=a/.35;o.torso.rot=-.14*t,o.armR.rot=-.55*t,o.armL.rot=.25*t,o.head.rot=.08*t}else if(a<.55){const t=(a-.35)/.2;o.pelvis.dx=-.03*t,o.pelvis.dy=.015*t,o.torso.rot=-.14+.32*t,o.armR.rot=-.55+1.05*t,o.armL.rot=.25-.5*t,o.legR.rot=.12*t}else{const t=1-(a-.55)/.45;o.pelvis.dx=-.03*t,o.pelvis.dy=.015*t,o.torso.rot=.18*t,o.armR.rot=.5*t,o.armL.rot=-.25*t,o.legR.rot=.12*t}}else if(e==="hurt"){const a=n%1/1,t=a<.25?a/.25:Math.max(0,1-(a-.25)/.75);o.pelvis.dx=.03*t,o.pelvis.dy=.02*t,o.torso.rot=-.18*t,o.head.rot=-.22*t,o.armR.rot=-.25*t,o.armL.rot=.32*t,o.legR.rot=-.1*t,o.legL.rot=.1*t}return o}function st(){return[1,0,0,0,1,0,0,0,1]}function it(e,n){return[e[0]*n[0]+e[3]*n[1]+e[6]*n[2],e[1]*n[0]+e[4]*n[1]+e[7]*n[2],e[2]*n[0]+e[5]*n[1]+e[8]*n[2],e[0]*n[3]+e[3]*n[4]+e[6]*n[5],e[1]*n[3]+e[4]*n[4]+e[7]*n[5],e[2]*n[3]+e[5]*n[4]+e[8]*n[5],e[0]*n[6]+e[3]*n[7]+e[6]*n[8],e[1]*n[6]+e[4]*n[7]+e[7]*n[8],e[2]*n[6]+e[5]*n[7]+e[8]*n[8]]}function ct(e,n,o,a,t){const r=Math.cos(t),c=Math.sin(t),g=e+o-(r*e-c*n),x=n+a-(c*e+r*n);return[r,c,0,-c,r,0,g,x,1]}function q(e,n,o){return{x:e[0]*n+e[3]*o+e[6],y:e[1]*n+e[4]*o+e[7]}}function lt(e,n,o){const a=new Map,t=[];for(let r=0;r<e.length;r++){const c=e[r],g=n[c.id]??{dx:0,dy:0,rot:0},x=c.x*o,p=c.y,f=ct(x,p,g.dx*o,g.dy,g.rot),y=c.parent?a.get(c.parent):st(),R=it(y,f);a.set(c.id,R),t.push(R)}return t}function dt(e,n,o,a){const t=e.getContext("webgl2",{alpha:!0,premultipliedAlpha:!1}),r=n.getContext("2d");if(!t)throw new Error("瀏覽器不支援 WebGL2");const c=`#version 300 es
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
  `,g=`#version 300 es
    precision mediump float;
    in vec2 v_uv;
    uniform sampler2D u_tex;
    out vec4 outColor;
    void main() {
      outColor = texture(u_tex, v_uv);
    }
  `,x=(s,u)=>{const i=t.createShader(s);if(t.shaderSource(i,u),t.compileShader(i),!t.getShaderParameter(i,t.COMPILE_STATUS))throw new Error(t.getShaderInfoLog(i));return i},p=t.createProgram();t.attachShader(p,x(t.VERTEX_SHADER,c)),t.attachShader(p,x(t.FRAGMENT_SHADER,g)),t.linkProgram(p),t.useProgram(p);const f=48,y=72,R=[],T=[],v=[],E=[],D=[];for(let s=0;s<=y;s++){const u=s/y;for(let i=0;i<=f;i++){const m=i/f;R.push(m,u),T.push(m,u);const l=a(m,u);v.push(...l.indices),E.push(...l.weights)}}for(let s=0;s<y;s++)for(let u=0;u<f;u++){const i=s*(f+1)+u,m=i+1,l=i+(f+1),A=l+1;D.push(i,l,m,m,l,A)}const b=(s,u,i)=>{const m=t.createBuffer();t.bindBuffer(t.ARRAY_BUFFER,m),t.bufferData(t.ARRAY_BUFFER,new Float32Array(u),t.STATIC_DRAW);const l=t.getAttribLocation(p,s);t.enableVertexAttribArray(l),t.vertexAttribPointer(l,i,t.FLOAT,!1,0,0)};b("a_pos",R,2),b("a_uv",T,2),b("a_boneIdx",v,4),b("a_boneW",E,4);const J=t.createBuffer();t.bindBuffer(t.ELEMENT_ARRAY_BUFFER,J),t.bufferData(t.ELEMENT_ARRAY_BUFFER,new Uint16Array(D),t.STATIC_DRAW);const K=t.createTexture();let W=!1,I=.5;function Q(s){I=s.naturalWidth/s.naturalHeight,t.bindTexture(t.TEXTURE_2D,K),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MAG_FILTER,t.LINEAR),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,t.RGBA,t.UNSIGNED_BYTE,s),W=!0}const tt=t.getUniformLocation(p,"u_aspect"),et=t.getUniformLocation(p,"u_zoom"),Y=[];for(let s=0;s<8;s++)Y.push(t.getUniformLocation(p,`u_bones[${s}]`));function ot(s,u=!0){if(!W)return;const i=e.width,m=e.height;t.viewport(0,0,i,m),t.clearColor(0,0,0,0),t.clear(t.COLOR_BUFFER_BIT),t.enable(t.BLEND),t.blendFunc(t.SRC_ALPHA,t.ONE_MINUS_SRC_ALPHA);const l=I,A=.88,U=lt(o,s,l);t.uniform1f(tt,l),t.uniform1f(et,A);for(let h=0;h<U.length;h++)t.uniformMatrix3fv(Y[h],!1,U[h]);const P=Math.min(i,m*I),X=P/I,G=(i-P)*.5,H=(m-X)*.5;if(t.viewport(G,H,P,X),t.drawElements(t.TRIANGLES,D.length,t.UNSIGNED_SHORT,0),r.clearRect(0,0,i,m),!u)return;const O=(h,C)=>{const S=h/l,B=C,k=(S*2-1)*A,_=(1-B*2)*A;return{x:G+(k+1)*.5*P,y:H+(1-_)*.5*X}};r.lineWidth=2.5,o.forEach((h,C)=>{const S=U[C],B=q(S,h.x*l,h.y),k=q(S,h.tipX*l,h.tipY),_=O(B.x,B.y),z=O(k.x,k.y);r.strokeStyle=h.parent===null?"#facc15":"#38bdf8",r.beginPath(),r.moveTo(_.x,_.y),r.lineTo(z.x,z.y),r.stroke(),r.fillStyle="#fef08a",r.beginPath(),r.arc(_.x,_.y,4.5,0,Math.PI*2),r.fill(),r.fillStyle="#0f172a",r.beginPath(),r.arc(_.x,_.y,2,0,Math.PI*2),r.fill()})}return{setImage:Q,render:ot}}const ut=document.getElementById("rig-app");ut.innerHTML=`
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
`;const mt=document.getElementById("rig-stage"),w=document.getElementById("gl-canvas"),F=document.getElementById("bone-canvas"),V=document.getElementById("chk-bones");let M="idle",Z=!0;const L={torso:0,head:0,armR:0,armL:0,legR:0,legL:0},$=dt(w,F,nt,at);function j(){const e=mt.getBoundingClientRect(),n=Math.min(window.devicePixelRatio||1,2);w.width=Math.max(1,Math.floor(e.width*n)),w.height=Math.max(1,Math.floor(e.height*n)),F.width=w.width,F.height=w.height}window.addEventListener("resize",j);j();document.querySelectorAll("[data-preset]").forEach(e=>{e.addEventListener("click",()=>{M=e.dataset.preset,document.querySelectorAll("[data-preset]").forEach(n=>n.classList.remove("active")),e.classList.add("active")})});V.addEventListener("change",()=>{Z=V.checked});["torso","head","armR","armL","legR","legL"].forEach(e=>{const n=document.getElementById(`sl-${e}`),o=document.getElementById(`val-${e}`);n.addEventListener("input",()=>{var a;L[e]=Number(n.value),o.textContent=n.value,M!=="manual"&&(M="manual",document.querySelectorAll("[data-preset]").forEach(t=>t.classList.remove("active")),(a=document.querySelector('[data-preset="manual"]'))==null||a.classList.add("active"))})});const N=new Image;N.onload=()=>{$.setImage(N);const e=performance.now();function n(o){const a=(o-e)/1e3,t=M==="manual"?{pelvis:{dx:0,dy:0,rot:0},torso:{dx:0,dy:0,rot:L.torso*Math.PI/180},head:{dx:0,dy:0,rot:L.head*Math.PI/180},armR:{dx:0,dy:0,rot:L.armR*Math.PI/180},armL:{dx:0,dy:0,rot:L.armL*Math.PI/180},legR:{dx:0,dy:0,rot:L.legR*Math.PI/180},legL:{dx:0,dy:0,rot:L.legL*Math.PI/180}}:rt(M,a);$.render(t,Z),requestAnimationFrame(n)}requestAnimationFrame(n)};N.src="./assets/cut/lord-idle.webp";
