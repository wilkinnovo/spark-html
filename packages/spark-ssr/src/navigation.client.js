// Browser module served only to layouts using <slot navigate>.
import { component, mount, unmount } from 'spark-html';

let current, routes, pending, stream, dirty, active;
const subscribers = new Map();
export function source() { return current.data; }
export function connect(role, update) {
  subscribers.set(role, update);
  return () => { if (subscribers.get(role) === update) subscribers.delete(role); };
}

function applyHead(page) {
  document.title = page.title;
  for (const tag of document.head.querySelectorAll('[data-spark-head]')) tag.remove();
  for (const {attr, key, value} of page.managed) {
    const canonical = attr === 'canonical';
    const tag = document.createElement(canonical ? 'link' : 'meta');
    tag.setAttribute('data-spark-head', '');
    if (canonical) {
      tag.rel = 'canonical';
      tag.href = value;
    } else {
      tag.setAttribute(attr === 'name' ? 'name' : 'property', key);
      tag.content = value;
    }
    document.head.append(tag);
  }
}

function listen() {
  if (!current.liveTables.length) { stream?.close(); stream = null; return; }
  if (stream) return;
  stream = new EventSource('/__spark/live');
  stream.onmessage = ({data}) => {
    if (pending) dirty.add(data);
    else if (current.liveTables.includes(data)) reload();
  };
}

async function load(url, mode) {
  if (pending?.href === url.href && mode === 'push') return;
  pending?.abort();
  const request = pending = new AbortController();
  request.href = url.href;
  dirty = new Set();
  try {
    const response = await fetch(url, {
      headers: {'X-Spark-Navigate':'1', 'X-Spark-View':encodeURIComponent(current.key)},
      signal:AbortSignal.any([request.signal, AbortSignal.timeout(15000)]), redirect:'manual'
    });
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw Error('Reload');
    const page = await response.json();
    if (pending !== request || request.signal.aborted) return;
    if (page.id !== current.id) throw Error('Layout changed');
    const changed = page.key !== current.key || active.pathname !== url.pathname;
    const outlet = document.querySelector('[data-spark-outlet]');
    if (!outlet) throw Error('Missing outlet');
    if (mode === 'push') {
      history.replaceState({...history.state, sparkScroll:[scrollX,scrollY]}, '', location.href);
      history.pushState({}, '', url);
    }
    active = url;
    const headChanged = JSON.stringify(current.managed) !== JSON.stringify(page.managed);
    current = page;
    if (mode !== 'refresh' || page.title !== document.title || headChanged) applyHead(page);
    subscribers.get('layout')?.(page.data);
    listen();
    if (changed) {
      if (page.view) component('spark-route',page.view);
      const host = document.createElement('div');
      host.setAttribute('import','spark-route');
      unmount(outlet.firstElementChild);
      outlet.replaceChildren(host);
      await mount(outlet);
    } else subscribers.get('view')?.(page.data);
    if (pending !== request || mode === 'refresh') return;
    if (changed) {
      const heading = outlet.querySelector('h1') || outlet;
      if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
      heading.focus({preventScroll:true});
    }
    if (mode === 'pop' && history.state?.sparkScroll) scrollTo(...history.state.sparkScroll);
    else if (url.hash) document.getElementById(decodeURIComponent(url.hash.slice(1)))?.scrollIntoView();
    else if (changed) scrollTo(0,0);
  } catch {
    if (pending === request && !request.signal.aborted && mode !== 'refresh') location.assign(url.href);
  } finally {
    if (pending === request) {
      pending = null;
      if (!request.signal.aborted && current.liveTables.some(t => dirty.has(t))) reload();
    }
  }
}

export function reload() {
  if (!pending) return load(new URL(location.href),'refresh');
}

export function follow(event) {
  if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const a = event.target.closest?.('a[href]');
  if (!a || a.target || a.hasAttribute('download') || a.origin !== location.origin || a.relList.contains('external')) return;
  const url = new URL(a.href);
  if (url.hash && url.pathname === location.pathname && url.search === location.search) return;
  const parts = url.pathname.split('/').filter(Boolean);
  if (!routes.some(route => route.length === parts.length &&
    route.every((s,i) => s.startsWith('[') || s === parts[i]))) return;
  event.preventDefault();
  if (url.href === location.href && active.href === url.href) {
    if (pending && pending.href !== url.href) pending.abort();
    return;
  }
  return load(url,'push');
}

export async function start() {
  const seed = document.getElementById('__spark-route');
  current = JSON.parse(seed.textContent);
  seed.remove();
  routes = current.routes;
  active = new URL(location.href);
  component('spark-route',current.view);
  component('spark-layout',current.layout);
  await mount();
  listen();
  document.addEventListener('click',follow);
  addEventListener('popstate',() => {
    const url = new URL(location.href);
    if (active.pathname === url.pathname && active.search === url.search) {
      pending?.abort();
      active = url;
    } else load(url,'pop');
  });
  addEventListener('pagehide',() => { pending?.abort(); stream?.close(); stream = null; });
  addEventListener('pageshow',e => { if (e.persisted) { listen(); reload(); } });
}
