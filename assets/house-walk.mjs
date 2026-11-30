import { Group, MathUtils, PerspectiveCamera, PointLight, SpotLight } from 'three';
import { createWalkLayout, walkStart } from './project60-walk-layout.mjs';

const keyActions = new Map([
  ['KeyW','forward'], ['ArrowUp','forward'], ['KeyS','backward'], ['ArrowDown','backward'],
  ['KeyA','left'], ['KeyD','right'], ['ArrowLeft','turnLeft'], ['ArrowRight','turnRight']
]);

export function createHouseWalk(host, canvas, model, scene, changeMode) {
  const layout = createWalkLayout(model);
  const camera = new PerspectiveCamera(68, 1, .045, 70);
  const lamps = new Group();
  const kitchen = new SpotLight('#fff0d7', 24, 7, 1.22, .8);
  kitchen.position.set(-3.57, 2.94, 1.16);
  kitchen.target.position.set(-3.5, .39, .75);
  kitchen.castShadow = true;
  kitchen.shadow.camera.near = .12;
  kitchen.shadow.normalBias = .012;
  kitchen.shadow.autoUpdate = false;
  kitchen.shadow.needsUpdate = true;
  const hall = new PointLight('#ffefd8', 8, 4.5);
  hall.position.set(.28, 2.90, .26);
  lamps.add(kitchen, kitchen.target, hall);
  lamps.visible = false;
  scene.add(lamps);
  const button = host.querySelector('[data-model-walk]');
  const overlay = host.querySelector('[data-walk-ui]');
  const help = overlay.querySelector('.walk-help');
  const previousLabel = canvas.getAttribute('aria-label');
  const listeners = new AbortController();
  const options = {signal:listeners.signal};
  const keys = new Set();
  const pad = new Map();
  let look;
  let active = false;
  let yaw, pitch;

  function aim() {
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
  }

  function move(side, forward, distance) {
    const length = Math.hypot(side, forward);
    if (!length) return;
    const dx = side * Math.cos(yaw) - forward * Math.sin(yaw);
    const dz = -side * Math.sin(yaw) - forward * Math.cos(yaw);
    layout.move(camera.position, dx * distance / length, dz * distance / length);
  }

  function step(action, distance) {
    move(Number(action === 'right') - Number(action === 'left'),
         Number(action === 'forward') - Number(action === 'backward'), distance);
  }

  function clearInputs() {
    keys.clear();
    pad.clear();
    look = null;
  }

  function start() {
    clearInputs();
    active = true;
    lamps.visible = true;
    yaw = walkStart.yaw;
    pitch = walkStart.pitch;
    camera.position.set(walkStart.x, walkStart.y, walkStart.z);
    aim();
    host.dataset.walking = 'true';
    overlay.hidden = false;
    button.setAttribute('aria-pressed','true');
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label','Прогулка по дому от первого лица');
    canvas.setAttribute('aria-describedby',help.id);
    changeMode(true);
    const stage = canvas.parentElement;
    const box = stage.getBoundingClientRect();
    if (box.bottom > innerHeight || box.top < 64) stage.scrollIntoView({block:'center', behavior:'instant'});
    canvas.focus({preventScroll:true});
  }

  function stop(returnFocus = false) {
    if (!active) return;
    active = false;
    lamps.visible = false;
    clearInputs();
    delete host.dataset.walking;
    overlay.hidden = true;
    button.setAttribute('aria-pressed','false');
    canvas.removeAttribute('tabindex');
    canvas.removeAttribute('aria-describedby');
    canvas.setAttribute('aria-label',previousLabel);
    changeMode(false);
    if (returnFocus) button.focus({preventScroll:true});
  }

  button.addEventListener('click', () => active ? stop(true) : start(), options);
  overlay.querySelector('[data-walk-exit]').addEventListener('click', () => stop(true), options);
  host.addEventListener('keydown', event => {
    if (!active || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      stop(true);
    } else if (keyActions.has(event.code)) {
      event.preventDefault();
      keys.add(event.code);
    }
  }, options);
  window.addEventListener('keyup', event => keys.delete(event.code), options);
  host.addEventListener('focusout', event => {
    if (!host.contains(event.relatedTarget)) clearInputs();
  }, options);
  window.addEventListener('blur', clearInputs, options);
  document.addEventListener('visibilitychange', clearInputs, options);

  canvas.addEventListener('pointerdown', event => {
    if (!active || look || event.button !== 0) return;
    canvas.focus({preventScroll:true});
    look = {id:event.pointerId, x:event.clientX, y:event.clientY};
    canvas.setPointerCapture(event.pointerId);
  }, options);
  canvas.addEventListener('pointermove', event => {
    if (!look || look.id !== event.pointerId) return;
    const sensitivity = 2.6 / Math.max(320, canvas.clientHeight);
    yaw -= (event.clientX - look.x) * sensitivity;
    pitch = MathUtils.clamp(pitch - (event.clientY - look.y) * sensitivity, -1.28, 1.28);
    look.x = event.clientX;
    look.y = event.clientY;
    aim();
  }, options);
  for (const end of ['lostpointercapture','pointercancel','pointerup']) {
    canvas.addEventListener(end, event => {
      if (look?.id === event.pointerId) look = null;
    }, options);
  }

  for (const arrow of overlay.querySelectorAll('[data-walk-move]')) {
    const action = arrow.dataset.walkMove;
    arrow.addEventListener('pointerdown', event => {
      if (!active || event.button !== 0) return;
      event.preventDefault();
      arrow.setPointerCapture(event.pointerId);
      pad.set(event.pointerId, action);
      step(action, .08);
    }, options);
    for (const end of ['lostpointercapture','pointercancel','pointerup']) {
      arrow.addEventListener(end, event => pad.delete(event.pointerId), options);
    }
    arrow.addEventListener('click', event => {
      if (active && event.detail === 0) step(action, .22);
    }, options);
  }

  function update(dt) {
    if (!keys.size && !pad.size) return;
    const actions = new Set(pad.values());
    for (const key of keys) actions.add(keyActions.get(key));
    const turn = Number(actions.has('turnLeft')) - Number(actions.has('turnRight'));
    if (turn) {
      yaw += turn * dt * 1.65;
      aim();
    }
    move(Number(actions.has('right')) - Number(actions.has('left')),
         Number(actions.has('forward')) - Number(actions.has('backward')), 1.75 * dt);
  }

  function resize(width, height) {
    camera.aspect = width / height;
    camera.fov = width > height ? 65 : 74;
    camera.updateProjectionMatrix();
  }

  resize(canvas.clientWidth, canvas.clientHeight);
  button.disabled = false;
  return {camera, get active() {return active;}, stop, clearInputs, update, resize,
    dispose() { clearInputs(); listeners.abort(); lamps.removeFromParent(); kitchen.dispose(); }};
}
