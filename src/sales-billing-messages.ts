// Credit notes over a part of a customer invoice, cash discount
// and progress invoices.
export const salesBillingEn = {
  invoiceCredits: 'Credit notes',
  invoiceCreditStart: 'Credit a part',
  invoiceCreditHelp:
    'The customer gets a credit note. The invoice stays, and less of it is left to pay. This cannot be undone.',
  invoiceCreditLines: 'What do you credit?',
  invoiceCreditLinesHelp: 'Enter a quantity or an amount per line.',
  invoiceCreditLeft: 'Up to {left}',
  invoiceCreditQuantity: 'Quantity',
  invoiceCreditAmount: 'Amount net (EUR)',
  invoiceCreditAmountGross: 'Amount incl. VAT (EUR)',
  invoiceCreditTooMuch: 'Enter more than 0 and at most {left}.',
  invoiceCreditReasonHint: 'The customer reads it on the credit note.',
  invoiceCreditTotal: 'You credit, incl. VAT',
  invoiceCreditConfirm: 'Issue credit note',
  invoiceCreditNothing: 'Enter what you credit on at least one line.',
  invoiceCreditNoneLeft: 'Nothing of this invoice is left to credit.',
  invoiceCreditDone: 'Credit note {number} issued.',
  invoiceCreditIssued: 'Issued on {date} {by}',
  invoiceCreditUnavailable: 'The credit notes could not be read.',
  invoiceCreditDenied:
    'Your role does not include crediting invoices in this organization.',
  invoiceCreditUnknown:
    'The result was not confirmed. Issue it again; it is not credited twice.',
  invoiceCreditNoCancel:
    'An invoice credited in part cannot be cancelled any more. If all of it was wrong, credit the rest too.',
  invoiceCreditPdf: 'Open PDF of {number}',
  invoiceCreditXml: 'Download e-invoice (XML) of {number}',
  invoiceXml: 'E-invoice (XML)',
  invoiceToRefund: 'To pay back',
  invoiceToRefundHint:
    'The customer paid {amount} more than is left of the invoice. Pay it back, then record it here.',
  invoiceRefund: 'Money paid back',
  invoiceRefundRecord: 'Record money paid back',
  invoiceRefundHelp: 'Enter what you paid back to the customer.',
  invoiceRefundConfirm: 'Record this amount',
  invoiceRefundInvalid:
    'Enter an amount above 0 with at most two decimals and no more than the customer gets back.',
  invoiceRefundSaved: 'Recorded. {amount} is still to pay back.',
  invoiceRefundSettled: 'Recorded. The customer has everything back.',
  invoiceRefundReverseHelp:
    'The {amount} paid back on {date} then no longer counts and is to be paid back again. It stays visible with your reason.',
  refusalSalesInvoiceCredited:
    'A part of this invoice is credited already, so it cannot be cancelled as a whole. Credit the rest instead.',
  refusalSalesCreditConflict:
    'The invoice is cancelled or was changed in the meantime. Load it again.',
  refusalSalesCreditInvalid:
    'This is more than is left to credit on a line, or the reason is longer than one line of 140 characters.',
  cashDiscount: 'Cash discount',
  cashDiscountPercent: 'Cash discount in %',
  cashDiscountDays: 'Discount period in days',
  cashDiscountHint: 'For paying early. Leave both empty for none.',
  cashDiscountInvalid:
    'Enter both: a percentage between 0 and 100 and whole days, no more than the payment term.',
  cashDiscountTerms: '{percent} when paid within {days} days',
  cashDiscountNone: 'None',
  cashDiscountEarly: 'If paid early',
  cashDiscountUntil: '{percent} cash discount until {date}: {amount}',
  cashDiscountOver: 'period over',
  cashDiscountRest: 'The remaining {amount} is cash discount',
  cashDiscountRestHint: 'The invoice is then paid.',
  cashDiscountLateAsk:
    'The discount period ended on {date}, but the payment is dated {paid}. Do you still grant the cash discount of {amount}?',
  cashDiscountLateNo: 'Record without discount',
  cashDiscountLateYes: 'Grant it anyway',
  bankStatementCashDiscount: 'Paid with cash discount: the invoice is settled.',
  bankStatementCashDiscountProposal:
    'Only a proposal: please check it. What is missing is the cash discount.',
  bankStatementCashDiscountLate:
    'What is missing is exactly the cash discount, but the payment came after its last day. Grant it, or record the amount and the rest stays open.',
  bankStatementCashDiscountGrant: 'Grant discount',
  refusalSalesCashDiscountLate:
    'The payment came after the last day for the cash discount. Record it without the discount, or grant it anyway.',
  invoiceProgress: 'Progress invoice',
  invoiceProgressStart: 'Bill in advance',
  invoiceWhat: 'What do you bill?',
  invoiceWhatDelivered: 'What is delivered or done',
  invoiceWhatProgress: 'A part in advance (progress invoice)',
  invoiceProgressHelp:
    'Bills a part of the order before the delivery. The later invoices take it off again.',
  invoiceProgressPercent: '% of the order',
  invoiceProgressAmount: 'or amount net (EUR)',
  invoiceProgressAmountGross: 'or amount incl. VAT (EUR)',
  invoiceProgressInvalid: 'Enter a percentage up to 100 or an amount above 0.',
  invoiceProgressTooMuch:
    'That is more than the order still has to bill. Enter less.',
  invoiceProgressCancelHelp:
    'Cancels the whole progress invoice for good. The customer gets a cancellation document over the same amount.',
  invoiceWork: 'Goods and services incl. VAT',
  invoiceWorkNet: 'Goods and services net',
  invoiceDeduction: 'less progress invoice {number} of {date}',
  invoiceEarlierFinal: 'This order already has the final invoice',
  invoiceEarlierFinalHelp:
    'It was issued on {date}. This one only bills what came after it. To replace it, cancel it first.',
  invoiceProgressLeft:
    'More was billed in advance than this invoice can take off',
  invoiceProgressLeftHelp:
    '{amount} net is left over. Open the progress invoice, credit this amount with “Credit a part”, then issue the final invoice.',
  invoiceProgressLeftOpen: 'Open the invoices of the order',
  refusalSalesInvoiceDeducted:
    'A later invoice already takes off this progress invoice, so it cannot be cancelled. Cancel the later invoice first, or credit what was billed too much there.',
  refusalSalesProgressLeft:
    'More was billed in advance than this final invoice can take off. Credit the rest on the progress invoice with “Credit a part” first.',
};

