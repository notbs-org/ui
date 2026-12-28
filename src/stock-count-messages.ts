// Physical stock counts and their reconciliation (core#574).
export const stockCountEn = {
  stockCounts: 'Stock counts',
  stockCountsIntro:
    'Count what lies on a location and compare it with the recorded stock. A count does not change the stock; a difference is adjusted in a second step.',
  stockCountsLoading: 'Loading recorded counts…',
  stockCountsEmpty: 'No counts are recorded for this warehouse yet.',
  stockCountsCaption: 'Recorded counts, newest first',
  stockCountsNext: 'Older counts',
  stockCountsFirst: 'Newest counts',
  stockCountsDenied:
    'Your role cannot see the stock counts. Ask an administrator for access.',
  stockCountsUnavailable: 'This warehouse was not found.',
  stockCountRecordedAt: 'Recorded',
  stockCountBin: 'Location',
  stockCountItem: 'Article',
  stockCountExpected: 'Expected',
  stockCountObserved: 'Counted',
  stockCountVariance: 'Variance',
  stockCountStatus: 'Status',
  stockCountMatched: 'Matches',
  stockCountDiscrepancy: 'Discrepancy',
  stockCountReconciled: 'Adjusted',
  stockCountStart: 'Count a location',
  stockCountBinInput: 'Location to count',
  stockCountChooseBin: 'Choose a location',
  stockCountEnter: 'Enter count',
  stockCountNoSnapshot:
    'No stock of this article is recorded on this location, so there is nothing to compare a count with.',
  stockCountUnknownPhysical:
    'The physical stock of this article on this location is not known.',
  stockCountObservedInput: 'Counted quantity (whole pieces)',
  stockCountReason: 'Reason',
  stockCountReasonHelp: 'For example “Cycle count”.',
  stockCountReasonMissing: 'Enter a reason.',
  stockCountRecord: 'Record count',
  stockCountRetry: 'Try again',
  stockCountInvalid: 'Enter the counted pieces as a whole number, 0 or more.',
  stockCountRecorded: 'The count is recorded.',
  stockCountRecordedAgain:
    'The count had already been recorded; nothing was recorded twice.',
  stockCountResult: 'Recorded count',
  stockCountUncertain:
    'It is not confirmed whether this was saved. Try again; nothing is saved twice.',
  stockCountStale:
    'The stock on this location has changed in the meantime. Count again.',
  stockCountInactive: 'This location or warehouse is no longer active.',
  stockCountReplay:
    'This count was already recorded with other values. Start a new count.',
  stockCountReservationConflict:
    'More is reserved on this location than was counted, so the stock cannot be adjusted. Release reservations and count again.',
  stockCountNoDiscrepancy: 'This count matches; there is nothing to adjust.',
  stockCountAdjust: 'Adjust stock',
  stockCountAdjustHeading: 'Adjust stock for this count',
  stockCountAdjustNote:
    'The stock on this location changes by {variance} pieces. Reservations stay.',
  stockCountAdjustMeasure:
    'The stock on this location changes by {variance} {unit}. Reservations stay.',
  stockCountPostAdjustment: 'Post adjustment',
  stockCountAdjusted: 'The stock is adjusted.',
  stockCountAdjustment: 'Adjustment',
  stockCountBefore: 'Stock before',
  stockCountAfter: 'Stock after',
  stockCountDelta: 'Change',
};

