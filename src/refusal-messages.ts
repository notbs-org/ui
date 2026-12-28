// Why Sales, Procurement or Inventory refused a command, by the stable code
// of its problem type (core#855). Plain words: what to change, no service.
export const refusalEn = {
  refusalInventoryVersion:
    'This version does not fit. The bill of materials takes the planned version or a later one with the same main number.',
  refusalInventoryElsewhere:
    'This assembly is built into another product. Take it out there first.',
  refusalInventoryInside: 'A product cannot be built into itself.',
  refusalSalesQuotationIdInUse:
    'This quotation ID is already taken. Create the quotation again.',
  refusalSalesLinePriceMissing:
    '{sku} has no catalog price. Enter a price for it.',
  refusalSalesLinePriceBasis:
    'The company switched between net prices and prices incl. VAT after this document was created. Enter a price for {sku} or create a new document.',
  refusalSalesCalculationGross:
    'The calculation works with net prices, but the prices of this quotation include VAT. Enter the prices on the quotation yourself.',
  refusalSalesLineUnit:
    '{sku} is sold in another unit: goods in pieces, services in hours or as a flat rate.',
  refusalSalesLineMeasured:
    '{sku} is not counted in pieces and cannot be sold yet. Use an article counted in pieces.',
  refusalSalesLineArticleUnknown: '{sku} is unknown or discontinued.',
  refusalSalesCustomerCurrency:
    '{customer} bills in {currency}. Quotations are currently only possible for EUR customers.',
  refusalSalesQuotationLines:
    'The customer, a quantity or the requested date cannot be quoted. The customer must be active, every quantity at most 1,000,000 pieces and the requested date today or later.',
  refusalSalesCustomerAddress:
    '{customer} has no address and terms yet. Enter them at the customer, then try again.',
  refusalSalesCalculationKept:
    'Only a calculation whose quotation was never issued can be deleted. It was read again.',
  refusalSalesQuotationUnnamed:
    'Choose a customer or enter a subject, so that the quotation can be found again.',
  refusalSalesQuotationCustomerKept:
    'A new version keeps its customer. Create a new quotation for another customer.',
  refusalSalesQuotationNotEditable:
    'Only the latest version of a draft quotation can be changed. Reload it; an issued quotation stays as it is.',
  refusalSalesQuotationNotIssuable:
    'The quotation is no longer a draft or was changed meanwhile. Reload it and issue the latest version.',
  refusalSalesQuotationValidUntil: 'The validity date must lie in the future.',
  refusalSalesQuotationNotOpen:
    'Only an issued quotation that is still valid can be accepted or declined. Reload the quotation to see its status.',
  refusalSalesQuotationExpired:
    'The quotation has expired. Give the customer a new quotation if needed.',
  refusalSalesQuotationNotConvertible:
    'Only an accepted quotation becomes an order, once. Reload it: the order may exist already.',
  refusalSalesDeliveryDatePast:
    'The delivery date lies in the past. Choose today or a later date.',
  refusalSalesOrderNotConfirmable:
    'The order was changed, confirmed or cancelled meanwhile. Reload it and confirm the latest version.',
  refusalTimeRecorded:
    'This time is already recorded with other details. Correct the entry instead.',
  refusalTimeInvalid:
    'Name a day up to today and between 1 minute and 24 hours.',
  refusalTimeOff:
    'This company does not record working time. An administrator can switch it on.',
  refusalTimeRecord:
    'Working time belongs to an order, an assembly order or a service case. Name one.',
  refusalTimeUnknown: 'There is no such order, assembly order or service case.',
  refusalTimeOther: 'Other work was begun in the meantime. It keeps running.',
  refusalTimeFavourites: 'Take a favourite off the list first.',
  refusalForbidden:
    'You may not do this. An administrator can give you the permission.',
  refusalSalesOrderChanged:
    'The order was changed meanwhile. Reload it and try again.',
  refusalSalesOrderNotChangeable:
    'This change is not possible: goods have shipped, the order is cancelled, the delivery date lies in the past or a line or quantity is not valid. After shipping, cancel the open rest instead.',
  refusalSalesOrderDetails:
    'Nothing was changed: the order is cancelled, a line is on an invoice, or a price, the order number or the address is not valid. Cancel the invoice first to correct a price on it.',
  refusalSalesOrderNotCancellable:
    'Goods of this order have shipped, a service is billed or it is already cancelled: cancel the open rest instead. If a progress invoice is open, cancel or credit it first.',
  refusalSalesOrderNoOpenRest:
    'Only a confirmed order with an open rest can shrink, each line to at least what shipped. If nothing shipped yet, cancel the order.',
  refusalSalesInvoiceNotIssuable:
    'The order is not confirmed, was changed meanwhile or a delivery note is billed already. Reload the order.',
  refusalSalesInvoiceInvalid:
    'Nothing is left to bill, a progress invoice asks for more than is left to bill, a delivery note does not belong to this order, or the payment terms are not between 0 and 365 days or shorter than the cash discount.',
  refusalSalesCustomerVatId:
    'The VAT ID of the customer is missing. An invoice without VAT to a business abroad needs it. Enter it at the customer, or charge VAT.',
  refusalSalesSellerIncomplete:
    'An invoice needs your company name, your address and your tax number or VAT ID; without VAT to a business abroad it needs the VAT ID. Complete the company details first.',
  refusalSalesNumbersStarted:
    'There is already an invoice. The numbers continue from there without a gap.',
  refusalSalesNumbersInvalid: 'Enter a whole number from 1 to 99999999.',
  refusalSalesInvoicePaid:
    'Payments are recorded for this invoice, so it cannot be cancelled. Credit what the customer gets back instead.',
  refusalSalesInvoiceCancelled:
    'The invoice was already cancelled. Reload it to see the cancellation.',
  refusalSalesPaymentExceedsBalance:
    'The payment is more than the open balance or than the customer gets back, or it is short by more than the cash discount. Reload the invoice and check the amount.',
  refusalSalesPaymentInvalid:
    'A payment needs an amount other than zero in the invoice currency, a payment date no later than today and a reference.',
  refusalSalesPaymentRepeated:
    'A payment with this amount, date and reference is already on the invoice. Record it again only if a second one came in.',
  refusalSalesBankStatement:
    'This file is not a bank statement that can be read. Export it from your online banking in the format CAMT.053 (XML), for an account in EUR and with at most 1,000 incoming payments.',
  refusalProcurementPurchaseDraftsChanged:
    'The order’s purchase orders changed meanwhile. Nothing was saved: create the drafts again.',
  refusalProcurementPurchaseOrderLines:
    'An article is unknown, discontinued or has no purchase price per piece, the lines use more than one currency, or the partner is not a supplier. Correct the article or supplier in the master data, or enter a price.',
  refusalProcurementPurchaseOrderNotIssuable:
    'Only the latest version of a draft purchase order, to a partner that is still a supplier, can be issued. Reload it: it may be issued or cancelled already.',
  refusalProcurementPurchaseOrderNotCancellable:
    'A fully received or already cancelled purchase order cannot be cancelled. Reload it.',
  refusalProcurementConfirmationRefused:
    'Only an issued or partly received purchase order takes a supplier confirmation, and a line with a receipt keeps its quantity. Reload the purchase order.',
  refusalProcurementReorderChanged:
    'What is on order for an article changed meanwhile. Nothing was saved: create the purchase orders again.',
  refusalInventoryReceiptRefused:
    'The purchase order is cancelled, an article version is not verified or the stock is ambiguous. Reload the purchase order and book the receipt again.',
  refusalInventoryOverReceipt:
    'A line receives more than is still open, or is not on the purchase order. Book at most the open quantity.',
  refusalInventoryShipmentRefused:
    'The order is cancelled or waits for a change, or a line is held by other warehouse work. Reload the order and try again.',
  refusalInventoryOverShipment:
    'A line ships more than is reserved, or is no longer on the order. Ship at most the reserved quantity; missing goods must be received first.',
};

