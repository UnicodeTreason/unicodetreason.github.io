// Converts between field metres and canvas pixels.
SA.Camera = class {
  constructor() {
    this.field = SA.config.fields.standard;
    this.x = this.field.w / 2;     // field point at the centre of the view
    this.y = this.field.h / 2;
    this.scale = 3;                // pixels per metre
    this.viewW = 1;
    this.viewH = 1;
    this.fitted = true;            // keep the whole field in view on resize
    this.zoom = null;              // easing toward { scale }, holding field point (fx, fy) at (sx, sy)
  }

  // True while a zoom is still easing.
  get moving() { return this.zoom !== null; }

  // Switches to another field size, showing all of it.
  setField(field) {
    if (field === this.field) return;
    this.field = field;
    this.fit();
  }

  resize(w, h) {
    this.viewW = Math.max(1, w);
    this.viewH = Math.max(1, h);
    if (this.fitted) this.fit();
    else this.clamp();
  }

  fitScale() {
    return Math.min(this.viewW / (this.field.w + 8), this.viewH / (this.field.h + 8));
  }

  fit() {
    this.zoom = null;
    this.scale = this.fitScale();
    this.x = this.field.w / 2;
    this.y = this.field.h / 2;
    this.fitted = true;
  }

  screenX(x) { return (x - this.x) * this.scale + this.viewW / 2; }
  screenY(y) { return (y - this.y) * this.scale + this.viewH / 2; }
  fieldX(sx) { return (sx - this.viewW / 2) / this.scale + this.x; }
  fieldY(sy) { return (sy - this.viewH / 2) / this.scale + this.y; }

  zoomAt(sx, sy, factor) {
    const from = this.zoom ? this.zoom.scale : this.scale;
    const scale = Math.max(this.fitScale() * 0.85, Math.min(40, from * factor));
    this.zoom = { scale, sx, sy, fx: this.fieldX(sx), fy: this.fieldY(sy) };
    this.fitted = false;
  }

  // Moves an easing zoom along. The renderer calls this before every frame.
  update(seconds) {
    const { zoom } = this;
    if (!zoom) return;
    const left = Math.log(zoom.scale / this.scale);
    const done = Math.abs(left) < 0.003;
    this.scale = done ? zoom.scale : this.scale * Math.exp(left * (1 - Math.exp(-seconds * 16)));
    this.x = zoom.fx - (zoom.sx - this.viewW / 2) / this.scale;
    this.y = zoom.fy - (zoom.sy - this.viewH / 2) / this.scale;
    this.clamp();
    if (done) this.zoom = null;
  }

  // At once, so the ground sticks to the pointer.
  pan(dx, dy) {
    this.x -= dx / this.scale;
    this.y -= dy / this.scale;
    this.fitted = false;
    this.clamp();
    if (this.zoom) {
      this.zoom.fx = this.fieldX(this.zoom.sx);
      this.zoom.fy = this.fieldY(this.zoom.sy);
    }
  }

  clamp() {
    this.x = Math.max(0, Math.min(this.field.w, this.x));
    this.y = Math.max(0, Math.min(this.field.h, this.y));
  }
};
