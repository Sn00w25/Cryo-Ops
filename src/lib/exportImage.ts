import type { FleetSession } from '../../shared/types.ts';
import {
  formatDateTime,
  formatIsk,
  formatIskCompactWithUnit,
  formatNumber,
  getInitials,
  type PilotPayoutCard,
  type SummaryOreRow,
} from './format.ts';

interface ExportPayoutImageOptions {
  session: FleetSession;
  fileCount: number;
  pilots: PilotPayoutCard[];
  summary: SummaryOreRow[];
  grandTotal: number;
}

const FONT_SANS = '"Manrope", system-ui, -apple-system, sans-serif';
const FONT_MONO = '"IBM Plex Mono", ui-monospace, SFMono-Regular, monospace';

const COLORS = {
  bg: '#0a0c10',
  card: '#12151b',
  cardBorder: 'rgba(255, 255, 255, 0.08)',
  rowBorder: 'rgba(255, 255, 255, 0.06)',
  avatarBg: '#1a1f28',
  accent: '#86efac',
  textPrimary: '#f3f5f8',
  textBody: '#d5d9e0',
  textSecondary: '#98a2b3',
  textMuted: '#667085',
};

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}

function loadImageSafe(url: string, timeoutMs = 2500): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let done = false;
    const finish = (result: HTMLImageElement | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = url;
  });
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function drawOreFallback(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const cx = x + size / 2;
  const cy = y + size / 2;
  const half = size * 0.36;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#262b35';
  ctx.strokeStyle = COLORS.textMuted;
  ctx.lineWidth = 1;
  ctx.fillRect(-half, -half, half * 2, half * 2);
  ctx.strokeRect(-half, -half, half * 2, half * 2);
  ctx.restore();
}

