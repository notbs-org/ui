// Open items and the export for the tax advisor (core#805). No ledger:
// the amounts come from the invoices and the payments recorded on them.
export const openItemsEn = {
  financeModule: 'Finance',
  financeArea: 'Finance',
  openItemsTitle: 'Open items',
  openItemsGuide: 'Open items',
  openItemsSides: 'Receivables or payables',
  openItemsReceivables: 'Receivables',
  openItemsPayables: 'Payables',
  openItemsAsOf: 'As of {date}',
  openItemsSummary: 'Summary',
  openItemsOpen: 'Open',
  openItemsOverdue: 'Overdue',
  openItemsOne: '1 invoice',
  openItemsMany: '{count} invoices',
  agingCurrent: 'Due later',
  agingToday: 'Due today',
  agingDays30: '1–30 days',
  agingDays60: '31–60 days',
  agingOlder: 'Over 60 days',
  openItemsCustomer: 'Customer',
  openItemsSupplier: 'Supplier',
  openItemsNumber: 'Invoice',
  openItemsInvoiceDate: 'Invoice date',
  openItemsDue: 'Due',
  openItemsNoDue: 'No due date',
  openItemsDiscount: 'Cash discount until {date}',
  openItemsAmount: 'Open amount',
  openItemsDaysOverdue: 'Overdue',
  openItemsDays: '{count} days',
  openItemsDay: '1 day',
  openItemsNotDue: 'Not due',
  openItemsDueToday: 'Due today',
  openItemsCreditNote: 'Credit note',
  openItemsDueFilter: 'Due',
  openItemsDueAll: 'All',
  openItemsDueOverdue: 'Overdue only',
  openItemsEmptyReceivable:
    'No open receivables. Every customer invoice is paid.',
  openItemsEmptyPayable:
    'No open payables. Approved supplier invoices appear here until they are marked paid.',
  openItemsNoMatches: 'No open item matches these filters.',
  openItemsTruncated:
    'Only the 500 earliest due items are listed; the totals cover this list.',
  openItemsReadRequired:
    'Your role does not include reading invoices in this organization.',
  openItemsSignIn: 'Sign in to see open items.',
  openItemsUnavailable: 'The open items could not be loaded.',
  openItemsRetry: 'Load again',
  openItemsGuideIntro:
    'Open items shows which customer invoices are not paid yet (receivables) and which approved supplier invoices you still have to pay (payables).',
  openItemsGuideNoLedger:
    'Not Another Business System keeps no accounting: the amounts come straight from the invoices and the payments recorded on them. Your tax advisor does the bookkeeping with the export.',
  openItemsGuideAging:
    'The chips group the open amount by days past the due date. Choose one to list only those invoices; open an invoice to record a payment or mark it paid.',
  bankStatementTitle: 'Bank statement',
  bankStatementChoose: 'Open bank statement',
  bankStatementHelp:
    'Export the statement from your online banking in the format CAMT.053 (XML) and open it here. You see the incoming payments with the invoice each one is for. Nothing is recorded until you confirm it, and the file is not kept.',
  bankStatementPayments: 'Incoming payments',
  bankStatementPayer: 'From',
  bankStatementState: 'Match',
  bankStatementAction: 'Record',
  bankStatementRecord: 'Record',
  bankStatementRecordAnyway: 'Record anyway',
  bankStatementRecordAll: 'Record {count} clear payments',
  bankStatementRecordOne: 'Record 1 clear payment',
  bankStatementOpen: '{amount} open',
  bankStatementRecorded: 'Recorded',
  bankStatementProbablyRecorded: 'Probably recorded',
  bankStatementProbablyRecordedHelp:
    'A payment of this amount is already on this invoice. Record it only if a second one came in.',
  bankStatementClear: 'Clear',
  bankStatementCheck: 'Please check',
  bankStatementRepeated:
    'This payment is in the statement twice. Record it only if the money really came in twice.',
  bankStatementTotal:
    'The single amounts do not add up to this payment. Check it with the bank and record it by hand.',
  bankStatementReversal: 'The text speaks of money going back.',
  bankStatementDate:
    'The booking date is in the future or more than five years ago.',
  bankStatementOtherPayer:
    'Somebody other than the customer paid, and not exactly what is open. Choose the invoice.',
  bankStatementTogether:
    'Together with the payments above, this is more than what is open.',
  bankStatementUnknownNumber:
    'The text also names an invoice that does not exist.',
  bankStatementExceeds: 'More than is open',
  bankStatementExceedsHelp:
    'Record what is open on the invoice, and ask the customer about the rest.',
  bankStatementSettled: 'Already paid',
  bankStatementSettledHelp:
    'Nothing is open on this invoice. Choose another one or ask the customer.',
  bankStatementSeveral: 'Several invoices',
  bankStatementSeveralHelp:
    'Open the invoices and record on each one its part of the payment.',
  bankStatementUnnamed: 'No invoice named',
  bankStatementOrderNamed: 'Order named',
  bankStatementOrderNamedHelp:
    'There is no open invoice for this order yet, for example because it is a prepayment.',
  bankStatementOrderUnknown: 'There is no order {number}.',
  bankStatementPayerDiffers: 'Other payer',
  bankStatementPayerDiffersHelp:
    'Somebody other than the customer paid. Choose the invoice if the money belongs there.',
  bankStatementOrderMatches: 'Order matches',
  bankStatementAmountMatches: 'Amount matches',
  bankStatementCustomerMatches: 'Customer matches',
  bankStatementBothMatch: 'Amount and customer match',
  bankStatementProposal: 'Only a proposal: please check it.',
  bankStatementPick: 'Choose the invoice',
  bankStatementPickHint: 'Customer or amount',
  bankStatementPickNone: 'No open invoice matches “{text}”.',
  bankStatementSaved: 'Payment recorded.',
  bankStatementSavedAll: '{count} payments recorded.',
  bankStatementSavedSome:
    '{done} of {count} payments recorded. The reason is in the list.',
  bankStatementEmpty: 'The statement has no incoming payments.',
  bankStatementOff:
    'Bank statements are switched off for this company. An administrator can switch them on under Administration, Companies.',
  bankStatementDenied:
    'Your role does not include recording incoming payments in this organization.',
  bankStatementUnavailable:
    'The bank statement could not be read right now. Nothing was recorded.',
  taxExportTitle: 'Export for the tax advisor',
  taxExportGuide: 'Export for the tax advisor',
  taxExportCreate: 'Create new export',
  taxExportRuns: 'Past exports',
  taxExportCreated: 'Created',
  taxExportKind: 'Contents',
  taxExportPeriod: 'Period',
  taxExportCount: 'Invoices',
  taxExportBy: 'Created by',
  taxExportDownloads: 'Download',
  taxExportReceivable: 'Customer invoices',
  taxExportPayable: 'Supplier invoices',
  taxExportZip: 'ZIP',
  taxExportCsv: 'CSV',
  taxExportZipLabel:
    'Download package with booking batch and documents as ZIP: {kind}, {period}',
  taxExportCsvLabel: 'Download booking batch as CSV: {kind}, {period}',
  taxExportUndecided: '{count} not approved yet, not included',
  taxExportNotInEur: '{count} not in EUR, not included',
  taxExportRepeat: 'Exported again',
  taxExportSkip: 'Only new invoices',
  taxExportEmpty:
    'No exports yet. Create the first one, for example for last month.',
  taxExportReadRequired:
    'Your role does not include the export for the tax advisor in this organization.',
  taxExportSignIn: 'Sign in to export invoices for the tax advisor.',
  taxExportUnavailable: 'The past exports could not be loaded.',
  taxExportDownloadFailed: 'The file could not be downloaded. Try again.',
  taxExportDialogHelp:
    'Choose the period. Not Another Business System creates a booking batch (CSV) and a ZIP with every invoice document for your tax advisor. Nothing is booked.',
  taxExportPreset: 'Period',
  taxExportPresetLastMonth: 'Last month',
  taxExportPresetThisMonth: 'This month until today',
  taxExportPresetLastQuarter: 'Last quarter',
  taxExportPresetCustom: 'Own period',
  taxExportFrom: 'From',
  taxExportTo: 'To',
  taxExportContents: 'What should be included?',
  taxExportReceivableHelp: 'Invoices to customers, by invoice date',
  taxExportPayableHelp:
    'Approved and paid invoices from suppliers in EUR, by invoice date',
  taxExportNumbers: 'Numbers for the tax advisor (optional)',
  taxExportNumbersHelp: 'Leave empty and your tax advisor fills them in.',
  taxExportNumbersTaken:
    'Taken over from the last export, with its account settings.',
  taxExportAdvisor: 'Advisor number',
  taxExportClient: 'Client number',
  taxExportAccounts: 'Accounts (optional)',
  taxExportAccountsHelp:
    'Your tax advisor names them. They are kept for the next export.',
  taxExportPartnerReceivable: 'Customer account',
  taxExportPartnerPayable: 'Supplier account',
  taxExportRevenue: 'Revenue {case}',
  taxExportDiscount: 'Cash discount {case}',
  taxExportProgress: 'Progress invoices {case}',
  taxExportExpense: 'Expenses {case}',
  taxExportRate: '{percent} VAT',
  taxExportNoAccount: 'Without an account: {invoices}',
  taxExportNoAccountMore: '{invoices} and {count} more',
  taxExportNoAccountHelp:
    'You can export anyway; your tax advisor fills the account in.',
  taxExportInvalidAccount: 'An account has at most 9 digits.',
  taxExportStart: 'Create export',
  taxExportClose: 'Close',
  taxExportChooseKind: 'Choose at least one kind of invoices.',
  taxExportInvalidPeriod:
    'The period must lie in one calendar year, start before it ends and not end in the future.',
  taxExportInvalidAdvisor: 'The advisor number has 4 to 7 digits.',
  taxExportInvalidClient: 'The client number has 1 to 5 digits.',
  taxExportOverlap: '{kind}: exported before ({runs}).',
  taxExportOverlapRun: '{period} on {date} by {person}',
  taxExportOverlapRunUnnamed: '{period} on {date}',
  taxExportOverlapChoice:
    'This period was exported before. What should happen?',
  taxExportOverlapSkip: 'Export only invoices not exported yet',
  taxExportOverlapRepeat: 'Export all invoices of the period again',
  taxExportDone: '{kind}: export created with {count} invoices.',
  taxExportDoneOne: '{kind}: export created with 1 invoice.',
  taxExportNothing:
    '{kind}: nothing to export in this period, or too many invoices for one export. Choose a shorter period.',
  taxExportDenied: '{kind}: your role does not include this export.',
  taxExportUnknown:
    '{kind}: it is unclear whether the export was created. Try again; it will not be created twice.',
  taxExportBusy: 'Creating the export…',
  taxExportGuideIntro:
    'The export collects the invoices of a period for your tax advisor: a booking batch (CSV) to import and a ZIP with the CSV and every invoice document (PDF or e-invoice).',
  taxExportGuideLog:
    'Every export is listed with its period and who created it. Downloading again gives the same files.',
  taxExportGuideOverlap:
    'If a period was exported before, choose whether only new invoices or all of them are exported again.',
};

