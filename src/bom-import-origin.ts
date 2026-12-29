import { shownDecimal } from './typed-number';
import { LucideChevronRight } from '@lucide/angular';
import { HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';
import { Component, computed, inject, input } from '@angular/core';
import type { BomImportReport, BomOrigin } from './bom-explorer-api';
import type { Message } from './messages';
import { pinName } from './bom-pin';
import { Preferences } from './preferences';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { StatusLabel } from './ui';

const filledText: Readonly<Record<string, Message>> = {
  kind: 'bomImportFilledKind',
  purchase_price: 'bomImportFilledPrice',
  preferred_supplier: 'bomImportFilledSupplier',
  net_weight_kg: 'bomImportFilledWeight',
};

const fieldText: Readonly<Record<string, Message>> = {
  name: 'bomImportFieldName',
  kind: 'bomImportFieldKind',
  purchase_price: 'bomImportFieldPrice',
  preferred_supplier: 'bomImportFieldSupplier',
  net_weight_kg: 'bomImportFieldWeight',
  commercial: 'bomImportFieldCommercial',
  structure: 'bomImportFieldStructure',
};

/** Where a draft came from when another system imported it, and what that
 * import did to articles and revisions. The release stays with a person. */
@Component({
  selector: 'nabs-bom-import-origin',
  imports: [
    LucideChevronRight,
    HlmCollapsibleImports,
    HlmTableImports,
    StatusLabel,
  ],
  template: `
    @let item = origin();
    <section class="origin" aria-labelledby="bom-import-origin-title">
      <h2 id="bom-import-origin-title">{{ t()('bomImportOrigin') }}</h2>
      <dl class="entity-details">
        <dt>{{ t()('bomImportBy') }}</dt>
        <dd>
          <bdi>{{ item.actor_name || t()('bomImportUnknownActor') }}</bdi>
        </dd>
        <dt>{{ t()('bomImportAt') }}</dt>
        <dd>{{ when(item.imported_at) }}</dd>
        @if (item.cad_revision; as cad) {
          <dt>{{ t()('bomImportCadRevision') }}</dt>
          <dd>{{ cad }}</dd>
        }
        @if (item.drawing_number; as drawing) {
          <dt>{{ t()('bomImportDrawing') }}</dt>
          <dd>{{ drawing }}</dd>
        }
      </dl>
      @if (item.report; as report) {
        <p class="summary">
          <nabs-status-label
            [tone]="report.conflicts.length ? 'warning' : 'success'"
            >{{ summary(report) }}</nabs-status-label
          >
          @if (report.findings; as findings) {
            <nabs-status-label
              [tone]="
                findings.error
                  ? 'error'
                  : findings.warning
                    ? 'warning'
                    : 'success'
              "
              >{{ checkText() }}</nabs-status-label
            >
          }
        </p>
        <div hlmCollapsible class="report">
          <button hlmCollapsibleTrigger type="button" class="fold-trigger">
            <svg lucideChevronRight aria-hidden="true"></svg
            >{{ t()('bomImportReport') }}
          </button>
          <hlm-collapsible-content>
            @if (report.conflicts.length) {
              <h3>{{ t()('bomImportConflicts') }}</h3>
              <p class="hint">{{ t()('bomImportConflictsHint') }}</p>
              <table hlmTable [attr.aria-label]="t()('bomImportConflicts')">
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh scope="col">{{ t()('bomImportArticle') }}</th>
                    <th hlmTh scope="col">{{ t()('bomImportFact') }}</th>
                    <th hlmTh scope="col">{{ t()('bomImportStored') }}</th>
                    <th hlmTh scope="col">{{ t()('bomImportImported') }}</th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (conflict of report.conflicts; track $index) {
                    <tr hlmTr>
                      <td hlmTd class="font-mono">
                        <bdi>{{ conflict.sku }}</bdi>
                      </td>
                      <td hlmTd>
                        {{ field(conflict.field) }}
                        @if (
                          conflict.field === 'net_weight_kg' && !conflict.stored
                        ) {
                          <small>{{ t()('bomImportWeightNeedsKind') }}</small>
                        } @else if (english() && conflict.detail) {
                          <small>{{ conflict.detail }}</small>
                        }
                      </td>
                      <td hlmTd>
                        <bdi>{{ kept(conflict.field, conflict.stored) }}</bdi>
                      </td>
                      <td hlmTd>
                        <bdi>{{ kept(conflict.field, conflict.imported) }}</bdi>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            }
            @if (articles(report).length) {
              <h3>{{ t()('bomImportArticles') }}</h3>
              <table hlmTable [attr.aria-label]="t()('bomImportArticles')">
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh scope="col">{{ t()('bomImportArticle') }}</th>
                    <th hlmTh scope="col">{{ t()('bomImportName') }}</th>
                    <th hlmTh scope="col">{{ t()('bomImportDone') }}</th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (row of articles(report); track row.sku) {
                    <tr hlmTr>
                      <td hlmTd class="font-mono">
                        <bdi>{{ row.sku }}</bdi>
                      </td>
                      <td hlmTd>
                        <bdi>{{ row.name }}</bdi>
                      </td>
                      <td hlmTd>{{ row.done }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            }
            @if (report.revisions.length) {
              <h3>{{ t()('bomImportRevisions') }}</h3>
              <table hlmTable [attr.aria-label]="t()('bomImportRevisions')">
                <thead hlmTHead>
                  <tr hlmTr>
                    <th hlmTh scope="col">{{ t()('bomImportRevision') }}</th>
                    <th hlmTh scope="col">{{ t()('bomImportOutcome') }}</th>
                  </tr>
                </thead>
                <tbody hlmTBody>
                  @for (
                    revision of report.revisions;
                    track revision.identifier
                  ) {
                    <tr hlmTr>
                      <td hlmTd class="font-mono">
                        <bdi>{{ bomText(revision.identifier) }}</bdi>
                      </td>
                      <td hlmTd>{{ outcome(revision.outcome) }}</td>
                    </tr>
                  }
                </tbody>
              </table>
            }
          </hlm-collapsible-content>
        </div>
      }
    </section>
  `,
  styles: `
    .origin {
      display: grid;
      gap: var(--space-2);
      padding: var(--space-3) var(--space-4);
      border: 1px solid var(--edge);
      border-inline-start: 3px solid var(--accent);
      border-radius: var(--radius);
      background: var(--surface);
    }
    h2 {
      margin: 0;
      font-size: 1rem;
    }
    h3 {
      margin: var(--space-3) 0 var(--space-1);
      font-size: 0.9rem;
    }
    .summary {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      margin: 0;
    }
    .report [data-slot='collapsible-trigger'] {
      cursor: pointer;
      font-weight: 600;
    }
    .hint {
      margin: 0;
      color: var(--muted);
      font-size: 0.875rem;
    }
    td small {
      display: block;
      color: var(--muted);
    }
  `,
})
export class BomImportOrigin {
  private readonly preferences = inject(Preferences);
  readonly t = this.preferences.t;
  /** "NM-PACKER v1.0" from "NM-PACKER/v1.0". */
  protected bomText(identifier: string) {
    const [sku, revision = ''] = identifier.split('/');
    return pinName(this.t(), { sku, revision });
  }
  readonly origin = input.required<BomOrigin>();

  readonly checkText = computed(() => {
    const findings = this.origin().report?.findings;
    if (!findings) return '';
    if (!findings.error && !findings.warning)
      return this.t()('bomImportCheckClean');
    return this.t()('bomImportCheckFindings')
      .replace(
        '{errors}',
        this.count(findings.error, 'bomImportErrorOne', 'bomImportErrorMany'),
      )
      .replace(
        '{warnings}',
        this.count(
          findings.warning,
          'bomImportWarningOne',
          'bomImportWarningMany',
        ),
      );
  });

  /** Server details are English; a German page leaves them out. */
  readonly english = computed(() => this.preferences.locale() === 'en');

  summary(report: BomImportReport) {
    return this.t()('bomImportSummary')
      .replace(
        '{created}',
        this.count(
          report.articles.created.length,
          'bomImportCreatedOne',
          'bomImportCreatedMany',
        ),
      )
      .replace(
        '{updated}',
        this.count(
          report.articles.updated.length,
          'bomImportUpdatedOne',
          'bomImportUpdatedMany',
        ),
      )
      .replace(
        '{conflicts}',
        this.count(
          report.conflicts.length,
          'bomImportConflictOne',
          'bomImportConflictMany',
        ),
      );
  }

  articles(report: BomImportReport) {
    return [
      ...report.articles.created.map((article) => ({
        sku: article.sku,
        name: article.name,
        done: this.t()('bomImportOutcomeCreatedArticle'),
      })),
      ...report.articles.updated.map((article) => ({
        sku: article.sku,
        name: article.name,
        done: this.filled(article.filled),
      })),
    ];
  }

  private count(value: number, one: Message, many: Message) {
    const rule = new Intl.PluralRules(this.preferences.locale()).select(value);
    return this.t()(rule === 'one' ? one : many).replace(
      '{count}',
      String(value),
    );
  }

  when(value: string) {
    const time = Date.parse(value);
    if (Number.isNaN(time)) return value;
    return new Intl.DateTimeFormat(this.preferences.locale(), {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(time);
  }

  filled(fields: readonly string[]) {
    return fields
      .map((field) => (filledText[field] ? this.t()(filledText[field]) : field))
      .join(', ');
  }

  field(field: string) {
    return fieldText[field] ? this.t()(fieldText[field]) : field;
  }

  protected kept(field: string, value?: string) {
    return value && field === 'net_weight_kg'
      ? `${shownDecimal(value, this.preferences.german())} kg`
      : (value ?? '');
  }

  outcome(outcome: string) {
    return this.t()(
      outcome === 'created'
        ? 'bomImportOutcomeCreated'
        : outcome === 'unchanged'
          ? 'bomImportOutcomeUnchanged'
          : 'bomImportOutcomeConflict',
    );
  }
}
