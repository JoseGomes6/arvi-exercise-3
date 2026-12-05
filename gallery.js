// Exercise 2: button states, kiosk and big screen.
const THREE = AFRAME.THREE;

const STATES = {
  idle:     { color: '#2d2f36', emissive: '#000000', lift: 0,      scale: 1 },
  hover:    { color: '#56627a', emissive: '#141a26', lift: 0.03,   scale: 1.03 },
  press:    { color: '#d19a2a', emissive: '#3d2a05', lift: -0.012, scale: 0.97 },
  sel:      { color: '#8a6a1c', emissive: '#2a1f05', lift: 0,      scale: 1 },
  selHover: { color: '#b38a26', emissive: '#3a2b06', lift: 0.03,   scale: 1.03 },
  off:      { color: '#1c1d22', emissive: '#000000', lift: 0,      scale: 1 },
};

const setText = (el, value) => {
  if (el.dataset.value === value) return;
  el.dataset.value = value;
  el.setAttribute('text', 'value', value);
};

AFRAME.registerComponent('ui-button', {
  schema: { enabled: { default: true }, selected: { default: false } },

  init() {
    this.hovering = 0;
    this.pressed = false;
    this.baseZ = this.el.object3D.position.z;
    this.lift = 0;
    this.scale = 1;
    this.color = new THREE.Color(STATES.idle.color);
    this.emissive = new THREE.Color(STATES.idle.emissive);
    this.outline = this.el.querySelector('.outline');
    this.bar = this.el.querySelector('.bar');

    this.el.addEventListener('mouseenter', () => this.hovering++);
    this.el.addEventListener('mouseleave', () => { this.hovering = Math.max(0, this.hovering - 1); });
    this.el.addEventListener('mousedown', () => { this.pressed = true; });
    this.el.addEventListener('mouseup', () => { this.pressed = false; });
  },

  update() {
    if (this.bar) this.bar.object3D.visible = this.data.selected;
  },

  tick(time, delta) {
    const mesh = this.el.getObject3D('mesh');
    if (!mesh) return;
    const { enabled, selected } = this.data;
    const hover = this.hovering > 0;
    let state = STATES.idle;
    if (!enabled) state = STATES.off;
    else if (this.pressed) state = STATES.press;
    else if (selected) state = hover ? STATES.selHover : STATES.sel;
    else if (hover) state = STATES.hover;

    const k = 1 - Math.exp(-(delta / 1000) * 22);
    this.color.lerp(new THREE.Color(state.color), k);
    this.emissive.lerp(new THREE.Color(state.emissive), k);
    this.lift += (state.lift - this.lift) * k;
    this.scale += (state.scale - this.scale) * k;

    mesh.material.color.copy(this.color);
    mesh.material.emissive.copy(this.emissive);
    this.el.object3D.position.z = this.baseZ + this.lift;
    this.el.object3D.scale.set(this.scale, this.scale, 1);
    if (this.outline) this.outline.object3D.visible = enabled && hover && !this.pressed;
  },
});

AFRAME.registerComponent('media-item', {
  schema: {
    target: { type: 'selector' },
    video: { type: 'selector' },
    title: { default: '' },
  },
  init() {
    this.el.addEventListener('click', () => {
      document.querySelector('#gallery').components.viewer.show(this.el);
    });
  },
});

AFRAME.registerComponent('video-control', {
  schema: { action: { oneOf: ['toggle', 'mute', 'seek'] } },
  init() {
    this.el.addEventListener('click', (e) => {
      document.querySelector('#gallery').components.viewer[this.data.action](e, this.el);
    });
  },
});

AFRAME.registerComponent('viewer', {
  init() {
    this.works = [...this.el.querySelectorAll('.work')];
    this.items = [...this.el.querySelectorAll('[media-item]')];
    this.controls = [...this.el.querySelectorAll('[video-control]')];
    this.status = this.el.querySelector('.status');
    this.time = this.el.querySelector('.time');
    this.fill = this.el.querySelector('.fill');
    this.playLabel = this.el.querySelector('.play-label');
    this.muteLabel = this.el.querySelector('.mute-label');
    this.video = null;

    this.reachable = false;
  },

  setReachable(reachable) {
    if (reachable === this.reachable) return;
    this.reachable = reachable;
    this.items.forEach((el) => el.classList.toggle('clickable', reachable));
    this.controls.forEach((el) => el.classList.toggle('clickable', reachable && !!this.video));
    this.el.sceneEl.components.raycaster.refreshObjects();
  },

  show(item) {
    const { target, video, title } = item.components['media-item'].data;
    if (this.video) this.video.pause();
    this.video = video;

    this.works.forEach((work) => { work.object3D.visible = work === target; });
    target.querySelector('.screen').emit('show');
    setText(this.status, `Showing: ${title}`);
    setText(this.muteLabel, 'Sound: on');
    setText(this.time, '');
    this.items.forEach((el) => el.setAttribute('ui-button', 'selected', el === item));
    this.controls.forEach((el) => {
      el.setAttribute('ui-button', 'enabled', !!video);
      el.classList.toggle('clickable', this.reachable && !!video);
    });
    this.el.sceneEl.components.raycaster.refreshObjects();

    if (video) {
      video.currentTime = 0;
      video.muted = false;
      video.play();
    }
  },

  toggle() {
    if (!this.video) return;
    if (this.video.paused) this.video.play();
    else this.video.pause();
  },

  mute() {
    if (!this.video) return;
    this.video.muted = !this.video.muted;
    setText(this.muteLabel, this.video.muted ? 'Sound: off' : 'Sound: on');
  },

  seek(e, bar) {
    if (!this.video) return;
    const local = bar.object3D.worldToLocal(e.detail.intersection.point.clone());
    const f = THREE.MathUtils.clamp(local.x / bar.getAttribute('width') + 0.5, 0, 1);
    this.video.currentTime = f * this.video.duration;
  },

  tick() {
    const video = this.video;
    if (!video) return;
    const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    const f = video.duration ? video.currentTime / video.duration : 0;
    setText(this.playLabel, video.paused ? 'Play' : 'Pause');
    setText(this.time, `${clock(video.currentTime)} / ${clock(video.duration || 0)}`);
    this.fill.object3D.scale.x = Math.max(0.0001, 0.544 * f);
  },
});
