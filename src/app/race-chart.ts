import { axisTop, color, format, interpolateNumber, scaleLinear, select } from 'd3';
import { DataPoint } from './race-data';

export const palettes = {
  'Bright': ['#274bc4', '#0d766e', '#8149a8', '#bc5033', '#9a660b', '#a43f75'],
  'Ocean': ['#1c3d87', '#2870a4', '#2f6479', '#3862b3', '#117970', '#5f579e'],
  'Warm': ['#a84438', '#a16818', '#9a4075', '#ba5233', '#806045', '#913d53'],
} as const;

export interface ChartOptions {
  count: number;
  palette: keyof typeof palettes;
  spacing: 'Compact' | 'Comfortable' | 'Roomy';
  valuePlacement: 'Outside' | 'Inside';
  numberFormat: 'Auto' | 'Whole' | 'Decimal' | 'Compact';
  units: string;
  showImages: boolean;
  shortLabels: boolean;
}

export interface Category {
  name: string;
  code: string;
  image: string;
}

export interface CategoryStyle {
  color?: string;
  image?: string;
}

interface Bar extends Category {
  index: number;
  rank: number;
  value: number;
  opacity: number;
}

interface RankedBar extends Bar {
  present: boolean;
}

const framesPerPeriod = 10;
const autoNumber = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });
const compactNumber = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
const smallNumber = format('.3~g');

export function paletteColor(name: ChartOptions['palette'], index: number): string {
  const colors = palettes[name];
  return colors[index % colors.length];
}

export class RaceData {
  readonly dates: number[];
  readonly categories: Category[];
  private readonly values = new Map<number, Map<string, number>>();
  private readonly frames = new Map<number, RankedBar[]>();

