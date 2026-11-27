import { Component, OnInit } from '@angular/core';
import { listRevenueActuals, PERIODS, saveRevenueActuals, type ActualsRow } from '../../api/mbo';
import { big, field } from '../../shared/client-list.component';
import { ChipComponent } from '../../shared/mbo';
import { downloadCsv, PageHeaderComponent, PANEL, SelectComponent } from '../../shared/ui';

const hkd = new Intl.NumberFormat('en-US');
const num = (s: string) => (s.trim() === '' ? undefined : Number(s.replace(/[^\d.]/g, '')));

/** Finance loads cumulative YTD revenue per employee, by typing it in or uploading a CSV. */
@Component({
  selector: 'app-actuals',
  standalone: true,
  imports: [PageHeaderComponent, SelectComponent, ChipComponent],
  template: `
    <app-page-header title="Revenue Actuals Upload" />

    <section [class]="panel">
      <div class="grid gap-4 border-b border-slate/20 p-5 sm:grid-cols-2 xl:grid-cols-[repeat(3,minmax(0,1fr))_auto] xl:items-end">
        <div class="flex flex-col gap-1.5 text-xs font-medium text-slate">Review period
          <app-select [class]="big" label="Review period" [value]="period" (valueChange)="period = $event; load()" [options]="periods" />
        </div>
        <label class="flex flex-col gap-1.5 text-xs font-medium text-slate">Actuals as of
          <input type="date" [class]="field" [value]="asOf" (input)="asOf = $any($event.target).value" />
        </label>
        <label class="flex flex-col gap-1.5 text-xs font-medium text-slate">Ledger reference
          <input [class]="field" placeholder="eg. GL fee report Sep 2026" [value]="reference" (input)="reference = $any($event.target).value" />
        </label>
        <div class="flex gap-2">
          <button type="button" class="h-9 whitespace-nowrap rounded px-3 text-sm font-semibold text-navy transition hover:bg-mist" (click)="template()">Download template</button>
          <label class="flex h-9 cursor-pointer items-center whitespace-nowrap rounded border border-navy px-3 text-sm font-semibold text-navy transition hover:bg-mist">
            Upload CSV
            <input type="file" accept=".csv,text/csv" class="sr-only" (change)="upload($event)" />
          </label>
        </div>
      </div>

      @if (notice) {
        <p role="status" class="border-b border-slate/20 px-5 py-3 text-xs" [class]="noticeTone">{{ notice }}</p>
      }

      <div class="overflow-x-auto">
        <table class="w-full min-w-[820px] text-sm">
          <thead class="text-left text-xs text-slate">
            <tr>
              <th class="py-3 pl-5 pr-4 font-medium">Employee</th>
              <th class="px-3 py-3 text-right font-medium">Annual target (HKD)</th>
              <th class="px-3 py-3 text-right font-medium">Current actual (HKD)</th>
              <th class="px-3 py-3 font-medium">Source</th>
              <th class="w-56 py-3 pl-3 pr-5 font-medium">New YTD actual (HKD)</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate/15 border-t border-slate/15">
            @if (!rows) {
              @for (i of [0, 1, 2]; track i) { <tr><td colspan="5" class="px-5 py-3"><div class="h-8 animate-pulse rounded bg-mist"></div></td></tr> }
            } @else if (rows.length === 0) {
              <tr><td colspan="5" class="px-5 py-12 text-center text-sm text-slate">No one has a revenue objective in this period.</td></tr>
            } @else {
              @for (r of rows; track r.member.id) {
                <tr>
                  <td class="py-3 pl-5 pr-4">
                    <p class="font-semibold text-night">{{ r.member.name }}</p>
                    <p class="text-xs text-slate">{{ r.member.id }} · {{ r.member.unit }}</p>
                  </td>
                  <td class="px-3 py-3 text-right tabular-nums">{{ fmt(r.target) }}</td>
                  <td class="px-3 py-3 text-right tabular-nums">
                    {{ fmt(r.actual) }}
                    @if (r.asOf) { <span class="block text-xs text-slate">as of {{ r.asOf }}</span> }
                  </td>
                  <td class="px-3 py-3">
                    @if (r.source === 'ledger') { <app-chip tone="bg-teal/10 text-[#00857d]">Finance ledger</app-chip> }
                    @else if (r.source === 'self') { <app-chip tone="bg-amber-100 text-amber-800">Self-reported</app-chip> }
                    @else { <span class="text-xs text-slate">—</span> }
                  </td>
                  <td class="py-3 pl-3 pr-5">
                    <input [class]="field + ' text-right tabular-nums'" inputmode="decimal" placeholder="Unchanged"
                      [attr.aria-label]="'New actual for ' + r.member.name"
                      [value]="draft[r.member.id] ?? ''" (input)="draft[r.member.id] = $any($event.target).value" />
                  </td>
                </tr>
              }
            }
          </tbody>
        </table>
      </div>

      <div class="flex flex-col gap-3 border-t border-slate/20 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <p class="text-xs text-slate">Cumulative year-to-date revenue. Loaded values replace the employee's own figure and show as read-only on their MBO.</p>
        <div class="flex gap-2">
          <button type="button" class="h-9 rounded px-4 text-sm font-semibold text-navy transition hover:bg-mist disabled:opacity-40" [disabled]="!changes().length || busy" (click)="draft = {}; notice = ''">Clear</button>
          <button type="button" class="h-9 whitespace-nowrap rounded bg-navy px-4 text-sm font-semibold text-white transition hover:bg-navy/90 disabled:cursor-not-allowed disabled:opacity-40"
            [disabled]="!changes().length || invalid() || !asOf || busy" (click)="save()">
            {{ busy ? 'Saving…' : 'Load ' + changes().length + ' actual' + (changes().length === 1 ? '' : 's') }}
          </button>
        </div>
      </div>
    </section>
  `,
})
export class ActualsComponent implements OnInit {
  readonly panel = PANEL.replace('p-5', '');
  readonly field = field;
  readonly big = big;
  readonly periods = PERIODS;

