// Article commercial facts (core#647) and the supplier lookup they use.
export const articleCommercialEn = {
  articleCommercial: 'Prices and supplier',
  articleSalesText: 'Sales text',
  articleSalesTextIntro:
    'What the customer reads about the article. When you write a quotation, you can take it over as the text of a line and change it there.',
  articleSalesTextNone: 'No sales text yet.',
  articleSalesTextEdit: 'Edit sales text',
  articleSalesTextSaved:
    'Sales text saved. Existing quotations keep their text.',
  articleSalesTextDenied: 'You cannot change the sales text in this company.',
  articleSalesTextInvalid: 'This text cannot be used. Check the note below it.',
  articleCommercialIntro:
    'What kind of article this is, its sales and purchase price and the preferred supplier.',
  articleCommercialIntroSales:
    'What kind of article this is, its sales price and the preferred supplier.',
  articleKind: 'Article kind',
  articleKindGoods: 'Trading goods',
  articleKindMachine: 'Machine',
  articleKindSparePart: 'Spare part',
  articleKindBoughtInPart: 'Bought-in part',
  articleSalesPrice: 'Sales price',
  articlePurchasePrice: 'Purchase price',
  articlePricePer: 'per',
  articlePreferredSupplier: 'Preferred supplier',
  articleLeadTime: 'Lead time',
  articleLeadTimeDays: 'days',
  articleLeadTimeInput: 'Lead time in days',
  articleSupplierArticleNumber: 'Supplier article number',
  articleSupplierArticleNumberInput: 'Supplier article number (optional)',
  articleSupplierArticleNumberHelp:
    'The preferred supplier’s own number for this article, up to 64 characters. It is copied onto purchase order lines.',
  articleVat: 'VAT rate',
  articleVatStandard: 'Standard rate, 19%',
  articleVatReduced: 'Reduced rate, 7%',
  articleVatNone: 'No VAT, 0%',
  articleVatBook: 'A book: the reduced rate is proposed.',
  articleMinimumStock: 'Minimum stock',
  articleMinimumStockInput: 'Minimum stock in pieces (optional)',
  articleMinimumStockHelp:
    'Below this stock, Reorder in Purchasing proposes to buy up to it again. Leave empty for none.',
  articleLeadTimeHelp:
    'Whole calendar days from ordering until arrival, 0 to 365.',
  articleLotTracked: 'Lots',
  articleLotTrackedYes: 'Entered at goods receipt and assembly',
  articleLotTrackedHelp:
    'Goods receipt and assembly ask for the supplier’s lot, so you can say later which product it went into.',
  articleSerialNumbered: 'Serial numbers',
  articleSerialNumberedYes: 'One per unit',
  articleSerialNumberedNo: 'No',
  articleSerialNumberedHelp:
    'Each unit has its own serial number and product file, from assembly or shipping on. The delivery note lists it.',
  articleCommercialChanged: 'Last changed',
  articleCommercialNone: 'Prices and preferred supplier are not set yet.',
  articleCommercialUnreadable:
    'Some prices or supplier details cannot be shown here.',
  articleCommercialUnavailable: 'Prices and suppliers could not be loaded.',
  articleCommercialNotSet: 'Not set',
  articleSupplierRecorded: 'Supplier recorded',
  articleCommercialEdit: 'Edit prices and supplier',
  articleCommercialSave: 'Save prices and supplier',
  articleSalesPriceInput: 'Sales price in EUR per EA (optional)',
  articleSalesPriceInputGross: 'Sales price in EUR incl. VAT per EA (optional)',
  articlePurchasePriceInput: 'Purchase price in EUR per EA (optional)',
  articlePriceHelp: 'Up to six decimals. Empty removes the price.',
  articlePriceKept:
    'This price uses another currency or basis and is kept as saved.',
  articleSupplierRemove: 'Remove supplier',
  articleCommercialReplaces: 'Saving replaces everything shown here.',
  articleCommercialInvalid:
    'These details were not accepted. Check the prices, the supplier and the lead time.',
  articleCommercialConflict:
    'The article changed in the meantime. Open it again before saving.',
  articleCommercialDenied:
    'The change was refused. You may no longer be allowed to change prices.',
  articleCommercialSaved: 'Prices and supplier saved.',
  articleSalesBreaks: 'Sales price by quantity (optional)',
  articlePurchaseBreaks: 'Purchase price by quantity (optional)',
  articleSalesBreaksTitle: 'Sales price by quantity',
  articlePurchaseBreaksTitle: 'Purchase price by quantity',
  articleBreakFrom: 'From quantity',
  articleBreakUnitPrice: 'Unit price',
  articleBreakFromInput: 'From quantity',
  articleBreakPriceInput: 'Unit price in EUR per EA',
  articleBreakPriceHour: 'Unit price in EUR per hour',
  articleBreakActions: 'Actions',
  articleBreakRow: 'row',
  articleBreakSinglePrice: 'The price above',
  articleBreakRemoveRow: 'Remove quantity price',
  articleBreakRemove: 'Remove',
  articleBreakAdd: 'Add quantity price',
  articleBreakHelp:
    'From a quantity on, another unit price can apply: whole quantities above 1, ascending, up to 10 per price.',
  articleBreaksNeedPrice:
    'Prices by quantity need the price from the first unit. Enter it above them.',
  articleBreaksMax: 'At most 10 prices by quantity per price.',
  articleBreaksSameUnit:
    'Prices by quantity use the currency and unit of their price.',
  articleBreaksAscend:
    'Each quantity must be above 1 and above the quantity before it.',
  articleBreakFromInvalid: 'Enter each quantity as a whole number above 1.',
  articleBreakPriceInvalid:
    'Enter each price by quantity in EUR with up to six decimals.',
  articleCommercialReason: 'Reason',
  linePriceFrom: 'Price from {quantity}',
  linePriceManual: 'Price entered manually',
  purchaseCheaperBreak:
    'Buying {from} instead of {quantity} costs {cheaper} instead of {net}.',
  supplierDiscovery: 'Supplier name or code',
  supplierRefine: 'More suppliers match. Narrow the name or code if needed.',
  supplierNone: 'No matching suppliers.',
  supplierDenied: 'Supplier lookup is denied in this organization.',
};

