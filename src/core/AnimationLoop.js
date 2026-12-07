import Stats from 'stats.js';

/**
 * Frame-rate-independent animation loop backed by requestAnimationFrame and Stats.js.
 */
export class AnimationLoop {
  /**
   * @param {object} options
   * @param {(deltaTime: number, elapsedTime: number) => void} options.onUpdate
   * @param {() => void} options.onRender
   * @param {HTMLElement} [options.statsContainer=document.body]
   */
  constructor({ onUpdate, onRender, statsContainer = document.body }) {
    this.onUpdate = onUpdate;
    this.onRender = onRender;

    this.rafId = null;
    this.isRunning = false;
    this.lastTimeMs = 0;
    this.elapsedTime = 0;

    this.stats = new Stats();
    this.stats.showPanel(0); // 0: FPS, 1: ms
    this.stats.dom.style.position = 'fixed';
    this.stats.dom.style.top = '10px';
    this.stats.dom.style.left = '10px';
    this.stats.dom.style.zIndex = '100';
    statsContainer.appendChild(this.stats.dom);

    this._tick = this._tick.bind(this);
  }

  /**
   * Starts the requestAnimationFrame loop.
   */
  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.lastTimeMs = performance.now();
    this.rafId = requestAnimationFrame(this._tick);
  }

  /**
   * Stops the animation loop without resetting elapsed time.
   */
  stop() {
    if (!this.isRunning) return;
    this.isRunning = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  /**
   * Internal frame callback. Clamps deltaTime to avoid large simulation jumps
   * when switching browser tabs.
   * @param {number} nowMs
   */
  _tick(nowMs) {
    if (!this.isRunning) return;

    this.stats.begin();

    const rawDelta = (nowMs - this.lastTimeMs) * 0.001;
    this.lastTimeMs = nowMs;
    const deltaTime = Math.min(Math.max(rawDelta, 0), 0.1);
    this.elapsedTime += deltaTime;

    this.onUpdate(deltaTime, this.elapsedTime);
    this.onRender();

    this.stats.end();

    this.rafId = requestAnimationFrame(this._tick);
  }

  /**
   * Stops the loop and removes the Stats.js overlay.
   */
  dispose() {
    this.stop();
    if (this.stats.dom.parentNode) {
      this.stats.dom.parentNode.removeChild(this.stats.dom);
    }
  }
}
