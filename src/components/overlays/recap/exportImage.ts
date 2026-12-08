import { bentoModel, bentoTitle, type BentoCard } from './bento';
import type { RecapView } from './story';
import { currentAccent, inkOn } from './ink';

/**
 * The share picture as pixels: the same cards the story shows (bento.ts),
 * drawn on a 1600 × 1000 canvas. Everything it needs is already on the
 * device; the only request is the person's picture, and it is optional.
 */

const W = 1600;
const H = 1000;
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

async function loadPicture(url: string | null): Promise<HTMLImageElement | null> {
  if (!url) return null;
  return new Promise((resolve) => {
    const img = new Image();
    const timeout = setTimeout(() => resolve(null), 3000);
    img.crossOrigin = 'anonymous';
    img.onload = () => { clearTimeout(timeout); resolve(img); };
    img.onerror = () => { clearTimeout(timeout); resolve(null); };
    img.src = url;
  });
}

function drawLogo(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, ground: string, mark: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 512, size / 512);
  ctx.fillStyle = ground; ctx.beginPath(); ctx.roundRect(0, 0, 512, 512, 115); ctx.fill();
  ctx.fillStyle = mark; ctx.beginPath(); ctx.arc(150, 166, 32, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = ground; ctx.lineWidth = 12; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(136, 166); ctx.lineTo(146, 176); ctx.lineTo(166, 154); ctx.stroke();
  ctx.fillStyle = mark; ctx.beginPath(); ctx.roundRect(206, 144, 160, 44, 22); ctx.fill();
  ctx.strokeStyle = mark;
  ctx.beginPath(); ctx.arc(150, 256, 26, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(150, 346, 26, 0, Math.PI * 2); ctx.stroke();
  ctx.globalAlpha = .75;
  ctx.beginPath(); ctx.roundRect(206, 234, 130, 44, 22); ctx.fill();
  ctx.beginPath(); ctx.roundRect(206, 324, 100, 44, 22); ctx.fill();
  ctx.restore();
}

function drawVisual(ctx: CanvasRenderingContext2D, card: BentoCard, x: number, bottom: number, w: number, accent: string, ink: string, mid: number) {
  const visual = card.visual;
  ctx.textAlign = 'left';
  if (visual.kind === 'bars') {
    const mx = Math.max(...visual.values, 1);
    const n = visual.values.length;
    const gap = 3;
    const bw = (w - gap * (n - 1)) / n;
    visual.values.forEach((value, i) => {
      const bh = Math.max(4, value / mx * 58);
      ctx.fillStyle = i === visual.peak ? accent : '#ececee';
      ctx.beginPath(); ctx.roundRect(x + i * (bw + gap), bottom - 26 - bh, bw, bh, 4); ctx.fill();
    });
    ctx.fillStyle = '#6a6a6a'; ctx.font = `17px ${FONT}`;
    visual.axis.forEach((label, i) => {
      if (visual.spread) { ctx.textAlign = 'center'; ctx.fillText(label, x + (i + .5) * (w / visual.axis.length), bottom - 4, 40); } else {
        ctx.textAlign = i === 0 ? 'left' : i === visual.axis.length - 1 ? 'right' : 'center';
        ctx.fillText(label, x + i * (w / (visual.axis.length - 1)), bottom - 4);
      }
    });
  } else if (visual.kind === 'stack') {
    const total = visual.shares.reduce((a, b) => a + Math.max(b, .01), 0);
    let at = x;
    visual.shares.forEach((n, i) => {
      const width = (w - 4 * (visual.shares.length - 1)) * Math.max(n, .01) / total;
      ctx.fillStyle = visual.colors[i] ?? '#ececee'; ctx.beginPath(); ctx.roundRect(at, bottom - 28, width, 22, 8); ctx.fill();
      at += width + 4;
    });
  } else if (visual.kind === 'streak') {
    // Seven rows, one column per week, spread across the card.
    ctx.fillStyle = accent;
    const shown = Math.min(visual.count, 84);
    const cols = Math.ceil(shown / 7);
    const colW = Math.min(41.6, (w - (cols - 1) * 4) / cols);
    for (let i = 0; i < shown; i += 1) { ctx.beginPath(); ctx.roundRect(x + Math.floor(i / 7) * (colW + 4), bottom - 129 + (i % 7) * 19, colW, 15, 5); ctx.fill(); }
  } else if (visual.kind === 'calendar') {
    ctx.save(); ctx.translate(x + w - 60, mid); ctx.rotate(-.035);
    ctx.shadowColor = 'rgba(0,0,0,.18)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(-60, -62, 120, 124, 12); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.save(); ctx.beginPath(); ctx.roundRect(-60, -62, 120, 124, 12); ctx.clip();
    ctx.fillStyle = accent; ctx.fillRect(-60, -62, 120, 28);
    ctx.restore();
    ctx.fillStyle = ink; ctx.font = `800 16px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(visual.month, 0, -42);
    ctx.fillStyle = '#202020'; ctx.font = `700 52px ${FONT}`; ctx.fillText(String(visual.day), 0, 14);
    ctx.fillStyle = '#6a6a6a'; ctx.font = `16px ${FONT}`; ctx.fillText(visual.weekday, 0, 44, 110);
    ctx.restore();
  } else if (visual.kind === 'priorities') {
    const colors = ['#d1453b', '#eb8909', '#246fe0', '#ececee'];
    const total = visual.shares.reduce((a, b) => a + Math.max(b, .01), 0);
    let at = x;
    visual.shares.forEach((s, i) => {
      const width = (w - 12) * Math.max(s, .01) / total;
      ctx.fillStyle = colors[i]; ctx.beginPath(); ctx.roundRect(at, mid - 4, width, 22, 8); ctx.fill();
      // The key sits in four equal columns, so a narrow segment never crushes its label.
      ctx.fillStyle = i === 3 ? '#6a6a6a' : colors[i]; ctx.font = `700 17px ${FONT}`; ctx.textAlign = 'left'; ctx.fillText(`P${i + 1} · ${s}${visual.suffix}`, x + i * (w / 4), mid + 50, w / 4 - 6);
      at += width + 4;
    });
  } else if (visual.kind === 'note') {
    ctx.save(); ctx.translate(x + 6, bottom - 78); ctx.rotate(-.035);
    ctx.shadowColor = 'rgba(0,0,0,.2)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#fff3a6'; ctx.fillRect(0, 0, Math.min(w - 12, 270), 72);
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = '#3a3200'; ctx.font = `19px ${FONT}`; ctx.textAlign = 'left'; ctx.fillText(visual.lines[0], 14, 28, 245);
    ctx.font = `700 19px ${FONT}`; ctx.fillText(visual.lines[1], 14, 54, 245);
    ctx.restore();
  }
}

export async function drawShareImage(v: RecapView, fr: boolean): Promise<HTMLCanvasElement | null> {
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const accent = currentAccent();
  const ink = inkOn(accent);
  const picture = await loadPicture(v.user.avatar);
  // The accent, lit from the top left and shaded at the bottom right, like the story.
  ctx.fillStyle = accent; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(190, 0, 0, 190, 0, 800); glow.addColorStop(0, 'rgba(255,255,255,.26)'); glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  const shade = ctx.createRadialGradient(W, H, 0, W, H, 720); shade.addColorStop(0, 'rgba(0,0,0,.2)'); shade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shade; ctx.fillRect(0, 0, W, H);

  const pad = 32; const gap = 16;
  const cw = (W - pad * 2 - gap * 3) / 4;
  const ch = (H - pad * 2 - gap * 2) / 3;
  const cells: Record<BentoCard['area'], [number, number, number]> = { t: [0, 0, 2], s: [2, 0, 1], r: [3, 0, 1], d: [0, 1, 1], o: [3, 1, 1], h: [0, 2, 1], x: [1, 2, 1], p: [2, 2, 2] };
  for (const card of bentoModel(v, { fr })) {
    const [col, row, span] = cells[card.area];
    const x = pad + col * (cw + gap);
    const y = pad + row * (ch + gap);
    const w = cw * span + gap * (span - 1);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(x, y, w, ch, 26); ctx.fill();
    const ix = x + 26; const iw = w - 52;
    if (card.visual.kind === 'thermo') {
      // The person on top, the rank and points under, the progress bar at the foot.
      const cy = y + 26 + 33;
      if (picture) { ctx.save(); ctx.beginPath(); ctx.arc(ix + 33, cy, 33, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(picture, ix, cy - 33, 66, 66); ctx.restore(); } else {
        ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(ix + 33, cy, 33, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = ink; ctx.font = `700 30px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(v.user.first.charAt(0).toUpperCase(), ix + 33, cy + 10);
      }
      ctx.textAlign = 'left';
      ctx.fillStyle = '#5f5f5f'; ctx.font = `700 25px ${FONT}`; ctx.fillText(card.title, ix + 66 + 16, cy + 9, iw - 82);
      ctx.fillStyle = accent; ctx.font = `700 48px ${FONT}`; ctx.fillText(card.value, ix, y + 168, iw);
      ctx.fillStyle = '#6a6a6a'; ctx.font = `21px ${FONT}`; ctx.fillText(card.sub, ix, y + 200, iw);
      ctx.fillStyle = '#ececee'; ctx.beginPath(); ctx.roundRect(ix, y + ch - 48, iw, 22, 11); ctx.fill();
      ctx.fillStyle = accent; ctx.beginPath(); ctx.roundRect(ix, y + ch - 48, Math.max(22, iw * Math.max(6, card.visual.pct) / 100), 22, 11); ctx.fill();
      continue;
    }
    const tx = ix;
    const room = iw - (card.pill ? 150 : 0) - (card.visual.kind === 'calendar' ? 140 : 0);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#5f5f5f'; ctx.font = `700 ${card.area === 't' ? 30 : 21}px ${FONT}`; ctx.fillText(card.title, tx, y + (card.area === 't' ? 48 : 44), room);
    ctx.fillStyle = card.valueColor ?? (card.accentValue ? accent : '#202020'); ctx.font = `700 ${card.area === 't' ? 60 : card.area === 's' ? 86 : 48}px ${FONT}`; ctx.fillText(card.value, tx, y + (card.area === 't' ? 112 : card.area === 's' ? 132 : 96), room);
    ctx.fillStyle = '#6a6a6a'; ctx.font = `20px ${FONT}`; ctx.fillText(card.sub, tx, y + (card.area === 't' ? 146 : card.area === 's' ? 180 : 128), room + (card.pill ? 150 : 0));
    if (card.pill) {
      ctx.font = `700 20px ${FONT}`;
      const pw = ctx.measureText(card.pill).width + 24;
      ctx.fillStyle = accent; ctx.beginPath(); ctx.roundRect(x + w - 26 - pw, y + 24, pw, 32, 16); ctx.fill();
      ctx.fillStyle = ink; ctx.textAlign = 'center'; ctx.fillText(card.pill, x + w - 26 - pw / 2, y + 47); ctx.textAlign = 'left';
    }
    drawVisual(ctx, card, ix, y + ch - 22, iw, accent, ink, y + ch / 2 + 34);
  }
  // The title, in the middle.
  const t = bentoTitle(v, fr);
  ctx.fillStyle = ink; ctx.textAlign = 'center';
  ctx.font = `800 82px ${FONT}`; ctx.fillText(t.title, W / 2, 506, 700);
  const line = 568;
  ctx.font = `600 24px ${FONT}`;
  const label = `${t.make}   `;
  const lw = ctx.measureText(label).width;
  const x0 = W / 2 - (lw + 44 + ctx.measureText(v.site).width) / 2;
  ctx.textAlign = 'left'; ctx.globalAlpha = .88; ctx.fillText(label, x0, line);
  ctx.globalAlpha = 1; drawLogo(ctx, x0 + lw, line - 24, 32, ink, accent);
  ctx.font = `700 24px ${FONT}`; ctx.fillText(v.site, x0 + lw + 44, line);
  return canvas;
}

export const canvasBlob = (canvas: HTMLCanvasElement): Promise<Blob | null> => new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
