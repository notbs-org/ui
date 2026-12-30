import { NgComponentOutlet } from '@angular/common';
import { Component, input, type Type } from '@angular/core';
import {
  LucideChartColumn,
  LucideList,
  LucideLayoutGrid,
  LucideArrowLeft,
  LucideBanknoteArrowDown,
  LucideFileCode,
  LucideInbox,
  LucideMessageSquareWarning,
  LucideReceiptText,
  LucideCalculator,
  LucideCalendarCheck,
  LucideCalendarClock,
  LucideCircleArrowUp,
  LucideHourglass,
  LucidePackagePlus,
  LucideTriangleAlert,
  LucideX,
  LucideCheckCheck,
  LucideCheck,
  LucideChevronUp,
  LucideCircleCheck,
  LucideCopy,
  LucidePlus,
  LucideTimer,
  LucideTrash2,
  LucideTruck,
  LucideDownload,
  LucidePencil,
  LucideChevronDown,
  LucideFileText,
  LucideListFilter,
  LucideHistory,
  LucideInfo,
  LucidePlug,
  LucideLink2,
  LucideLockKeyhole,
  LucideLogIn,
  LucideLogOut,
  LucideMail,
  LucideArrowDown,
  LucideArrowUp,
  LucideArrowUp01,
  LucideArrowRight,
  LucideBell,
  LucideFolderOpen,
  LucidePower,
  LucidePrinter,
  LucideEye,
  LucideEllipsis,
  LucideFileCheck,
  LucidePackageCheck,
  LucideMinus,
  LucideWarehouse,
  LucideRotateCcw,
  LucideRefreshCw,
  LucideClipboardCheck,
  LucideSave,
  LucideSearch,
  LucideSearchCheck,
  LucideSend,
  LucideStar,
  LucideBan,
  LucideUndo2,
  LucideUnlink,
  LucideUpload,
  LucideWrench,
  LucideReply,
  LucideFlag,
  LucideSparkles,
  LucideCalendarOff,
  LucideUserCheck,
  LucideHammer,
  LucideBadgeCheck,
  LucideArrowRightLeft,
  LucideTag,
  LucideSettings,
  LucidePhone,
  LucidePlay,
  LucidePause,
} from '@lucide/angular';

const icons = {
  absent: LucideCalendarOff,
  assemble: LucideHammer,
  back: LucideArrowLeft,
  calculate: LucideCalculator,
  deliveryDate: LucideCalendarCheck,
  cancel: LucideX,
  check: LucideCheckCheck,
  choose: LucideCheck,
  collapse: LucideChevronUp,
  confirm: LucideCircleCheck,
  connect: LucidePlug,
  copy: LucideCopy,
  create: LucidePlus,
  delete: LucideTrash2,
  dispatch: LucideTruck,
  dispute: LucideMessageSquareWarning,
  eInvoice: LucideFileCode,
  catalogue: LucideLayoutGrid,
  chart: LucideChartColumn,
  download: LucideDownload,
  edit: LucidePencil,
  expand: LucideChevronDown,
  file: LucideFileText,
  filter: LucideListFilter,
  finish: LucideBadgeCheck,
  history: LucideHistory,
  timer: LucideTimer,
  inbox: LucideInbox,
  invoice: LucideReceiptText,
  info: LucideInfo,
  late: LucideCalendarClock,
  link: LucideLink2,
  list: LucideList,
  lock: LucideLockKeyhole,
  login: LucideLogIn,
  logout: LucideLogOut,
  mail: LucideMail,
  move: LucideArrowRightLeft,
  moveDown: LucideArrowDown,
  more: LucideEllipsis,
  moveUp: LucideArrowUp,
  next: LucideArrowRight,
  nextNumber: LucideArrowUp01,
  notifications: LucideBell,
  open: LucideFolderOpen,
  pause: LucidePause,
  payment: LucideBanknoteArrowDown,
  phone: LucidePhone,
  play: LucidePlay,
  power: LucidePower,
  prepare: LucideSparkles,
  preview: LucideEye,
  print: LucidePrinter,
  priority: LucideFlag,
  publish: LucideFileCheck,
  receive: LucidePackageCheck,
  reorder: LucidePackagePlus,
  reply: LucideReply,
  remove: LucideMinus,
  reserve: LucideWarehouse,
  reservation: LucideSearchCheck,
  reset: LucideRotateCcw,
  retry: LucideRefreshCw,
  review: LucideClipboardCheck,
  save: LucideSave,
  search: LucideSearch,
  send: LucideSend,
  service: LucideWrench,
  settings: LucideSettings,
  star: LucideStar,
  tag: LucideTag,
  takeOver: LucideUserCheck,
  stop: LucideBan,
  undo: LucideUndo2,
  unlink: LucideUnlink,
  update: LucideCircleArrowUp,
  upload: LucideUpload,
  waiting: LucideHourglass,
  warning: LucideTriangleAlert,
};

export type ActionName = keyof typeof icons;

/** Give a native action its symbol without changing its name or behaviour. */
@Component({
  selector: 'nabs-action-icon',
  host: { 'aria-hidden': 'true' },
  imports: [NgComponentOutlet],
  template: ` <ng-container *ngComponentOutlet="icons[action()]" /> `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      flex: none;
      pointer-events: none;
    }
    :host ::ng-deep svg {
      inline-size: var(--action-icon-size, 1rem);
      block-size: var(--action-icon-size, 1rem);
    }
  `,
})
export class ActionIcon {
  readonly action = input.required<ActionName>();
  protected readonly icons: Record<ActionName, Type<unknown>> = icons;
}

/** Compact row command. The native link still owns navigation and focus. */
@Component({
  selector: 'a[nabsRowAction]',
  imports: [ActionIcon],
  host: {
    '[attr.aria-label]': 'label()',
    '[attr.title]': 'label()',
  },
  template: `<nabs-action-icon [action]="nabsRowAction()" />`,
  styles: `
    :host {
      --action-icon-size: 1.25rem;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-inline-size: 2rem;
      min-block-size: 1.75rem;
      vertical-align: middle;
      border-radius: var(--radius-sm);
      text-decoration: none;
    }
    :host(:hover),
    :host(:focus-visible) {
      background: var(--accent-soft);
    }
    @media (max-width: 760px) {
      :host {
        min-inline-size: 44px;
        min-block-size: 44px;
      }
    }
  `,
})
export class RowAction {
  readonly nabsRowAction = input.required<ActionName>();
  readonly label = input.required<string>();
}
