// The "PC mode" / "VR mode" buttons of the panel. PC is the page itself; VR starts a WebXR session.
AFRAME.registerComponent('mode-switch', {
  schema: { panel: { type: 'string', default: '#help' } },

  init() {
    this.panel = document.querySelector(this.data.panel);
    this.panel.querySelectorAll('[data-mode]').forEach((button) => {
      button.addEventListener('click', () => {
        button.blur();
        if (button.dataset.mode === 'vr') this.enter();
        else this.leave();
      });
    });
    this.el.addEventListener('enter-vr', () => { if (this.el.is('vr-mode')) this.show('vr'); });
    this.el.addEventListener('exit-vr', () => this.show('pc'));
  },

  async enter() {
    // without this check A-Frame would just go full screen on a computer with no headset
    const supported = !!navigator.xr && await navigator.xr.isSessionSupported('immersive-vr').catch(() => false);
    this.panel.querySelector('.note').hidden = supported;
    if (supported) this.el.enterVR();
  },

  leave() {
    if (this.el.is('vr-mode')) this.el.exitVR();
    this.show('pc');
  },

  // highlights the button of the mode and shows its controls
  show(mode) {
    this.panel.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === mode));
    this.panel.querySelectorAll('[data-help]').forEach((p) => { p.hidden = p.dataset.help !== mode; });
    if (mode === 'pc') this.panel.querySelector('.note').hidden = true;
  },
});