export const refusalDe: typeof refusalEn = {
  refusalInventoryVersion:
    'Diese Version passt nicht. Die Stückliste nimmt die geplante Version oder eine spätere mit derselben Hauptnummer.',
  refusalInventoryElsewhere:
    'Diese Baugruppe ist in einem anderen Produkt eingebaut. Baue sie dort zuerst aus.',
  refusalInventoryInside:
    'Ein Produkt kann nicht in sich selbst eingebaut werden.',
  refusalSalesQuotationIdInUse:
    'Diese Angebots-ID ist schon vergeben. Lege das Angebot neu an.',
  refusalSalesLinePriceMissing:
    '{sku} hat keinen Katalogpreis. Gib dafür einen Preis ein.',
  refusalSalesLinePriceBasis:
    'Die Firma hat nach dem Anlegen dieses Belegs zwischen Nettopreisen und Preisen inkl. USt. gewechselt. Gib für {sku} einen Preis ein oder lege einen neuen Beleg an.',
  refusalSalesCalculationGross:
    'Die Kalkulation rechnet mit Nettopreisen, die Preise dieses Angebots enthalten aber die USt. Gib die Preise selbst im Angebot ein.',
  refusalSalesLineUnit:
    '{sku} wird in einer anderen Einheit verkauft: Waren in Stück, Dienstleistungen in Stunden oder pauschal.',
  refusalSalesLineMeasured:
    '{sku} wird nicht in Stück gezählt und lässt sich noch nicht verkaufen. Nimm einen Artikel, der in Stück gezählt wird.',
  refusalSalesLineArticleUnknown: '{sku} ist unbekannt oder abgekündigt.',
  refusalSalesCustomerCurrency:
    '{customer} rechnet in {currency} ab. Angebote sind derzeit nur für EUR-Kunden möglich.',
  refusalSalesQuotationLines:
    'Kunde, Menge oder Wunschtermin lassen sich nicht anbieten. Der Kunde muss aktiv sein, jede Menge höchstens 1.000.000 Stück und der Wunschtermin heute oder später.',
  refusalSalesCustomerAddress:
    '{customer} hat noch keine Anschrift und Konditionen. Trage sie beim Kunden ein und versuche es dann noch einmal.',
  refusalSalesCalculationKept:
    'Nur eine Kalkulation, deren Angebot nie ausgegeben wurde, lässt sich löschen. Sie wurde neu gelesen.',
  refusalSalesQuotationUnnamed:
    'Wähle einen Kunden oder gib einen Betreff ein, damit du das Angebot wiederfindest.',
  refusalSalesQuotationCustomerKept:
    'Eine neue Version behält ihren Kunden. Lege für einen anderen Kunden ein neues Angebot an.',
  refusalSalesQuotationNotEditable:
    'Nur ein Angebotsentwurf in seiner aktuellen Fassung lässt sich ändern. Lade ihn neu; ein ausgegebenes Angebot bleibt, wie es ist.',
  refusalSalesQuotationNotIssuable:
    'Das Angebot ist kein Entwurf mehr oder wurde inzwischen geändert. Lade es neu und gib die aktuelle Fassung aus.',
  refusalSalesQuotationValidUntil:
    'Das Gültigkeitsdatum muss in der Zukunft liegen.',
  refusalSalesQuotationNotOpen:
    'Nur ein ausgegebenes, noch gültiges Angebot lässt sich annehmen oder ablehnen. Lade das Angebot neu, um seinen Status zu sehen.',
  refusalSalesQuotationExpired:
    'Das Angebot ist abgelaufen. Gib dem Kunden bei Bedarf ein neues Angebot.',
  refusalSalesQuotationNotConvertible:
    'Nur ein angenommenes Angebot wird zum Auftrag, und das nur einmal. Lade es neu: Vielleicht gibt es den Auftrag schon.',
  refusalSalesDeliveryDatePast:
    'Der Liefertermin liegt in der Vergangenheit. Wähle heute oder ein späteres Datum.',
  refusalSalesOrderNotConfirmable:
    'Der Auftrag wurde inzwischen geändert, bestätigt oder storniert. Lade ihn neu und bestätige die aktuelle Fassung.',
  refusalTimeRecorded:
    'Diese Zeit ist schon mit anderen Angaben erfasst. Ändere den vorhandenen Eintrag.',
  refusalTimeInvalid:
    'Nenne einen Tag bis heute und zwischen 1 Minute und 24 Stunden.',
  refusalTimeOff:
    'Diese Firma erfasst keine Arbeitszeit. Eine Person mit Administrationsrechten kann das einschalten.',
  refusalTimeRecord:
    'Arbeitszeit gehört zu einem Auftrag, einem Montageauftrag oder einem Servicefall. Nenne einen davon.',
  refusalTimeUnknown:
    'Diesen Auftrag, Montageauftrag oder Servicefall gibt es nicht.',
  refusalTimeOther: 'Inzwischen läuft etwas anderes. Es läuft weiter.',
  refusalTimeFavourites: 'Nimm zuerst einen Favoriten von der Liste.',
  refusalForbidden:
    'Dafür fehlt dir das Recht. Eine Person mit Administrationsrechten kann es dir geben.',
  refusalSalesOrderChanged:
    'Der Auftrag wurde inzwischen geändert. Lade ihn neu und versuche es noch einmal.',
  refusalSalesOrderNotChangeable:
    'Diese Änderung geht nicht: Ware ist versendet, der Auftrag ist storniert, der Liefertermin liegt in der Vergangenheit oder eine Position oder Menge ist ungültig. Nach dem Versand storniere stattdessen den offenen Rest.',
  refusalSalesOrderDetails:
    'Nichts wurde geändert: Der Auftrag ist storniert, eine Position steht auf einer Rechnung oder ein Preis, die Bestellnummer oder die Adresse ist ungültig. Storniere zuerst die Rechnung, um einen Preis darauf zu berichtigen.',
  refusalSalesOrderNotCancellable:
    'Ware dieses Auftrags ist versendet, eine Dienstleistung berechnet oder er ist schon storniert: Storniere stattdessen den offenen Rest. Ist eine Abschlagsrechnung offen, storniere sie zuerst oder schreibe sie gut.',
  refusalSalesOrderNoOpenRest:
    'Nur ein bestätigter Auftrag mit offenem Rest lässt sich kürzen, jede Position höchstens bis zur gelieferten Menge. Ist noch nichts versendet, storniere den Auftrag.',
  refusalSalesInvoiceNotIssuable:
    'Der Auftrag ist nicht bestätigt, wurde inzwischen geändert oder ein Lieferschein ist schon berechnet. Lade den Auftrag neu.',
  refusalSalesInvoiceInvalid:
    'Es ist nichts mehr zu berechnen, der Abschlag ist höher als das, was noch zu berechnen ist, ein Lieferschein gehört nicht zu diesem Auftrag, oder das Zahlungsziel liegt nicht zwischen 0 und 365 Tagen oder ist kürzer als die Skontofrist.',
  refusalSalesCustomerVatId:
    'Die USt-IdNr. des Kunden fehlt. Eine Rechnung ohne USt. an eine Firma im Ausland braucht sie. Trage sie beim Kunden ein oder berechne Umsatzsteuer.',
  refusalSalesSellerIncomplete:
    'Eine Rechnung braucht deinen Firmennamen, deine Anschrift und deine Steuernummer oder USt-IdNr.; ohne USt. an eine Firma im Ausland braucht sie die USt-IdNr. Ergänze zuerst die Firmendaten.',
  refusalSalesNumbersStarted:
    'Es gibt schon eine Rechnung. Die Nummern gehen von dort lückenlos weiter.',
  refusalSalesNumbersInvalid: 'Gib eine ganze Zahl von 1 bis 99999999 ein.',
  refusalSalesInvoicePaid:
    'Zu dieser Rechnung sind Zahlungen erfasst, deshalb lässt sie sich nicht stornieren. Schreibe stattdessen gut, was der Kunde zurückbekommt.',
  refusalSalesInvoiceCancelled:
    'Die Rechnung ist schon storniert. Lade sie neu, um die Stornorechnung zu sehen.',
  refusalSalesPaymentExceedsBalance:
    'Die Zahlung ist höher als der offene Betrag oder als die Rückzahlung, oder es fehlt mehr als das Skonto. Lade die Rechnung neu und prüfe den Betrag.',
  refusalSalesPaymentInvalid:
    'Eine Zahlung braucht einen Betrag ungleich null in Rechnungswährung, ein Zahlungsdatum bis heute und einen Verwendungszweck.',
  refusalSalesPaymentRepeated:
    'Auf der Rechnung steht schon eine Zahlung mit diesem Betrag, Datum und Verwendungszweck. Buche sie nur noch einmal, wenn eine zweite eingegangen ist.',
  refusalSalesBankStatement:
    'Diese Datei lässt sich nicht als Kontoauszug lesen. Exportiere ihn aus deinem Online-Banking im Format CAMT.053 (XML), für ein Konto in EUR und mit höchstens 1.000 Zahlungseingängen.',
  refusalProcurementPurchaseDraftsChanged:
    'Die Bestellungen des Auftrags haben sich inzwischen geändert. Es wurde nichts gespeichert: Lege die Entwürfe noch einmal an.',
  refusalProcurementPurchaseOrderLines:
    'Ein Artikel ist unbekannt, ausgelaufen oder hat keinen Einkaufspreis je Stück, die Positionen haben mehrere Währungen oder der Partner ist kein Lieferant. Korrigiere Artikel oder Lieferant in den Stammdaten oder gib einen Preis an.',
  refusalProcurementPurchaseOrderNotIssuable:
    'Nur ein Bestellentwurf in seiner aktuellen Fassung an einen aktiven Lieferanten lässt sich auslösen. Lade die Bestellung neu: Vielleicht ist sie schon ausgelöst oder storniert.',
  refusalProcurementPurchaseOrderNotCancellable:
    'Eine vollständig eingegangene oder schon stornierte Bestellung lässt sich nicht stornieren. Lade sie neu.',
  refusalProcurementConfirmationRefused:
    'Nur eine ausgelöste oder teilweise eingegangene Bestellung nimmt eine Lieferantenbestätigung an, und eine Position mit Wareneingang behält ihre Menge. Lade die Bestellung neu.',
  refusalProcurementReorderChanged:
    'Der Bestellbestand eines Artikels hat sich inzwischen geändert. Es wurde nichts gespeichert: Lege die Bestellungen noch einmal an.',
  refusalInventoryReceiptRefused:
    'Die Bestellung ist storniert, eine Artikelversion ist nicht geprüft oder der Bestand ist nicht eindeutig. Lade die Bestellung neu und buche den Wareneingang noch einmal.',
  refusalInventoryOverReceipt:
    'Eine Position erhält mehr als noch offen ist oder gehört nicht zur Bestellung. Buche höchstens die offene Menge.',
  refusalInventoryShipmentRefused:
    'Der Auftrag ist storniert oder wartet auf eine Änderung, oder eine Position ist durch andere Lagerarbeit gebunden. Lade den Auftrag neu und versuche es noch einmal.',
  refusalInventoryOverShipment:
    'Eine Position versendet mehr als reserviert ist oder steht nicht mehr im Auftrag. Versende höchstens die reservierte Menge; fehlende Ware muss erst eingehen.',
};