export const stockCountDe: Record<keyof typeof stockCountEn, string> = {
  stockCounts: 'Inventurzählungen',
  stockCountsIntro:
    'Zähle, was auf einem Lagerplatz liegt, und vergleiche es mit dem erfassten Bestand. Eine Zählung ändert den Bestand nicht; eine Abweichung gleichst du in einem zweiten Schritt aus.',
  stockCountsLoading: 'Erfasste Zählungen werden geladen …',
  stockCountsEmpty: 'Für dieses Lager sind noch keine Zählungen erfasst.',
  stockCountsCaption: 'Erfasste Zählungen, neueste zuerst',
  stockCountsNext: 'Ältere Zählungen',
  stockCountsFirst: 'Neueste Zählungen',
  stockCountsDenied:
    'Deine Rolle darf die Zählungen nicht sehen. Bitte die Administration um Zugriff.',
  stockCountsUnavailable: 'Dieses Lager wurde nicht gefunden.',
  stockCountRecordedAt: 'Erfasst',
  stockCountBin: 'Lagerplatz',
  stockCountItem: 'Artikel',
  stockCountExpected: 'Erwartet',
  stockCountObserved: 'Gezählt',
  stockCountVariance: 'Abweichung',
  stockCountStatus: 'Status',
  stockCountMatched: 'Stimmt',
  stockCountDiscrepancy: 'Abweichung',
  stockCountReconciled: 'Ausgeglichen',
  stockCountStart: 'Lagerplatz zählen',
  stockCountBinInput: 'Zu zählender Lagerplatz',
  stockCountChooseBin: 'Lagerplatz wählen',
  stockCountEnter: 'Zählung eingeben',
  stockCountNoSnapshot:
    'Auf diesem Lagerplatz ist kein Bestand dieses Artikels erfasst, mit dem sich eine Zählung vergleichen ließe.',
  stockCountUnknownPhysical:
    'Der physische Bestand dieses Artikels auf diesem Lagerplatz ist nicht bekannt.',
  stockCountObservedInput: 'Gezählte Menge (ganze Stück)',
  stockCountReason: 'Grund',
  stockCountReasonHelp: 'Zum Beispiel „Permanente Inventur“.',
  stockCountReasonMissing: 'Gib einen Grund ein.',
  stockCountRecord: 'Zählung erfassen',
  stockCountRetry: 'Erneut versuchen',
  stockCountInvalid: 'Gib die gezählten Stück als ganze Zahl ab 0 ein.',
  stockCountRecorded: 'Die Zählung ist erfasst.',
  stockCountRecordedAgain:
    'Die Zählung war schon erfasst; nichts wurde doppelt erfasst.',
  stockCountResult: 'Erfasste Zählung',
  stockCountUncertain:
    'Es ist nicht bestätigt, ob das gespeichert wurde. Versuch es noch einmal; doppelt gespeichert wird nichts.',
  stockCountStale:
    'Der Bestand auf diesem Lagerplatz hat sich inzwischen geändert. Zähle noch einmal.',
  stockCountInactive:
    'Dieser Lagerplatz oder dieses Lager ist nicht mehr aktiv.',
  stockCountReplay:
    'Diese Zählung wurde schon mit anderen Werten erfasst. Beginne eine neue Zählung.',
  stockCountReservationConflict:
    'Auf diesem Lagerplatz ist mehr reserviert, als gezählt wurde. So lässt sich der Bestand nicht ausgleichen. Gib Reservierungen frei und zähle neu.',
  stockCountNoDiscrepancy:
    'Diese Zählung stimmt; es gibt nichts auszugleichen.',
  stockCountAdjust: 'Bestand ausgleichen',
  stockCountAdjustHeading: 'Bestand für diese Zählung ausgleichen',
  stockCountAdjustNote:
    'Der Bestand auf diesem Lagerplatz ändert sich um {variance} Stück. Reservierungen bleiben bestehen.',
  stockCountAdjustMeasure:
    'Der Bestand auf diesem Lagerplatz ändert sich um {variance} {unit}. Reservierungen bleiben bestehen.',
  stockCountPostAdjustment: 'Korrektur buchen',
  stockCountAdjusted: 'Der Bestand ist ausgeglichen.',
  stockCountAdjustment: 'Ausgleich',
  stockCountBefore: 'Bestand vorher',
  stockCountAfter: 'Bestand nachher',
  stockCountDelta: 'Änderung',
};
