// A document for the checks that run the RPG layer in node (check-rpg-fight, check-rpg-budget), with just what that layer touches: elements with children, classes, data, listeners and focus. Nothing is laid out or drawn.
// Importing this module puts it in place.
export class El {
  constructor(tag) {
    Object.assign(this, { tag, children: [], parent: null, dataset: {}, listeners: {}, hidden: false, className: '', textContent: '' });
    const on = new Set();
    this.classList = { add: (name) => on.add(name), remove: (name) => on.delete(name), contains: (name) => on.has(name) };
    this.style = { setProperty: (name, value) => { this.style[name] = value; } };
  }
  append(...nodes) {
    for (const node of nodes) {
      if (!(node instanceof El)) { this.textContent += node; continue; }
      node.remove();
      node.parent = this;
      this.children.push(node);
    }
  }
  before(node) {
    node.remove();
    node.parent = this.parent;
    this.parent.children.splice(this.parent.children.indexOf(this), 0, node);
  }
  remove() {
    if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }
  replaceChildren(...nodes) {
    for (const child of [...this.children]) child.remove();
    this.append(...nodes);
  }
  setAttribute(name, value) { this[name] = value; }
  addEventListener(type, listener) { (this.listeners[type] ??= []).push(listener); }
  removeEventListener(type, listener) { this.listeners[type] = (this.listeners[type] ?? []).filter((entry) => entry !== listener); }
  contains(node) { for (; node; node = node.parent) if (node === this) return true; return false; }
  is(part) { return part[0] === '.' ? this.className.split(' ').includes(part.slice(1)) : part[0] === '[' ? part.slice(6, -1) in this.dataset : part === this.tag; }
  closest(part) { for (let node = this; node; node = node.parent) if (node.is(part)) return node; return null; }
  all() { return [this, ...this.children.flatMap((child) => child.all())]; }
  querySelector(selector) {
    const [last, ...above] = selector.split(' ').reverse();
    return this.all().slice(1).find((node) => node.is(last) && above.every((part) => node.parent?.closest(part))) ?? null;
  }
  focus() { page.active = this; }
  /** An event that bubbles, as a click and a change do. */
  fire(type) { for (let node = this; node; node = node.parent) for (const listener of node.listeners[type] ?? []) listener({ target: this }); }
  /** Its words and those of everything in it. */
  get text() { return this.children.map((child) => child.text).join(' ') + this.textContent; }
}
export class Input extends El {}
export const page = { focus: true, hidden: false, active: null, listeners: {} };
globalThis.HTMLInputElement = Input;
globalThis.document = {
  createElement: (tag) => tag === 'input' ? new Input(tag) : new El(tag),
  createElementNS: (_, tag) => new El(tag),
  hasFocus: () => page.focus,
  get hidden() { return page.hidden; },
  get activeElement() { return page.active; },
};
globalThis.window = { addEventListener: (type, listener) => { (page.listeners[type] ??= []).push(listener); }, removeEventListener: (type, listener) => { page.listeners[type] = page.listeners[type].filter((entry) => entry !== listener); } };
