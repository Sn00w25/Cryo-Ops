import crypto from 'node:crypto';

export interface ParsedLootEntry {
  id: string;
  timestamp: string;
  characterName: string;
  itemName: string;
  itemGroup: string;
  quantity: number;
}

function parseNumberFlexible(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return NaN;
  // German thousands separator (e.g. 1.024 or 1.182.732)
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    return Number(cleaned.replace(/\./g, '').replace(',', '.'));
  }
  // English thousands separator (e.g. 1,024 or 1,182,732.5)
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
    return Number(cleaned.replace(/,/g, ''));
  }
  return Number(cleaned.replace(',', '.'));
}

function normalizeHeader(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function parseEveLootLog(content: string): ParsedLootEntry[] {
  const stripped = content.replace(/^\uFEFF/, '');
  const lines = stripped
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  if (lines.length === 0) return [];

  const splitRow = (line: string): string[] => {
    if (line.includes('\t')) {
      return line.split('\t').map((c) => c.trim());
    }
    if (line.includes(';')) {
      return line.split(';').map((c) => c.trim());
    }
    // Fallback for multi-space aligned copy/paste
    return line.split(/\s{2,}/).map((c) => c.trim());
  };

  let timeIdx = 0;
  let charIdx = 1;
  let itemIdx = 2;
  let qtyIdx = 3;
  let groupIdx = 4;
  let startRow = 0;

  const HEADER_TIME_TOKENS = new Set(['time', 'zeit', 'date', 'datum', 'timestamp']);
  const HEADER_CHAR_TOKENS = new Set(['character', 'charactername', 'pilot', 'member', 'spieler', 'charakter']);
  const HEADER_ITEM_TOKENS = new Set(['itemtype', 'item', 'itemname', 'type', 'erz', 'gegenstand']);
  const HEADER_QTY_TOKENS = new Set(['quantity', 'qty', 'amount', 'menge', 'anzahl']);
  const HEADER_GROUP_TOKENS = new Set(['itemgroup', 'group', 'gruppe', 'itemgruppe']);

  const firstCols = splitRow(lines[0]).map(normalizeHeader);
  let headerHits = 0;
  for (const h of firstCols) {
    if (
      HEADER_TIME_TOKENS.has(h) ||
      HEADER_CHAR_TOKENS.has(h) ||
      HEADER_ITEM_TOKENS.has(h) ||
      HEADER_QTY_TOKENS.has(h) ||
      HEADER_GROUP_TOKENS.has(h)
    ) {
      headerHits++;
    }
  }
  const looksLikeHeader = headerHits >= 2;

  if (looksLikeHeader) {
    startRow = 1;
    timeIdx = -1;
    charIdx = -1;
    itemIdx = -1;
    qtyIdx = -1;
    groupIdx = -1;
    firstCols.forEach((h, i) => {
      if (timeIdx === -1 && HEADER_TIME_TOKENS.has(h)) timeIdx = i;
      else if (charIdx === -1 && HEADER_CHAR_TOKENS.has(h)) charIdx = i;
      else if (itemIdx === -1 && HEADER_ITEM_TOKENS.has(h)) itemIdx = i;
      else if (qtyIdx === -1 && HEADER_QTY_TOKENS.has(h)) qtyIdx = i;
      else if (groupIdx === -1 && HEADER_GROUP_TOKENS.has(h)) groupIdx = i;
    });
  }

  const parsed: ParsedLootEntry[] = [];
  for (let i = startRow; i < lines.length; i++) {
    const cols = splitRow(lines[i]);
    if (cols.length < 3) continue;

    // Handle 4-column clipboard order: Time | Item | Quantity | Member
    let timestamp = timeIdx >= 0 ? cols[timeIdx] ?? '' : '';
    let characterName = charIdx >= 0 ? cols[charIdx] ?? '' : '';
    let itemName = itemIdx >= 0 ? cols[itemIdx] ?? '' : '';
    let rawQty = qtyIdx >= 0 ? cols[qtyIdx] ?? '' : '';
    const itemGroup = groupIdx >= 0 ? cols[groupIdx] ?? '' : '';

    if (!looksLikeHeader && cols.length >= 4) {
      // Detect whether col[2] is numeric (Time | Item | Qty | Member) vs col[3] numeric (Time | Member | Item | Qty)
      const q2 = parseNumberFlexible(cols[2]);
      const q3 = parseNumberFlexible(cols[3]);
      if (!Number.isNaN(q2) && Number.isNaN(q3)) {
        timestamp = cols[0];
        itemName = cols[1];
        rawQty = cols[2];
        characterName = cols[3];
      }
    }

    const quantity = parseNumberFlexible(rawQty);
    if (!characterName || !itemName || Number.isNaN(quantity) || quantity <= 0) {
      continue;
    }

    // Normalize timestamp YYYY.MM.DD HH:mm:ss -> keep clean string
    const normalizedTs = timestamp || new Date().toISOString().replace('T', ' ').slice(0, 19);
    const id = crypto
      .createHash('sha256')
      .update(`${normalizedTs}|${characterName}|${itemName}|${quantity}|${i}`)
      .digest('hex')
      .slice(0, 24);

    parsed.push({
      id,
      timestamp: normalizedTs,
      characterName,
      itemName,
      itemGroup,
      quantity,
    });
  }

  return parsed;
}
