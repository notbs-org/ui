import { Component, computed, inject } from '@angular/core';
import { ArticleApi } from './article-api';
import { Preferences } from './preferences';
import { RecordList, RecordCell } from './record-list';
import { ListPanel, StatusLabel } from './ui';

/** The companies this person works for, and which one is chosen. */
@Component({
  selector: 'nabs-administration-organizations',
  imports: [ListPanel, StatusLabel, RecordList, RecordCell],
  template: `
    @if (scopes().length) {
      <section
        nabsListPanel
        headingId="organizations-title"
        [title]="t()('adminVerifiedScopes')"
      >
        <nabs-record-list
          listId="admin.scopes"
          [caption]="t()('adminVerifiedScopes')"
          [hideCaption]="true"
          [rows]="scopes()"
          key="key"
        >
          <ng-template
            [nabsCellOf]="scopes()"
            [sortValue]="(scope) => scope.label"
            nabsCell="selectScope"
            [label]="t()('selectScope')"
            let-scope
            >{{ scope.label }}</ng-template
          >
          <ng-template
            [nabsCellOf]="scopes()"
            [sortValue]="(scope) => +scope.selected"
            nabsCell="adminScopeState"
            [label]="t()('adminScopeState')"
            let-scope
          >
            @if (scope.selected) {
              <nabs-status-label tone="success">{{
                t()('adminScopeCurrent')
              }}</nabs-status-label>
            }
          </ng-template>
        </nabs-record-list>
      </section>
    }
  `,
})
export class AdministrationOrganizations {
  private readonly api = inject(ArticleApi);
  readonly t = inject(Preferences).t;
  readonly scopes = computed(() => {
    const selected = this.api.selectedIndex();
    return this.api.grants().map((grant, index) => ({
      key: `${grant.tenant_id}/${grant.organization_id}`,
      // Same display-only label as the header scope selector.
      label: this.api.scopeLabel(grant),
      selected: index === selected,
    }));
  });
}
