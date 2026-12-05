// A box of the scene that takes part in the teleport rules.
// Its size and position come from the HTML element itself.
AFRAME.registerComponent('obstacle', {
  schema: {
    type: { oneOf: ['ground', 'stone', 'sink', 'wall', 'solid', 'bridge'], default: 'solid' },
    zone: { default: '' },
    enabled: { default: true },
  },

  update() {
    if (this.box) this.box.active = this.data.enabled;
  },

  measure() {
    const { width, height, depth } = this.el.components.geometry.data;
    const p = new AFRAME.THREE.Vector3();
    this.el.object3D.getWorldPosition(p);
    this.box = {
      el: this.el,
      kind: this.data.type,
      zone: this.data.zone,
      active: this.data.enabled,
      x0: p.x - width / 2, x1: p.x + width / 2,
      y0: p.y - height / 2, y1: p.y + height / 2,
      z0: p.z - depth / 2, z1: p.z + depth / 2,
    };
    return this.box;
  },
});

// A physical button that restores the power. It is only clickable from close by.
AFRAME.registerComponent('power-switch', {
  schema: {
    target: { type: 'selector' },
    reach: { default: 2 },
  },

  init() {
    this.reachable = false;
    this.el.addEventListener('click', () => {
      if (!this.reachable) return;
      const locomotion = this.el.sceneEl.components.locomotion;
      locomotion.powerOn(this.data.target);
      this.setReachable(false);
      locomotion.setGoal(this.el.dataset.goal);
    });
  },

  // called after every teleport with the new position of the player
  near(feet) {
    const p = this.el.object3D.getWorldPosition(new AFRAME.THREE.Vector3());
    const close = Math.hypot(p.x - feet.x, p.z - feet.z) < this.data.reach;
    const level = p.y > feet.y && p.y - feet.y < 2;
    this.setReachable(close && level && !this.el.sceneEl.components.locomotion.opened);
  },

  setReachable(reachable) {
    if (reachable === this.reachable) return;
    this.reachable = reachable;
    this.el.classList.toggle('clickable', reachable);
    this.el.sceneEl.components.raycaster.refreshObjects();
  },
});

