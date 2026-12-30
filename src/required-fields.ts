import {
  afterEveryRender,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
} from '@angular/core';
import { AbstractControl, FormArray, FormGroup } from '@angular/forms';
import { Preferences } from './preferences';

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/**
 * Required fields, the same in every form: a small mark at the label, an
 * orange accent on a required field that is still empty once the person left
 * it or tried to submit (red stays for invalid input), and beside the primary
 * submit button "2 fields still missing". Both focus the first one. Once
 * everything is there the hint goes and the form starts afresh, so a form
 * emptied after saving is not marked.
 *
 * A field is required when its control has the native `required` attribute;
 * the browser then also announces it as required. Forms opt in by importing
 * this directive; a form without required fields stays as it is.
 */
@Directive({
  // A search box is no form to complete.
  selector: 'form:not([role="search"])',
  host: {
    '(focusout)': 'leave($event)',
    '(submit)': 'focusFirst()',
    '(input)': 'refresh()',
    '(change)': 'refresh()',
  },
})
export class RequiredFields {
  private readonly form =
    inject<ElementRef<HTMLFormElement>>(ElementRef).nativeElement;
  private readonly t = inject(Preferences).t;
  private readonly left = new WeakSet<Element>();
  private attempted = false;
  private hint: HTMLButtonElement | null = null;
  private missing: Field[] = [];

  constructor() {
    // Programmatic values and fields that appear later count too.
    afterEveryRender({ write: () => this.refresh() });
    // Native validation stops the submit before it fires: count it as one.
    const invalid = () => this.attempt();
    this.form.addEventListener('invalid', invalid, true);
    inject(DestroyRef).onDestroy(() => {
      this.form.removeEventListener('invalid', invalid, true);
      this.hint?.remove();
    });
  }

  protected leave(event: FocusEvent) {
    if (event.target instanceof Element) this.left.add(event.target);
    this.refresh();
  }

  private attempt() {
    this.attempted = true;
    this.refresh();
  }

  /** Mark the attempt and put the cursor in the first missing field. */
  focusFirst() {
    this.attempt();
    const [first] = this.missing;
    first?.focus();
    first?.scrollIntoView({ block: 'center' });
  }

  protected refresh() {
    const fields = this.fields();
    this.missing = [];
    const groups = new Set<string>();
    for (const field of fields) {
      field.setAttribute('aria-required', 'true');
      for (const label of Array.from(field.labels ?? [])) this.mark(label);
      let empty = isEmpty(field);
      // A radio group is missing once, not once per choice.
      if (field instanceof HTMLInputElement && field.type === 'radio') {
        if (groups.has(field.name)) empty = false;
        groups.add(field.name);
      }
      if (empty) this.missing.push(field);
    }
    // Complete: start afresh, so a form emptied after saving stays calm.
    if (!this.missing.length) this.attempted = false;
    for (const field of fields)
      field.classList.toggle(
        'required-missing',
        isEmpty(field) && (this.attempted || this.left.has(field)),
      );
    this.form.toggleAttribute('data-required-attempted', this.attempted);
    this.showHint();
  }

  private fields(): Field[] {
    return requiredFields(this.form);
  }

  /** A small dot after the label's own text; the native `required` already
   * tells assistive technology, so the dot is hidden from it. */
  private mark(label: HTMLLabelElement) {
    if (label.querySelector(':scope > .required-mark')) return;
    const mark = document.createElement('span');
    mark.className = 'required-mark';
    mark.setAttribute('aria-hidden', 'true');
    mark.title = this.t()('requiredField');
    // A wrapping label: right after its text, before the field.
    const field = Array.from(label.childNodes).find(
      (node) =>
        node instanceof Element &&
        (node.matches('input, select, textarea') ||
          !!node.querySelector('input, select, textarea')),
    );
    const before = field?.previousSibling;
    if (field && before && before.textContent?.trim()) field.before(mark);
    else label.append(mark);
  }

