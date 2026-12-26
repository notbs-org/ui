// Deliveries abroad and why a line is billed without VAT.
export const taxCaseEn = {
  taxCaseEuDelivery: 'Delivery within the EU',
  taxCaseReverseCharge: 'Customer owes the VAT',
  taxCaseExport: 'Export',
  taxCaseSmallBusiness: 'Small business (section 19 UStG)',
  taxCaseAsArticle: 'As on the article',
  taxCaseFree: '{case}, no VAT',
  taxCaseFreeOn: '{case}, no VAT on net {amount}',
  deliveryAbroad: 'Delivery abroad: {country}',
  deliveryAbroadGoods: 'Goods: {case}, billed without VAT.',
  deliveryAbroadServices: 'Services: {case}',
  deliveryAbroadVatId:
    'The customer’s VAT ID is missing. Without it the invoice carries VAT.',
  deliveryAbroadVatIdAdd: 'Add it to the customer',
  deliveryAbroadCustoms:
    'Customs needs tariff number, country of origin and weight; they are kept on the article.',
  invoiceVatChange: 'Change VAT',
  invoiceVatChangeHelp:
    'Without a change every line has the VAT of its article.',
  invoiceSuggestedCase: 'Fits this customer: {case}, no VAT.',
  invoiceSuggestedDomestic: 'Fits this customer: with VAT.',
  invoiceSuggestedLines: 'For {lines}',
  invoiceSuggestedTake: 'Use it',
  invoiceUnusualVat: '{line}: the article has {percent}.',
  invoiceUnusualTake: 'Take the article’s rate',
  eInvoiceCustomerVatId: 'the VAT ID of the customer',
  eInvoiceCompleteCustomer: 'Open customer',
  partnerVatId: 'VAT ID',
  partnerVatIdHint:
    'Needed for deliveries to businesses in other EU countries.',
  partnerVatIdNone: 'Not set',
  partnerVatIdInvalid:
    'A VAT ID starts with two letters for the country, for example ATU12345678.',
  articleCustoms: 'Customs and shipping abroad',
  articleTariffNumber: 'Customs tariff number',
  articleTariffNumberHelp: '6 to 11 digits, for example 85015100',
  articleOrigin: 'Country of origin',
  articleOriginHelp: 'Two letters, for example DE',
  articleNetWeight: 'Net weight per piece in kg',
  articleNetWeightShort: 'Net weight',
  articleCustomsInvalid:
    'Check the customs details: tariff number with 6 to 11 digits, country with two letters, weight in kg with up to three decimals.',
  stockOrderFor: 'For order',
  stockOrderForHint: 'Number or customer',
  stockOrderForHelp:
    'Optional. The purchase then counts towards the costs of this order.',
  stockOrderForNone: 'No order found',
};
export const taxCaseDe: typeof taxCaseEn = {
  taxCaseEuDelivery: 'EU-Lieferung',
  taxCaseReverseCharge: 'Kunde schuldet die USt.',
  taxCaseExport: 'Ausfuhr',
  taxCaseSmallBusiness: 'Kleinunternehmer (§ 19 UStG)',
  taxCaseAsArticle: 'Wie am Artikel',
  taxCaseFree: '{case}, ohne USt.',
  taxCaseFreeOn: '{case}, ohne USt. auf netto {amount}',
  deliveryAbroad: 'Lieferung ins Ausland: {country}',
  deliveryAbroadGoods: 'Waren: {case}, Rechnung ohne Umsatzsteuer.',
  deliveryAbroadServices: 'Dienstleistungen: {case}',
  deliveryAbroadVatId:
    'Die USt-IdNr. des Kunden fehlt. Ohne sie steht Umsatzsteuer auf der Rechnung.',
  deliveryAbroadVatIdAdd: 'Beim Kunden eintragen',
  deliveryAbroadCustoms:
    'Der Zoll braucht Zolltarifnummer, Ursprungsland und Gewicht; sie stehen am Artikel.',
  invoiceVatChange: 'Umsatzsteuer ändern',
  invoiceVatChangeHelp:
    'Ohne Änderung gilt für jede Position die Umsatzsteuer ihres Artikels.',
  invoiceSuggestedCase: 'Passt zu diesem Kunden: {case}, ohne USt.',
  invoiceSuggestedDomestic: 'Passt zu diesem Kunden: mit Umsatzsteuer.',
  invoiceSuggestedLines: 'Für {lines}',
  invoiceSuggestedTake: 'Übernehmen',
  invoiceUnusualVat: '{line}: Am Artikel stehen {percent}.',
  invoiceUnusualTake: 'Satz vom Artikel nehmen',
  eInvoiceCustomerVatId: 'die USt-IdNr. des Kunden',
  eInvoiceCompleteCustomer: 'Kunden öffnen',
  partnerVatId: 'USt-IdNr.',
  partnerVatIdHint:
    'Nötig für Lieferungen an Unternehmen in anderen EU-Ländern.',
  partnerVatIdNone: 'Nicht hinterlegt',
  partnerVatIdInvalid:
    'Eine USt-IdNr. beginnt mit zwei Buchstaben für das Land, zum Beispiel ATU12345678.',
  articleCustoms: 'Zoll und Auslandsversand',
  articleTariffNumber: 'Zolltarifnummer',
  articleTariffNumberHelp: '6 bis 11 Ziffern, zum Beispiel 85015100',
  articleOrigin: 'Ursprungsland',
  articleOriginHelp: 'Zwei Buchstaben, zum Beispiel DE',
  articleNetWeight: 'Nettogewicht je Stück in kg',
  articleNetWeightShort: 'Nettogewicht',
  articleCustomsInvalid:
    'Prüfe die Zollangaben: Zolltarifnummer mit 6 bis 11 Ziffern, Land mit zwei Buchstaben, Gewicht in kg mit bis zu drei Nachkommastellen.',
  stockOrderFor: 'Für Auftrag',
  stockOrderForHint: 'Nummer oder Kunde',
  stockOrderForHelp:
    'Freiwillig. Der Einkauf zählt dann zu den Kosten dieses Auftrags.',
  stockOrderForNone: 'Kein Auftrag gefunden',
};
