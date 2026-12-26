// Invoices without an order: a single one, or one every period.
export const serviceInvoiceEn = {
  invoiceNew: 'New invoice',
  invoiceNewIntro:
    'For services without an order, such as a repair or a consultation. Goods are billed from their order.',
  invoiceNewLeave: 'Leave without issuing the invoice?',
  invoiceNewTotal: 'Total',
  invoiceNewWaiting:
    'Choose the customer and enter the services. The total then appears here.',
  invoiceDirectGoods:
    'This is goods. Goods are billed from their order: create a sales order and invoice it once it is delivered.',
  invoiceDirectRefused:
    'Sales did not accept the invoice. Check the customer, the lines and the terms.',
  invoiceDirectCommandInUse:
    'An invoice was already issued from this page with other entries. Look for it in the invoices before you enter a new one.',
  invoiceDirectInvalid:
    'Check the lines, the service period and the payment terms. The payment terms are from 0 to 365 days and not shorter than the cash discount.',
  invoiceReferenceHelp: 'Printed on the invoice.',
  invoicePeriod: 'Service period',
  invoicePeriodFrom: 'Services from',
  invoicePeriodTo: 'Services to',
  invoicePeriodHelp:
    'Optional. Without it the invoice names the day of issue as the day of the service.',
  invoicePeriodInvalid:
    'Enter both days of the service period; it cannot end before it begins.',
  invoicePeriodDays: '{from} to {to}',
  recurringInvoices: 'Recurring invoices',
  searchPlaceholderRecurring: 'Search recurring invoices',
  recurringNew: 'New recurring invoice',
  recurringIntro:
    'For subscriptions, licences and maintenance contracts. When a period begins, the invoice appears in your tasks and you issue it with one click.',
  recurringLoad: 'The recurring invoices could not be loaded.',
  recurringRetry: 'Load again',
  recurringEmpty:
    'No recurring invoices yet. Create one for a subscription, a licence or a maintenance contract.',
  recurringNoMatches: 'No recurring invoice matches.',
  recurringReadRequired:
    'Your role does not include reading invoices in this organization.',
  recurringWriteDenied:
    'Your role does not include issuing invoices for services in this organization.',
  recurringTitle: 'Title',
  recurringTitleHelp: 'For you to recognise it, for example “Maintenance”.',
  recurringInterval: 'Interval',
  recurringEvery_month: 'Monthly',
  recurringEvery_quarter: 'Quarterly',
  recurringEvery_year: 'Yearly',
  recurringStart: 'Start',
  recurringStartHelp: 'The first period begins on this day.',
  recurringEnd: 'End',
  recurringEndHelp: 'Optional. No period that begins later is billed.',
  recurringFixed:
    'Interval and start stay as they are, because an invoice was already issued.',
  recurringDates: 'The end cannot be before the start.',
  recurringNext: 'Next period',
  recurringAmount: 'Amount net',
  recurringAmountGross: 'Amount incl. VAT',
  recurringAmountPer: 'Amount per invoice',
  recurringLast: 'Last invoice',
  recurringBilled: 'Invoices issued so far',
  recurringBilledUntil: 'up to and including {date}',
  recurringDue: 'Due',
  recurringDueMany: '{count} periods due',
  recurringActive: 'Active',
  recurringEnded: 'Ended',
  recurringCreate: 'Create recurring invoice',
  recurringSaved: '“{title}” saved.',
  recurringChange: 'Change',
  recurringCreatedAt: 'Created',
  recurringEdit: 'Change recurring invoice',
  recurringMissing: 'This recurring invoice was not found.',
  recurringUnavailable: 'The recurring invoice could not be loaded.',
  recurringTerms: 'Agreement',
  recurringCatalogPrice: 'catalog price of the day',
  recurringIssueTitle: 'Invoice for {period}',
  recurringNotDue:
    'The next invoice can be issued from {date}. It then appears in your tasks.',
  recurringNothingLeft: 'It has ended. No more invoices follow.',
  recurringMoreDue: 'Another period is due after this one.',
  recurringChanged:
    'Something changed in the meantime. This page now shows the current state.',
  recurringStop: 'End',
  recurringStopTitle: 'End recurring invoice',
  recurringStopHelp:
    'Periods that begin after this day are no longer billed. Issued invoices stay.',
  recurringStopBilled:
    'So far, everything up to and including {date} is billed.',
  recurringStopLast: 'Last day',
  recurringStopped: '“{title}” ends on {date}.',
  recurringConflict:
    'Somebody else changed this recurring invoice. Open it again and repeat your change.',
  recurringInvalid:
    'Sales did not accept the recurring invoice. Check the title, the lines, the interval and the dates.',
  recurringUnknown:
    'Sales did not confirm the result. Save again; nothing is saved twice.',
  recurringIdInUse:
    'This recurring invoice was already saved with other entries. Look for it in the list.',
  recurringPeriodBilled: 'This period was already billed.',
  recurringNotDueYet: 'This period is not due yet.',
  recurringGuide:
    'Recurring invoices bill the same services every month, quarter or year. Nothing is sent by itself: when a period begins, you issue its invoice and send it like every other one. Several due periods follow one after the other. Later invoices use the prices of the lines; a line without a price takes the catalog price of the day.',
};