  period = '2026';
  asOf = new Date().toISOString().slice(0, 10);
  reference = '';
  rows: ActualsRow[] | null = null;
  draft: Partial<Record<string, string>> = {};
  notice = '';
  noticeTone = '';
  busy = false;

  fmt = (n?: number) => (n === undefined ? '—' : hkd.format(n));
  changes = () => (this.rows ?? []).filter((r) => num(this.draft[r.member.id] ?? '') !== undefined);
  invalid = () => this.changes().some((r) => !Number.isFinite(num(this.draft[r.member.id]!)!));

  ngOnInit() { this.load(); }

  async load() {
    this.rows = null;
    this.draft = {};
    this.notice = '';
    this.rows = await listRevenueActuals(this.period);
  }

  template() {
    downloadCsv(`revenue-actuals-${this.period}.csv`, ['employee_id', 'name', 'ytd_revenue_hkd'], (this.rows ?? []).map((r) => [r.member.id, r.member.name, '']));
  }

  /** CSV: employee id (or full name) in the first column, amount in the last. A header row is skipped. */
  async upload(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !this.rows) return;
    const skipped: string[] = [];
    let matched = 0;
    for (const line of (await file.text()).split(/\r?\n/).filter((l) => l.trim())) {
      const cells = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      const who = cells[0].toLowerCase();
      const amount = num(cells[cells.length - 1] ?? '');
      const r = this.rows.find((x) => x.member.id.toLowerCase() === who || x.member.name.toLowerCase() === who);
      if (who === 'employee_id') continue;
      if (!r || amount === undefined || !Number.isFinite(amount)) { skipped.push(cells[0]); continue; }
      this.draft[r.member.id] = String(amount);
      matched++;
    }
    this.notice = `${matched} row${matched === 1 ? '' : 's'} read from ${file.name}.` + (skipped.length ? ` Skipped (no match or no amount): ${skipped.join(', ')}.` : ' Check the values, then load.');
    this.noticeTone = skipped.length ? 'bg-amber-50 text-amber-800' : 'bg-teal/5 text-[#00857d]';
  }

  async save() {
    this.busy = true;
    const n = this.changes().length;
    await saveRevenueActuals(this.period, this.asOf, this.changes().map((r) => ({ memberId: r.member.id, objectiveId: r.objectiveId, actual: num(this.draft[r.member.id]!)! })), this.reference);
    this.busy = false;
    await this.load();
    this.notice = `${n} actual${n === 1 ? '' : 's'} loaded as of ${this.asOf}.`;
    this.noticeTone = 'bg-teal/5 text-[#00857d]';
  }
}
