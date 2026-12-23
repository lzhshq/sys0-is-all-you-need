import loadMujoco from '@mujoco/mujoco';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import './style.css';
import './guide.js';

const jointNames = Array.from({ length: 7 }, (_, index) => `fr3_joint${index + 1}`);
const radiansToDegrees = 180 / Math.PI;
const degreesToRadians = Math.PI / 180;
const viewport = document.querySelector('#viewport');
const jointControls = document.querySelector('#joint-controls');
const runtimeStatus = document.querySelector('#runtime-status');
const simulationTime = document.querySelector('#simulation-time');
const modelCounts = document.querySelector('#model-counts');
const errorPanel = document.querySelector('#error-panel');
const playButton = document.querySelector('#play-button');
const stepButton = document.querySelector('#step-button');
const resetButton = document.querySelector('#reset-button');

let mujoco;
let model;
let data;
let sceneDescription;
let cameraDescription;
let optionDescription;
let perturbDescription;
let jointAddresses = [];
let actuatorAddresses = [];
let renderParts = new Map();
let targetPositions = new Float64Array(7);
let isRunning = true;
let previousFrame = 0;
let simulationAccumulator = 0;
const simulationTimeStep = 0.002;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#11171b');
scene.add(new THREE.HemisphereLight(0xe5f0fa, 0x33383b, 2.2));
const keyLight = new THREE.DirectionalLight(0xffffff, 3.0);
keyLight.position.set(3.5, -4, 6);
scene.add(keyLight);
const fillLight = new THREE.DirectionalLight(0x9fc5e8, 1.3);
fillLight.position.set(-4, 2, 3);
scene.add(fillLight);
const floorGrid = new THREE.GridHelper(2, 20, 0x52616a, 0x283239);
floorGrid.rotation.x = Math.PI / 2;
floorGrid.position.z = -0.015;
scene.add(floorGrid);

let renderer;
let camera;
let controls;

function showRenderError(error) {
  const detail = error instanceof Error ? error.message : String(error);
  errorPanel.hidden = false;
  errorPanel.textContent = `WebGL 初始化失败：${detail}。请使用支持 WebGL 2 的桌面浏览器，并检查浏览器硬件加速和图形驱动。此页面不会切换到逐三角形 Canvas 绘制，因为该方式无法保证完整性和交互帧率。`;
  setStatus('WebGL 不可用', 'error');
}

function createRenderer() {
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  } catch (error) {
    showRenderError(error);
    throw error;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(viewport.clientWidth, viewport.clientHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = false;
  renderer.domElement.setAttribute('aria-label', 'FR3 三维仿真视图');
  viewport.replaceChildren(renderer.domElement);

  camera = new THREE.PerspectiveCamera(38, viewport.clientWidth / viewport.clientHeight, 0.01, 20);
  camera.up.set(0, 0, 1);
  camera.position.set(2.2, -2.5, 1.85);
  camera.lookAt(0, 0, 0.45);
  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0, 0.42);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.minDistance = 0.55;
  controls.maxDistance = 7;
  controls.update();
}

function buildMeshGeometry(meshId) {
  const vertexStart = model.mesh_vertadr[meshId];
  const vertexCount = model.mesh_vertnum[meshId];
  const faceStart = model.mesh_faceadr[meshId];
  const faceCount = model.mesh_facenum[meshId];
  const positions = model.mesh_vert.slice(vertexStart * 3, (vertexStart + vertexCount) * 3);
  const indices = model.mesh_face.slice(faceStart * 3, (faceStart + faceCount) * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(indices), 1));
  geometry.computeVertexNormals();
  return geometry;
}

