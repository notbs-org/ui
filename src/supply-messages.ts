export const supplyEn = {
  supplyTitle: 'Supply',
  supplySettling: 'Inventory is catching up…',
  supplyNoReservation:
    'Inventory has not reserved stock for this order line yet.',
  supplyUnavailable: 'The reservation could not be read. Try again later.',
  supplyReserved: 'Fully reserved',
  supplyMissing: 'not ready yet',
  supplyRequested: 'Still needed',
  supplyOrdered: 'Ordered by the customer',
  supplyShipped: 'Delivered',
  supplyFulfilled: 'Fulfilled',
  supplyReservedPieces: 'Reserved in stock',
  supplyOutstanding: 'Open for delivery',
  supplyOpenLine: 'Open line status: plan, purchasing and receipts',
  supplyChangeHeld:
    'The warehouse still has the order as it was before the last change, because work on it had already begun there. Talk to the warehouse. The next change you save here passes on the whole order.',
  supplyCancellationHeld:
    'The warehouse has not cancelled this order yet, because work on it had already begun there. Talk to the warehouse, so that nothing ships.',
} satisfies Record<string, string>;

export const supplyDe: Record<keyof typeof supplyEn, string> = {
  supplyTitle: 'Versorgung',
  supplySettling: 'Lager gleicht ab…',
  supplyNoReservation:
    'Die Lagerverwaltung hat für diese Auftragsposition noch keinen Bestand reserviert.',
  supplyUnavailable:
    'Die Reservierung konnte nicht gelesen werden. Versuche es später erneut.',
  supplyReserved: 'Vollständig reserviert',
  supplyMissing: 'noch nicht bereit',
  supplyRequested: 'Noch benötigt',
  supplyOrdered: 'Vom Kunden bestellt',
  supplyShipped: 'Geliefert',
  supplyFulfilled: 'Erfüllt',
  supplyReservedPieces: 'Im Lager reserviert',
  supplyOutstanding: 'Für Lieferung offen',
  supplyOpenLine: 'Positionsstatus öffnen: Plan, Einkauf und Wareneingang',
  supplyChangeHeld:
    'Das Lager hat den Auftrag noch im Stand vor der letzten Änderung, weil es daran schon gearbeitet hat. Sprich mit dem Lager. Die nächste Änderung, die du hier speicherst, übergibt wieder den ganzen Auftrag.',
  supplyCancellationHeld:
    'Das Lager hat diesen Auftrag noch nicht storniert, weil es daran schon gearbeitet hat. Sprich mit dem Lager, damit nichts versendet wird.',
};