export const openItemsDe = {
  financeModule: 'Finanzen',
  financeArea: 'Finanzen',
  openItemsTitle: 'Offene Posten',
  openItemsGuide: 'Offene Posten',
  openItemsSides: 'Forderungen oder Verbindlichkeiten',
  openItemsReceivables: 'Forderungen',
  openItemsPayables: 'Verbindlichkeiten',
  openItemsAsOf: 'Stand: {date}',
  openItemsSummary: 'Übersicht',
  openItemsOpen: 'Offen',
  openItemsOverdue: 'Überfällig',
  openItemsOne: '1 Rechnung',
  openItemsMany: '{count} Rechnungen',
  agingCurrent: 'Später fällig',
  agingToday: 'Heute fällig',
  agingDays30: '1–30 Tage',
  agingDays60: '31–60 Tage',
  agingOlder: 'Über 60 Tage',
  openItemsCustomer: 'Kunde',
  openItemsSupplier: 'Lieferant',
  openItemsNumber: 'Rechnung',
  openItemsInvoiceDate: 'Rechnungsdatum',
  openItemsDue: 'Fällig am',
  openItemsNoDue: 'Ohne Fälligkeit',
  openItemsDiscount: 'Skonto bis {date}',
  openItemsAmount: 'Offener Betrag',
  openItemsDaysOverdue: 'Überfällig',
  openItemsDays: '{count} Tage',
  openItemsDay: '1 Tag',
  openItemsNotDue: 'Nicht fällig',
  openItemsDueToday: 'Heute fällig',
  openItemsCreditNote: 'Gutschrift',
  openItemsDueFilter: 'Fälligkeit',
  openItemsDueAll: 'Alle',
  openItemsDueOverdue: 'Nur überfällige',
  openItemsEmptyReceivable:
    'Keine offenen Forderungen. Alle Kundenrechnungen sind bezahlt.',
  openItemsEmptyPayable:
    'Keine offenen Verbindlichkeiten. Freigegebene Lieferantenrechnungen erscheinen hier, bis sie als bezahlt markiert sind.',
  openItemsNoMatches: 'Kein offener Posten passt zu diesen Filtern.',
  openItemsTruncated:
    'Es werden nur die 500 frühesten Fälligkeiten gezeigt; die Summen gelten für diese Liste.',
  openItemsReadRequired:
    'Deine Rolle erlaubt in dieser Organisation nicht, Rechnungen zu lesen.',
  openItemsSignIn: 'Melde dich an, um offene Posten zu sehen.',
  openItemsUnavailable: 'Die offenen Posten konnten nicht geladen werden.',
  openItemsRetry: 'Erneut laden',
  openItemsGuideIntro:
    'Offene Posten zeigt, welche Kundenrechnungen noch nicht bezahlt sind (Forderungen) und welche freigegebenen Lieferantenrechnungen ihr noch zahlen müsst (Verbindlichkeiten).',
  openItemsGuideNoLedger:
    'Not Another Business System führt keine Buchhaltung: Die Beträge kommen direkt aus den Rechnungen und den daran erfassten Zahlungen. Die Buchführung macht dein Steuerberater mit dem Export.',
  openItemsGuideAging:
    'Die Kacheln fassen den offenen Betrag nach Tagen über Fälligkeit zusammen. Wähle eine, um nur diese Rechnungen zu sehen; öffne eine Rechnung, um eine Zahlung zu erfassen oder sie als bezahlt zu markieren.',
  bankStatementTitle: 'Kontoauszug',
  bankStatementChoose: 'Kontoauszug öffnen',
  bankStatementHelp:
    'Exportiere den Auszug aus deinem Online-Banking im Format CAMT.053 (XML) und öffne ihn hier. Du siehst die Zahlungseingänge mit der Rechnung, zu der sie gehören. Gebucht wird erst, was du bestätigst, und die Datei wird nicht aufbewahrt.',
  bankStatementPayments: 'Zahlungseingänge',
  bankStatementPayer: 'Von',
  bankStatementState: 'Zuordnung',
  bankStatementAction: 'Buchen',
  bankStatementRecord: 'Buchen',
  bankStatementRecordAnyway: 'Trotzdem buchen',
  bankStatementRecordAll: '{count} eindeutige Zahlungen buchen',
  bankStatementRecordOne: '1 eindeutige Zahlung buchen',
  bankStatementOpen: '{amount} offen',
  bankStatementRecorded: 'Gebucht',
  bankStatementProbablyRecorded: 'Wohl schon gebucht',
  bankStatementProbablyRecordedHelp:
    'Auf dieser Rechnung steht schon eine Zahlung über diesen Betrag. Buche nur, wenn eine zweite eingegangen ist.',
  bankStatementClear: 'Eindeutig',
  bankStatementCheck: 'Bitte prüfen',
  bankStatementRepeated:
    'Diese Zahlung steht zweimal im Auszug. Buche sie nur, wenn wirklich zweimal Geld eingegangen ist.',
  bankStatementTotal:
    'Die Einzelbeträge ergeben nicht diese Zahlung. Kläre sie mit der Bank und buche sie von Hand.',
  bankStatementReversal: 'Im Text geht es um Geld, das zurückgeht.',
  bankStatementDate:
    'Der Buchungstag liegt in der Zukunft oder mehr als fünf Jahre zurück.',
  bankStatementOtherPayer:
    'Jemand anderes als der Kunde hat gezahlt, und nicht genau den offenen Betrag. Wähle die Rechnung.',
  bankStatementTogether:
    'Zusammen mit den Zahlungen darüber ist das mehr als offen.',
  bankStatementUnknownNumber:
    'Der Text nennt auch eine Rechnung, die es nicht gibt.',
  bankStatementExceeds: 'Mehr als offen ist',
  bankStatementExceedsHelp:
    'Erfasse auf der Rechnung, was offen ist, und kläre den Rest mit dem Kunden.',
  bankStatementSettled: 'Schon bezahlt',
  bankStatementSettledHelp:
    'Auf dieser Rechnung ist nichts mehr offen. Wähle eine andere oder frag beim Kunden nach.',
  bankStatementSeveral: 'Mehrere Rechnungen',
  bankStatementSeveralHelp:
    'Öffne die Rechnungen und erfasse auf jeder ihren Teil der Zahlung.',
  bankStatementUnnamed: 'Keine Rechnung genannt',
  bankStatementOrderNamed: 'Auftrag genannt',
  bankStatementOrderNamedHelp:
    'Zu diesem Auftrag gibt es noch keine offene Rechnung, zum Beispiel weil es eine Anzahlung ist.',
  bankStatementOrderUnknown: 'Einen Auftrag {number} gibt es nicht.',
  bankStatementPayerDiffers: 'Zahler weicht ab',
  bankStatementPayerDiffersHelp:
    'Jemand anderes als der Kunde hat gezahlt. Wähle die Rechnung, wenn das Geld dorthin gehört.',
  bankStatementOrderMatches: 'Auftrag passt',
  bankStatementAmountMatches: 'Betrag passt',
  bankStatementCustomerMatches: 'Kunde passt',
  bankStatementBothMatch: 'Betrag und Kunde passen',
  bankStatementProposal: 'Nur ein Vorschlag: bitte prüfen.',
  bankStatementPick: 'Rechnung wählen',
  bankStatementPickHint: 'Kunde oder Betrag',
  bankStatementPickNone: 'Keine offene Rechnung passt zu „{text}“.',
  bankStatementSaved: 'Zahlung gebucht.',
  bankStatementSavedAll: '{count} Zahlungen gebucht.',
  bankStatementSavedSome:
    '{done} von {count} Zahlungen gebucht. Der Grund steht in der Liste.',
  bankStatementEmpty: 'Der Auszug enthält keine Zahlungseingänge.',
  bankStatementOff:
    'Der Kontoauszug ist für diese Firma ausgeschaltet. Wer sie verwaltet, kann ihn unter Administration, Firmen einschalten.',
  bankStatementDenied:
    'Deine Rolle darf in dieser Organisation keine Zahlungseingänge erfassen.',
  bankStatementUnavailable:
    'Der Kontoauszug konnte gerade nicht gelesen werden. Es wurde nichts erfasst.',
  taxExportTitle: 'Export für den Steuerberater',
  taxExportGuide: 'Export für den Steuerberater',
  taxExportCreate: 'Neuen Export erstellen',
  taxExportRuns: 'Bisherige Exporte',
  taxExportCreated: 'Erstellt am',
  taxExportKind: 'Inhalt',
  taxExportPeriod: 'Zeitraum',
  taxExportCount: 'Rechnungen',
  taxExportBy: 'Erstellt von',
  taxExportDownloads: 'Herunterladen',
  taxExportReceivable: 'Ausgangsrechnungen',
  taxExportPayable: 'Eingangsrechnungen',
  taxExportZip: 'ZIP',
  taxExportCsv: 'CSV',
  taxExportZipLabel:
    'Paket mit Buchungsstapel und Belegen als ZIP herunterladen: {kind}, {period}',
  taxExportCsvLabel: 'Buchungsstapel als CSV herunterladen: {kind}, {period}',
  taxExportUndecided: '{count} noch nicht freigegeben, nicht enthalten',
  taxExportNotInEur: '{count} nicht in EUR, nicht enthalten',
  taxExportRepeat: 'Erneut exportiert',
  taxExportSkip: 'Nur neue Rechnungen',
  taxExportEmpty:
    'Noch kein Export. Erstelle den ersten, zum Beispiel für den letzten Monat.',
  taxExportReadRequired:
    'Deine Rolle erlaubt in dieser Organisation keinen Export für den Steuerberater.',
  taxExportSignIn:
    'Melde dich an, um Rechnungen für den Steuerberater zu exportieren.',
  taxExportUnavailable: 'Die bisherigen Exporte konnten nicht geladen werden.',
  taxExportDownloadFailed:
    'Die Datei konnte nicht heruntergeladen werden. Versuche es noch einmal.',
  taxExportDialogHelp:
    'Wähle den Zeitraum. Not Another Business System erstellt einen Buchungsstapel (CSV) und ein ZIP mit allen Rechnungsbelegen für deinen Steuerberater. Es wird nichts gebucht.',
  taxExportPreset: 'Zeitraum',
  taxExportPresetLastMonth: 'Letzter Monat',
  taxExportPresetThisMonth: 'Dieser Monat bis heute',
  taxExportPresetLastQuarter: 'Letztes Quartal',
  taxExportPresetCustom: 'Eigener Zeitraum',
  taxExportFrom: 'Von',
  taxExportTo: 'Bis',
  taxExportContents: 'Was soll in den Export?',
  taxExportReceivableHelp: 'Rechnungen an Kunden, nach Rechnungsdatum',
  taxExportPayableHelp:
    'Freigegebene und bezahlte Rechnungen von Lieferanten in EUR, nach Rechnungsdatum',
  taxExportNumbers: 'Nummern für den Steuerberater (optional)',
  taxExportNumbersHelp: 'Leer lassen, dann trägt dein Steuerberater sie ein.',
  taxExportNumbersTaken:
    'Vom letzten Export übernommen, mit dessen Kontoeinstellungen.',
  taxExportAdvisor: 'Beraternummer',
  taxExportClient: 'Mandantennummer',
  taxExportAccounts: 'Konten (optional)',
  taxExportAccountsHelp:
    'Die Nummern nennt dir dein Steuerberater. Sie bleiben für den nächsten Export gespeichert.',
  taxExportPartnerReceivable: 'Konto Kunden',
  taxExportPartnerPayable: 'Konto Lieferanten',
  taxExportRevenue: 'Erlöse {case}',
  taxExportDiscount: 'Skonto {case}',
  taxExportProgress: 'Abschläge {case}',
  taxExportExpense: 'Aufwand {case}',
  taxExportRate: '{percent} USt.',
  taxExportNoAccount: 'Ohne Konto: {invoices}',
  taxExportNoAccountMore: '{invoices} und {count} weitere',
  taxExportNoAccountHelp:
    'Du kannst trotzdem exportieren, dann ergänzt dein Steuerberater das Konto.',
  taxExportInvalidAccount: 'Ein Konto hat höchstens 9 Ziffern.',
  taxExportStart: 'Export erstellen',
  taxExportClose: 'Schließen',
  taxExportChooseKind: 'Wähle mindestens eine Art von Rechnungen.',
  taxExportInvalidPeriod:
    'Der Zeitraum muss in einem Kalenderjahr liegen, vor seinem Ende beginnen und darf nicht in der Zukunft enden.',
  taxExportInvalidAdvisor: 'Die Beraternummer hat 4 bis 7 Ziffern.',
  taxExportInvalidClient: 'Die Mandantennummer hat 1 bis 5 Ziffern.',
  taxExportOverlap: '{kind}: schon exportiert ({runs}).',
  taxExportOverlapRun: '{period} am {date} von {person}',
  taxExportOverlapRunUnnamed: '{period} am {date}',
  taxExportOverlapChoice:
    'Dieser Zeitraum wurde schon exportiert. Was soll passieren?',
  taxExportOverlapSkip:
    'Nur Rechnungen exportieren, die noch nicht exportiert wurden',
  taxExportOverlapRepeat:
    'Alle Rechnungen des Zeitraums noch einmal exportieren',
  taxExportDone: '{kind}: Export mit {count} Rechnungen erstellt.',
  taxExportDoneOne: '{kind}: Export mit 1 Rechnung erstellt.',
  taxExportNothing:
    '{kind}: In diesem Zeitraum gibt es nichts zu exportieren, oder es sind zu viele Rechnungen für einen Export. Wähle dann einen kürzeren Zeitraum.',
  taxExportDenied: '{kind}: Deine Rolle erlaubt diesen Export nicht.',
  taxExportUnknown:
    '{kind}: Unklar, ob der Export erstellt wurde. Versuche es noch einmal; doppelt wird er nicht erstellt.',
  taxExportBusy: 'Export wird erstellt …',
  taxExportGuideIntro:
    'Der Export sammelt die Rechnungen eines Zeitraums für deinen Steuerberater: einen Buchungsstapel (CSV) zum Einlesen und ein ZIP mit der CSV und allen Rechnungsbelegen (PDF oder E-Rechnung).',
  taxExportGuideLog:
    'Jeder Export bleibt mit Zeitraum und Ersteller in der Liste. Erneutes Herunterladen liefert dieselben Dateien.',
  taxExportGuideOverlap:
    'Wurde ein Zeitraum schon exportiert, entscheidest du, ob nur neue oder alle Rechnungen noch einmal exportiert werden.',
} satisfies Record<keyof typeof openItemsEn, string>;
