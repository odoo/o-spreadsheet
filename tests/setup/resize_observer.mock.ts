class MockResizeObserver {
  public cb: Function;
  private target: Element | undefined;

  constructor(cb: Function) {
    this.cb = cb;
  }

  observe(target: Element) {
    this.target = target;
    window.resizers.add(this);
    void Promise.resolve().then(() => this.notify());
  }

  unobserve() {
    window.resizers.remove(this);
  }

  disconnect() {
    window.resizers.remove(this);
  }

  /**
   * A real ResizeObserver invokes its callback with a `ResizeObserverEntry[]`, and some code
   * (e.g. chart.js) unconditionally reads `entries[0].contentRect`.
   */
  notify() {
    if (!this.target) {
      return;
    }
    this.cb([createResizeObserverEntry(this.target)], this);
  }
}
window.ResizeObserver = MockResizeObserver;

// Browser-like layout size (ignores CSS zoom), or the mocked bounding rect as jsdom has no layout
function createResizeObserverEntry(target: Element) {
  const style = getComputedStyle(target);
  const rect = target.getBoundingClientRect();
  const width = parseFloat(style.width) || rect.width;
  const height = parseFloat(style.height) || rect.height;
  return { target, contentRect: { x: 0, y: 0, width, height } };
}

export class Resizers {
  private resizers: Set<MockResizeObserver> = new Set();

  add(resizeObserver: MockResizeObserver) {
    this.resizers.add(resizeObserver);
  }

  remove(resizeObserver: MockResizeObserver) {
    this.resizers.delete(resizeObserver);
  }

  removeAll() {
    this.resizers = new Set();
  }

  resize() {
    this.resizers.forEach((r) => r.notify());
  }
}

window.resizers = new Resizers();
