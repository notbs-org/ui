// Services sold in hours and marked done (core#684, ui#411).
export const serviceLineEn = {
  articleKindService: 'Service',
  articlePerHour: 'per hour',
  articleFlatRate: 'flat rate',
  salesQuantity: 'Quantity',
  serviceHours: 'Hours',
  quotationHoursHelp:
    'Services in hours with up to two decimals, e.g. 2.5, or as a flat rate.',
  orderServices: 'Services',
  serviceName: 'Service',
  serviceStatus: 'Status',
  serviceOpen: 'Open',
  serviceDone: 'Done',
  serviceMarkDone: 'Mark done',
  serviceHoursToBill: 'Hours to bill',
  serviceHoursRecorded: 'Recorded: {hours}',
  serviceHoursRecordedOrder: 'Recorded on the whole order: {hours}',
  serviceHoursOrdered: 'Ordered: {hours}',
  serviceHoursInvalid: 'Enter the hours, e.g. 2.5, up to 1,000.',
  serviceHoursFailed: 'The hours could not be saved. Read the order again.',
  orderInternal: 'Internal order',
  orderInternalHint: 'Own project, no invoice',
  internalOrderNew: 'New internal order',
  internalOrderHelp:
    'For your own projects, such as a development. It collects working time, purchases and their costs; there is no invoice.',
  internalOrderTitle: 'What is it about?',
  internalOrderCreate: 'Create order',
  internalOrderInvalid: 'Say in a few words what it is about.',
  internalOrderFailed: 'The order could not be created. Try again.',
  serviceDoneDenied: 'You cannot mark services done in this company.',
  serviceDoneRefused:
    'Only services of a confirmed order can be marked done. Read the order again.',
  serviceDoneFailed:
    'The service could not be marked done. Try again: it is not marked twice.',
  taskServices: 'Services',
};

export const serviceLineDe: typeof serviceLineEn = {
  articleKindService: 'Dienstleistung',
  articlePerHour: 'pro Stunde',
  articleFlatRate: 'pauschal',
  salesQuantity: 'Menge',
  serviceHours: 'Stunden',
  quotationHoursHelp:
    'Dienstleistungen in Stunden mit bis zu zwei Nachkommastellen, z. B. 2,5, oder pauschal.',
  orderServices: 'Dienstleistungen',
  serviceName: 'Dienstleistung',
  serviceStatus: 'Status',
  serviceOpen: 'Offen',
  serviceDone: 'Erledigt',
  serviceMarkDone: 'Als erledigt markieren',
  serviceHoursToBill: 'Stunden für die Rechnung',
  serviceHoursRecorded: 'Erfasst: {hours}',
  serviceHoursRecordedOrder: 'Erfasst für den ganzen Auftrag: {hours}',
  serviceHoursOrdered: 'Bestellt: {hours}',
  serviceHoursInvalid: 'Gib die Stunden ein, z. B. 2,5, höchstens 1.000.',
  serviceHoursFailed:
    'Die Stunden konnten nicht gespeichert werden. Lies den Auftrag neu.',
  orderInternal: 'Interner Auftrag',
  orderInternalHint: 'Eigenes Projekt, ohne Rechnung',
  internalOrderNew: 'Neuer interner Auftrag',
  internalOrderHelp:
    'Für eigene Projekte, zum Beispiel eine Entwicklung. Er sammelt Arbeitszeit, Einkäufe und ihre Kosten; eine Rechnung gibt es nicht.',
  internalOrderTitle: 'Worum geht es?',
  internalOrderCreate: 'Auftrag anlegen',
  internalOrderInvalid: 'Sag in ein paar Worten, worum es geht.',
  internalOrderFailed:
    'Der Auftrag konnte nicht angelegt werden. Versuche es erneut.',
  serviceDoneDenied:
    'Du kannst in dieser Firma keine Dienstleistungen als erledigt markieren.',
  serviceDoneRefused:
    'Nur Dienstleistungen eines bestätigten Auftrags können erledigt werden. Bitte den Auftrag neu lesen.',
  serviceDoneFailed:
    'Die Dienstleistung konnte nicht als erledigt markiert werden. Bitte erneut versuchen: Sie wird nicht doppelt markiert.',
  taskServices: 'Dienstleistungen',
};
