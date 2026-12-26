// Customer invoices and incoming payments (core#768).
export const salesInvoiceEn = {
  salesInvoiceList: 'Invoices',
  salesInvoiceGuide: 'Invoices',
  searchPlaceholderInvoices: 'Search invoices',
  invoice: 'Invoice',
  invoiceDetail: 'Invoice',
  invoiceShow: 'Show',
  invoiceViewAll: 'All invoices',
  invoiceViewOpen: 'Open',
  invoiceViewOverdue: 'Overdue',
  invoiceViewPaid: 'Paid',
  invoiceStatusOpen: 'Open',
  invoiceStatusPartlyPaid: 'Partly paid',
  invoiceStatusOverdue: 'Overdue',
  invoiceStatusPaid: 'Paid',
  invoiceStatusCancelled: 'Cancelled',
  invoiceDueDate: 'Due',
  invoiceTotal: 'Total',
  invoiceRemaining: 'Open balance',
  invoiceReadRequired:
    'Your role does not include reading invoices in this organization.',
  invoiceSignIn: 'Sign in to see invoices.',
  invoicesEmpty:
    'No invoices yet. Issue one on a shipped sales order, or a new one for services without an order.',
  invoiceNoMatches: 'No loaded invoice matches these filters.',
  invoicesUnavailable: 'The invoices could not be loaded.',
  invoiceListRetry: 'Load invoices again',
  invoiceLoadMore: 'Load more invoices',
  invoiceGuideIntro:
    'Invoices bill delivered goods of a sales order, or services without an order. Each invoice covers whole delivery notes; the last one that bills everything is the final invoice.',
  invoiceGuideStatus:
    'Open: nothing paid yet. Partly paid: a balance remains. Overdue: a balance remains after the due date. Paid: nothing is open. Cancelled: replaced by a cancellation document; the delivery can be invoiced again.',
  invoiceGuidePayment:
    'Record each incoming payment with its amount, date and reference. A partial payment leaves the rest open.',
  invoiceGuideFiles:
    'Open the PDF to print or check the invoice. The e-invoice is the XML file for German business customers; send it together with the PDF.',
  invoiceGuideSearch:
    'Use the central search to find an invoice by number or customer among the loaded invoices. An exact invoice number opens the invoice.',
  invoiceOrder: 'Sales order',
  invoiceIssued: 'Issued',
  invoicePaymentDays: '{days} days',
  invoiceKind: 'Type',
  invoicePartial: 'Partial invoice',
  invoiceFinal: 'Final invoice',
  invoiceDeliveryNotes: 'Delivery notes',
  invoiceOverdueHint: 'Overdue since {date}. {amount} is still open.',
  invoiceLines: 'Invoice lines',
  invoiceArticle: 'Article',
  invoiceOrderDiscount: 'Order discount deducted',
  invoiceVat: 'VAT',
  invoiceNet: 'Net amount',
  invoiceVatAt: 'VAT {percent} on {amount}',
  invoiceVatWithin: 'Included VAT {percent} on net {amount}',
  invoicePaid: 'Paid so far',
  invoicePayments: 'Payments',
  invoicePaymentDate: 'Payment date',
  invoicePaymentReference: 'Reference',
  invoicePaymentReferenceHint: 'For example the text of the bank transfer.',
  invoicePaymentAmount: 'Amount',
  invoiceBalanceAfter: 'Open afterwards',
  invoiceRecordedAt: 'Recorded',
  invoiceNoPayments: 'No payment recorded yet.',
  invoicePaymentReverse: 'Take back',
  invoicePaymentReverseTitle: 'Take back payment',
  invoicePaymentReverseHelp:
    'The payment of {amount} from {date} then no longer counts and its amount is open again. It stays visible with your reason.',
  invoicePaymentReverseHint: 'For example: recorded on the wrong invoice.',
  invoicePaymentReverseConfirm: 'Take back this payment',
  invoicePaymentReversed: 'Taken back on {date} {by}: {reason}',
  invoicePaymentPending: 'One moment, then try again.',
  invoicePaymentReverseDenied:
    'Your role does not include taking back payments in this organization.',
  invoicePaymentReverseFailed:
    'The payment was not taken back. Check the list of payments.',
  invoicePaymentReverseUnknown:
    'The result was not confirmed. Try again; the payment is not taken back twice.',
  customerReference: 'Customer’s order number',
  invoiceRecordPayment: 'Record payment',
  invoiceCancel: 'Cancel invoice',
  invoiceCancelHelp:
    'Cancels the whole invoice for good. The customer gets a cancellation document over the same amount, and the delivery can be invoiced again.',
  invoiceCancelReason: 'Reason',
  invoiceCancelReasonHint: 'The customer reads it on the document.',
  invoiceCancelConfirm: 'Cancel this invoice',
  invoiceKeep: 'Keep invoice',
  invoiceCancelInvalid: 'Enter a reason of one line, at most 140 characters.',
  invoiceCancelDenied:
    'Your role does not include cancelling invoices in this organization.',
  invoiceCancelFailed:
    'The invoice was not cancelled. Read it again and check its state.',
  invoiceCancelUnknown:
    'The result was not confirmed. Cancel again; the invoice is not cancelled twice.',
  invoiceCancellation: 'Invoice cancellation',
  invoiceCancelled: 'Cancelled',
  invoiceCancelledBy: 'Cancelled by',
  invoiceCredited: 'Credited',
  invoiceBillAgain:
    'What was delivered or done can be invoiced again on the sales order.',
  invoiceToOrder: 'Go to the sales order',
  invoiceDownloadXml: 'Download e-invoice (XML)',
  invoicePaymentHelp:
    'Enter the amount received. A partial payment leaves the rest open. The open balance is checked again when you confirm.',
  invoicePaymentConfirm: 'Record this payment',
  invoicePaymentAmountInvalid:
    'Enter an amount above 0 with at most two decimals and no more than the open balance.',
  invoicePaymentDateInvalid:
    'Choose a payment date up to today, at most five years back.',
  invoicePaymentSaved: 'Payment recorded. {amount} is still open.',
  invoicePaymentSettled: 'Payment recorded. The invoice is paid.',
  invoicePaymentDenied:
    'Your role does not include recording payments in this organization.',
  invoicePaymentConflict:
    'The balance changed in the meantime or the amount is more than the open balance. The invoice was read again; check the amount.',
  invoicePaymentTwin:
    '{amount} with this reference was recorded on {date} at {time} {by}.',
  invoicePaymentTwinAsk: 'Has a second transfer arrived?',
  invoicePaymentTwinShow: 'Show the recorded payment',
  invoicePaymentTwinRecord: 'Record second payment',
  invoicePaymentRefused:
    'Sales did not accept the payment. Check the amount, a date no later than today and the reference.',
  invoicePaymentUnknown:
    'Sales did not confirm the result. Record the same payment again; it is not recorded twice.',
  invoiceXmlIncomplete:
    'The e-invoice cannot be created: the company details saved with this invoice lack a required entry, such as the VAT ID. Complete the company profile before the next invoice.',
  invoiceSellerMissing: 'You cannot issue this invoice yet. Missing:',
  invoiceSellerProfile: 'your company details (name and address)',
  invoiceSellerTaxId: 'your tax number or VAT ID',
  invoiceSellerVatId:
    'your VAT ID, needed for a delivery without VAT to a business abroad',
  invoiceCustomerVatIdHelp: 'Enter it at the customer, or charge VAT.',
  invoiceSellerAdmin:
    'An administrator has to add this in the company details.',
  eInvoiceIncomplete:
    'The PDF is complete, but the e-invoice cannot be created. Missing:',
  eInvoiceCompanyVatId: 'your VAT ID',
  eInvoiceCompanyAddress: 'your full company address',
  eInvoiceCustomerAddress: 'the full address of the customer',
  eInvoiceCompleteCompany: 'Complete the company details',
  invoiceXmlUnavailable: 'The e-invoice could not be read.',
  invoiceMissing: 'No invoice with this ID in this organization.',
  invoiceUnavailable: 'The invoice could not be read.',
  invoicePaymentsUnavailable: 'The payments could not be read.',
  invoiceRetry: 'Read the invoice again',
  stageInvoice: 'Invoice',
  taskInvoice: 'Invoice',
  taskInvoiced: 'Invoice issued',
  taskPayment: 'Payment',
  invoiceCreate: 'Create invoice',
  invoiceCreateHelp:
    'The invoice bills every delivery note and every service done that is not billed yet, at the order’s prices and each article’s VAT rate. When everything is billed, it is the final invoice.',
  invoiceChooseNotes: 'Bill only some of them',
  invoicePerformedOn: 'done on {date}',
  invoiceShippedOn: 'shipped {date}',
  invoiceVatRates: 'VAT per line',
  invoicePaymentDaysInput: 'Payment terms in days',
  invoicePaymentDaysHint: 'Leave empty to use the customer’s payment terms.',
  invoicePaymentDaysKnown:
    'Leave empty to use the customer’s payment terms, {days} days.',
  invoiceIssueConfirm: 'Issue invoice',
  invoiceCustomerPays: 'The customer pays, incl. VAT',
  invoicePreviewing: 'Calculating the total…',
  invoicePreviewUnavailable: 'The total could not be calculated.',
  invoiceIssueInvalid: 'Enter payment terms from 0 to 365 days.',
  invoiceIssueDenied:
    'Your role does not include issuing invoices in this organization.',
  invoiceIssueConflict:
    'Sales did not issue the invoice: a chosen delivery note is already billed or the order changed. Read the order again and check the delivery notes.',
  invoiceIssueRefused:
    'Sales did not accept the invoice. Check the delivery notes and VAT rates.',
  invoiceTotalChanged:
    'The total changed in the meantime, so no invoice was issued. Check the new total and issue it again.',
  invoiceIssueUnknown:
    'Sales did not confirm the result. Issue the same invoice again; it is not issued twice.',
  attentionOverdueInvoices: 'Overdue invoices',
};

