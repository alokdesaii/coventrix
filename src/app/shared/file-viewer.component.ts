import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { DomSanitizer, type SafeResourceUrl } from '@angular/platform-browser';
import { ModalComponent } from './ui';

export type ViewedFile = { name: string; href: string };

const kindOf = (name: string) => {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  return ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'].includes(ext) ? 'image'
    : ['pdf', 'txt', 'csv', 'json', 'html', 'htm'].includes(ext) ? 'frame'
    : 'other';
};

/** Evidence file in a pop-up: images and PDFs/text preview inline; anything else offers a download. Close with ✕, Esc or the backdrop. */
@Component({
  selector: 'app-file-viewer',
  standalone: true,
  imports: [ModalComponent],
  template: `
    <app-modal [open]="!!file" [title]="file?.name ?? ''" width="60rem" (closed)="closed.emit()">
      @if (file; as f) {
        <div class="flex flex-col gap-4">
          @switch (kind()) {
            @case ('image') {
              <div class="grid max-h-[70vh] place-items-center overflow-auto rounded bg-mist p-3">
                <img [src]="f.href" [alt]="f.name" class="max-h-[66vh] max-w-full object-contain" />
              </div>
            }
            @case ('frame') {
              <iframe [src]="safe()" [title]="f.name" class="h-[70vh] w-full rounded border border-slate/20 bg-white"></iframe>
            }
            @default {
              <p class="rounded border border-dashed border-slate/40 px-4 py-10 text-center text-sm text-slate">This file type can't be previewed here. Download it to open it.</p>
            }
          }
          <div class="flex justify-end gap-2">
            <a [href]="f.href" [download]="f.name" class="flex h-9 items-center rounded border border-slate/40 px-4 text-sm font-semibold text-navy transition hover:bg-mist">Download</a>
            <button type="button" class="h-9 rounded bg-navy px-4 text-sm font-semibold text-white transition hover:bg-navy/90" (click)="closed.emit()">Close</button>
          </div>
        </div>
      }
    </app-modal>
  `,
})
export class FileViewerComponent {
  @Input() file: ViewedFile | null = null;
  @Output() closed = new EventEmitter<void>();
  private sanitizer = inject(DomSanitizer);
  private cache?: { href: string; url: SafeResourceUrl };

  // Inline preview only for blob:/https: links; anything else (e.g. javascript:) is download-only.
  kind = () => (/^(blob|https):/.test(this.file?.href ?? '') ? kindOf(this.file!.name) : 'other');
  // Only our own blob:/https: evidence links reach here (mock blob URLs, backend file URLs).
  safe = () => {
    const href = this.file!.href;
    if (this.cache?.href !== href) this.cache = { href, url: this.sanitizer.bypassSecurityTrustResourceUrl(href) };
    return this.cache.url;
  };
}
