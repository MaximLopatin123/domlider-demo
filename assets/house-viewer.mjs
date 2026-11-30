import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// Small bounding boxes follow the hips and porch more closely than one box for the whole house.
// Their corners also bound every triangle from any orbit angle without scanning the mesh each frame.
function visibleOutline(root) {
  const cells = new Map();
  const bounds = new T.Box3();
  const point = new T.Vector3();
  root.traverseVisible(object => {
    if (!object.isMesh) return;
    const positions = object.geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(object.matrixWorld);
      bounds.expandByPoint(point);
      const key = Math.floor(point.x / 2.5) + ',' + Math.floor(point.y / 2.5) + ',' + Math.floor(point.z / 2.5);
      if (!cells.has(key)) cells.set(key, new T.Box3());
      cells.get(key).expandByPoint(point);
    }
  });
  const center = bounds.getCenter(new T.Vector3());
  const offsets = [];
  for (const cell of cells.values()) {
    for (const x of [cell.min.x, cell.max.x])
      for (const y of [cell.min.y, cell.max.y])
        for (const z of [cell.min.z, cell.max.z])
          offsets.push(new T.Vector3(x, y, z).sub(center));
  }
  return {center, offsets};
}

export function mountHouse(host) {
  const stage = host.querySelector('.model-stage');
  const canvas = stage.querySelector('canvas');
  const status = stage.querySelector('.model-loading');
  const walkButton = host.querySelector('[data-model-walk]');
  let walk;
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    status.textContent = '3D не поддерживается вашим браузером.';
    host.querySelectorAll('[data-model-view],[data-model-roof]').forEach(b => { b.disabled = true; });
    return;
  }

  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(34, 1, .1, 150);
  camera.position.set(15, 8, 23);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 2, 0);
  controls.enableDamping = true;
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.minPolarAngle = .1;
  controls.maxPolarAngle = Math.PI / 2 - .06;

  const touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  controls.enabled = !touch;
  canvas.style.touchAction = touch ? 'pan-y' : 'none';
  if (touch) host.querySelector('.model-hint').textContent = 'Проведите пальцем по модели, чтобы повернуть';

  const pmrem = new T.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, .07).texture;
  scene.environmentIntensity = .45;
  room.dispose();
  const sky = new T.HemisphereLight('#edf5ff', '#a89c84', 1.9);
  scene.add(sky);
  const sun = new T.DirectionalLight('#fff0d7', 3.1);
  sun.position.set(-8, 13, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 45 });
  sun.shadow.normalBias = .022;
  sun.shadow.bias = -.00015;
  scene.add(sun);
  const fill = new T.DirectionalLight('#dae6f4', .55);
  fill.position.set(10, 7, -10);
  scene.add(fill);
  const ground = new T.Mesh(new T.PlaneGeometry(70, 70), new T.ShadowMaterial({ opacity: .1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -.03;
  ground.receiveShadow = true;
  scene.add(ground);

  let roof;
  let goal;
  let visible = true;
  let alive = true;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const direction = host.dataset.viewDirection;
  const front = direction && new T.Vector3(...direction.split(' ').map(Number)).normalize();
  const views = {perspective: camera.position.clone(), top: new T.Vector3(0,31,.01)};
  const topDirection = new T.Vector3(0,1,.101).normalize();
  let outlines;
  let bounds;

  function frameHouse(direction, outline) {
    const right = new T.Vector3().crossVectors(camera.up, direction).normalize();
    const up = new T.Vector3().crossVectors(direction, right);
    const vertical = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    const horizontal = vertical * camera.aspect;
    let distance = 0;
    if (outline) {
      for (const offset of outline.offsets) {
        const plane = Math.max(Math.abs(offset.dot(right)) / (horizontal * .87), Math.abs(offset.dot(up)) / (vertical * .92));
        distance = Math.max(distance, offset.dot(direction) + plane);
      }
      return outline.center.clone().addScaledVector(direction, distance);
    }
    for (const x of [bounds.min.x,bounds.max.x]) {
      for (const y of [bounds.min.y,bounds.max.y]) {
        for (const z of [bounds.min.z,bounds.max.z]) {
          const offset = new T.Vector3(x,y,z).sub(controls.target);
          const plane = Math.max(Math.abs(offset.dot(right)) / horizontal, Math.abs(offset.dot(up)) / vertical);
          distance = Math.max(distance, offset.dot(direction) + plane * 1.13);
        }
      }
    }
    return controls.target.clone().addScaledVector(direction, distance);
  }

  function resize() {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    walk?.resize(w, h);
    if (bounds && !walk?.active) {
      const currentDirection = camera.position.clone().sub(controls.target).normalize();
      views.perspective = frameHouse(front, outlines?.closed);
      views.top = frameHouse(outlines ? topDirection : new T.Vector3(0,1,.1).normalize(), outlines?.open);
      camera.position.copy(frameHouse(currentDirection, outlines && (roof.visible ? outlines.closed : outlines.open)));
      goal = null;
      controls.update();
    }
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(stage);
  resize();

  const visibility = new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting;
    if (!visible) walk?.clearInputs();
  });
  visibility.observe(host);

  const yAxis = new T.Vector3(0, 1, 0);
  function rotateBy(step) {
    const offset = camera.position.clone().sub(controls.target);
    offset.applyAxisAngle(yAxis, -step * .012);
    camera.position.copy(controls.target).add(offset);
    goal = null;
    host.dataset.userDragged = 'true';
    controls.update();
  }

  // A horizontal touch gesture turns the house; a vertical gesture remains page scrolling.
  if (touch) {
    let drag = null;
    const finishDrag = (id, pointerEvent = null) => {
      if (!drag || id !== drag.id) return;
      if (pointerEvent && drag.active && canvas.hasPointerCapture(pointerEvent.pointerId)) canvas.releasePointerCapture(pointerEvent.pointerId);
      drag = null;
    };
    const startDrag = (id, x, y, kind) => {
      if (walk?.active || drag) return;
      drag = { id, x, y, lastX: x, active: false, kind };
    };
    const moveDrag = (id, x, y, event) => {
      if (walk?.active || !drag || id !== drag.id) return;
      const dx = x - drag.x;
      const dy = y - drag.y;
      if (!drag.active) {
        if (Math.abs(dy) > Math.abs(dx) + 5) { drag = null; return; }
        if (Math.abs(dx) < 7) return;
        drag.active = true;
        if (drag.kind === 'pointer') {
          try { canvas.setPointerCapture(id); } catch {}
        }
      }
      event.preventDefault();
      rotateBy(x - drag.lastX);
      drag.lastX = x;
    };
    canvas.addEventListener('pointerdown', event => {
      if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return;
      startDrag(event.pointerId, event.clientX, event.clientY, 'pointer');
    }, { passive: true });
    canvas.addEventListener('pointermove', event => {
      moveDrag(event.pointerId, event.clientX, event.clientY, event);
    }, { passive: false });
    canvas.addEventListener('pointerup', event => finishDrag(event.pointerId, event), { passive: true });
    canvas.addEventListener('pointercancel', event => finishDrag(event.pointerId, event), { passive: true });

    // Fallback for mobile WebViews that expose touch events without Pointer Events.
    canvas.addEventListener('touchstart', event => {
      const point = event.changedTouches[0];
      if (point) startDrag(point.identifier, point.clientX, point.clientY, 'touch');
    }, { passive: true });
    canvas.addEventListener('touchmove', event => {
      if (!drag || drag.kind !== 'touch') return;
      const point = [...event.changedTouches].find(item => item.identifier === drag.id);
      if (point) moveDrag(point.identifier, point.clientX, point.clientY, event);
    }, { passive: false });
    canvas.addEventListener('touchend', event => {
      const point = [...event.changedTouches].find(item => item.identifier === drag?.id);
      if (point) finishDrag(point.identifier);
    }, { passive: true });
    canvas.addEventListener('touchcancel', event => {
      const point = [...event.changedTouches].find(item => item.identifier === drag?.id);
      if (point) finishDrag(point.identifier);
    }, { passive: true });
  }

  new GLTFLoader().load(
    host.dataset.modelSrc,
    g => {
      if (!alive) return;
      scene.add(g.scene);
      const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      g.scene.traverse(object => {
        if (!object.isMesh) return;
        object.castShadow = true;
        object.receiveShadow = true;
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          if (material.map) material.map.anisotropy = anisotropy;
        }
      });
      roof = g.scene.getObjectByName('Roof');
      host.querySelector('[data-model-roof]').disabled = !roof;
      if (front) {
        bounds = new T.Box3().setFromObject(g.scene);
        if (host.hasAttribute('data-fit-geometry') && roof) {
          const closed = visibleOutline(g.scene);
          roof.visible = false;
          outlines = {closed, open:visibleOutline(g.scene)};
          roof.visible = true;
        }
        bounds.getCenter(controls.target);
        camera.position.copy(controls.target).add(front);
        resize();
      }
      stage.classList.add('ready');
      status.textContent = 'Модель загружена';
      host.dataset.modelLoaded = 'true';
      if (walkButton && roof) enableWalk(g.scene);
    },
    p => { if (p.total) status.textContent = `Загрузка 3D · ${Math.round(p.loaded / p.total * 100)}%`; },
    () => {
      status.textContent = 'Не удалось загрузить 3D. Обновите страницу.';
      host.querySelectorAll('[data-model-view],[data-model-roof]').forEach(b => { b.disabled = true; });
    }
  );

  async function enableWalk(model) {
    try {
      const {createHouseWalk} = await import('./house-walk.mjs');
      if (!alive) return;
      let previousRoof;
      walk = createHouseWalk(host, canvas, model, scene, active => {
        if (active) {
          previousRoof = roof.visible;
          roof.visible = true;
          goal = null;
        } else {
          roof.visible = previousRoof;
        }
        controls.enabled = !active && !touch;
        sky.intensity = active ? 1.25 : 1.9;
        canvas.style.touchAction = active || !touch ? 'none' : 'pan-y';
        const orbiting = !active && host.dataset.mediaMode === '3d';
        host.querySelector('[data-model-view]').setAttribute('aria-pressed', String(orbiting && roof.visible));
        host.querySelector('[data-model-roof]').setAttribute('aria-pressed', String(orbiting && !roof.visible));
        resize();
      });
    } catch {
      walkButton.disabled = true;
      walkButton.title = 'Не удалось загрузить прогулку. Обновите страницу.';
    }
  }

  function view(name) {
    if (outlines) {
      // Finish the previous drag's damped motion before jumping to a named view.
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = true;
      controls.target.copy((roof.visible ? outlines.closed : outlines.open).center);
    }
    goal = views[name].clone();
    host.querySelectorAll('[data-model-view]').forEach(b => { b.setAttribute('aria-pressed', String(b.dataset.modelView === name)); });
  }
  host.querySelectorAll('[data-model-view]').forEach(button => button.addEventListener('click', () => {
    walk?.stop();
    if (roof && !roof.visible) {
      roof.visible = true;
      host.querySelector('[data-model-roof]').setAttribute('aria-pressed', 'false');
    }
    view(button.dataset.modelView);
  }));
  host.querySelector('[data-model-roof]').addEventListener('click', event => {
    if (!roof) return;
    const fromWalk = walk?.active;
    walk?.stop();
    roof.visible = !fromWalk && event.currentTarget.getAttribute('aria-pressed') === 'true';
    event.currentTarget.setAttribute('aria-pressed', String(!roof.visible));
    view(roof.visible ? 'perspective' : 'top');
  });
  host.querySelectorAll('[data-model-media]').forEach(button => button.addEventListener('click', () => walk?.stop()));
  controls.addEventListener('start', () => { goal = null; });

  const timer = new T.Clock();
  renderer.setAnimationLoop(() => {
    const elapsed = timer.getDelta();
    if (!visible || document.hidden || host.dataset.mediaMode !== '3d') return;
    if (walk?.active) {
      walk.update(Math.min(elapsed, .12));
      renderer.render(scene, walk.camera);
      return;
    }
    if (goal) {
      camera.position.lerp(goal, reduced ? 1 : .12);
      if (camera.position.distanceTo(goal) < .02) goal = null;
    }
    controls.update();
    if (outlines) {
      const direction = camera.position.clone().sub(controls.target).normalize();
      camera.position.copy(frameHouse(direction, roof.visible ? outlines.closed : outlines.open));
    }
    renderer.render(scene, camera);
  });

  addEventListener('pagehide', event => {
    if (event.persisted) return;
    alive = false;
    renderer.setAnimationLoop(null);
    walk?.dispose();
    controls.dispose();
    resizeObserver.disconnect();
    visibility.disconnect();
    renderer.dispose();
  });
}
