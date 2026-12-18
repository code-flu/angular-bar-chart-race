import { csvParseRows, tsvParseRows } from 'd3';

export const fields = [
  { key: 'date', label: 'Date', required: true, aliases: ['date', 'year', 'time', 'period'] },
  { key: 'name', label: 'Name', required: true, aliases: ['name', 'category', 'label', 'item'] },
  { key: 'value', label: 'Value', required: true, aliases: ['value', 'amount', 'count', 'total'] },
  { key: 'code', label: 'Short label', required: false, aliases: ['code', 'shortlabel', 'abbr'] },
  { key: 'startImage', label: 'Start image', required: false, aliases: ['startimage', 'startimageurl', 'image', 'icon', 'flag', 'imageurl'] },
  { key: 'endImage', label: 'End image', required: false, aliases: ['endimage', 'endimageurl'] },
] as const;

export type Field = typeof fields[number]['key'];
export type ImageSlot = 'startImage' | 'endImage';
export type ColumnMapping = Record<Field, number>;

export interface DataDraft {
  label: string;
  columns: string[];
  rows: string[][];
  mapping: ColumnMapping;
}

export interface DataPoint {
  date: number;
  name: string;
  value: number;
  code: string;
  startImage: string;
  endImage: string;
}

export function blankDraft(): DataDraft {
  return createDraft('New dataset', ['date', 'name', 'value', 'code', 'start_image', 'end_image'], [
    ['', '', '', '', '', ''],
  ]);
}

export function readDelimited(text: string, label: string, fromClipboard = false): DataDraft {
  const source = text.replace(/^\uFEFF/, '');
  const firstLine = fromClipboard ? source.replace(/^(?:[^\S\r\n]*[\r\n])+/, '').split(/[\r\n]/, 1)[0] : '';
  const parse = firstLine.includes('\t')
    ? tsvParseRows
    : csvParseRows;
  const [headers, ...rows] = parse(source).filter((row) => row.some((cell) => cell.trim()));
  if (!headers) throw new Error('Add a header row and at least one row of data.');
  return createDraft(label, headers, rows);
}

export function readLegacyJson(text: string, label: string): DataDraft {
  const records: unknown = JSON.parse(text.replace(/^\uFEFF/, ''));
  if (!Array.isArray(records) || !records.length || records.some(
    (record) => !record || typeof record !== 'object' || Array.isArray(record),
  )) {
    throw new Error('Choose a JSON file containing an array of data rows.');
  }
  const columns = [...new Set(records.flatMap((record) => Object.keys(record)))];
  return createDraft(label, columns, records.map((record) => columns.map((column) => {
    const value: unknown = record[column];
    return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  })));
}

function createDraft(label: string, headers: string[], rows: string[][]): DataDraft {
  const width = rows.reduce((max, row) => Math.max(max, row.length), headers.length);
  const columns = Array.from({ length: width }, (_, index) =>
    headers[index]?.trim() || `Column ${index + 1}`);
  const normalized = columns.map((column) => column.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const mapping = Object.fromEntries(fields.map(({ key, aliases }) => [
    key,
    aliases.map((alias) => normalized.indexOf(alias)).find((index) => index >= 0) ?? -1,
  ])) as ColumnMapping;

  return { label, columns, rows, mapping };
}

export function validateDraft(draft: DataDraft) {
  const mappingIssues: string[] = [];
  const rowIssues = new Map<number, string>();
  const points: DataPoint[] = [];
  const selected = new Set<number>();
  const datesByName = new Map<string, Set<number>>();

  for (const field of fields) {
    const column = draft.mapping[field.key];
    if (column < 0) {
      if (field.required) mappingIssues.push(`Choose a column for ${field.label.toLowerCase()}.`);
    } else if (selected.has(column)) {
      mappingIssues.push('Use a different column for each field.');
      break;
    } else {
      selected.add(column);
    }
  }
  if (mappingIssues.length) return { mappingIssues, rowIssues, points };

  draft.rows.forEach((row, index) => {
    if (!row.some((cell) => cell.trim())) return;
    const read = (key: Field) => row[draft.mapping[key]]?.trim() ?? '';
    const date = parseDate(read('date'));
    const name = read('name');
    const rawValue = read('value');
    const value = Number(rawValue);
    const rawStartImage = read('startImage');
    const rawEndImage = read('endImage');
    const startImage = imageSource(rawStartImage);
    const endImage = imageSource(rawEndImage);
    const issues: string[] = [];
    if (date === undefined) issues.push('Use YYYY, YYYY-MM, or YYYY-MM-DD for the date.');
    if (!name) issues.push('Enter a name.');
    if (!rawValue || !Number.isFinite(value)) issues.push('Enter a valid number.');
    if (rawStartImage && !startImage) issues.push('Use an HTTPS URL or a bundled filename for the start image.');
    if (rawEndImage && !endImage) issues.push('Use an HTTPS URL or a bundled filename for the end image.');
    if (date !== undefined && name) {
      const dates = datesByName.get(name) ?? new Set<number>();
      if (dates.has(date)) issues.push('This name already appears on this date.');
      dates.add(date);
      datesByName.set(name, dates);
    }
    if (issues.length) {
      rowIssues.set(index, issues.join(' '));
    } else if (date !== undefined) {
      points.push({ date, name, value, code: read('code'), startImage, endImage });
    }
  });
  return { mappingIssues, rowIssues, points };
}

function parseDate(value: string): number | undefined {
  if (!/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(value)) return undefined;
  const iso = [value.slice(0, 4), value.slice(5, 7) || '01', value.slice(8, 10) || '01'].join('-');
  const date = Date.parse(`${iso}T00:00:00Z`);
  if (!Number.isNaN(date) && new Date(date).toISOString().slice(0, 10) === iso) return date;
  return undefined;
}

function imageSource(value: string): string {
  if (/^[\w.-]+\.(?:png|jpe?g|webp|gif|avif)$/i.test(value)) return `assets/images/${value}`;
  if (!/^https:\/\/[^\s]+$/i.test(value)) return '';
  try {
    return new URL(value).protocol === 'https:' ? value : '';
  } catch {
    return '';
  }
}

export function dateLabel(date: number): string {
  const iso = new Date(date).toISOString();
  if (iso.slice(5, 10) === '01-01') return iso.slice(0, 4);
  if (iso.slice(8, 10) === '01') return iso.slice(0, 7);
  return iso.slice(0, 10);
}
