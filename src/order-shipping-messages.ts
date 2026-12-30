// Shipping a confirmed Sales order with delivery notes (core#641,
// ui#360).
export const orderShippingEn = {
  orderShipping: 'Delivery',
  orderShippingNotShipped: 'Not delivered yet',
  orderShippingPartlyShipped: 'Partly delivered',
  orderShippingShipped: 'Delivered',
  orderShippingNoFulfillment: 'Nothing has been delivered for this order yet.',
  orderShippingLine: 'Line',
  orderShippingOrdered: 'Ordered',
  orderShippingDone: 'Delivered',
  orderShippingOpen: 'Open',
  orderShippingReady: 'Ready for delivery',
  orderShippingWaiting: 'Waiting for stock',
  orderShippingNow: 'Now',
  orderShippingShipments: 'Deliveries',
  orderShippingVersions: 'Versions delivered',
  orderShippingHistoryDenied:
    'You may not read delivered versions for this order.',
  orderShippingHistoryMissing:
    'The warehouse has no delivery record for this order. Check the delivery note.',
  orderShippingHistoryStale:
    'Some deliveries do not match the warehouse records. Check the delivery notes and try again.',
  orderShippingHistoryUnavailable:
    'The delivered versions could not be loaded. Try again.',
  orderShippingNoShipments: 'Nothing delivered yet.',
  searchDeliveryNotes: 'Delivery notes',
  orderShippingNote: 'Delivery note {note}',
  orderShippingShippedAt: 'delivered {date}',
  orderShippingOpenNote: 'Open delivery note {note}',
  orderShippingNoteMissing:
    'Sales has not received this delivery yet. Try again in a moment.',
  orderShippingNoteDenied: 'You may not read delivery notes of this order.',
  orderShippingNoteUnavailable: 'Sales could not provide the delivery note.',
  orderShippingStart: 'Deliver…',
  orderShippingPanel: 'Deliver from reserved stock',
  orderShippingPanelIntro:
    'Enter what leaves the warehouse now, shipped or handed over at the counter. Lines left at 0 stay in stock.',
  orderShippingQuantity: 'Quantity for {line}',
  orderShippingNothingReady: 'No reserved stock is ready for delivery.',
  orderShippingUpTo: '{line}: 0 to {max} whole pieces are ready.',
  orderShippingInvalidQuantity:
    'Enter whole pieces from 0 up to the ready quantity, and at least one piece in total.',
  orderShippingConfirm: 'Deliver now ({count} EA)',
  orderShippingCancel: 'Close',
  orderShippingSending: 'Recording the delivery…',
  orderShippingRecorded: 'Delivery note {note} recorded.',
  orderShippingRecordedSoon:
    'Delivery note {note} recorded. It shows on the order shortly.',
  orderShippingReadDenied: 'You may not read the reserved stock of this order.',
  orderShippingReadMissing: 'Inventory has no open lines of this order.',
  orderShippingReadUnavailable:
    'Inventory could not report what is ready for delivery.',
  orderShippingWriteDenied: 'You may not deliver this order.',
  orderShippingConflict:
    'Inventory refused: the order is cancelled, waits for a change, or a line is held by other warehouse work. The figures were read again.',
  orderShippingInvalid:
    'Inventory refused these quantities: more than is reserved, or a line no longer on the order. The figures were read again.',
  orderShippingUnknown:
    'The answer from Inventory was lost. Deliver again: the same delivery is not recorded twice.',
  orderShippingRetry: 'Read deliveries again',
  orderShippingSerials: 'Serial numbers for {line}',
  orderShippingSerialsHelp:
    'Enter the serial number of each unit that leaves now. The delivery note lists them.',
  orderShippingSerialUnit: 'Unit {n}',
  orderShippingSerialList: 'S/N: {serials}',
  orderShippingSerialsMissing:
    'Enter one serial number per unit, up to 64 characters each.',
  orderShippingSerialsTwice: 'Each serial number can be entered only once.',
  orderShippingSerialTaken:
    'Serial number {serial} was already delivered for this article. Check the number.',
  orderShippingSerialRefused:
    'Inventory refused the serial numbers: an article now needs them or no longer takes them. The figures were read again.',
};

