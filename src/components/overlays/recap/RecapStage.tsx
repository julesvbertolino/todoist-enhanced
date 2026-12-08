import { useEffect, useRef } from 'react';
import css from './stage.css?raw';
import { currentAccent, inkOn } from './ink';

let sheet: CSSStyleSheet | null = null;
function stageSheet(): CSSStyleSheet | null {
  if (sheet || typeof CSSStyleSheet === 'undefined') return sheet;
  try { sheet = new CSSStyleSheet(); sheet.replaceSync(css); } catch { sheet = null; }
  return sheet;
}

interface Props {
  html: string;
  wash?: boolean;
  locale: string;
  /** Changing it plays the slide again. */
  playKey: string | number;
}

/**
 * One slide of the recap, drawn in a shadow root so that neither the app's
 * styles nor the stage's short class names can reach the other.
 */
export function RecapStage({ html, wash, locale, playKey }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const root = useRef<ShadowRoot | null>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    root.current ??= el.shadowRoot ?? el.attachShadow({ mode: 'open' });
    const shadow = root.current;
    const adopted = stageSheet();
    const ink = inkOn(currentAccent());
    el.style.setProperty('--on-accent', ink);
    shadow.innerHTML = adopted ? '' : `<style>${css}</style>`;
    if (adopted) shadow.adoptedStyleSheets = [adopted];
    const stage = document.createElement('div');
    stage.className = `st${wash ? ' wash' : ''}${wash && ink !== '#fff' ? ' dark-ink' : ''}`;
    stage.innerHTML = html;
    shadow.appendChild(stage);
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const frames: number[] = [];
    // Counters: the animation clock starts with the slide, like the CSS delays.
    let started = 0;
    const run = () => {
      started = performance.now();
      stage.classList.add('on');
      stage.querySelectorAll<HTMLElement>('[data-count]').forEach((counter) => {
        const to = Number(counter.dataset.count);
        const decimals = Number(counter.dataset.dec ?? 0);
        const delay = Number(counter.dataset.t ?? 0);
        const duration = Number(counter.dataset.dur ?? 1500);
        const ease = counter.dataset.ein ? (p: number) => p ** 3 : counter.dataset.lin ? (p: number) => p : (p: number) => 1 - (1 - p) ** 4;
        const write = (n: number) => { counter.textContent = new Intl.NumberFormat(locale, { maximumFractionDigits: decimals, minimumFractionDigits: decimals }).format(decimals ? n : Math.round(n)); };
        if (reduced) { write(to); return; }
        // Steps ("time:value;…"): the figure follows the moments of the slide rather than a curve.
        if (counter.dataset.steps) {
          const steps = counter.dataset.steps.split(';').map((step) => step.split(':').map(Number) as [number, number]);
          const stepTick = (now: number) => {
            const elapsed = now - started;
            let value = 0;
            for (const [at, val] of steps) if (elapsed >= at) value = val;
            write(value);
            if (elapsed < steps[steps.length - 1][0]) frames.push(requestAnimationFrame(stepTick));
          };
          frames.push(requestAnimationFrame(stepTick));
          return;
        }
        const tick = (now: number) => {
          const p = Math.max(0, Math.min(1, (now - started - delay) / duration));
          write(to * ease(p));
          if (p < 1) frames.push(requestAnimationFrame(tick));
        };
        frames.push(requestAnimationFrame(tick));
      });
    };
    // Floating pieces (data-depth) drift a little with the pointer, each at its own pace.
    const drift = (event: PointerEvent) => {
      if (reduced || event.pointerType !== 'mouse') return;
      const box = el.getBoundingClientRect();
      const nx = ((event.clientX - box.left) / box.width - .5) * 2;
      const ny = ((event.clientY - box.top) / box.height - .5) * 2;
      stage.querySelectorAll<HTMLElement>('[data-depth]').forEach((piece) => {
        const depth = Number(piece.dataset.depth);
        piece.style.setProperty('--px', `${(-nx * depth).toFixed(1)}px`);
        piece.style.setProperty('--py', `${(-ny * depth).toFixed(1)}px`);
      });
    };
    window.addEventListener('pointermove', drift);
    // One frame with the stage in its first state, so that every animation starts from it.
    frames.push(requestAnimationFrame(() => { void stage.offsetWidth; run(); }));
    return () => { frames.forEach(cancelAnimationFrame); window.removeEventListener('pointermove', drift); };
  }, [html, wash, locale, playKey]);

  return <div ref={host} className="recap-stage" aria-hidden="true" />;
}
