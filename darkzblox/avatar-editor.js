const MODEL_URL = './assets/avatar/roblox-bacon-hair.glb';
const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.module.js';
const LOADER_URL = 'https://cdn.jsdelivr.net/npm/three@0.188.0/examples/jsm/loaders/GLTFLoader.js';
const $ = (s) => document.querySelector(s);
let renderer, scene, camera, model, mixer, frame = 0, active = false, raf = 0, last = 0;
let rotation = 0, dragging = false, pointerX = 0, zoom = 1, baseCameraZ = 4.8;
let modelBaseY = 0;
const status = (message, error = false) => { const el = $('#avatar-stage-status'); if (el) { el.textContent = message; el.classList.toggle('is-error', error); el.hidden = !error && message.includes('PRONTO'); } };
async function applyLegacyDiffuseTexture(THREE, root) {
  // This Bacon Hair GLB stores its colors in KHR_materials_pbrSpecularGlossiness.
  // Three r188 reports that legacy extension as unknown, so restore its embedded diffuse atlas.
  const response = await fetch(MODEL_URL, { cache: 'force-cache' });
  if (!response.ok) throw new Error(`GLB HTTP ${response.status}`);
  const buffer = await response.arrayBuffer();
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== 0x46546c67) throw new Error('GLB header inválido');
  const jsonLength = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)).replace(/\0+$/, '').trim());
  const image = json.images?.[0];
  const bufferView = image && json.bufferViews?.[image.bufferView];
  if (!bufferView) return;
  const binaryHeader = 20 + jsonLength;
  const binaryLength = view.getUint32(binaryHeader, true);
  const binaryStart = binaryHeader + 8;
  const bytes = new Uint8Array(buffer, binaryStart + (bufferView.byteOffset || 0), bufferView.byteLength);
  const blobUrl = URL.createObjectURL(new Blob([bytes], { type: image.mimeType || 'image/png' }));
  try {
    const texture = await new THREE.TextureLoader().loadAsync(blobUrl);
    texture.flipY = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const material of materials) {
        material.map = texture;
        material.color?.set(0xffffff);
        material.side = THREE.DoubleSide;
        material.needsUpdate = true;
      }
    });
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}
function fitModel() {
  if (!model || !camera) return;
  const T = window.__darkzThree;
  // GLB is a skinned character: compute each skinned mesh bounds from its bind pose
  // before fitting, otherwise Box3 may see only tiny unskinned geometry bounds.
  model.updateMatrixWorld(true);
  model.traverse((obj) => {
    if (obj.isSkinnedMesh) {
      obj.skeleton?.update();
      obj.computeBoundingBox?.();
      obj.computeBoundingSphere?.();
    }
  });
  model.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(model);
  const size = box.getSize(new T.Vector3());
  const center = box.getCenter(new T.Vector3());
  const height = Math.max(size.y, size.x, size.z, 0.01);
  // Normalize the complete character and place its feet on the stage floor.
  model.position.set(0, 0, 0);
  model.scale.setScalar(2.15 / height);
  model.updateMatrixWorld(true);
  const scaledBox = new T.Box3().setFromObject(model);
  const scaledCenter = scaledBox.getCenter(new T.Vector3());
  model.position.x -= scaledCenter.x;
  model.position.z -= scaledCenter.z;
  model.position.y -= scaledBox.min.y + 1.02;
  modelBaseY = model.position.y;
  model.updateMatrixWorld(true);
  const fov = camera.fov * Math.PI / 180;
  baseCameraZ = (2.15 / 2) / Math.tan(fov / 2) * 1.45;
  camera.position.set(0, 0.02, baseCameraZ);
  camera.near = 0.01;
  camera.far = 100;
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
}function resize() {
  const host = $('#avatar-canvas-wrap');
  if (!host || !renderer || !camera) return;
  const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
function animate(time = 0) {
  if (!active) return;
  raf = requestAnimationFrame(animate);
  const delta = Math.min((time - (last || time)) / 1000, 0.05);
  last = time;
  if (mixer) mixer.update(delta);
  if (model && !dragging) rotation += delta * 0.16;
  if (model) model.rotation.y = rotation;
  if (camera) camera.position.z = baseCameraZ / zoom;
  renderer.render(scene, camera);
}
async function start() {
  const host = $('#avatar-canvas-wrap');
  if (!host || renderer) { active = true; if (!raf) animate(); resize(); return; }
  try {
    status('Carregando personagem 3Dâ€¦');
    const [THREE, loaderModule] = await Promise.all([import(THREE_URL), import(LOADER_URL)]);
    window.__darkzThree = THREE;
    const { GLTFLoader } = loaderModule;
    scene = new THREE.Scene();
    scene.background = new THREE.Color('#202522');
    scene.fog = new THREE.Fog('#202522', 7, 18);
    camera = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
    renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    host.replaceChildren(renderer.domElement);
    scene.add(new THREE.HemisphereLight(0xe7f3e9, 0x343b36, 2.0));
    const key = new THREE.DirectionalLight(0xffffff, 2.3); key.position.set(3, 5, 4); scene.add(key);
    const rim = new THREE.DirectionalLight(0x7bffad, 1.1); rim.position.set(-4, 2, -3); scene.add(rim);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.55, 48), new THREE.MeshStandardMaterial({ color: '#303b34', roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -1.04; scene.add(floor);
    const grid = new THREE.GridHelper(5, 20, 0x43574a, 0x303b34); grid.position.y = -1.035; scene.add(grid);
    const gltf = await new GLTFLoader().loadAsync(MODEL_URL);
    model = gltf.scene;
    await applyLegacyDiffuseTexture(THREE, model);
    model.traverse((obj) => { if (obj.isMesh) { obj.frustumCulled = false; if (obj.material) { obj.material.side = THREE.DoubleSide; } } });
    scene.add(model);
    // Keep the first frame stable while fitting; play the rig only after its bounds are known.
    if (gltf.animations?.length) { mixer = new THREE.AnimationMixer(model); const action = mixer.clipAction(gltf.animations[0]); action.play(); mixer.update(0); }
    fitModel(); resize();
    status('BACON HAIR â€¢ PERSONAGEM 3D PRONTO');
    active = true; animate();
  } catch (err) {
    console.error('[DARKZ Avatar]', err);
    status('NÃ£o foi possÃ­vel carregar o modelo 3D. Verifique WebGL e conexÃ£o.', true);
    const fallback = document.createElement('div'); fallback.className = 'avatar-model-fallback'; fallback.textContent = '3D indisponÃ­vel'; host.replaceChildren(fallback);
  }
}
function activate() { active = true; start(); }
function deactivate() { active = false; cancelAnimationFrame(raf); raf = 0; }
function init() {
  const wrap = $('#avatar-canvas-wrap'); if (!wrap) return;
  $('#avatar-category-list')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-avatar-category]'); if (!button) return;
    document.querySelectorAll('[data-avatar-category]').forEach((el) => el.classList.toggle('active', el === button));
    const category = button.dataset.avatarCategory;
    const item = $('#avatar-bacon-item');
    const empty = $('#avatar-category-empty');
    const show = category === 'all' || category === 'hair';
    item.hidden = !show; empty.hidden = show;
    if (!show) empty.textContent = `Ainda nÃ£o hÃ¡ itens de ${button.textContent.trim().toLowerCase()} no inventÃ¡rio.`;
  });
  $('#avatar-item-search')?.addEventListener('input', (event) => { const card = $('#avatar-bacon-item'); if (card) card.hidden = !'bacon hair'.includes(event.target.value.trim().toLowerCase()); });
  $('#avatar-bacon-item')?.addEventListener('click', () => {
    $('#avatar-bacon-item').classList.add('is-equipped');
    $('#avatar-equipped-label').textContent = 'Equipado';
    status('BACON HAIR â€¢ EQUIPADO');
  });
  wrap.addEventListener('pointerdown', (event) => { dragging = true; pointerX = event.clientX; wrap.setPointerCapture?.(event.pointerId); });
  wrap.addEventListener('pointermove', (event) => { if (!dragging || !model) return; rotation += (event.clientX - pointerX) * 0.012; pointerX = event.clientX; });
  const stop = () => { dragging = false; }; wrap.addEventListener('pointerup', stop); wrap.addEventListener('pointercancel', stop); wrap.addEventListener('pointerleave', stop);
  wrap.addEventListener('wheel', (event) => { event.preventDefault(); zoom = Math.max(0.78, Math.min(1.4, zoom + (event.deltaY < 0 ? 0.06 : -0.06))); }, { passive: false });
  $('#avatar-rotate-left')?.addEventListener('click', () => { rotation -= Math.PI / 4; if (model) model.rotation.y = rotation; });
  $('#avatar-rotate-right')?.addEventListener('click', () => { rotation += Math.PI / 4; if (model) model.rotation.y = rotation; });
  $('#avatar-reset-view')?.addEventListener('click', () => { rotation = 0; zoom = 1; if (model) model.rotation.y = 0; });
  window.addEventListener('resize', resize);
  if (location.hash === '#avatar') activate();
}
window.darkzAvatarEditor = { activate, deactivate };
document.addEventListener('DOMContentLoaded', init, { once: true });