export const orderShippingDe: Record<keyof typeof orderShippingEn, string> = {
  orderShipping: 'Lieferung',
  orderShippingNotShipped: 'Noch nicht ausgeliefert',
  orderShippingPartlyShipped: 'Teilweise ausgeliefert',
  orderShippingShipped: 'Ausgeliefert',
  orderShippingNoFulfillment:
    'Für diesen Auftrag ist noch nichts ausgeliefert.',
  orderShippingLine: 'Position',
  orderShippingOrdered: 'Bestellt',
  orderShippingDone: 'Ausgeliefert',
  orderShippingOpen: 'Offen',
  orderShippingReady: 'Lieferbereit',
  orderShippingWaiting: 'Wartet auf Bestand',
  orderShippingNow: 'Jetzt',
  orderShippingShipments: 'Lieferungen',
  orderShippingVersions: 'Ausgelieferte Versionen',
  orderShippingHistoryDenied:
    'Du darfst die ausgelieferten Versionen dieses Auftrags nicht lesen.',
  orderShippingHistoryMissing:
    'Das Lager hat für diesen Auftrag keine Lieferung erfasst. Prüfe den Lieferschein.',
  orderShippingHistoryStale:
    'Einige Lieferungen stimmen nicht mit den Lagerdaten überein. Prüfe die Lieferscheine und versuche es erneut.',
  orderShippingHistoryUnavailable:
    'Die ausgelieferten Versionen konnten nicht geladen werden. Versuche es erneut.',
  orderShippingNoShipments: 'Noch nichts ausgeliefert.',
  searchDeliveryNotes: 'Lieferscheine',
  orderShippingNote: 'Lieferschein {note}',
  orderShippingShippedAt: 'ausgeliefert {date}',
  orderShippingOpenNote: 'Lieferschein {note} öffnen',
  orderShippingNoteMissing:
    'Sales kennt diese Lieferung noch nicht. Versuch es gleich noch einmal.',
  orderShippingNoteDenied:
    'Du darfst Lieferscheine dieses Auftrags nicht lesen.',
  orderShippingNoteUnavailable:
    'Der Lieferschein konnte nicht bereitgestellt werden.',
  orderShippingStart: 'Ausliefern…',
  orderShippingPanel: 'Aus reserviertem Bestand ausliefern',
  orderShippingPanelIntro:
    'Gib ein, was jetzt das Lager verlässt, per Versand oder an der Theke. Positionen mit 0 bleiben im Lager.',
  orderShippingQuantity: 'Menge für {line}',
  orderShippingNothingReady: 'Kein reservierter Bestand ist lieferbereit.',
  orderShippingUpTo: '{line}: 0 bis {max} ganze Stück sind lieferbereit.',
  orderShippingInvalidQuantity:
    'Gib ganze Stück von 0 bis zur lieferbereiten Menge ein, insgesamt mindestens ein Stück.',
  orderShippingConfirm: 'Jetzt ausliefern ({count} Stück)',
  orderShippingCancel: 'Schließen',
  orderShippingSending: 'Lieferung wird erfasst …',
  orderShippingRecorded: 'Lieferschein {note} erfasst.',
  orderShippingRecordedSoon:
    'Lieferschein {note} erfasst. Er erscheint gleich am Auftrag.',
  orderShippingReadDenied:
    'Du darfst den reservierten Bestand dieses Auftrags nicht lesen.',
  orderShippingReadMissing:
    'Das Lager hat keine offenen Positionen dieses Auftrags.',
  orderShippingReadUnavailable:
    'Das Lager konnte nicht melden, was lieferbereit ist.',
  orderShippingWriteDenied: 'Du darfst diesen Auftrag nicht ausliefern.',
  orderShippingConflict:
    'Das Lager hat abgelehnt: Der Auftrag ist storniert, wartet auf eine Änderung oder eine Position ist durch andere Lagerarbeit gebunden. Die Zahlen wurden neu gelesen.',
  orderShippingInvalid:
    'Diese Mengen wurden abgelehnt: mehr als reserviert oder eine Position, die nicht mehr im Auftrag steht. Die Zahlen wurden neu gelesen.',
  orderShippingUnknown:
    'Die Antwort des Lagers ging verloren. Liefere erneut aus: Dieselbe Lieferung wird nicht doppelt erfasst.',
  orderShippingRetry: 'Lieferungen neu lesen',
  orderShippingSerials: 'Seriennummern für {line}',
  orderShippingSerialsHelp:
    'Gib die Seriennummer jedes Stücks ein, das jetzt das Lager verlässt. Der Lieferschein führt sie auf.',
  orderShippingSerialUnit: 'Stück {n}',
  orderShippingSerialList: 'Seriennr.: {serials}',
  orderShippingSerialsMissing:
    'Gib je Stück eine Seriennummer ein, jeweils bis 64 Zeichen.',
  orderShippingSerialsTwice: 'Jede Seriennummer darf nur einmal vorkommen.',
  orderShippingSerialTaken:
    'Seriennummer {serial} wurde für diesen Artikel schon ausgeliefert. Prüfe die Nummer.',
  orderShippingSerialRefused:
    'Die Seriennummern wurden abgelehnt: Ein Artikel braucht sie jetzt oder nimmt keine mehr. Die Zahlen wurden neu gelesen.',
};
