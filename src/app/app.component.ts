import { AfterViewInit, ChangeDetectorRef, Component, ElementRef, OnDestroy, ViewChild, ViewEncapsulation } from '@angular/core';
import { categoryImage, CategoryStyle, ChartOptions, paletteColor, palettes, RaceChart, RaceData } from './race-chart';
import { blankDraft, DataDraft, dateLabel, Field, fields, ImageSlot, readDelimited, readLegacyJson, validateDraft } from './race-data';

const sampleTitle = '1 USD vs. Weakest Currency';
const emptyDraftMessage = 'Add at least one complete row to preview a chart.';
const sampleUrl = 'assets/data/data.csv';
const pageSize = 10;
const initialOptions: ChartOptions = {
  count: 12,
  palette: 'Bright',
  spacing: 'Comfortable',
  valuePlacement: 'Outside',
  numberFormat: 'Auto',
  units: '',
  showImages: true,
  shortLabels: false,
};

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  encapsulation: ViewEncapsulation.None,
})
export class AppComponent implements AfterViewInit, OnDestroy {
  @ViewChild('chart', { static: true }) private chartElement!: ElementRef<SVGSVGElement>;

  protected readonly sampleUrl = sampleUrl;
  protected readonly fields = fields;
  protected readonly paletteNames = Object.keys(palettes) as ChartOptions['palette'][];
  protected readonly imageSlots = [
    { key: 'startImage', label: 'Start image' },
    { key: 'endImage', label: 'End image' },
  ] as const;
  protected readonly speeds = [
    { label: 'Slower', value: 0.5 },
    { label: 'Normal', value: 1 },
    { label: 'Faster', value: 2 },
  ];
  protected readonly options = { ...initialOptions };
  protected readonly styles = new Map<string, CategoryStyle>();
  private customTitle?: string;
  protected get title(): string {
    return this.customTitle ?? (this.activeSource === 'Currency sample' ? sampleTitle : 'Bar chart race');
  }
  protected set title(value: string) {
    this.customTitle = value;
  }
  protected dateFormat = 'Auto';
  protected speed = 1;
  protected position = 0;
  protected start = 0;
  protected end = 0;
  protected playing = false;
  protected tab: 'data' | 'chart' = 'data';
  protected draft = blankDraft();
  protected validation = validateDraft(this.draft);
  protected chartData?: RaceData;
  protected activeSource = '';
  protected category = '';
  protected showTable = false;
  protected showPaste = false;
  protected pasteText = '';
  protected page = 0;
  protected loading = false;
  protected dragging = false;
  protected dataMessage = '';
  protected imageMessage = '';
  private sampleText?: string;
  private request = 0;
  private chart!: RaceChart;
  private observer?: ResizeObserver;
  private animation?: number;
  private previousTime?: number;

  constructor(private readonly changeDetector: ChangeDetectorRef) {}

  ngAfterViewInit(): void {
    this.chart = new RaceChart(this.chartElement.nativeElement);
    this.observer = new ResizeObserver(() => this.draw());
    this.observer.observe(this.chartElement.nativeElement);
    queueMicrotask(() => void this.loadSample());
  }

  ngOnDestroy(): void {
    this.request++;
    this.pause();
    this.observer?.disconnect();
    for (const style of this.styles.values()) this.releaseImages(style);
  }

  protected async loadSample(): Promise<void> {
    const request = this.beginImport();
    try {
      if (this.sampleText === undefined) {
        const response = await fetch(sampleUrl);
        if (!response.ok) throw new Error('The currency sample could not be loaded.');
        this.sampleText = await response.text();
      }
      if (request !== this.request) return;
      this.setDraft(readDelimited(this.sampleText, 'Currency sample'), false);
      this.applyData();
    } catch {
      if (request === this.request) this.dataMessage = 'The currency sample could not be loaded. Try again or upload a CSV.';
    } finally {
      this.finishImport(request);
    }
  }

  protected chooseFile(input: HTMLInputElement, json = false): void {
    const file = input.files?.[0];
    input.value = '';
    if (file) void this.importFile(file, json);
  }