function syncRenderParts() {
  mujoco.mjv_updateScene(
    model,
    data,
    optionDescription,
    perturbDescription,
    cameraDescription,
    mujoco.mjtCatBit.mjCAT_ALL.value,
    sceneDescription,
  );

  const visibleKeys = new Set();
  const geoms = sceneDescription.geoms;
  for (let sceneGeomId = 0; sceneGeomId < sceneDescription.ngeom; sceneGeomId += 1) {
    const geom = geoms.get(sceneGeomId);
    if (!geom) continue;
    try {
      if (geom.type !== mujoco.mjtGeom.mjGEOM_MESH.value || geom.dataid < 0) continue;
      // MuJoCo encodes mesh data IDs as 2 * meshId, reserving the odd ID
      // for the collision hull. Visual scene geoms use the even IDs.
      const meshId = Math.floor(geom.dataid / 2);
      const key = `${geom.objid}:${meshId}`;
      visibleKeys.add(key);
      let part = renderParts.get(key);
      if (!part) {
        const geometry = buildMeshGeometry(meshId);
        const material = new THREE.MeshStandardMaterial({
          color: new THREE.Color(geom.rgba[0], geom.rgba[1], geom.rgba[2]),
          roughness: 0.68,
          metalness: 0.02,
          side: THREE.DoubleSide,
        });
        part = new THREE.Mesh(geometry, material);
        part.matrixAutoUpdate = false;
        scene.add(part);
        renderParts.set(key, part);
      }
      const m = geom.mat;
      const p = geom.pos;
      part.matrix.set(
        m[0], m[1], m[2], p[0],
        m[3], m[4], m[5], p[1],
        m[6], m[7], m[8], p[2],
        0, 0, 0, 1,
      );
      part.matrixWorldNeedsUpdate = true;
    } finally {
      geom.delete();
    }
  }
  geoms.delete();

  for (const [key, part] of renderParts) {
    if (!visibleKeys.has(key)) part.visible = false;
    else part.visible = true;
  }
}

function createJointControl(name, index) {
  const joint = model.jnt(name);
  const actuator = model.actuator(name);
  const minimumDegrees = joint.range[0] * radiansToDegrees;
  const maximumDegrees = joint.range[1] * radiansToDegrees;
  const row = document.createElement('label');
  row.className = 'joint-row';
  row.htmlFor = `joint-${index + 1}`;

  const heading = document.createElement('span');
  heading.className = 'joint-label';
  heading.innerHTML = `<span>J${index + 1}</span><small>${name}</small>`;

  const slider = document.createElement('input');
  slider.id = `joint-${index + 1}`;
  slider.type = 'range';
  slider.min = minimumDegrees.toFixed(1);
  slider.max = maximumDegrees.toFixed(1);
  slider.step = '0.1';
  slider.value = (targetPositions[index] * radiansToDegrees).toFixed(1);
  slider.setAttribute('aria-label', `J${index + 1} 目标角度`);

  const value = document.createElement('output');
  value.className = 'joint-value';
  value.value = `${Number(slider.value).toFixed(1)}°`;
  value.textContent = value.value;

  slider.addEventListener('input', () => {
    targetPositions[index] = Number(slider.value) * degreesToRadians;
    value.value = `${Number(slider.value).toFixed(1)}°`;
    value.textContent = value.value;
    data.ctrl[actuator.id] = targetPositions[index];
  });

  row.append(heading, slider, value);
  return row;
}

function setStatus(message, state) {
  runtimeStatus.textContent = message;
  runtimeStatus.className = `status status-${state}`;
}

function updateReadouts() {
  simulationTime.textContent = `${data.time.toFixed(3)} s`;
  const current = jointAddresses.map((address) => data.qpos[address] * radiansToDegrees);
  document.querySelectorAll('.joint-row').forEach((row, index) => {
    row.dataset.current = `${current[index].toFixed(1)}°`;
  });
}

function resetSimulation() {
  const home = model.key('home');
  mujoco.mj_resetDataKeyframe(model, data, home.id);
  targetPositions = Float64Array.from(data.qpos);
  simulationAccumulator = 0;
  mujoco.mj_forward(model, data);
  document.querySelectorAll('.joint-row input').forEach((slider, index) => {
    slider.value = (targetPositions[index] * radiansToDegrees).toFixed(1);
    const output = slider.parentElement.querySelector('output');
    output.value = `${Number(slider.value).toFixed(1)}°`;
    output.textContent = output.value;
  });
  updateReadouts();
  syncRenderParts();
}

function advanceSimulation(deltaSeconds) {
  if (isRunning) {
    simulationAccumulator += Math.min(deltaSeconds, 0.05);
    while (simulationAccumulator >= simulationTimeStep) {
      actuatorAddresses.forEach((address, index) => {
        data.ctrl[address] = targetPositions[index];
      });
      mujoco.mj_step(model, data);
      simulationAccumulator -= simulationTimeStep;
    }
  }
  syncRenderParts();
  controls.update();
  renderer.render(scene, camera);
  updateReadouts();
}

