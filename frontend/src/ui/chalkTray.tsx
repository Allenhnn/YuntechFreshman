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

export function ChalkTray() {
  const held = useRef<HTMLDivElement>(null);
  const active = useRef<{ pointer: number; button: HTMLButtonElement; tool: Tool } | null>(null);
  const layers = useRef<ReturnType<typeof surface>[]>([]);

  function release() {
    active.current?.button.removeAttribute('data-held');
    active.current = null;
    if (held.current) held.current.hidden = true;
    layers.current.forEach(layer => layer.end());
  }

  useEffect(() => {
    const board = held.current!.closest('dialog')!;
    const reset = () => {
      release();
      layers.current.forEach(layer => layer.clear());
      layers.current = [];
    };
    board.addEventListener('close', reset);
    window.addEventListener('resize', reset);
    window.addEventListener('blur', release);
    return () => {
      board.removeEventListener('close', reset);
      window.removeEventListener('resize', reset);
      window.removeEventListener('blur', release);
    };
  }, []);

  function move(e: PointerEvent<HTMLButtonElement>, marking = true) {
    const drag = active.current;
    if (!drag || e.pointerId !== drag.pointer) return;
    const cursor = held.current!;
    const board = cursor.closest('dialog')!.getBoundingClientRect();
    cursor.style.transform = 'translate(' + (e.clientX - board.left) + 'px,' + (e.clientY - board.top) + 'px)';
    if (!marking) return;
    for (const layer of layers.current) layer.mark(drag.tool, { x: e.clientX, y: e.clientY });
  }

  function pick(e: PointerEvent<HTMLButtonElement>, tool: Tool) {
    if (e.button !== 0 || active.current) return;
    e.preventDefault();
    const button = e.currentTarget;
    button.setPointerCapture(e.pointerId);
    active.current = { pointer: e.pointerId, button, tool };
    button.dataset.held = 'true';
    const cursor = held.current!;
    cursor.dataset.tool = tool;
    cursor.hidden = false;
    if (!layers.current.length) {
      const canvases = cursor.closest('dialog')!.querySelectorAll<HTMLCanvasElement>('.chalk-ink');
      layers.current = Array.from(canvases, surface);
    }
    move(e, false);
  }

  return <>
    <div className="chalk-tray" aria-hidden="true">
      {(['white', 'yellow', 'eraser'] as const).map(tool =>
        <button key={tool} type="button" tabIndex={-1} data-tool={tool}
          onPointerDown={e => pick(e, tool)} onPointerMove={move}
          onLostPointerCapture={e => { if (e.pointerId === active.current?.pointer) release(); }} />
      )}
    </div>
    <div ref={held} className="chalk-held" aria-hidden="true" hidden />
  </>;
}
