const $ = id => document.getElementById(id);
const canvas = document.querySelector('canvas');
const chromeUI = document.querySelector('.chrome');
const chapters = [
  [0, 'Río de la Plata'], [6, 'Costanera Sur'], [12, 'Puerto Madero'],
  [19, 'Puente de la Mujer'], [32, 'Casa Rosada'], [40, 'Plaza de Mayo'],
  [44, 'Avenida de Mayo'], [52, '9 de Julio'], [60, 'Obelisco'], [72, 'Buenos Aires']
];
for (const [i, [t, label]] of chapters.entries()) {
  $('chapters').add(new Option(String(i+1).padStart(2,'0')+'   '+label,t));
}

const clamp = (x,a,b) => Math.max(a, Math.min(x,b));
const unit = v => v.map(x => x / Math.hypot(...v));
const cross = ([a,b,c],[x,y,z]) => [b*z-c*y,c*x-a*z,a*y-b*x];
const query = new URLSearchParams(location.search);
let time = clamp(Number(query.get('t')) || 0, 0, 80);
let playing = !query.has('t') && !matchMedia('(prefers-reduced-motion: reduce)').matches;
let yaw = 0, pitch = 0, zoom = 1, lighting = 0, drag;
let dirty = true;
function seek(t) {
  time = clamp(t,0,80);
  yaw = pitch = 0;
  zoom = 1;
  dirty = true;
}
function play(value) {
  if (value && time >= 80) seek(0);
  playing = value;
  $('play').textContent = playing ? 'Ⅱ' : '▶';
  dirty = true;
}
function controls() {
  chromeUI.classList.toggle('hidden');
  chromeUI.inert = chromeUI.classList.contains('hidden');
}
$('hide').onclick = controls;
if (query.has('clean')) controls();
$('play').onclick = () => play(!playing);
$('light').onclick = () => {
  lighting = (lighting+1)%3;
  $('light').textContent = ['Auto light','Golden hour','Blue hour'][lighting];
  dirty = true;
};
$('seek').oninput = e => {play(false); seek(Number(e.target.value));};
$('chapters').onchange = e => seek(Number(e.target.value));
$('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
window.addEventListener('keydown', e => {
  if (e.code === 'KeyH') controls();
  if (e.target.matches('button,select,input')) return;
  if (e.code === 'Space') {e.preventDefault(); play(!playing);}
  if (e.key === 'ArrowRight') seek(time+2);
  if (e.key === 'ArrowLeft') seek(time-2);
  if (e.key === 'Home') seek(0);
  if (e.key === 'Escape') seek(time);
});
canvas.onpointerdown = e => {
  drag = [e.clientX,e.clientY,yaw,pitch];
  canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove = e => {
  if (!drag) return;
  const dx = e.clientX-drag[0], dy = e.clientY-drag[1];
  if (Math.abs(dx)+Math.abs(dy)<4) return;
  play(false);
  yaw = drag[2] - dx*0.005;
  pitch = drag[3] + dy*0.005;
};
canvas.onpointerup = e => {
  if (drag && Math.hypot(e.clientX-drag[0],e.clientY-drag[1])<4) {
    if (chromeUI.inert) controls(); else play(!playing);
  }
  drag = null;
};
canvas.onpointercancel = () => {drag=null;};
canvas.ondblclick = () => seek(time);
canvas.onwheel = e => {
  e.preventDefault();
  zoom = clamp(zoom * Math.exp(-0.001*e.deltaY),0.68,3.5);
  dirty = true;
};

function frameData() {
  const j = Math.min(scene.views.length-1,time*30);
  const a = scene.views[Math.floor(j)], b = scene.views[Math.ceil(j)];
  const [x,y,z,dx,dy,dz] = a.map((v,k)=>v+(b[k]-v)*(j%1));
  const angle = Math.atan2(dx,dz)+yaw;
  const tilt = clamp(Math.asin(clamp(dy,-1,1))+pitch,-1.5,1.5);
  const dir = [Math.sin(angle)*Math.cos(tilt),Math.sin(tilt),Math.cos(angle)*Math.cos(tilt)];
  const right = unit(cross(dir,[0,1,0]));
  const u = lighting ? lighting-1 : clamp((time-39)/32,0,1);
  const aspect = canvas.width/canvas.height;
  const lens = 0.46 / zoom * Math.max(1,Math.sqrt(1.22/aspect));
  return new Float32Array([x,y,z,aspect,...dir,lens,...right,time,...cross(right,dir),u*u*(3-2*u)]);
}

function fail(error) {
  play(false);
  console.error(error);
  $('status').textContent = 'WebGPU could not start. Open the file in a current WebGPU browser with hardware acceleration enabled. '+error.message;
}

async function start() {
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw new Error('No WebGPU adapter.');
  const device = await adapter.requestDevice();
  device.addEventListener('uncapturederror', e=>fail(e.error));
  device.lost.then(info=>fail(info));
  const ctx = canvas.getContext('webgpu');
  const format = navigator.gpu.getPreferredCanvasFormat();
  ctx.configure({device,format,alphaMode:'opaque'});
  const module = device.createShaderModule({code:shader});
  const info = await module.getCompilationInfo();
  const errors = info.messages.filter(m=>m.type==='error');
  if (errors.length) throw Error(errors.map(m=>m.lineNum+' '+m.message).join('\n'));
  const buffer = (data, usage) => {
    const buf = device.createBuffer({size:data.byteLength,usage:usage|GPUBufferUsage.COPY_DST});
    device.queue.writeBuffer(buf,0,data);
    return buf;
  };
  const frames = buffer(new Float32Array(16), GPUBufferUsage.UNIFORM);
  const meshes = scene.meshes.map(m=>({
    vertices:buffer(new Float32Array(m.points),GPUBufferUsage.VERTEX),
    indices:buffer(new Uint32Array(m.indices),GPUBufferUsage.INDEX),
    instances:buffer(Uint8Array.from(atob(m.instances),c=>c.charCodeAt(0)),GPUBufferUsage.VERTEX),
    count:m.count, elements:m.indices.length
  }));
  const buffers = [
    {arrayStride:12,attributes:[{shaderLocation:0,format:'float32x3',offset:0}]},
    {arrayStride:48,stepMode:'instance',attributes:[1,2,3].map((shaderLocation,i)=>({
      shaderLocation,format:'float32x4',offset:i*16
    }))}
  ];
  const depth = 'depth24plus';
  const samples = 4;
  function pipeline(vertex,fragment,count,output=format) {
    return device.createRenderPipeline({
      layout:'auto',vertex:{module,entryPoint:vertex,buffers:vertex==='plane'?[]:buffers},
      fragment:fragment ? {module,entryPoint:fragment,targets:[{format:output}]} : undefined,
      multisample:{count},
      depthStencil:{format:depth,depthWriteEnabled:vertex!=='plane',depthCompare:'less'}
    });
  }
  const shadow = pipeline('shadowVertex',null,1);
  const sky = pipeline('plane','reflectedSky',1);
  const reflected = pipeline('mirror','mirrorShade',1);
  const water = pipeline('plane','river',samples);
  const solid = pipeline('city','shade',samples);
  function group(pipe,resources) {
    return device.createBindGroup({layout:pipe.getBindGroupLayout(0),
      entries:resources.map(([binding, resource])=>({binding,resource}))});
  }
  function texture(width,height,fmt,count=1,read=false) {
    return device.createTexture({size:[width,height],format:fmt,sampleCount:count,
      usage:GPUTextureUsage.RENDER_ATTACHMENT | (read?GPUTextureUsage.TEXTURE_BINDING:0)});
  }
  const sampler = device.createSampler({magFilter:'linear',minFilter:'linear'});
  const map = texture(4096,4096,depth,1,true);
  const frame = [0,{buffer:frames}], shadows = [1,map.createView()];
  const bind = new Map([[shadow,group(shadow,[frame])],[sky,group(sky,[frame])],
    [reflected,group(reflected,[frame,shadows])],[solid,group(solid,[frame,shadows])]]);
  let targets = [];
  function resize() {
    targets.forEach(t=>t.destroy());
    const ratio = Math.min(2,devicePixelRatio,1920/innerWidth,1280/innerHeight);
    const w = canvas.width = Math.max(2,Math.round(innerWidth*ratio));
    const h = canvas.height = Math.max(2,Math.round(innerHeight*ratio));
    const rw = Math.ceil(w/2), rh = Math.ceil(h/2);
    targets = [texture(w,h,format,samples),texture(w,h,depth,samples),
               texture(rw,rh,format,1,true),texture(rw,rh,depth)];
    bind.set(water,group(water,[frame,[2,targets[2].createView()],[3,sampler]]));
    dirty = true;
  }
  resize();
  window.addEventListener('resize',resize);
  let first = true;
  function render() {
    device.queue.writeBuffer(frames,0,frameData());
    const encoder = device.createCommandEncoder();
    const [color,z,mirror,mz] = targets;
    function pass(pipeline,backdrop,depthTex,output,resolveTarget) {
      const render = encoder.beginRenderPass({
        colorAttachments:output?[{view:output.createView(),resolveTarget,loadOp:'clear',storeOp:resolveTarget?'discard':'store'}]:[],
        depthStencilAttachment:{view:depthTex.createView(),depthClearValue:1,depthLoadOp:'clear',depthStoreOp:output?'discard':'store'}
      });
      if (backdrop) {
        render.setPipeline(backdrop);
        render.setBindGroup(0,bind.get(backdrop));
        render.draw(3);
      }
      render.setPipeline(pipeline);
      render.setBindGroup(0,bind.get(pipeline));
      for (const mesh of meshes) {
        render.setVertexBuffer(0,mesh.vertices);
        render.setVertexBuffer(1,mesh.instances);
        render.setIndexBuffer(mesh.indices,'uint32');
        render.drawIndexed(mesh.elements,mesh.count);
      }
      render.end();
    }
    if (first) pass(shadow,null,map);
    pass(reflected,sky,mz,mirror);
    pass(solid,water,z,color,ctx.getCurrentTexture().createView());
    device.queue.submit([encoder.finish()]);
    first=false;
    const chapter = chapters.findLastIndex(([t])=>t<=time);
    $('number').textContent = String(chapter+1).padStart(2,'0');
    $('place').textContent = chapters[chapter][1];
    $('chapters').selectedIndex = chapter;
    $('seek').value=time;
    $('time').textContent=Math.floor(time/60)+':'+String(Math.floor(time%60)).padStart(2,'0')+' / 1:20';
    canvas.dataset.frame = String(time);
  }
  play(playing);
  $('status').textContent='';
  let previous = performance.now();
  function tick(now) {
    if (playing) {
      time=Math.min(80,time+Math.min(0.1,(now-previous)/1000));
      if (time>=80) play(false);
    }
    previous=now;
    if (dirty || playing) {render();dirty=false;}
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
start().catch(fail);