export const serviceInvoiceDe: Record<keyof typeof serviceInvoiceEn, string> = {
  invoiceNew: 'Neue Rechnung',
  invoiceNewIntro:
    'Für Leistungen ohne Auftrag, zum Beispiel eine Reparatur oder Beratung. Ware berechnest du über ihren Auftrag.',
  invoiceNewLeave: 'Verlassen, ohne die Rechnung auszustellen?',
  invoiceNewTotal: 'Summe',
  invoiceNewWaiting:
    'Wähle den Kunden und gib die Leistungen ein. Dann siehst du hier die Summe.',
  invoiceDirectGoods:
    'Das ist Ware. Ware berechnest du über ihren Auftrag: Lege einen Kundenauftrag an und stelle die Rechnung, sobald geliefert ist.',
  invoiceDirectRefused:
    'Die Rechnung wurde nicht angenommen. Prüfe Kunde, Positionen und Konditionen.',
  invoiceDirectCommandInUse:
    'Von dieser Seite wurde bereits eine Rechnung mit anderen Angaben ausgestellt. Sieh in den Rechnungen nach, bevor du eine neue eingibst.',
  invoiceDirectInvalid:
    'Prüfe die Positionen, den Leistungszeitraum und das Zahlungsziel. Das Zahlungsziel liegt zwischen 0 und 365 Tagen und ist nicht kürzer als die Skontofrist.',
  invoiceReferenceHelp: 'Steht auf der Rechnung.',
  invoicePeriod: 'Leistungszeitraum',
  invoicePeriodFrom: 'Leistung von',
  invoicePeriodTo: 'Leistung bis',
  invoicePeriodHelp:
    'Freiwillig. Ohne Angabe gilt der Tag der Rechnung als Tag der Leistung.',
  invoicePeriodInvalid:
    'Gib beide Tage des Leistungszeitraums an; er kann nicht vor seinem Beginn enden.',
  invoicePeriodDays: '{from} bis {to}',
  recurringInvoices: 'Wiederkehrende Rechnungen',
  searchPlaceholderRecurring: 'Wiederkehrende Rechnungen suchen',
  recurringNew: 'Neue wiederkehrende Rechnung',
  recurringIntro:
    'Für Abos, Lizenzen und Wartungsverträge. Beginnt ein Zeitraum, erscheint die Rechnung in deinen Aufgaben und du stellst sie mit einem Klick aus.',
  recurringLoad: 'Die wiederkehrenden Rechnungen konnten nicht geladen werden.',
  recurringRetry: 'Erneut laden',
  recurringEmpty:
    'Noch keine wiederkehrenden Rechnungen. Lege eine für ein Abo, eine Lizenz oder einen Wartungsvertrag an.',
  recurringNoMatches: 'Keine wiederkehrende Rechnung passt.',
  recurringReadRequired:
    'Deine Rolle erlaubt in dieser Organisation nicht, Rechnungen zu sehen.',
  recurringWriteDenied:
    'Deine Rolle erlaubt in dieser Organisation nicht, Rechnungen über Leistungen auszustellen.',
  recurringTitle: 'Titel',
  recurringTitleHelp: 'Damit du sie wiedererkennst, zum Beispiel „Wartung“.',
  recurringInterval: 'Rhythmus',
  recurringEvery_month: 'Monatlich',
  recurringEvery_quarter: 'Vierteljährlich',
  recurringEvery_year: 'Jährlich',
  recurringStart: 'Beginn',
  recurringStartHelp: 'An diesem Tag beginnt der erste Zeitraum.',
  recurringEnd: 'Ende',
  recurringEndHelp:
    'Freiwillig. Zeiträume, die später beginnen, werden nicht berechnet.',
  recurringFixed:
    'Rhythmus und Beginn bleiben, weil schon eine Rechnung ausgestellt ist.',
  recurringDates: 'Das Ende kann nicht vor dem Beginn liegen.',
  recurringNext: 'Nächster Zeitraum',
  recurringAmount: 'Betrag netto',
  recurringAmountGross: 'Betrag inkl. USt.',
  recurringAmountPer: 'Betrag je Rechnung',
  recurringLast: 'Letzte Rechnung',
  recurringBilled: 'Bisher ausgestellt',
  recurringBilledUntil: 'bis einschließlich {date}',
  recurringDue: 'Fällig',
  recurringDueMany: '{count} Zeiträume fällig',
  recurringActive: 'Aktiv',
  recurringEnded: 'Beendet',
  recurringCreate: 'Wiederkehrende Rechnung anlegen',
  recurringSaved: '„{title}“ gespeichert.',
  recurringChange: 'Ändern',
  recurringCreatedAt: 'Angelegt',
  recurringEdit: 'Wiederkehrende Rechnung ändern',
  recurringMissing: 'Diese wiederkehrende Rechnung wurde nicht gefunden.',
  recurringUnavailable:
    'Die wiederkehrende Rechnung konnte nicht geladen werden.',
  recurringTerms: 'Vereinbarung',
  recurringCatalogPrice: 'Katalogpreis des Tages',
  recurringIssueTitle: 'Rechnung für {period}',
  recurringNotDue:
    'Die nächste Rechnung kannst du ab dem {date} ausstellen. Dann erscheint sie in deinen Aufgaben.',
  recurringNothingLeft: 'Sie ist beendet. Es folgen keine Rechnungen mehr.',
  recurringMoreDue: 'Danach ist noch ein Zeitraum fällig.',
  recurringChanged:
    'Inzwischen hat sich etwas geändert. Diese Seite zeigt jetzt den aktuellen Stand.',
  recurringStop: 'Beenden',
  recurringStopTitle: 'Wiederkehrende Rechnung beenden',
  recurringStopHelp:
    'Zeiträume, die nach diesem Tag beginnen, werden nicht mehr berechnet. Ausgestellte Rechnungen bleiben.',
  recurringStopBilled: 'Bisher ist alles bis einschließlich {date} berechnet.',
  recurringStopLast: 'Letzter Tag',
  recurringStopped: '„{title}“ endet am {date}.',
  recurringConflict:
    'Jemand anderes hat diese wiederkehrende Rechnung geändert. Öffne sie neu und wiederhole deine Änderung.',
  recurringInvalid:
    'Die wiederkehrende Rechnung wurde nicht angenommen. Prüfe Titel, Positionen, Rhythmus und Termine.',
  recurringUnknown:
    'Das Ergebnis ist nicht bestätigt. Speichere erneut; es wird nichts doppelt angelegt.',
  recurringIdInUse:
    'Diese wiederkehrende Rechnung ist schon mit anderen Angaben gespeichert. Sieh in der Liste nach.',
  recurringPeriodBilled: 'Dieser Zeitraum ist schon berechnet.',
  recurringNotDueYet: 'Dieser Zeitraum ist noch nicht fällig.',
  recurringGuide:
    'Wiederkehrende Rechnungen berechnen dieselben Leistungen jeden Monat, jedes Quartal oder jedes Jahr. Nichts geht von selbst hinaus: Beginnt ein Zeitraum, stellst du seine Rechnung aus und sendest sie wie jede andere. Mehrere fällige Zeiträume folgen nacheinander. Es gelten die Preise der Positionen; eine Position ohne Preis nimmt den Katalogpreis des Tages.',
};
