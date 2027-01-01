import { useEffect, useRef, type PointerEvent } from 'react';

const tools = { white: '#fffbe4', yellow: '#ffce83', eraser: '' };
type Tool = keyof typeof tools;
type Point = { x: number; y: number };

function surface(canvas: HTMLCanvasElement) {
  const mask = canvas.parentElement!.querySelector('mask')!;
  const layer = canvas.parentElement!.querySelector<HTMLElement>('.chalk-text')!;
  const ctx = canvas.getContext('2d')!;
  const scale = Math.min(2, window.devicePixelRatio);
  const { width, height } = canvas.getBoundingClientRect();
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  ctx.scale(scale, scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  let last: Point | undefined;
  let wipe: SVGPolylineElement | undefined;

  function svgPoint(x: number, y: number) {
    const point = mask.ownerSVGElement!.createSVGPoint();
    point.x = x;
    point.y = y;
    return point;
  }

  function mark(tool: Tool, point: Point) {
    const rect = canvas.getBoundingClientRect();
    const { top, bottom } = canvas.parentElement!.parentElement!.getBoundingClientRect();
    const x = point.x - rect.left, y = point.y - rect.top;
    if (point.y < Math.max(rect.top, top) || point.y > Math.min(rect.bottom, bottom)
      || x < 0 || x > rect.width) {
      end();
      return;
    }
    const from = last ?? { x: x - .01, y };
    const erasing = tool === 'eraser';
    ctx.globalCompositeOperation = erasing ? 'destination-out' : 'source-over';
    ctx.strokeStyle = tools[tool] || '#000';
    ctx.lineWidth = erasing ? 36 : 3.5;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(x, y);
    ctx.stroke();
    if (erasing) {
      // Mask only the printed text. Fresh chalk can still draw over an erased area.
      if (!wipe) {
        wipe = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
        wipe.points.appendItem(svgPoint(from.x, from.y));
        mask.append(wipe);
        layer.style.maskImage = 'url(#' + mask.id + ')';
      }
      wipe.points.appendItem(svgPoint(x, y));
    }
    last = { x, y };
  }
  function end() { last = undefined; wipe = undefined; }
  function clear() {
    end();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    layer.style.removeProperty('mask-image');
    mask.querySelectorAll('polyline').forEach(line => line.remove());
  }
  return { mark, end, clear };
}

export function ChalkLayer({ id }: { id: string }) {
  return <>
    <svg className="chalk-mask" aria-hidden="true" width="100%" height="100%">
      <defs>
        <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
          <rect width="100%" height="100%" fill="white" />
        </mask>
      </defs>
    </svg>
    <canvas className="chalk-ink" aria-hidden="true" />
  </>;
}

// Clicking this close to the board's bottom edge (or below it) puts the tool back.
const TRAY_REACH = 56;

// Click a tool to pick it up, hold the left button to use it, click near the tray to put it back.
// Another `page` on the board wipes it: marks made on the last one would not fit.
export function ChalkTray({ page }: { page: string }) {
  const held = useRef<HTMLDivElement>(null);
  const active = useRef<{ button: HTMLButtonElement; tool: Tool } | null>(null);
  const stroke = useRef<number | null>(null);
  // The click that ends a tool press must not reach the dialog, where it could dismiss the board.
  const swallowClick = useRef(false);
  const layers = useRef<ReturnType<typeof surface>[]>([]);

  function endStroke() {
    stroke.current = null;
    layers.current.forEach(layer => layer.end());
  }

  function putBack() {
    endStroke();
    active.current?.button.removeAttribute('data-held');
    active.current = null;
    const cursor = held.current;
    if (!cursor) return;
    cursor.hidden = true;
    const board = cursor.closest('dialog')!;
    delete board.dataset.holding;
    delete board.dataset.nearTray;
  }

  function nearTray(y: number) {
    return y >= held.current!.closest('dialog')!.getBoundingClientRect().bottom - TRAY_REACH;
  }

  function follow(point: Point) {
    const cursor = held.current!;
    const board = cursor.closest('dialog')!;
    const { left, top } = board.getBoundingClientRect();
    cursor.style.transform = 'translate(' + (point.x - left) + 'px,' + (point.y - top) + 'px)';
    board.dataset.nearTray = String(stroke.current === null && nearTray(point.y));
  }

  useEffect(() => {
    const board = held.current!.closest('dialog')!;
    const listeners = new AbortController();
    const { signal } = listeners;
    // The log's own surface changes height when notices or pictures arrive; the canvas would be stretched.
    const sizes = new ResizeObserver(() => { if (layers.current.length) reset(); });
    board.querySelectorAll('.chalk-surface').forEach(s => sizes.observe(s));
    const reset = () => {
      putBack();
      layers.current.forEach(layer => layer.clear());
      layers.current = [];
    };
    const use = (e: globalThis.PointerEvent) => {
      if (stroke.current !== e.pointerId) return;
      const point = { x: e.clientX, y: e.clientY };
      for (const layer of layers.current) layer.mark(active.current!.tool, point);
    };

    // Capture phase: runs before the tray buttons, so putting a tool back cannot pick one up again.
    board.addEventListener('pointerdown', e => {
      swallowClick.current = false;
      if (!active.current || e.button !== 0) return;
      if ((e.target as Element).closest('.bulletin-close, .bulletin-back')) return;
      swallowClick.current = true;
      e.stopPropagation();
      if (stroke.current !== null) return;
      if (nearTray(e.clientY)) {
        putBack();
        return;
      }
      stroke.current = e.pointerId;
      board.setPointerCapture(e.pointerId);
      follow({ x: e.clientX, y: e.clientY });
      use(e);
    }, { capture: true, signal });
    board.addEventListener('pointermove', e => {
      if (!active.current || (stroke.current !== null && stroke.current !== e.pointerId)) return;
      follow({ x: e.clientX, y: e.clientY });
      use(e);
    }, { signal });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      board.addEventListener(type, e => {
        if (stroke.current !== e.pointerId) return;
        endStroke();
        follow({ x: e.clientX, y: e.clientY });
      }, { signal });
    }
    board.addEventListener('click', e => {
      // detail 0 is a keyboard click, which never follows a tool press.
      if (swallowClick.current && e.detail !== 0) {
        e.stopPropagation();
        e.preventDefault(); // nor follow a link in a notice
      }
      swallowClick.current = false;
    }, { capture: true, signal });
    // Dragging a link or a picture would take the pointer away from the stroke.
    board.addEventListener('dragstart', e => { if (active.current) e.preventDefault(); }, { signal });
    board.addEventListener('close', reset, { signal });
    window.addEventListener('resize', reset, { signal });
    window.addEventListener('blur', endStroke, { signal });
    return () => {
      listeners.abort();
      sizes.disconnect();
      reset();
    };
  }, [page]);

  function pick(e: PointerEvent<HTMLButtonElement>, tool: Tool) {
    if (e.button !== 0 || active.current) return;
    e.preventDefault();
    swallowClick.current = true;
    const button = e.currentTarget;
    active.current = { button, tool };
    button.dataset.held = 'true';
    const cursor = held.current!;
    const board = cursor.closest('dialog')!;
    board.dataset.holding = 'true';
    cursor.dataset.tool = tool;
    cursor.hidden = false;
    if (!layers.current.length) {
      layers.current = Array.from(board.querySelectorAll<HTMLCanvasElement>('.chalk-ink'), surface);
    }
    follow({ x: e.clientX, y: e.clientY });
  }

  return <>
    <div className="chalk-tray" aria-hidden="true">
      {(['white', 'yellow', 'eraser'] as const).map(tool =>
        <button key={tool} type="button" tabIndex={-1} data-tool={tool} onPointerDown={e => pick(e, tool)} />
      )}
    </div>
    <div ref={held} className="chalk-held" aria-hidden="true" hidden />
  </>;
}