AFRAME.registerComponent('locomotion', {
  schema: {
    good: { type: 'color', default: '#2ee6c5' },
    bad: { type: 'color', default: '#ff4d3d' },
    range: { default: 7 },
    maxRise: { default: 1.25 },
    pad: { type: 'selector' },
    padRadius: { default: 1.3 },
    kioskReach: { default: 2.6 },
    // left stick sideways: 'smooth' turns for as long as it is held, 'snap' jumps 45 degrees
    turn: { oneOf: ['smooth', 'snap'], default: 'smooth' },
    turnSpeed: { default: 90 }, // degrees per second with the stick all the way
    // right stick: forward moves the arc away, back brings it closer, letting go teleports
    reachStart: { default: 3 }, // metres at which the arc appears
    reachSpeed: { default: 3 }, // metres per second with the stick all the way
    releaseDelay: { default: 250 }, // ms at the centre before it counts as let go
  },

  init() {
    const scene = this.el;
    World.RULES.range = this.data.range;
    World.RULES.maxRise = this.data.maxRise;
    this.raycaster = new AFRAME.THREE.Raycaster();
    this.mouse = new AFRAME.THREE.Vector2();
    this.mouseInside = false;
    this.press = null;
    this.pending = null;
    this.busy = false;
    if (scene.hasLoaded) this.setup();
    else scene.addEventListener('loaded', () => this.setup(), { once: true });
  },

  setup() {
    const scene = this.el;
    const find = (selector) => scene.querySelector(selector);
    this.rig = find('#rig');
    this.head = find('#head');
    this.veil = find('#veil');
    this.toast = find('#toast');
    this.sfx = find('#sfx');
    this.dots = find('#dots');
    this.marker = find('#marker');
    this.label = find('#aim-label');
    this.feet = this.rig.object3D.position.clone();
    scene.object3D.updateMatrixWorld(true);
    this.boxes = [...scene.querySelectorAll('[obstacle]')].map((el) => el.components.obstacle.measure());

    this.veil.addEventListener('animationcomplete__out', () => {
      this.veil.object3D.visible = true;
      this.arrive(this.pending);
      this.pending = null;
      this.veil.emit('unblink', null, false);
    });
    this.veil.addEventListener('animationcomplete__in', () => {
      this.veil.object3D.visible = false;
      this.busy = false;
    });

    // the fade and the messages are drawn over everything, also in the headset
    const onTop = (el, order) => {
      const apply = () => el.object3D.traverse((o) => {
        if (!o.material) return;
        o.material.depthTest = false;
        o.renderOrder = order;
      });
      apply();
      el.addEventListener('textfontset', apply);
    };
    onTop(this.toast, 40);
    onTop(this.toast.querySelector('.msg'), 41);
    onTop(this.veil, 50);

    scene.addEventListener('enter-vr', () => {
      scene.setAttribute('raycaster', 'enabled', false);
      this.say(this.goal || this.toast.querySelector('.msg').getAttribute('text').value, 9000);
    });
    scene.addEventListener('exit-vr', () => scene.setAttribute('raycaster', 'enabled', true));

    this.bindMouse(scene.canvas);
    this.ready = true;
    this.say(this.toast.querySelector('.msg').getAttribute('text').value, 9000);
  },

  say(message, ms) {
    this.toast.querySelector('.msg').setAttribute('text', 'value', message);
    this.toast.object3D.visible = true;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { this.toast.object3D.visible = false; }, ms);
  },

  setGoal(goal) {
    if (!goal || goal === this.goal) return;
    this.goal = goal;
    this.say(goal, 7000);
  },

  headPosition() {
    this.head.object3D.updateWorldMatrix(true, false);
    return new AFRAME.THREE.Vector3().setFromMatrixPosition(this.head.object3D.matrixWorld);
  },

  playerFeet() {
    const head = this.headPosition();
    return { x: head.x, y: this.feet.y, z: head.z, head };
  },

  aimFromRay(origin, direction) {
    return World.ballistic(origin, direction, this.playerFeet(), this.boxes);
  },

  // arc to the point at a chosen number of metres, towards where the controller points
  aimAtDistance(origin, direction, metres) {
    const feet = this.playerFeet();
    const blocked = World.firstHit(feet.head, origin, this.boxes);
    if (blocked && ['wall', 'solid'].includes(blocked.box.kind)) {
      return { valid: false, reason: 'Blocked', point: blocked.point, path: [blocked.point] };
    }
    const flat = Math.hypot(direction.x, direction.z) || 1;
    const x = feet.x + (direction.x / flat) * metres;
    const z = feet.z + (direction.z / flat) * metres;
    // whatever is seen from above at that distance: a surface, the top of a wall or the water
    const hit = World.firstHit({ x, y: feet.y + 6, z }, { x, y: World.RULES.water, z }, this.boxes);
    return World.lob(origin, hit ? hit.point : { x, y: World.RULES.water, z }, feet, this.boxes);
  },

  aimFromMouse() {
    const THREE = AFRAME.THREE;
    const camera = this.el.camera;
    this.raycaster.setFromCamera(this.mouse, camera);
    const { origin, direction } = this.raycaster.ray;
    const far = origin.clone().addScaledVector(direction, 60);
    const hit = World.firstHit(origin, far, this.boxes);
    let target = hit && hit.point;
    if (!target) {
      if (direction.y >= -0.01) return null;
      target = origin.clone().addScaledVector(direction, (World.RULES.water - origin.y) / direction.y);
    }
    const feet = this.playerFeet();
    const hand = new THREE.Vector3(0.22, -0.4, -0.35).applyQuaternion(camera.getWorldQuaternion(new THREE.Quaternion())).add(origin);
    const result = World.lob(hand, target, feet, this.boxes);
    if (result.reason === 'Blocked' && Math.hypot(target.x - feet.x, target.z - feet.z) > World.RULES.range) {
      result.reason = 'Too far';
    }
    return result;
  },

  drawAim(result, time) {
    if (!result) return this.hideAim();
    const color = result.valid ? this.data.good : this.data.bad;
    if (color !== this.color) {
      this.color = color;
      this.el.querySelectorAll('#dots > *, .tint').forEach((el) => el.setAttribute('material', 'color', color));
    }

    // spread the dots of #dots along the arc
    const path = result.path;
    const lengths = [0];
    for (let i = 1; i < path.length; i++) {
      lengths.push(lengths[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y, path[i].z - path[i - 1].z));
    }
    const total = lengths[lengths.length - 1];
    const dots = this.dots.children;
    const gap = Math.max(0.16, total / dots.length);
    let s = 0.12 + ((time / 600) % 1) * gap;
    let segment = 1;
    for (const dot of dots) {
      dot.object3D.visible = s < total;
      if (s < total) {
        while (lengths[segment] < s) segment++;
        const a = path[segment - 1];
        const b = path[segment];
        const u = (s - lengths[segment - 1]) / (lengths[segment] - lengths[segment - 1] || 1);
        dot.object3D.position.set(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, a.z + (b.z - a.z) * u);
        dot.object3D.scale.setScalar(Math.min(1, 0.12 + s / 4.5));
      }
      s += gap;
    }
    this.dots.object3D.visible = true;

    const p = result.point;
    const head = this.headPosition();
    const yaw = result.valid ? this.heading(result) : null;
    this.marker.object3D.position.set(p.x, p.y, p.z);
    // the arrow of the target shows where the user will be facing after landing
    this.marker.object3D.rotation.y = yaw === null ? this.headYaw() : yaw;
    this.marker.object3D.visible = true;
    this.marker.querySelector('#marker-ok').object3D.visible = result.valid;
    this.marker.querySelector('#marker-no').object3D.visible = !result.valid;

    const distance = Math.hypot(p.x - head.x, p.z - head.z);
    let message = result.valid ? `Teleport  ${distance.toFixed(1)} m` : result.reason;
    if (!result.valid && result.metres) message += `  ${result.metres.toFixed(1)} m`;
    const text = this.label.querySelector('.msg');
    if (text.getAttribute('text').value !== message) text.setAttribute('text', 'value', message);
    const label = this.label.object3D;
    const scale = Math.max(0.55, Math.min(2, head.distanceTo(this.marker.object3D.position) / 3.5));
    label.scale.setScalar(scale);
    label.position.set(p.x, p.y + 0.95 + 0.08 * scale, p.z);
    label.lookAt(head);
    label.visible = true;
    // always drawn on top, so that signs and walls never hide the reason
    label.traverse((o) => {
      if (!o.material) return;
      o.material.depthTest = false;
      o.renderOrder = o.el === text ? 21 : 20;
    });
  },

  hideAim() {
    this.dots.object3D.visible = false;
    this.marker.object3D.visible = false;
    this.label.object3D.visible = false;
  },

  commit(result) {
    if (!result || this.busy) return false;
    if (!result.valid) {
      this.sfx.emit('deny');
      this.say(`Cannot teleport there: ${result.reason.toLowerCase()}`, 2200);
      return false;
    }
    this.pending = result;
    this.busy = true;
    this.sfx.emit('teleport');
    this.veil.object3D.visible = true;
    this.veil.emit('blink', null, false);
    return true;
  },

  placeHeadAt(point) {
    const rig = this.rig.object3D;
    const head = this.headPosition();
    rig.position.x += point.x - head.x;
    rig.position.z += point.z - head.z;
    rig.position.y = point.y;
    this.feet.set(point.x, point.y, point.z);
    rig.updateMatrixWorld(true);
  },

  // rotates around the head, so the user stays in the same place
  turn(angle) {
    const head = this.headPosition();
    const keep = { x: head.x, y: this.feet.y, z: head.z };
    this.rig.object3D.rotation.y += angle;
    this.rig.object3D.updateMatrixWorld(true);
    this.placeHeadAt(keep);
  },

  headYaw() {
    const q = this.head.object3D.getWorldQuaternion(new AFRAME.THREE.Quaternion());
    return new AFRAME.THREE.Euler().setFromQuaternion(q, 'YXZ').y;
  },

  onPad(result) {
    const pad = this.data.pad.object3D.position;
    return result.surface.zone === 'gallery' && Math.hypot(result.point.x - pad.x, result.point.z - pad.z) < this.data.padRadius;
  },

  // Direction to face after landing (0 = towards -z), or null to keep the current one: only the pad
  // and "data-face" surfaces turn the user to what is there.
  heading(result) {
    const surface = result.surface.el;
    const lookAtIt = this.onPad(result) || (surface.dataset.face !== undefined && !this.opened);
    return lookAtIt ? 0 : null;
  },

  face(yaw) {
    if (this.el.is('vr-mode')) {
      this.turn(yaw - this.headYaw());
      return;
    }
    const look = this.head.components['look-controls'];
    this.rig.object3D.rotation.y = 0;
    look.yawObject.rotation.y = yaw;
    look.pitchObject.rotation.x = -0.26;
    this.head.object3D.rotation.set(-0.26, yaw, 0);
  },

  // Restores the power and enables the obstacle given (the bridge). What changes on screen is
  // declared in the HTML: every .on-power element receives the "power" event.
  powerOn(target) {
    if (this.opened) return;
    target.setAttribute('obstacle', 'enabled', true);
    this.el.querySelectorAll('.on-power').forEach((el) => el.emit('power', null, false));
    this.opened = true;
    this.sfx.emit('bridge');
  },

  arrive(result) {
    const pad = this.data.pad;
    const centre = pad.object3D.position;
    const surface = result.surface.el;
    let point = result.point;
    const onPad = this.onPad(result);
    if (onPad) point = { x: centre.x, y: result.point.y, z: centre.z };
    else if (surface.dataset.snap) point = AFRAME.utils.coordinates.parse(surface.dataset.snap);
    const yaw = this.heading(result);
    if (yaw !== null) this.face(yaw);
    this.placeHeadAt(point);
    this.el.querySelectorAll('[power-switch]').forEach((el) => el.components['power-switch'].near(point));

    const goal = onPad ? pad.dataset.goal : (this.opened && surface.dataset.goalOpen) || surface.dataset.goal;
    this.setGoal(goal);
    this.el.querySelector('#gallery').components.viewer.setReachable(Math.hypot(point.x - centre.x, point.z - centre.z) < this.data.kioskReach);
  },

  // Mouse: the buttons are handled by A-Frame's cursor; a click anywhere else teleports.
  bindMouse(canvas) {
    const locate = (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      this.mouseInside = true;
    };
    canvas.addEventListener('pointermove', (e) => {
      locate(e);
      if (this.press && Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y) > 6) this.press.dragged = true;
    });
    canvas.addEventListener('pointerleave', () => { this.mouseInside = false; });
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || this.el.is('vr-mode')) return;
      locate(e);
      this.press = { x: e.clientX, y: e.clientY, dragged: false, button: !!this.hoveredButton() };
    });
    window.addEventListener('pointerup', (e) => {
      const press = this.press;
      this.press = null;
      if (e.button !== 0 || !press || press.dragged || press.button) return;
      locate(e);
      if (!this.hoveredButton()) this.commit(this.aimFromMouse());
    });
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyQ') this.turn(Math.PI / 4);
      if (e.code === 'KeyE') this.turn(-Math.PI / 4);
    });
  },

  buttons() {
    return [...this.el.querySelectorAll('.clickable')].map((el) => el.object3D);
  },

  buttonHit() {
    const hit = this.raycaster.intersectObjects(this.buttons(), true)[0];
    if (!hit) return null;
    let object = hit.object;
    while (object && !object.el) object = object.parent;
    const el = object && object.el.closest('.clickable');
    return el ? { el, hit } : null;
  },

  hoveredButton() {
    this.raycaster.setFromCamera(this.mouse, this.el.camera);
    return this.buttonHit();
  },

  tick(time) {
    if (!this.ready) return;
    if (this.el.is('vr-mode')) {
      const pointers = [...this.el.querySelectorAll('[xr-pointer]')].map((el) => el.components['xr-pointer']);
      if (!pointers.some((p) => p.aim)) this.hideAim();
      return;
    }
    const aiming = this.mouseInside && !this.busy && !(this.press && this.press.dragged) && !this.hoveredButton();
    this.drawAim(aiming ? this.aimFromMouse() : null, time);
  },
});