function animate(timestamp) {
  requestAnimationFrame(animate);
  if (previousFrame === 0) previousFrame = timestamp;
  const deltaSeconds = (timestamp - previousFrame) / 1000;
  previousFrame = timestamp;
  advanceSimulation(deltaSeconds);
}

function resizeViewport() {
  if (!renderer || !camera) return;
  const width = viewport.clientWidth;
  const height = viewport.clientHeight;
  if (!width || !height) return;
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
}

async function initialize() {
  try {
    createRenderer();
    // GitHub project pages live below /<repository>/, so model assets must
    // resolve from Vite's configured base instead of the domain root.
    const assetUrl = (path) => new URL(`${import.meta.env.BASE_URL}${path}`, document.baseURI);
    const response = await fetch(assetUrl('fr3-browser.xml'));
    if (!response.ok) throw new Error(`模型读取失败（HTTP ${response.status}）`);
    const xml = await response.text();

    mujoco = await loadMujoco();
    const meshFiles = [...xml.matchAll(/<mesh\b[^>]*\bfile="([^"]+)"/g)].map((match) => match[1]);
    const vfs = new mujoco.MjVFS();
    try {
      await Promise.all(meshFiles.map(async (file) => {
        const assetResponse = await fetch(assetUrl(`assets/${file}`));
        if (!assetResponse.ok) throw new Error(`网格资源读取失败 ${file}（HTTP ${assetResponse.status}）`);
        vfs.addBuffer(`assets/${file}`, new Uint8Array(await assetResponse.arrayBuffer()));
      }));
      model = mujoco.MjModel.from_xml_string(xml, vfs);
    } finally {
      vfs.delete();
    }
    data = new mujoco.MjData(model);
    sceneDescription = new mujoco.MjvScene(model, 1000);
    cameraDescription = new mujoco.MjvCamera();
    optionDescription = new mujoco.MjvOption();
    perturbDescription = new mujoco.MjvPerturb();
    mujoco.mjv_defaultCamera(cameraDescription);
    mujoco.mjv_defaultOption(optionDescription);
    mujoco.mjv_defaultPerturb(perturbDescription);

    if (model.njnt !== 7 || model.nu !== 7 || model.nq !== 7) {
      throw new Error(`模型维度异常：njnt=${model.njnt}, nq=${model.nq}, nu=${model.nu}`);
    }

    jointAddresses = jointNames.map((name) => model.jnt(name).qposadr);
    actuatorAddresses = jointNames.map((name) => model.actuator(name).id);
    targetPositions = Float64Array.from(model.key('home').qpos);
    data.qpos.set(targetPositions);
    data.ctrl.set(targetPositions);
    mujoco.mj_forward(model, data);
    syncRenderParts();
    jointControls.replaceChildren(...jointNames.map(createJointControl));
    modelCounts.textContent = `${model.njnt} / ${model.nu}`;
    updateReadouts();
    renderer.render(scene, camera);

    playButton.disabled = false;
    stepButton.disabled = false;
    resetButton.disabled = false;
    setStatus(`FR3 已加载 · ${renderParts.size} 个网格实例 · WebGL`, 'ready');
    requestAnimationFrame(animate);
  } catch (error) {
    console.error(error);
    if (errorPanel.hidden) {
      errorPanel.hidden = false;
      errorPanel.textContent = error instanceof Error ? error.message : String(error);
      setStatus('加载失败', 'error');
    }
    jointControls.innerHTML = '<p class="muted">仿真初始化失败，请查看错误信息。</p>';
  }
}

playButton.addEventListener('click', () => {
  isRunning = !isRunning;
  playButton.textContent = isRunning ? '暂停仿真' : '继续仿真';
});

stepButton.addEventListener('click', () => {
  actuatorAddresses.forEach((address, index) => {
    data.ctrl[address] = targetPositions[index];
  });
  mujoco.mj_step(model, data);
  syncRenderParts();
  renderer.render(scene, camera);
  updateReadouts();
});

resetButton.addEventListener('click', resetSimulation);
new ResizeObserver(resizeViewport).observe(viewport);


initialize();