export const salesInvoiceDe: Record<keyof typeof salesInvoiceEn, string> = {
  salesInvoiceList: 'Rechnungen',
  salesInvoiceGuide: 'Rechnungen',
  searchPlaceholderInvoices: 'Rechnungen suchen',
  invoice: 'Rechnung',
  invoiceDetail: 'Rechnung',
  invoiceShow: 'Anzeigen',
  invoiceViewAll: 'Alle Rechnungen',
  invoiceViewOpen: 'Offen',
  invoiceViewOverdue: 'Überfällig',
  invoiceViewPaid: 'Bezahlt',
  invoiceStatusOpen: 'Offen',
  invoiceStatusPartlyPaid: 'Teilweise bezahlt',
  invoiceStatusOverdue: 'Überfällig',
  invoiceStatusPaid: 'Bezahlt',
  invoiceStatusCancelled: 'Storniert',
  invoiceDueDate: 'Fällig am',
  invoiceTotal: 'Gesamt',
  invoiceRemaining: 'Offener Betrag',
  invoiceReadRequired:
    'Deine Rolle erlaubt in dieser Organisation nicht, Rechnungen zu lesen.',
  invoiceSignIn: 'Melde dich an, um Rechnungen zu sehen.',
  invoicesEmpty:
    'Noch keine Rechnungen. Erstelle eine an einem versendeten Kundenauftrag oder eine neue für Leistungen ohne Auftrag.',
  invoiceNoMatches: 'Keine geladene Rechnung passt zu diesen Filtern.',
  invoicesUnavailable: 'Die Rechnungen konnten nicht geladen werden.',
  invoiceListRetry: 'Rechnungen erneut laden',
  invoiceLoadMore: 'Weitere Rechnungen laden',
  invoiceGuideIntro:
    'Rechnungen berechnen gelieferte Ware eines Kundenauftrags oder Leistungen ohne Auftrag. Jede Rechnung umfasst ganze Lieferscheine; die letzte, mit der alles berechnet ist, ist die Schlussrechnung.',
  invoiceGuideStatus:
    'Offen: noch nichts bezahlt. Teilweise bezahlt: ein Rest ist offen. Überfällig: nach dem Fälligkeitsdatum ist noch etwas offen. Bezahlt: nichts mehr offen. Storniert: durch eine Stornorechnung aufgehoben; die Lieferung kann neu berechnet werden.',
  invoiceGuidePayment:
    'Erfasse jeden Zahlungseingang mit Betrag, Datum und Verwendungszweck. Eine Teilzahlung lässt den Rest offen.',
  invoiceGuideFiles:
    'Öffne das PDF, um die Rechnung zu drucken oder zu prüfen. Die E-Rechnung ist die XML-Datei für deutsche Geschäftskunden; sende sie zusammen mit dem PDF.',
  invoiceGuideSearch:
    'Suche oben unter den geladenen Rechnungen nach Rechnungsnummer oder Kunde. Eine genaue Rechnungsnummer öffnet die Rechnung.',
  invoiceOrder: 'Kundenauftrag',
  invoiceIssued: 'Ausgestellt am',
  invoicePaymentDays: '{days} Tage',
  invoiceKind: 'Art',
  invoicePartial: 'Teilrechnung',
  invoiceFinal: 'Schlussrechnung',
  invoiceDeliveryNotes: 'Lieferscheine',
  invoiceOverdueHint: 'Überfällig seit {date}. {amount} sind noch offen.',
  invoiceLines: 'Rechnungspositionen',
  invoiceArticle: 'Artikel',
  invoiceOrderDiscount: 'Auftragsrabatt abgezogen',
  invoiceVat: 'USt.',
  invoiceNet: 'Nettobetrag',
  invoiceVatAt: 'USt. {percent} auf {amount}',
  invoiceVatWithin: 'Enthaltene USt. {percent} auf netto {amount}',
  invoicePaid: 'Bisher bezahlt',
  invoicePayments: 'Zahlungen',
  invoicePaymentDate: 'Zahlungsdatum',
  invoicePaymentReference: 'Verwendungszweck',
  invoicePaymentReferenceHint: 'Zum Beispiel der Text der Überweisung.',
  invoicePaymentAmount: 'Betrag',
  invoiceBalanceAfter: 'Danach offen',
  invoiceRecordedAt: 'Erfasst',
  invoiceNoPayments: 'Noch keine Zahlung erfasst.',
  invoicePaymentReverse: 'Zurücknehmen',
  invoicePaymentReverseTitle: 'Zahlung zurücknehmen',
  invoicePaymentReverseHelp:
    'Die Zahlung über {amount} vom {date} zählt dann nicht mehr und der Betrag ist wieder offen. Sie bleibt mit deinem Grund sichtbar.',
  invoicePaymentReverseHint: 'Zum Beispiel: auf der falschen Rechnung erfasst.',
  invoicePaymentReverseConfirm: 'Diese Zahlung zurücknehmen',
  invoicePaymentReversed: 'Zurückgenommen am {date} {by}: {reason}',
  invoicePaymentPending: 'Einen Moment, dann noch einmal versuchen.',
  invoicePaymentReverseDenied:
    'Deine Rolle erlaubt in dieser Organisation nicht, Zahlungen zurückzunehmen.',
  invoicePaymentReverseFailed:
    'Die Zahlung wurde nicht zurückgenommen. Prüfe die Liste der Zahlungen.',
  invoicePaymentReverseUnknown:
    'Das Ergebnis ist nicht bestätigt. Versuche es noch einmal; die Zahlung wird nicht doppelt zurückgenommen.',
  customerReference: 'Bestellnummer des Kunden',
  invoiceRecordPayment: 'Zahlung erfassen',
  invoiceCancel: 'Rechnung stornieren',
  invoiceCancelHelp:
    'Storniert die ganze Rechnung endgültig. Der Kunde bekommt eine Stornorechnung über denselben Betrag, und die Lieferung kann neu berechnet werden.',
  invoiceCancelReason: 'Grund',
  invoiceCancelReasonHint: 'Der Kunde liest ihn auf der Stornorechnung.',
  invoiceCancelConfirm: 'Diese Rechnung stornieren',
  invoiceKeep: 'Rechnung behalten',
  invoiceCancelInvalid:
    'Gib einen Grund in einer Zeile mit höchstens 140 Zeichen ein.',
  invoiceCancelDenied:
    'Deine Rolle erlaubt in dieser Organisation nicht, Rechnungen zu stornieren.',
  invoiceCancelFailed:
    'Die Rechnung wurde nicht storniert. Lade sie neu und prüfe ihren Stand.',
  invoiceCancelUnknown:
    'Das Ergebnis wurde nicht bestätigt. Storniere noch einmal; die Rechnung wird nicht doppelt storniert.',
  invoiceCancellation: 'Stornorechnung',
  invoiceCancelled: 'Storniert am',
  invoiceCancelledBy: 'Storniert von',
  invoiceCredited: 'Gutgeschrieben',
  invoiceBillAgain:
    'Was geliefert oder erledigt ist, kannst du am Kundenauftrag neu berechnen.',
  invoiceToOrder: 'Zum Kundenauftrag',
  invoiceDownloadXml: 'E-Rechnung herunterladen (XML)',
  invoicePaymentHelp:
    'Gib den erhaltenen Betrag ein. Eine Teilzahlung lässt den Rest offen. Der offene Betrag wird beim Bestätigen erneut geprüft.',
  invoicePaymentConfirm: 'Diese Zahlung erfassen',
  invoicePaymentAmountInvalid:
    'Gib einen Betrag über 0 mit höchstens zwei Nachkommastellen ein, nicht mehr als offen ist.',
  invoicePaymentDateInvalid:
    'Wähle ein Zahlungsdatum bis heute, höchstens fünf Jahre zurück.',
  invoicePaymentSaved: 'Zahlung erfasst. {amount} sind noch offen.',
  invoicePaymentSettled: 'Zahlung erfasst. Die Rechnung ist bezahlt.',
  invoicePaymentDenied:
    'Deine Rolle erlaubt in dieser Organisation nicht, Zahlungen zu erfassen.',
  invoicePaymentConflict:
    'Der offene Betrag hat sich inzwischen geändert oder der Betrag ist höher als der offene Betrag. Die Rechnung wurde neu gelesen; prüfe den Betrag.',
  invoicePaymentTwin:
    '{amount} mit diesem Verwendungszweck wurden am {date} um {time} {by} erfasst.',
  invoicePaymentTwinAsk: 'Ist eine zweite Überweisung angekommen?',
  invoicePaymentTwinShow: 'Vorhandene Zahlung ansehen',
  invoicePaymentTwinRecord: 'Zweite Zahlung erfassen',
  invoicePaymentRefused:
    'Die Zahlung wurde nicht angenommen. Prüfe Betrag, ein Datum bis heute und den Verwendungszweck.',
  invoicePaymentUnknown:
    'Das Ergebnis ist nicht bestätigt. Erfasse dieselbe Zahlung erneut; sie wird nicht doppelt gebucht.',
  invoiceXmlIncomplete:
    'Die E-Rechnung kann nicht erstellt werden: In den mit der Rechnung gespeicherten Firmendaten fehlt eine Pflichtangabe, etwa die USt-IdNr. Ergänze das Firmenprofil vor der nächsten Rechnung.',
  invoiceSellerMissing:
    'Du kannst diese Rechnung noch nicht ausstellen. Es fehlt:',
  invoiceSellerProfile: 'deine Firmendaten (Name und Anschrift)',
  invoiceSellerTaxId: 'deine Steuernummer oder USt-IdNr.',
  invoiceSellerVatId:
    'deine USt-IdNr., nötig für eine Lieferung ohne USt. an eine Firma im Ausland',
  invoiceCustomerVatIdHelp:
    'Trage sie beim Kunden ein oder berechne Umsatzsteuer.',
  invoiceSellerAdmin: 'Ein Administrator muss das in den Firmendaten ergänzen.',
  eInvoiceIncomplete:
    'Das PDF ist vollständig, aber die E-Rechnung kann nicht erstellt werden. Es fehlt:',
  eInvoiceCompanyVatId: 'deine USt-IdNr.',
  eInvoiceCompanyAddress: 'deine vollständige Firmenanschrift',
  eInvoiceCustomerAddress: 'die vollständige Anschrift des Kunden',
  eInvoiceCompleteCompany: 'Firmendaten ergänzen',
  invoiceXmlUnavailable: 'Die E-Rechnung konnte nicht gelesen werden.',
  invoiceMissing: 'Keine Rechnung mit dieser ID in dieser Organisation.',
  invoiceUnavailable: 'Die Rechnung konnte nicht gelesen werden.',
  invoicePaymentsUnavailable: 'Die Zahlungen konnten nicht gelesen werden.',
  invoiceRetry: 'Rechnung erneut lesen',
  stageInvoice: 'Rechnung',
  taskInvoice: 'Rechnung',
  taskInvoiced: 'Rechnung gestellt',
  taskPayment: 'Zahlungseingang',
  invoiceCreate: 'Rechnung erstellen',
  invoiceCreateHelp:
    'Die Rechnung berechnet alle noch nicht berechneten Lieferscheine und erledigten Dienstleistungen zu den Preisen des Auftrags und dem USt.-Satz des Artikels. Ist danach alles berechnet, ist sie die Schlussrechnung.',
  invoiceChooseNotes: 'Nur einzelne davon berechnen',
  invoicePerformedOn: 'erledigt am {date}',
  invoiceShippedOn: 'versendet am {date}',
  invoiceVatRates: 'USt. je Position',
  invoicePaymentDaysInput: 'Zahlungsziel in Tagen',
  invoicePaymentDaysHint: 'Leer lassen für das Zahlungsziel des Kunden.',
  invoicePaymentDaysKnown:
    'Leer lassen für das Zahlungsziel des Kunden, {days} Tage.',
  invoiceIssueConfirm: 'Rechnung ausstellen',
  invoiceCustomerPays: 'Der Kunde zahlt inkl. USt.',
  invoicePreviewing: 'Summe wird berechnet…',
  invoicePreviewUnavailable: 'Die Summe konnte nicht berechnet werden.',
  invoiceIssueInvalid: 'Gib ein Zahlungsziel von 0 bis 365 Tagen an.',
  invoiceIssueDenied:
    'Deine Rolle erlaubt in dieser Organisation nicht, Rechnungen auszustellen.',
  invoiceIssueConflict:
    'Die Rechnung wurde nicht ausgestellt: Ein gewählter Lieferschein ist bereits berechnet oder der Auftrag hat sich geändert. Lies den Auftrag neu und prüfe die Lieferscheine.',
  invoiceIssueRefused:
    'Die Rechnung wurde nicht angenommen. Prüfe Lieferscheine und Steuersätze.',
  invoiceTotalChanged:
    'Der Betrag hat sich inzwischen geändert. Deshalb wurde keine Rechnung ausgestellt. Prüfe den neuen Betrag und stelle sie erneut aus.',
  invoiceIssueUnknown:
    'Das Ergebnis ist nicht bestätigt. Stelle dieselbe Rechnung erneut aus; sie wird nicht doppelt ausgestellt.',
  attentionOverdueInvoices: 'Überfällige Rechnungen',
};