// VR controller or tracked hand: aim and teleport, or press buttons.
AFRAME.registerComponent('xr-pointer', {
  schema: { index: { type: 'int' } },

  init() {
    this.active = false;
    this.source = null;
    this.aim = null;
    this.result = null;
    this.hover = null;
    this.pressed = null;
    this.hit = null;
    this.turned = false;
    this.recentre = false;
    this.idle = 0; // time the aiming stick has been at the centre
    this.metres = null; // distance chosen on the right stick; null: set by the tilt of the controller
    this.ray = this.el.querySelector('.ray');
    const scene = this.el.sceneEl;
    const setup = () => {
      const controller = scene.renderer.xr.getController(this.data.index);
      this.controller = controller;
      controller.addEventListener('connected', (e) => {
        this.source = e.data;
        this.active = e.data.targetRayMode !== 'screen';
      });
      controller.addEventListener('disconnected', () => {
        this.active = false;
        this.aim = null;
      });
      controller.addEventListener('selectstart', () => this.selectStart());
      controller.addEventListener('selectend', () => this.selectEnd());
    };
    if (scene.hasLoaded) setup();
    else scene.addEventListener('loaded', setup, { once: true });
  },

  locomotion() {
    return this.el.sceneEl.components.locomotion;
  },

  selectStart() {
    if (this.aim) return;
    if (!this.hover) return this.startAim('select');
    this.pressed = this.hover;
    this.pressed.emit('mousedown');
    this.buzz(0.7, 50);
  },

  selectEnd() {
    if (this.aim === 'select') return this.endAim();
    const el = this.pressed;
    if (!el) return;
    this.pressed = null;
    el.emit('mouseup');
    if (el !== this.hover) return;
    el.emit('click', { intersection: this.hit });
    this.buzz(0.4, 30);
  },

  startAim(how) {
    const others = [...this.el.sceneEl.querySelectorAll('[xr-pointer]')];
    if (others.some((el) => el.components['xr-pointer'].aim)) return;
    this.setHover(null);
    this.aim = how;
    this.result = null;
    this.idle = 0;
    this.metres = how === 'stick' ? this.locomotion().data.reachStart : null;
  },

  endAim() {
    this.aim = null;
    this.recentre = true; // a stick still pushed must not start aiming again
    if (this.locomotion().commit(this.result)) this.buzz(0.8, 60);
    else this.buzz(0.2, 120);
    this.locomotion().hideAim();
  },

  setHover(found) {
    const target = found ? found.el : null;
    this.hit = found ? found.hit : null;
    if (target === this.hover) return;
    if (this.hover) this.hover.emit('mouseleave');
    if (target) {
      target.emit('mouseenter');
      this.buzz(0.3, 20);
    }
    this.hover = target;
  },

  buzz(strength, ms) {
    const pad = this.source && this.source.gamepad;
    const actuator = pad && pad.hapticActuators && pad.hapticActuators[0];
    if (actuator && actuator.pulse) actuator.pulse(strength, ms);
  },

  // left stick: look left and right; right stick: the teleport arc
  thumbstick(delta) {
    const pad = this.source && this.source.gamepad;
    if (!pad || this.source.hand || pad.axes.length < 4) return;
    if (this.source.handedness === 'left') this.turnStick(pad.axes[2], pad.axes[3], delta);
    else this.arcStick(pad.axes[2], pad.axes[3], delta);
  },

  turnStick(x, y, delta) {
    const locomotion = this.locomotion();
    const { turn, turnSpeed } = locomotion.data;
    if (turn === 'smooth') {
      // the further the stick, the faster; the dead zone ignores a resting thumb
      const push = (Math.abs(x) - 0.25) / 0.75;
      if (push <= 0 || Math.abs(y) > 0.6) return;
      const seconds = Math.min(delta, 50) / 1000;
      locomotion.turn(-Math.sign(x) * Math.min(1, push) * AFRAME.THREE.MathUtils.degToRad(turnSpeed) * seconds);
    } else if (Math.abs(x) > 0.75 && Math.abs(y) < 0.5) {
      if (!this.turned) locomotion.turn(x > 0 ? -Math.PI / 4 : Math.PI / 4);
      this.turned = true;
    } else if (Math.abs(x) < 0.35) this.turned = false;
  },

  // forward moves the arc away, back brings it closer; letting go of the stick teleports
  arcStick(x, y, delta) {
    // the arc of this hand, or one the other hand is holding with its trigger
    const aimer = this.aim ? this : [...this.el.sceneEl.querySelectorAll('[xr-pointer]')]
      .map((el) => el.components['xr-pointer'])
      .find((other) => other.aim);
    const { range, reachStart, reachSpeed, releaseDelay } = this.locomotion().data;
    const force = (Math.abs(y) - 0.25) / 0.75;

    if (force <= 0) {
      this.recentre = false;
      // going from forward to back crosses the centre: only staying there counts as letting go
      if (this.aim !== 'stick') return;
      this.idle += delta;
      if (this.idle >= releaseDelay) this.endAim();
      return;
    }
    this.idle = 0;
    if (!aimer) {
      if (this.recentre || Math.abs(y) < 0.5 || Math.abs(y) < Math.abs(x)) return;
      this.startAim('stick');
      return;
    }
    if (aimer.metres === null) {
      if (!aimer.result) return;
      const feet = this.locomotion().playerFeet();
      aimer.metres = Math.hypot(aimer.result.point.x - feet.x, aimer.result.point.z - feet.z) || reachStart;
    }
    const change = -Math.sign(y) * Math.min(1, force) * reachSpeed * Math.min(delta, 50) / 1000;
    aimer.metres = Math.min(range, Math.max(0.5, aimer.metres + change));
  },

  tick(time, delta) {
    const locomotion = this.locomotion();
    const visible = this.el.sceneEl.is('vr-mode') && this.active && locomotion.ready;
    this.ray.object3D.visible = visible && !this.aim;
    if (!visible) return;
    const THREE = AFRAME.THREE;
    this.thumbstick(delta);
    this.el.object3D.position.copy(this.controller.position);
    this.el.object3D.quaternion.copy(this.controller.quaternion);
    this.el.object3D.updateWorldMatrix(true, false);
    const origin = new THREE.Vector3().setFromMatrixPosition(this.el.object3D.matrixWorld);
    const direction = new THREE.Vector3(0, 0, -1).transformDirection(this.el.object3D.matrixWorld);

    if (this.aim) {
      const result = this.metres === null
        ? locomotion.aimFromRay(origin, direction)
        : locomotion.aimAtDistance(origin, direction, this.metres);
      result.metres = this.metres;
      if (this.result && result.valid && !this.result.valid) this.buzz(0.25, 15);
      this.result = result;
      locomotion.drawAim(result, time);
      return;
    }
    locomotion.raycaster.set(origin, direction);
    const found = locomotion.buttonHit();
    this.setHover(found);
    this.ray.object3D.scale.z = found ? found.hit.distance : 0.6;
  },
});