  private showHint() {
    const count = this.missing.length;
    if (!count) {
      this.hint?.remove();
      return;
    }
    const submit = this.submitButton();
    if (!this.hint) {
      this.hint = document.createElement('button');
      this.hint.type = 'button';
      this.hint.className = 'required-hint';
      this.hint.addEventListener('click', () => this.focusFirst());
    }
    const t = this.t();
    const text =
      count === 1
        ? t('requiredMissingOne')
        : t('requiredMissingMany').replace('{count}', String(count));
    if (this.hint.textContent !== text) this.hint.textContent = text;
    this.hint.title = t('requiredMissingFocus');
    if (submit) {
      if (submit.nextElementSibling !== this.hint) submit.after(this.hint);
    } else if (this.hint.parentElement !== this.form)
      this.form.append(this.hint);
  }

  /** The form's primary submit button, inside it or linked by `form`. */
  private submitButton(): HTMLElement | null {
    const selector =
      'button[type="submit"], button:not([type]), input[type="submit"]';
    const inside = this.form.querySelector<HTMLElement>(selector);
    if (inside) return inside;
    if (!this.form.id) return null;
    return document.querySelector<HTMLElement>(
      `button[type="submit"][form="${CSS.escape(this.form.id)}"]`,
    );
  }
}

function requiredFields(form: HTMLFormElement): Field[] {
  return Array.from(
    form.querySelectorAll<Field>('input, select, textarea'),
  ).filter(
    (field) =>
      field.required &&
      !field.disabled &&
      field.type !== 'hidden' &&
      field.getClientRects().length > 0,
  );
}

/** Whether the element is a required field that is still empty. */
export function missingField(element: Element): boolean {
  return (
    (element instanceof HTMLInputElement ||
      element instanceof HTMLSelectElement ||
      element instanceof HTMLTextAreaElement) &&
    element.required &&
    isEmpty(element)
  );
}

function isEmpty(field: Field) {
  if (field instanceof HTMLInputElement) {
    if (field.type === 'checkbox') return !field.checked;
    if (field.type === 'radio')
      return !field.form?.querySelector(
        `input[type="radio"][name="${CSS.escape(field.name)}"]:checked`,
      );
  }
  // A disabled placeholder ("Choose …") or Angular's `[ngValue]="null"`.
  if (field instanceof HTMLSelectElement)
    return (
      !field.value ||
      !!field.selectedOptions[0]?.disabled ||
      /^\d+: null$/.test(field.value)
    );
  return !field.value.trim();
}

/** An empty answer: nothing, or only spaces. */
export function blank(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    (typeof value === 'string' && !value.trim())
  );
}

/**
 * True when nothing but empty required controls stops the form. Their orange
 * marks and the "fields still missing" count already say so, so the form adds
 * no message of its own; a red message stays for values that are there but
 * wrong. Pass the controls, or the values the form checked itself.
 */
export function onlyMissing(
  ...problems: readonly (AbstractControl | unknown)[]
): boolean {
  const leaves = problems.flatMap((problem) =>
    problem instanceof AbstractControl ? invalidLeaves(problem) : [problem],
  );
  return leaves.length > 0 && leaves.every(blank);
}

function invalidLeaves(control: AbstractControl): unknown[] {
  if (control.disabled || control.valid) return [];
  const children =
    control instanceof FormGroup || control instanceof FormArray
      ? Object.values(control.controls)
      : [];
  if (!children.length) return [control.value];
  const leaves = children.flatMap((child) => invalidLeaves(child));
  // A group's own rule (e.g. "from before to") is no empty field.
  return control.errors ? [...leaves, Symbol('group')] : leaves;
}

/** The failed checks of a form, for `onlyMissing`: each check is
 * `[failed, value]`, or `[failed]` when it is not about one field's value. */
export function failed(
  ...checks: readonly (readonly [boolean, unknown?])[]
): unknown[] {
  return checks
    .filter(([bad]) => bad)
    .map((check) => (check.length > 1 ? check[1] : false));
}
