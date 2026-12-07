import { Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { getAssessment, getCurrentUserId, RATING_LABELS, saveAssessment, type AssessmentKind, type Objective, type ReviewBundle, type SelfAssessment } from '../../api/mbo';
import { indicatedRating } from '../../lib/mbo-bands';
import { big } from '../../shared/client-list.component';
import { formatValue } from '../../shared/mbo';
import { LabelComponent, PageHeaderComponent, PANEL, SelectComponent } from '../../shared/ui';

const area = 'w-full rounded border bg-white px-3 py-2 text-sm text-night outline-none placeholder:text-slate focus:border-teal focus:ring-2 focus:ring-teal/20 disabled:bg-mist';
const border = (bad?: string) => (bad ? 'border-red-400' : 'border-slate/40');

/**
 * One screen for both assessments: the employee rates themselves (no ?member, or ?member = me), or their reporting
 * manager rates them (?member=<id>). Final rating = average of the two. Numeric objectives use the band-indicated rating.
 */
@Component({
  selector: 'app-self-assessment',
  standalone: true,
  imports: [RouterLink, PageHeaderComponent, SelectComponent, LabelComponent],
  template: `
    <app-page-header [title]="kind === 'self' ? 'Self-assessment' : 'Manager assessment' + (d ? ' · ' + d.member.name : '')">
      <a [routerLink]="kind === 'self' ? '/bd/web/mbo/my' : '/bd/web/mbo/team'" [queryParams]="{ period }" class="flex h-9 items-center rounded border border-slate/40 bg-white px-4 text-sm font-medium text-navy transition hover:bg-mist">Back to {{ kind === 'self' ? 'My MBO' : 'Team MBO' }}</a>
    </app-page-header>

    @if (error && !s) {
      <div [class]="panel + ' text-center text-sm text-red-700'">{{ error }}</div>
    } @else if (!s) {
      <div [class]="panel"><div class="h-40 animate-pulse rounded bg-mist"></div></div>
    } @else if (!d) {
      <div [class]="panel + ' text-center text-sm text-slate'">{{ kind === 'self' ? 'Accept your targets for ' + period + ' before you assess yourself against them.' : 'This employee hasn\'t accepted targets for ' + period + ' yet.' }}</div>
    } @else {
      <div [class]="panel + ' flex flex-col gap-5'">
        @if (locked()) {
          <p class="rounded bg-teal/5 px-4 py-3 text-sm text-[#00857d]">Submitted {{ s.submittedAt!.slice(0, 10) }}. The final rating is the average of the self-assessment and the manager's assessment; the MBO Panel checks and releases it.</p>
        } @else {
          @if (s.returnNote) { <p role="alert" class="rounded bg-amber-50 px-4 py-3 text-sm text-amber-900"><span class="font-semibold">Sent back by the MBO Panel:</span> {{ s.returnNote }}</p> }
          <p class="text-sm text-night/80">{{ kind === 'self' ? 'Rate yourself on each objective.' : 'Rate ' + d.member.name + ' on each objective.' }} Revenue and count objectives use the rating the verified actual falls in, so only add a comment. The final rating is the average of the self-assessment and the manager's assessment.</p>
        }

        <div class="divide-y divide-slate/15 rounded-md border border-slate/25">
          @for (o of d.template.objectives; track o.id) {
            <section class="grid gap-4 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
              <div>
                <div class="flex items-baseline justify-between gap-3">
                  <h2 class="font-semibold text-night">{{ o.title }}</h2>
                  <span class="text-xs font-semibold text-navy">{{ o.weight }}%</span>
                </div>
                @if (numeric(o)) {
                  <dl class="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
                    <dt class="text-slate">Target</dt><dd class="tabular-nums text-night">{{ fv(o, target(o)) }}</dd>
                    <dt class="text-slate">Actual</dt><dd class="font-semibold tabular-nums text-night">{{ fv(o, actual(o)) }}</dd>
                  </dl>
                } @else if (o.criteria) {
                  <p class="mt-2 text-xs text-slate">Criteria for 3: {{ o.criteria[2] }}</p>
                }
              </div>
              <div class="flex flex-col gap-3">
                @if (numeric(o)) {
                  <p class="text-sm"><span class="text-slate">Self-rating</span>
                    <span class="ml-2 font-semibold text-night">{{ ind(o) ? ind(o) + ' · ' + labelsOf(o)[5 - ind(o)!] : 'No actual yet' }}</span>
                    <span class="ml-1 text-xs text-slate">· from the bands</span></p>
                } @else {
                  <div class="flex flex-col gap-1.5 text-xs font-medium text-slate">Self-rating<span class="text-red-600"> *</span>
                    <app-select [class]="big" [label]="'Self-rating for ' + o.title" [disabled]="locked()" [invalid]="!!e()[o.id + '.rating']"
                      [value]="r(o).rating ? '' + r(o).rating : ''" (valueChange)="set(o, { rating: $event ? +$event : undefined })" [options]="opts(o)" />
                    @if (e()[o.id + '.rating']) { <span class="text-red-600">{{ e()[o.id + '.rating'] }}</span> }
                  </div>
                }
                <app-label [text]="numeric(o) ? 'Comment' : 'Why this rating'" [required]="!numeric(o)" [error]="e()[o.id + '.comment']">
                  <textarea rows="2" [disabled]="locked()" [attr.aria-invalid]="!!e()[o.id + '.comment']" [class]="area + ' ' + border(e()[o.id + '.comment'])"
                    [value]="r(o).comment" (input)="set(o, { comment: $any($event.target).value })"></textarea>
                </app-label>
              </div>
            </section>
          }
        </div>

        <app-label text="Overall comment" [required]="true" [error]="e()['overall']" [hint]="kind === 'self' ? 'Your year in a few lines: what went well, what got in the way.' : 'Their year in a few lines: strengths, gaps, what to focus on next.'">
          <textarea rows="3" [disabled]="locked()" [attr.aria-invalid]="!!e()['overall']" [class]="area + ' ' + border(e()['overall'])"
            [value]="s.overall" (input)="s.overall = $any($event.target).value"></textarea>
        </app-label>

        @if (error) { <p role="alert" class="rounded bg-red-50 px-3 py-2 text-sm text-red-700">{{ error }}</p> }

        @if (!locked()) {
          <div class="flex flex-wrap items-center justify-end gap-2 border-t border-slate/20 pt-5">
            @if (saved) { <span class="mr-auto text-xs text-slate">Draft saved.</span> }
            <button type="button" class="h-10 rounded border border-slate/40 bg-white px-5 text-sm font-medium text-navy transition hover:bg-mist disabled:opacity-40" [disabled]="busy" (click)="save(false)">Save draft</button>
            <button type="button" class="h-10 rounded bg-navy px-5 text-sm font-semibold text-white transition hover:bg-navy/90 disabled:opacity-40" [disabled]="busy" (click)="save(true)">Submit {{ kind === 'self' ? 'self-assessment' : 'assessment' }}</button>
          </div>
        }
      </div>
    }
  `,
})
export class SelfAssessmentComponent {
  @Input() set period(v: string | undefined) { this._period = v || '2026'; this.load(); }
  get period() { return this._period; }
  private _period = '2026';
  @Input() set member(v: string | undefined) { this.memberId = v || getCurrentUserId(); this.load(); } // ?member=
  private memberId = getCurrentUserId();
  kind: AssessmentKind = 'self';

  readonly panel = PANEL;
  readonly big = big;
  readonly area = area;
  readonly border = border;
  readonly fv = formatValue;

  d: ReviewBundle | null = null;
  s: SelfAssessment | null = null;
  tried = false;
  busy = false;
  saved = false;
  error = '';

  numeric = (o: Objective) => o.kind === 'revenue' || o.kind === 'count';
  labelsOf = (o: Objective) => o.ratingLabels ?? RATING_LABELS;
  opts = (o: Objective) => [{ value: '', label: 'Choose a rating' }, ...this.labelsOf(o).map((l, i) => ({ value: '' + (5 - i), label: `${5 - i} · ${l}` }))];
  target = (o: Objective) => this.d!.assignment.targets.find((t) => t.objectiveId === o.id)?.target;
  actual = (o: Objective) => this.d!.progress.find((p) => p.objectiveId === o.id)?.actual;
  ind = (o: Objective) => {
    const t = this.target(o), a = this.actual(o);
    return t && a !== undefined ? indicatedRating(o.kind as 'revenue' | 'count', t, a, o.bands) : undefined;
  };
  r = (o: Objective) => this.s!.ratings[o.id] ?? { comment: '' };
  set(o: Objective, patch: { rating?: number; comment?: string }) {
    this.s!.ratings[o.id] = { ...this.r(o), ...patch };
    this.saved = false;
  }
  locked = () => !!this.s?.submittedAt;

  e = (): Record<string, string> => {
    if (!this.tried || !this.d || !this.s) return {};
    const e: Record<string, string> = {};
    for (const o of this.d.template.objectives) {
      if (this.numeric(o)) continue;
      if (!this.r(o).rating) e[o.id + '.rating'] = 'Choose a rating.';
      if (!this.r(o).comment.trim()) e[o.id + '.comment'] = 'Say why.';
    }
    if (!this.s.overall.trim()) e['overall'] = 'Add an overall comment.';
    return e;
  };

  private req = 0;
  async load() {
    const n = ++this.req;
    this.d = null;
    this.s = null;
    this.error = '';
    this.tried = false;
    try {
      const x = await getAssessment(this.memberId, this._period);
      if (n !== this.req) return;
      this.kind = x.kind;
      this.d = x.b;
      this.s = x.a;
    } catch (err) {
      if (n === this.req) this.error = err instanceof Error ? err.message : 'Something went wrong.';
    }
  }

  async save(submit: boolean) {
    this.error = '';
    if (submit) {
      this.tried = true;
      if (Object.keys(this.e()).length) {
        setTimeout(() => document.querySelector<HTMLElement>('[aria-invalid=true]')?.focus());
        return;
      }
      if (!confirm(`Submit ${this.kind === 'self' ? 'your self-assessment' : 'your assessment of ' + this.d!.member.name}? You can't change it afterwards.`)) return;
    }
    // Numeric objectives carry the band-indicated rating so the Panel sees one number per objective.
    for (const o of this.d!.template.objectives) if (this.numeric(o)) this.set(o, { rating: this.ind(o) });
    this.busy = true;
    try {
      this.s = await saveAssessment(this.memberId, this.s!, submit);
      this.saved = !submit;
    } catch (err) {
      this.error = err instanceof Error ? err.message : 'Something went wrong. Please try again.';
    } finally {
      this.busy = false;
    }
  }
}