  protected dropFile(event: DragEvent): void {
    event.preventDefault();
    this.dragging = false;
    const file = event.dataTransfer?.files[0];
    if (file) void this.importFile(file);
  }

  private async importFile(file: File, json = false): Promise<void> {
    const request = this.beginImport();
    try {
      if (!file.name.toLowerCase().endsWith(json ? '.json' : '.csv')) {
        throw new Error(json ? 'Choose a .json file.' : 'Choose a .csv file.');
      }
      const text = await file.text();
      if (request !== this.request) return;
      this.setDraft(json ? readLegacyJson(text, file.name) : readDelimited(text, file.name));
    } catch (error) {
      if (request === this.request) {
        this.dataMessage = error instanceof SyntaxError ? 'This file contains invalid JSON.'
          : error instanceof Error ? error.message : 'The file could not be read.';
      }
    } finally {
      this.finishImport(request);
    }
  }

  protected pasteData(): void {
    const request = this.beginImport();
    try {
      this.setDraft(readDelimited(this.pasteText, 'Pasted data', true));
      this.pasteText = '';
      this.showPaste = false;
    } catch (error) {
      this.dataMessage = error instanceof Error ? error.message : 'The pasted data could not be read.';
    } finally {
      this.finishImport(request);
    }
  }

  protected newData(): void {
    const request = this.beginImport();
    this.setDraft(blankDraft());
    this.finishImport(request);
  }

  protected mapColumn(key: Field, column: string): void {
    this.draft.mapping[key] = Number(column);
    this.revalidate();
  }

  protected editCell(row: number, column: number, value: string): void {
    this.draft.rows[row][column] = value;
    this.revalidate();
  }

  protected addRow(): void {
    this.draft.rows.push(this.draft.columns.map(() => ''));
    this.showRow(this.draft.rows.length - 1);
    this.revalidate();
  }

  protected removeRow(row: number): void {
    this.draft.rows.splice(row, 1);
    this.page = Math.min(this.page, this.pageCount - 1);
    this.revalidate();
  }

  protected get pageCount(): number {
    return Math.max(1, Math.ceil(this.draft.rows.length / pageSize));
  }

  protected get firstRow(): number {
    return this.page * pageSize;
  }

  protected get visibleRows(): string[][] {
    return this.draft.rows.slice(this.firstRow, this.firstRow + pageSize);
  }

  protected get firstIssues(): [number, string][] {
    const issues = [];
    for (const issue of this.validation.rowIssues) {
      issues.push(issue);
      if (issues.length === 3) break;
    }
    return issues;
  }

  protected showRow(row: number): void {
    this.showTable = true;
    this.page = Math.floor(row / pageSize);
  }

  protected applyData(): void {
    this.revalidate();
    const { points, mappingIssues, rowIssues } = this.validation;
    if (mappingIssues.length || rowIssues.size) return;
    if (!points.length) {
      this.dataMessage = emptyDraftMessage;
      return;
    }

    this.pause();
    this.chartData = new RaceData(points);
    this.activeSource = this.draft.label;
    const names = new Set(this.chartData.categories.map(({ name }) => name));
    for (const [name, style] of this.styles) {
      if (names.has(name)) continue;
      this.releaseImages(style);
      this.styles.delete(name);
    }
    if (!names.has(this.category)) this.category = this.chartData.categories[0].name;
    this.imageMessage = '';
    this.start = this.position = 0;
    this.end = this.chartData.dates.length - 1;
    this.dataMessage = '';
    this.draw();
  }

  protected setOption<K extends keyof ChartOptions>(key: K, value: ChartOptions[K]): void {
    this.options[key] = value;
    this.draw();
  }

  protected setCount(value: string): void {
    const count = Number(value);
    if (Number.isInteger(count) && count >= 1 && count <= 30) this.setOption('count', count);
  }

  protected setCategoryColor(value?: string): void {
    this.styles.set(this.category, { ...this.styles.get(this.category), color: value });
    this.draw();
  }