export const articleCommercialDe: Record<
  keyof typeof articleCommercialEn,
  string
> = {
  articleCommercial: 'Preise und Lieferant',
  articleSalesText: 'Verkaufstext',
  articleSalesTextIntro:
    'Was der Kunde über den Artikel liest. Im Angebot kannst du ihn als Text einer Position übernehmen und dort anpassen.',
  articleSalesTextNone: 'Noch kein Verkaufstext.',
  articleSalesTextEdit: 'Verkaufstext bearbeiten',
  articleSalesTextSaved:
    'Verkaufstext gespeichert. Bestehende Angebote behalten ihren Text.',
  articleSalesTextDenied:
    'Du kannst den Verkaufstext in dieser Firma nicht ändern.',
  articleSalesTextInvalid:
    'Dieser Text geht so nicht. Sieh dir den Hinweis darunter an.',
  articleCommercialIntro:
    'Art des Artikels, Verkaufs- und Einkaufspreis und bevorzugter Lieferant.',
  articleCommercialIntroSales:
    'Art des Artikels, Verkaufspreis und bevorzugter Lieferant.',
  articleKind: 'Artikelart',
  articleKindGoods: 'Handelsware',
  articleKindMachine: 'Maschine',
  articleKindSparePart: 'Ersatzteil',
  articleKindBoughtInPart: 'Zukaufteil',
  articleSalesPrice: 'Verkaufspreis',
  articlePurchasePrice: 'Einkaufspreis',
  articlePricePer: 'pro',
  articlePreferredSupplier: 'Bevorzugter Lieferant',
  articleLeadTime: 'Lieferzeit',
  articleLeadTimeDays: 'Tage',
  articleLeadTimeInput: 'Lieferzeit in Tagen',
  articleSupplierArticleNumber: 'Lieferantenartikelnummer',
  articleSupplierArticleNumberInput: 'Lieferantenartikelnummer (optional)',
  articleSupplierArticleNumberHelp:
    'Die eigene Nummer des bevorzugten Lieferanten für diesen Artikel, bis 64 Zeichen. Sie wird in Bestellpositionen übernommen.',
  articleVat: 'USt.-Satz',
  articleVatStandard: 'Regelsatz, 19 %',
  articleVatReduced: 'Ermäßigt, 7 %',
  articleVatNone: 'Ohne USt., 0 %',
  articleVatBook: 'Ein Buch: Der ermäßigte Satz ist vorgeschlagen.',
  articleMinimumStock: 'Mindestbestand',
  articleMinimumStockInput: 'Mindestbestand in Stück (optional)',
  articleMinimumStockHelp:
    'Unter diesem Bestand schlägt Nachbestellen im Einkauf vor, wieder bis dorthin zu kaufen. Leer lassen für keinen.',
  articleLeadTimeHelp:
    'Ganze Kalendertage von der Bestellung bis zum Eintreffen, 0 bis 365.',
  articleLotTracked: 'Mit Charge',
  articleLotTrackedYes: 'Bei Wareneingang und Montage erfasst',
  articleLotTrackedHelp:
    'Wareneingang und Montage fragen nach der Charge des Lieferanten. So lässt sich später sagen, in welchem Produkt sie steckt.',
  articleSerialNumbered: 'Seriennummernpflichtig',
  articleSerialNumberedYes: 'Eine je Stück',
  articleSerialNumberedNo: 'Nein',
  articleSerialNumberedHelp:
    'Jedes Stück hat seine eigene Seriennummer und Produktakte, ab der Montage oder dem Versand. Der Lieferschein führt sie auf.',
  articleCommercialChanged: 'Zuletzt geändert',
  articleCommercialNone:
    'Preise und bevorzugter Lieferant sind noch nicht festgelegt.',
  articleCommercialUnreadable:
    'Einige Preise oder Lieferantenangaben können hier nicht angezeigt werden.',
  articleCommercialUnavailable:
    'Preise und Lieferanten konnten nicht geladen werden.',
  articleCommercialNotSet: 'Nicht gesetzt',
  articleSupplierRecorded: 'Lieferant erfasst',
  articleCommercialEdit: 'Preise und Lieferant bearbeiten',
  articleCommercialSave: 'Preise und Lieferant speichern',
  articleSalesPriceInput: 'Verkaufspreis in EUR pro Stück (optional)',
  articleSalesPriceInputGross:
    'Verkaufspreis in EUR inkl. USt. pro Stück (optional)',
  articlePurchasePriceInput: 'Einkaufspreis in EUR pro Stück (optional)',
  articlePriceHelp: 'Bis zu sechs Nachkommastellen. Leer entfernt den Preis.',
  articlePriceKept:
    'Dieser Preis nutzt eine andere Währung oder Basis und bleibt wie gespeichert.',
  articleSupplierRemove: 'Lieferanten entfernen',
  articleCommercialReplaces: 'Speichern ersetzt alles, was hier steht.',
  articleCommercialInvalid:
    'Diese Angaben wurden nicht angenommen. Prüfe Preise, Lieferant und Lieferzeit.',
  articleCommercialConflict:
    'Der Artikel wurde inzwischen geändert. Öffne ihn erneut, bevor du speicherst.',
  articleCommercialDenied:
    'Die Änderung wurde abgelehnt. Möglicherweise darfst du Preise nicht mehr ändern.',
  articleCommercialSaved: 'Preise und Lieferant gespeichert.',
  articleSalesBreaks: 'Verkaufspreis nach Menge (optional)',
  articlePurchaseBreaks: 'Einkaufspreis nach Menge (optional)',
  articleSalesBreaksTitle: 'Verkaufspreis nach Menge',
  articlePurchaseBreaksTitle: 'Einkaufspreis nach Menge',
  articleBreakFrom: 'Ab Menge',
  articleBreakUnitPrice: 'Stückpreis',
  articleBreakFromInput: 'Ab Menge',
  articleBreakPriceInput: 'Stückpreis in EUR',
  articleBreakPriceHour: 'Preis in EUR pro Stunde',
  articleBreakActions: 'Aktionen',
  articleBreakRow: 'Zeile',
  articleBreakSinglePrice: 'Der Preis oben',
  articleBreakRemoveRow: 'Mengenpreis entfernen',
  articleBreakRemove: 'Entfernen',
  articleBreakAdd: 'Mengenpreis hinzufügen',
  articleBreakHelp:
    'Ab einer Menge kann ein anderer Stückpreis gelten: ganze Mengen über 1, aufsteigend, bis zu 10 je Preis.',
  articleBreaksNeedPrice:
    'Preise nach Menge brauchen den Preis ab dem ersten Stück. Trage ihn darüber ein.',
  articleBreaksMax: 'Höchstens 10 Preise nach Menge je Preis.',
  articleBreaksSameUnit:
    'Preise nach Menge nutzen Währung und Einheit ihres Preises.',
  articleBreaksAscend:
    'Jede Menge muss über 1 und über der Menge davor liegen.',
  articleBreakFromInvalid: 'Gib jede Menge als ganze Zahl über 1 ein.',
  articleBreakPriceInvalid:
    'Gib jeden Preis nach Menge in EUR mit bis zu sechs Nachkommastellen ein.',
  articleCommercialReason: 'Grund',
  linePriceFrom: 'Preis ab {quantity}',
  linePriceManual: 'Preis manuell eingegeben',
  purchaseCheaperBreak:
    '{from} statt {quantity} zu kaufen kostet {cheaper} statt {net}.',
  supplierDiscovery: 'Lieferantenname oder -code',
  supplierRefine:
    'Weitere Lieferanten passen. Namen oder Code bei Bedarf eingrenzen.',
  supplierNone: 'Keine passenden Lieferanten.',
  supplierDenied:
    'Die Lieferantensuche ist in dieser Organisation nicht erlaubt.',
};