export const salesBillingDe: Record<keyof typeof salesBillingEn, string> = {
  invoiceCredits: 'Rechnungskorrekturen',
  invoiceCreditStart: 'Teil gutschreiben',
  invoiceCreditHelp:
    'Der Kunde bekommt eine Rechnungskorrektur. Die Rechnung bleibt bestehen, davon ist weniger zu zahlen. Das lässt sich nicht zurücknehmen.',
  invoiceCreditLines: 'Was schreibst du gut?',
  invoiceCreditLinesHelp: 'Gib je Position eine Menge oder einen Betrag ein.',
  invoiceCreditLeft: 'Höchstens {left}',
  invoiceCreditQuantity: 'Menge',
  invoiceCreditAmount: 'Betrag netto (EUR)',
  invoiceCreditAmountGross: 'Betrag inkl. USt. (EUR)',
  invoiceCreditTooMuch: 'Gib mehr als 0 und höchstens {left} ein.',
  invoiceCreditReasonHint: 'Der Kunde liest ihn auf der Rechnungskorrektur.',
  invoiceCreditTotal: 'Du schreibst gut, inkl. USt.',
  invoiceCreditConfirm: 'Rechnungskorrektur ausstellen',
  invoiceCreditNothing:
    'Gib bei mindestens einer Position ein, was du gutschreibst.',
  invoiceCreditNoneLeft: 'Von dieser Rechnung ist nichts mehr gutzuschreiben.',
  invoiceCreditDone: 'Rechnungskorrektur {number} ausgestellt.',
  invoiceCreditIssued: 'Ausgestellt am {date} {by}',
  invoiceCreditUnavailable:
    'Die Rechnungskorrekturen konnten nicht gelesen werden.',
  invoiceCreditDenied:
    'Deine Rolle erlaubt in dieser Organisation nicht, Rechnungen gutzuschreiben.',
  invoiceCreditUnknown:
    'Das Ergebnis ist nicht bestätigt. Stelle sie noch einmal aus; es wird nicht doppelt gutgeschrieben.',
  invoiceCreditNoCancel:
    'Eine teilweise gutgeschriebene Rechnung lässt sich nicht mehr stornieren. War sie ganz falsch, schreibe auch den Rest gut.',
  invoiceCreditPdf: 'PDF von {number} öffnen',
  invoiceCreditXml: 'E-Rechnung (XML) von {number} herunterladen',
  invoiceXml: 'E-Rechnung (XML)',
  invoiceToRefund: 'Zurückzuzahlen',
  invoiceToRefundHint:
    'Der Kunde hat {amount} mehr gezahlt, als von der Rechnung übrig ist. Zahle den Betrag zurück und erfasse es dann hier.',
  invoiceRefund: 'Rückzahlung',
  invoiceRefundRecord: 'Rückzahlung erfassen',
  invoiceRefundHelp: 'Gib ein, was du dem Kunden zurückgezahlt hast.',
  invoiceRefundConfirm: 'Diese Rückzahlung erfassen',
  invoiceRefundInvalid:
    'Gib einen Betrag über 0 mit höchstens zwei Nachkommastellen ein, nicht mehr als der Kunde zurückbekommt.',
  invoiceRefundSaved: 'Rückzahlung erfasst. {amount} sind noch zurückzuzahlen.',
  invoiceRefundSettled: 'Rückzahlung erfasst. Der Kunde hat alles zurück.',
  invoiceRefundReverseHelp:
    'Die Rückzahlung über {amount} vom {date} zählt dann nicht mehr und der Betrag ist wieder zurückzuzahlen. Sie bleibt mit deinem Grund sichtbar.',
  refusalSalesInvoiceCredited:
    'Ein Teil dieser Rechnung ist schon gutgeschrieben, deshalb lässt sie sich nicht mehr als Ganzes stornieren. Schreibe stattdessen den Rest gut.',
  refusalSalesCreditConflict:
    'Die Rechnung ist storniert oder wurde inzwischen geändert. Lade sie neu.',
  refusalSalesCreditInvalid:
    'Das ist mehr, als von einer Position noch gutzuschreiben ist, oder der Grund ist länger als eine Zeile mit 140 Zeichen.',
  cashDiscount: 'Skonto',
  cashDiscountPercent: 'Skonto in %',
  cashDiscountDays: 'Skontofrist in Tagen',
  cashDiscountHint: 'Für frühe Zahlung. Ohne Skonto beides leer lassen.',
  cashDiscountInvalid:
    'Gib beides an: einen Prozentsatz zwischen 0 und 100 und ganze Tage, höchstens so viele wie das Zahlungsziel.',
  cashDiscountTerms: '{percent} bei Zahlung in {days} Tagen',
  cashDiscountNone: 'Keins',
  cashDiscountEarly: 'Bei früher Zahlung',
  cashDiscountUntil: '{percent} Skonto bis {date}: {amount}',
  cashDiscountOver: 'Frist vorbei',
  cashDiscountRest: 'Der Rest von {amount} ist Skonto',
  cashDiscountRestHint: 'Die Rechnung ist dann bezahlt.',
  cashDiscountLateAsk:
    'Die Skontofrist endete am {date}, die Zahlung ist vom {paid}. Gewährst du das Skonto von {amount} trotzdem?',
  cashDiscountLateNo: 'Ohne Skonto erfassen',
  cashDiscountLateYes: 'Skonto trotzdem gewähren',
  bankStatementCashDiscount: 'Mit Skonto bezahlt: die Rechnung ist erledigt.',
  bankStatementCashDiscountProposal:
    'Nur ein Vorschlag: bitte prüfen. Was fehlt, ist das Skonto.',
  bankStatementCashDiscountLate:
    'Es fehlt genau das Skonto, aber die Zahlung kam nach der Skontofrist. Gewähre es, oder buche den Betrag und der Rest bleibt offen.',
  bankStatementCashDiscountGrant: 'Skonto gewähren',
  refusalSalesCashDiscountLate:
    'Die Zahlung kam nach der Skontofrist. Erfasse sie ohne Skonto oder gewähre es trotzdem.',
  invoiceProgress: 'Abschlagsrechnung',
  invoiceProgressStart: 'Abschlag berechnen',
  invoiceWhat: 'Was berechnest du?',
  invoiceWhatDelivered: 'Geliefertes und Erledigtes',
  invoiceWhatProgress: 'Einen Abschlag vorab (Abschlagsrechnung)',
  invoiceProgressHelp:
    'Berechnet einen Teil des Auftrags schon vor der Lieferung. Die späteren Rechnungen ziehen ihn wieder ab.',
  invoiceProgressPercent: '% des Auftrags',
  invoiceProgressAmount: 'oder Betrag netto (EUR)',
  invoiceProgressAmountGross: 'oder Betrag inkl. USt. (EUR)',
  invoiceProgressInvalid:
    'Gib einen Prozentsatz bis 100 oder einen Betrag über 0 ein.',
  invoiceProgressTooMuch:
    'So viel ist von diesem Auftrag nicht mehr zu berechnen. Gib weniger ein.',
  invoiceProgressCancelHelp:
    'Storniert die ganze Abschlagsrechnung endgültig. Der Kunde bekommt eine Stornorechnung über denselben Betrag.',
  invoiceWork: 'Leistung inkl. USt.',
  invoiceWorkNet: 'Leistung netto',
  invoiceDeduction: 'abzüglich Abschlagsrechnung {number} vom {date}',
  invoiceEarlierFinal: 'Dieser Auftrag hat schon die Schlussrechnung',
  invoiceEarlierFinalHelp:
    'Sie ist vom {date}. Diese hier berechnet nur, was danach dazukam. Soll sie die erste ersetzen, storniere die erste vorher.',
  invoiceProgressLeft:
    'Es wurden mehr Abschläge berechnet, als diese Rechnung abziehen kann',
  invoiceProgressLeftHelp:
    'Netto {amount} bleiben übrig. Öffne die Abschlagsrechnung, schreibe diesen Betrag mit „Teil gutschreiben“ gut und stelle dann die Schlussrechnung aus.',
  invoiceProgressLeftOpen: 'Rechnungen des Auftrags öffnen',
  refusalSalesInvoiceDeducted:
    'Eine spätere Rechnung zieht diese Abschlagsrechnung schon ab, deshalb lässt sie sich nicht stornieren. Storniere zuerst die spätere Rechnung oder schreibe dort gut, was zu viel berechnet ist.',
  refusalSalesProgressLeft:
    'Es wurden mehr Abschläge berechnet, als diese Schlussrechnung abziehen kann. Schreibe den Rest zuerst auf der Abschlagsrechnung mit „Teil gutschreiben“ gut.',
};