  protected get categoryColor(): string {
    const index = this.chartData?.categories.findIndex(({ name }) => name === this.category) ?? 0;
    return this.styles.get(this.category)?.color || paletteColor(this.options.palette, Math.max(0, index));
  }

  protected get selectedCategory() {
    const data = this.chartData;
    return data?.categoryAt(this.category, data.dates[Math.floor(this.position)]);
  }

  protected imageFor(slot: ImageSlot): string {
    const selected = this.selectedCategory;
    return selected ? categoryImage(selected, this.styles.get(this.category), slot) : '';
  }

  protected chooseCategoryImage(slot: ImageSlot, input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!/^image\/(?:png|jpeg|webp|gif|avif)$/.test(file.type)) {
      this.imageMessage = 'Choose a PNG, JPEG, WebP, GIF, or AVIF image.';
      return;
    }
    this.setCategoryImage(slot, URL.createObjectURL(file));
  }

  protected setCategoryImage(slot: ImageSlot, image: string | null | undefined): void {
    const style = this.styles.get(this.category);
    const previous = style?.[slot];
    if (previous) URL.revokeObjectURL(previous);
    this.styles.set(this.category, { ...style, [slot]: image });
    this.imageMessage = '';
    this.draw();
  }

  protected setRange(edge: 'start' | 'end', value: number): void {
    this.pause();
    if (edge === 'start') {
      this.start = value;
      this.end = Math.max(value, this.end);
    } else {
      this.end = value;
      this.start = Math.min(value, this.start);
    }
    this.position = Math.min(this.end, Math.max(this.start, this.position));
    this.draw();
  }

  protected seek(value: number): void {
    this.pause();
    this.position = value;
    this.draw();
  }

  protected togglePlayback(): void {
    if (this.playing) {
      this.pause();
      return;
    }
    if (this.start === this.end) return;
    if (this.position >= this.end) this.seek(this.start);
    this.playing = true;
    this.animation = requestAnimationFrame(this.tick);
  }

  protected get currentDate(): string {
    const dates = this.chartData?.dates;
    if (!dates) return '';
    const index = Math.floor(this.position);
    const start = dates[index];
    const end = dates[Math.ceil(this.position)];
    const date = start + (end - start) * (this.position - index);
    if (this.dateFormat === 'Year') return new Date(date).toISOString().slice(0, 4);
    if (this.dateFormat === 'Full date') return new Date(date).toISOString().slice(0, 10);
    return dateLabel(date);
  }

  protected get progress(): number {
    return this.end > this.start ? (this.position - this.start) * 100 / (this.end - this.start) : 0;
  }

  protected dateLabel(date: number): string {
    return dateLabel(date);
  }

  private readonly tick = (time: number): void => {
    if (this.previousTime !== undefined) {
      const elapsed = Math.min(time - this.previousTime, 100);
      this.position = Math.min(this.end, this.position + elapsed * this.speed / 2500);
      this.draw();
      this.changeDetector.markForCheck();
    }
    this.previousTime = time;
    if (this.position >= this.end) this.pause();
    else this.animation = requestAnimationFrame(this.tick);
  };

  private pause(): void {
    if (this.animation !== undefined) cancelAnimationFrame(this.animation);
    this.animation = this.previousTime = undefined;
    this.playing = false;
  }

  private draw(): void {
    if (this.chartData) this.chart.render(this.chartData, this.position, this.options, this.styles);
  }

  private beginImport(): number {
    this.loading = true;
    this.dataMessage = '';
    return ++this.request;
  }

  private finishImport(request: number): void {
    if (request !== this.request) return;
    this.loading = false;
    this.changeDetector.markForCheck();
  }

  private setDraft(draft: DataDraft, showTable = true): void {
    this.draft = draft;
    this.page = 0;
    this.showTable = showTable;
    this.revalidate();
  }

  private revalidate(): void {
    this.validation = validateDraft(this.draft);
    if (this.dataMessage === emptyDraftMessage && this.validation.points.length) this.dataMessage = '';
  }

  private releaseImages(style: CategoryStyle): void {
    for (const { key } of this.imageSlots) {
      const image = style[key];
      if (image) URL.revokeObjectURL(image);
    }
  }
}