export async function exportPayoutReportImage({
  session,
  fileCount,
  pilots,
  summary,
  grandTotal,
}: ExportPayoutImageOptions): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  // Preload portraits and ore icons in parallel (CORS-safe, graceful fallback)
  const avatarUrls = new Map<string, string>();
  for (const p of pilots) {
    if (p.characterId) {
      avatarUrls.set(p.characterName, `https://images.evetech.net/characters/${p.characterId}/portrait?size=128`);
    }
  }
  const oreUrls = new Map<number, string>();
  for (const p of pilots) {
    for (const item of p.items) {
      if (item.typeId && !oreUrls.has(item.typeId)) {
        oreUrls.set(item.typeId, `https://images.evetech.net/types/${item.typeId}/icon?size=32`);
      }
    }
  }
  for (const row of summary) {
    if (row.typeId && !oreUrls.has(row.typeId)) {
      oreUrls.set(row.typeId, `https://images.evetech.net/types/${row.typeId}/icon?size=32`);
    }
  }

  const avatarImages = new Map<string, HTMLImageElement | null>();
  const oreImages = new Map<number, HTMLImageElement | null>();
  await Promise.all([
    ...Array.from(avatarUrls.entries()).map(async ([name, url]) => {
      avatarImages.set(name, await loadImageSafe(url));
    }),
    ...Array.from(oreUrls.entries()).map(async ([id, url]) => {
      oreImages.set(id, await loadImageSafe(url));
    }),
  ]);

  // Layout geometry
  const scale = 2;
  const width = 1280;
  const padX = 48;
  const padY = 44;
  const contentW = width - padX * 2;
  const colGap = 20;
  const cardW = (contentW - colGap) / 2;
  const cardPad = 22;
  const cardHeaderH = 60;
  const tableHeaderH = 30;
  const itemRowH = 34;
  const cardFooterH = 44;

  // Pair pilots into 2-column rows so each row shares uniform card height
  const pilotRows: Array<{ pilots: PilotPayoutCard[]; height: number }> = [];
  for (let i = 0; i < pilots.length; i += 2) {
    const pair = pilots.slice(i, i + 2);
    const maxItems = Math.max(...pair.map((p) => p.items.length), 1);
    const h = cardPad + cardHeaderH + 18 + tableHeaderH + maxItems * itemRowH + 14 + cardFooterH + cardPad - 8;
    pilotRows.push({ pilots: pair, height: h });
  }

  const headerH = 92;
  const sectionGap = 24;
  const gridTotalH =
    pilotRows.reduce((sum, r) => sum + r.height, 0) + Math.max(0, pilotRows.length - 1) * colGap;

  const summaryPad = 26;
  const summaryHeaderH = 46;
  const summaryTableHeaderH = 34;
  const summaryRowH = 36;
  const summaryFooterH = 48;
  const summaryH =
    summaryPad + summaryHeaderH + 12 + summaryTableHeaderH + Math.max(summary.length, 1) * summaryRowH + 16 + summaryFooterH + summaryPad - 8;

  const height = padY + headerH + sectionGap + gridTotalH + (pilots.length > 0 ? sectionGap : 0) + summaryH + padY;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas konnte nicht erstellt werden.');
  ctx.scale(scale, scale);

  // Background + subtle top pastel wash
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, width, height);
  const grad = ctx.createRadialGradient(width * 0.5, -80, 20, width * 0.5, -80, width * 0.65);
  grad.addColorStop(0, 'rgba(196, 181, 253, 0.08)');
  grad.addColorStop(1, 'rgba(10, 12, 16, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, 420);

  // Top Header
  let cursorY = padY;
  ctx.textBaseline = 'top';
  ctx.fillStyle = COLORS.textSecondary;
  ctx.font = `500 11px ${FONT_MONO}`;
  ctx.fillText('EVE ONLINE / FLEET OPERATIONS', padX, cursorY);

  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.textPrimary;
  ctx.font = `700 32px ${FONT_SANS}`;
  ctx.fillText(fitText(ctx, session.name, contentW), padX, cursorY + 20);

  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.textMuted;
  ctx.font = `500 11px ${FONT_MONO}`;
  ctx.fillText(
    `FLEET PAYOUT REPORT / ${formatDateTime(session.createdAt)} · ${fileCount} LOGS ARCHIVIERT`,
    padX,
    cursorY + 62,
  );

  // Header bottom border
  ctx.strokeStyle = COLORS.cardBorder;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, cursorY + headerH);
  ctx.lineTo(width - padX, cursorY + headerH);
  ctx.stroke();

  cursorY += headerH + sectionGap;

  // Pilot Cards Grid
  for (const row of pilotRows) {
    row.pilots.forEach((pilot, colIdx) => {
      const cx = padX + colIdx * (cardW + colGap);
      const cy = cursorY;
      const ch = row.height;

      // Card surface
      drawRoundRect(ctx, cx, cy, cardW, ch, 14);
      ctx.fillStyle = COLORS.card;
      ctx.fill();
      ctx.strokeStyle = COLORS.cardBorder;
      ctx.lineWidth = 1;
      ctx.stroke();

      // Avatar
      const avSize = 56;
      const avX = cx + cardPad;
      const avY = cy + cardPad;
      const img = avatarImages.get(pilot.characterName);
      ctx.save();
      drawRoundRect(ctx, avX, avY, avSize, avSize, 10);
      ctx.clip();
      if (img) {
        ctx.drawImage(img, avX, avY, avSize, avSize);
      } else {
        ctx.fillStyle = COLORS.avatarBg;
        ctx.fillRect(avX, avY, avSize, avSize);
        ctx.fillStyle = COLORS.textSecondary;
        ctx.font = `600 15px ${FONT_MONO}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(getInitials(pilot.characterName) || '?', avX + avSize / 2, avY + avSize / 2);
      }
      ctx.restore();
      drawRoundRect(ctx, avX, avY, avSize, avSize, 10);
      ctx.strokeStyle = 'rgba(255,255,255,0.09)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Pilot title
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = COLORS.textSecondary;
      ctx.font = `500 10px ${FONT_MONO}`;
      ctx.fillText('FLEET PILOT', avX + avSize + 16, avY + 6);

      ctx.fillStyle = COLORS.textPrimary;
      ctx.font = `700 19px ${FONT_SANS}`;
      ctx.fillText(fitText(ctx, pilot.characterName, cardW - cardPad * 2 - avSize - 105), avX + avSize + 16, avY + 24);

      ctx.textAlign = 'right';
      ctx.fillStyle = COLORS.textSecondary;
      ctx.font = `500 11px ${FONT_MONO}`;
      ctx.fillText(`${String(pilot.items.length).padStart(2, '0')} ITEMS`, cx + cardW - cardPad, avY + 34);

      // Table header
      const thY = avY + cardHeaderH + 18;
      const qtyColX = cx + cardW - cardPad - 140;
      const valColX = cx + cardW - cardPad;
      const innerLeft = cx + cardPad;
      const innerRight = cx + cardW - cardPad;

      ctx.textAlign = 'left';
      ctx.fillStyle = COLORS.textMuted;
      ctx.font = `500 10px ${FONT_MONO}`;
      ctx.fillText('ERZ / ITEM', innerLeft, thY);
      ctx.textAlign = 'right';
      ctx.fillText('MENGE', qtyColX, thY);
      ctx.fillText('WERT', valColX, thY);

      ctx.strokeStyle = COLORS.cardBorder;
      ctx.beginPath();
      ctx.moveTo(innerLeft, thY + 22);
      ctx.lineTo(innerRight, thY + 22);
      ctx.stroke();

      // Item rows
      const maxValWidth = valColX - qtyColX - 18;
      let ry = thY + tableHeaderH;
      pilot.items.forEach((item, idx) => {
        const midY = ry + itemRowH / 2;
        const oreIcon = item.typeId ? oreImages.get(item.typeId) : null;
        if (oreIcon) {
          ctx.drawImage(oreIcon, innerLeft, midY - 9, 18, 18);
        } else {
          drawOreFallback(ctx, innerLeft, midY - 9, 18);
        }

        const qtyText = formatNumber(item.quantity);
        ctx.font = `400 13px ${FONT_MONO}`;
        const qtyWidth = ctx.measureText(qtyText).width;

        const fullValText = formatIsk(item.totalPayout);
        const valText =
          item.totalPayout != null &&
          Math.abs(item.totalPayout) >= 1000 &&
          ctx.measureText(fullValText).width > maxValWidth
            ? formatIskCompactWithUnit(item.totalPayout)
            : fullValText;

        const label = item.isCompressed ? `${item.itemName} [C]` : item.itemName;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = COLORS.textBody;
        ctx.font = `400 13px ${FONT_SANS}`;
        const maxLabelW = Math.max(80, qtyColX - qtyWidth - innerLeft - 42);
        ctx.fillText(fitText(ctx, label, maxLabelW), innerLeft + 26, midY);

        ctx.textAlign = 'right';
        ctx.font = `400 13px ${FONT_MONO}`;
        ctx.fillText(qtyText, qtyColX, midY);

        ctx.fillStyle = COLORS.textPrimary;
        ctx.fillText(valText, valColX, midY);

        if (idx < pilot.items.length - 1) {
          ctx.strokeStyle = COLORS.rowBorder;
          ctx.beginPath();
          ctx.moveTo(innerLeft, ry + itemRowH);
          ctx.lineTo(innerRight, ry + itemRowH);
          ctx.stroke();
        }
        ry += itemRowH;
      });

      // Card footer
      const fy = cy + ch - cardPad - 26;
      ctx.strokeStyle = COLORS.cardBorder;
      ctx.beginPath();
      ctx.moveTo(innerLeft, fy - 12);
      ctx.lineTo(innerRight, fy - 12);
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = COLORS.textBody;
      ctx.font = `600 11px ${FONT_MONO}`;
      ctx.fillText('AUSZAHLUNG', innerLeft, fy + 8);

      ctx.textAlign = 'right';
      ctx.fillStyle = COLORS.accent;
      ctx.font = `700 18px ${FONT_MONO}`;
      ctx.fillText(
        pilot.hasMissingPrice && pilot.totalPayout === 0 ? '—' : formatIsk(pilot.totalPayout),
        innerRight,
        fy + 8,
      );
    });

    cursorY += row.height + colGap;
  }

  if (pilots.length > 0) cursorY += sectionGap - colGap;

  // Full-width Summary Card
  drawRoundRect(ctx, padX, cursorY, contentW, summaryH, 14);
  ctx.fillStyle = COLORS.card;
  ctx.fill();
  ctx.strokeStyle = COLORS.cardBorder;
  ctx.lineWidth = 1;
  ctx.stroke();

  const sx = padX + summaryPad;
  const sRight = padX + contentW - summaryPad;
  let sy = cursorY + summaryPad;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = COLORS.textPrimary;
  ctx.font = `700 21px ${FONT_SANS}`;
  ctx.fillText('SUMMARY', sx, sy);

  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.textSecondary;
  ctx.font = `500 11px ${FONT_MONO}`;
  ctx.fillText(`${String(summary.length).padStart(2, '0')} ORE / ITEM TYPES`, sRight, sy + 8);

  ctx.strokeStyle = COLORS.cardBorder;
  ctx.beginPath();
  ctx.moveTo(sx, sy + summaryHeaderH - 8);
  ctx.lineTo(sRight, sy + summaryHeaderH - 8);
  ctx.stroke();

  sy += summaryHeaderH + 8;

  const sumQtyX = sRight - 360;
  const sumUnitX = sRight - 180;

  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.textMuted;
  ctx.font = `500 10px ${FONT_MONO}`;
  ctx.fillText('ERZ / ITEM', sx, sy);
  ctx.textAlign = 'right';
  ctx.fillText('MENGE', sumQtyX, sy);
  ctx.fillText('AUSZAHLUNG / STÜCK', sumUnitX, sy);
  ctx.fillText('AUSZAHLUNG', sRight, sy);

  ctx.strokeStyle = COLORS.cardBorder;
  ctx.beginPath();
  ctx.moveTo(sx, sy + 24);
  ctx.lineTo(sRight, sy + 24);
  ctx.stroke();

  sy += summaryTableHeaderH;

  summary.forEach((row, idx) => {
    const midY = sy + summaryRowH / 2;
    const oreIcon = row.typeId ? oreImages.get(row.typeId) : null;
    if (oreIcon) {
      ctx.drawImage(oreIcon, sx, midY - 9, 18, 18);
    } else {
      drawOreFallback(ctx, sx, midY - 9, 18);
    }

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = COLORS.textBody;
    ctx.font = `400 13px ${FONT_SANS}`;
    ctx.fillText(fitText(ctx, row.itemName, sumQtyX - sx - 120), sx + 26, midY);

    ctx.textAlign = 'right';
    ctx.font = `400 13px ${FONT_MONO}`;
    ctx.fillText(formatNumber(row.quantity), sumQtyX, midY);
    ctx.fillText(row.unitPayoutPrice != null ? formatIsk(row.unitPayoutPrice, true) : '—', sumUnitX, midY);

    ctx.fillStyle = COLORS.textPrimary;
    ctx.fillText(formatIsk(row.totalPayout), sRight, midY);

    if (idx < summary.length - 1) {
      ctx.strokeStyle = COLORS.rowBorder;
      ctx.beginPath();
      ctx.moveTo(sx, sy + summaryRowH);
      ctx.lineTo(sRight, sy + summaryRowH);
      ctx.stroke();
    }
    sy += summaryRowH;
  });

  // Summary footer
  const sFooterY = cursorY + summaryH - summaryPad - 26;
  ctx.strokeStyle = COLORS.cardBorder;
  ctx.beginPath();
  ctx.moveTo(sx, sFooterY - 14);
  ctx.lineTo(sRight, sFooterY - 14);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = COLORS.textBody;
  ctx.font = `600 12px ${FONT_MONO}`;
  ctx.fillText('GESAMTAUSZAHLUNG', sx, sFooterY + 8);

  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.accent;
  ctx.font = `700 22px ${FONT_MONO}`;
  ctx.fillText(formatIsk(grandTotal), sRight, sFooterY + 8);

  // Download PNG
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('PNG konnte nicht erzeugt werden.');
  const safeName = session.name.replace(/[<>:"/\\|?*]+/g, '_').trim() || 'payout-report';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}_payout.png`;
  a.click();
  URL.revokeObjectURL(url);
}