  constructor(points: DataPoint[]) {
    const categories = new Map<string, Category>();
    for (const { date, name, value, code, image } of points) {
      const values = this.values.get(date) ?? new Map<string, number>();
      values.set(name, value);
      this.values.set(date, values);
      const previous = categories.get(name);
      categories.set(name, { name, code: code || previous?.code || '', image: image || previous?.image || '' });
    }
    this.dates = [...this.values.keys()].sort((a, b) => a - b);
    this.categories = [...categories.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  barsAt(position: number, count: number): Bar[] {
    const frame = position * framesPerPeriod;
    const lower = this.frame(Math.floor(frame));
    const fraction = frame % 1;
    const lowerVisible = lower.slice(0, count).filter((bar) => bar.present);
    if (!fraction) return lowerVisible;

    const upper = this.frame(Math.ceil(frame));
    const lowerByName = new Map(lower.map((bar) => [bar.name, bar]));
    const upperByName = new Map(upper.map((bar) => [bar.name, bar]));
    const upperVisible = upper.slice(0, count).filter((bar) => bar.present);
    const visible = new Set([...lowerVisible, ...upperVisible].map((bar) => bar.name));
    return Array.from(visible, (name) => {
      const a = lowerByName.get(name)!;
      const b = upperByName.get(name)!;
      return {
        ...b,
        rank: interpolateNumber(Math.min(a.rank, count), Math.min(b.rank, count))(fraction),
        value: interpolateNumber(a.value, b.value)(fraction),
        opacity: interpolateNumber(
          Number(a.present && a.rank < count), Number(b.present && b.rank < count),
        )(fraction),
      };
    });
  }

  private frame(index: number): RankedBar[] {
    const cached = this.frames.get(index);
    if (cached) return cached;
    const position = index / framesPerPeriod;
    const lower = this.values.get(this.dates[Math.floor(position)])!;
    const upper = this.values.get(this.dates[Math.ceil(position)])!;
    const fraction = position % 1;
    const bars = this.categories.map((category, index) => ({
      ...category,
      index,
      rank: 0,
      value: interpolateNumber(lower.get(category.name) ?? 0, upper.get(category.name) ?? 0)(fraction),
      opacity: 1,
      present: lower.has(category.name) || upper.has(category.name),
    })).sort((a, b) => Number(b.present) - Number(a.present) || b.value - a.value || a.index - b.index);
    bars.forEach((bar, rank) => { bar.rank = rank; });
    if (this.frames.size >= 4) this.frames.delete(this.frames.keys().next().value!);
    this.frames.set(index, bars);
    return bars;
  }
}

export class RaceChart {
  private readonly svg = select(this.element);
  private readonly axis = this.svg.append('g').attr('class', 'chart-axis');
  private readonly rows = this.svg.append('g').attr('class', 'chart-rows');

  constructor(private readonly element: SVGSVGElement) {}

  render(data: RaceData, position: number, options: ChartOptions, styles: Map<string, CategoryStyle>): void {
    const count = Math.min(options.count, data.categories.length);
    const bars = data.barsAt(position, count);
    const width = Math.max(280, Math.floor(this.element.getBoundingClientRect().width));
    const rowHeight = { Compact: 24, Comfortable: 33, Roomy: 42 }[options.spacing];
    const top = 28;
    const height = top + rowHeight * count + 3;
    const nameWidth = Math.min(165, Math.round(width * 0.35));
    const valueWidth = Math.min(108, Math.round(width * 0.22));
    const hasImages = options.showImages && data.categories.some((category) =>
      styles.get(category.name)?.image || category.image);
    const nameEnd = hasImages ? nameWidth - 28 : nameWidth - 9;
    const low = Math.min(0, ...bars.map((bar) => bar.value));
    const high = Math.max(0, ...bars.map((bar) => bar.value));
    const scaleLimit = Number.isFinite(high - low) ? 1 : Math.max(-low, high);
    const x = scaleLinear([low / scaleLimit, high / scaleLimit || (low === 0 ? 1 : 0)],
      [nameWidth + (low < 0 ? valueWidth : 0), width - valueWidth]);
    const xValue = (value: number) => x(value / scaleLimit);
    const ticks = x.ticks(width < 500 ? 3 : 5);
    const numberFormatter = options.numberFormat === 'Whole' ? format(',d')
      : options.numberFormat === 'Decimal' ? format(',.2f')
      : options.numberFormat === 'Compact' ? (value: number) => compactNumber.format(value)
      : (value: number) => Math.abs(value) >= 0.001 || value === 0 ? autoNumber.format(value) : smallNumber(value);

    this.svg.attr('viewBox', `0 0 ${width} ${height}`).attr('height', height);
    this.axis.attr('transform', `translate(0,${top - 4})`).call(
      axisTop(x).tickValues(ticks).tickFormat((value) => compactNumber.format(Number(value) * scaleLimit))
        .tickSizeInner(-(height - top)).tickSizeOuter(0).tickPadding(6),
    );

    const rows = this.rows.selectAll<SVGGElement, Bar>('g.chart-row').data(bars, (bar) => bar.name).join(
      (enter) => {
        const row = enter.append('g').attr('class', 'chart-row');
        row.append('rect').attr('rx', 3);
        row.append('text').attr('class', 'bar-name').attr('dominant-baseline', 'middle')
          .attr('text-anchor', 'end');
        row.append('text').attr('class', 'bar-value').attr('dominant-baseline', 'middle');
        row.append('title');
        return row;
      },
    );
    rows.attr('transform', (bar) => `translate(0,${top + rowHeight * bar.rank})`)
      .attr('opacity', (bar) => bar.opacity);

    rows.each(function (bar) {
      const row = select(this);
      const fill = styles.get(bar.name)?.color || paletteColor(options.palette, bar.index);
      const value = numberFormatter(bar.value);
      const valueLabel = options.units ? `${value} ${options.units}` : value;
      const shownValue = ellipsis(valueLabel, Math.max(5, Math.floor((valueWidth - 10) / 6.5)));
      const name = options.shortLabels && bar.code ? bar.code : bar.name;
      const origin = xValue(0);
      const end = xValue(bar.value);
      const barWidth = Math.abs(end - origin);
      const inside = options.valuePlacement === 'Inside' && barWidth >= shownValue.length * 7 + 10;
      const pointsRight = bar.value >= 0;
      const image = hasImages && (styles.get(bar.name)?.image || bar.image);
      const rgb = color(fill)?.rgb();
      const darkFill = rgb && 0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b < 145;

      row.select('rect').attr('x', Math.min(origin, end)).attr('y', 2)
        .attr('width', barWidth).attr('height', rowHeight - 5).attr('fill', fill);
      row.select('.bar-name').attr('x', nameEnd).attr('y', rowHeight / 2)
        .text(ellipsis(name, Math.max(5, Math.floor(nameEnd / 6.5))));
      row.select('.bar-value').attr('x', end + (pointsRight !== inside ? 6 : -6))
        .attr('y', rowHeight / 2).attr('text-anchor', pointsRight !== inside ? 'start' : 'end')
        .attr('fill', inside && darkFill ? 'white' : '#19243c').text(shownValue);
      row.select('title').text(`${bar.name}: ${valueLabel}`);
      row.selectAll<SVGImageElement, string>('image').data(image ? [image] : [], (source) => source)
        .join((enter) => enter.append('image').attr('href', (source) => source)
          .on('error', function () { this.style.visibility = 'hidden'; }),
        ).attr('x', nameWidth - 23).attr('y', rowHeight / 2 - 9).attr('width', 18).attr('height', 18);
    });
  }
}

function ellipsis(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}
