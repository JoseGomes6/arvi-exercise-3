// Two things that the HTML cannot declare yet.

// The photograph of the sky also lights the scene and is what the water and the metal reflect.
AFRAME.registerComponent('sky-light', {
  schema: {
    src: { type: 'selector' },
    intensity: { default: 1 },
    rotation: { default: 0 }, // degrees, to line the reflections up with <a-sky>
  },

  init() {
    const THREE = AFRAME.THREE;
    const apply = () => {
      const texture = new THREE.Texture(this.data.src);
      texture.mapping = THREE.EquirectangularReflectionMapping;
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.needsUpdate = true;
      const world = this.el.object3D;
      world.environment = texture;
      world.environmentIntensity = this.data.intensity;
      world.environmentRotation.set(0, THREE.MathUtils.degToRad(this.data.rotation), 0);
    };
    if (this.el.hasLoaded) apply();
    else this.el.addEventListener('loaded', apply, { once: true });
  },
});

// Almost nothing moves, so the shadow map is only drawn again while the world is being built and
// while the bridge comes down. This saves a whole pass per frame in the headset.
AFRAME.registerComponent('static-shadows', {
  init() {
    this.until = null;
    this.opened = false;
    // the final position of the bridge, however long its animation took
    this.el.addEventListener('animationcomplete__drop', () => { this.el.renderer.shadowMap.needsUpdate = true; });
  },

  tick(time) {
    const renderer = this.el.renderer;
    const locomotion = this.el.components.locomotion;
    if (!renderer || !locomotion || !locomotion.ready) return;
    renderer.shadowMap.autoUpdate = false;
    if (this.until === null) this.until = time + 6000;
    if (locomotion.opened && !this.opened) {
      this.opened = true;
      this.until = time + 3000;
    }
    if (time < this.until) renderer.shadowMap.needsUpdate = true;
  },
});
