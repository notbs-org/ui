export const masterDataImportEn = {
  importTitle: 'Import',
  importIntro:
    'Customers, suppliers and articles from a spreadsheet. Nothing is saved before you import.',
  importSteps: 'Import steps',
  importSources: 'What to import',
  importSourceMaster: 'Customers, suppliers, articles',
  importStepUpload: 'File',
  importStepCheck: 'Check the changes',
  importStepResult: 'Result',
  importStepApply: 'Import',
  importDenied:
    'You cannot import master data in this company and organization.',
  importReading: 'Reading the import…',
  importMissing: 'This import no longer exists. Upload the file again.',
  importUnavailable: 'The import could not be read. Try again in a moment.',
  importRetry: 'Try again',
  importUploadHeading: 'Upload a spreadsheet',
  importDropHint:
    'Drop a CSV or Excel file (XLSX) here, at most 2000 rows and 1 MB.',
  importChooseFile: 'Choose file',
  importChecking: 'Checking {name}…',
  importTooLarge: 'The file is larger than 1 MB or has more than 2000 rows.',
  importWrongType: 'Upload a CSV or Excel file (XLSX).',
  importUnreadable: 'The file could not be read: {detail}',
  importUploadFailed: 'The file could not be checked. Try again in a moment.',
  importTemplates: 'Column templates',
  importTemplatePartners: 'Customers and suppliers',
  importTemplateArticles: 'Articles',
  importTemplateHint:
    'Import suppliers before the articles that name them. Importing the same file again creates nothing twice.',
  importKindPartners: 'Customers and suppliers',
  importKindArticles: 'Articles',
  importCheckedOn: 'Checked {date}',
  importAppliedOn: 'Imported {date}',
  importIgnored: 'Ignored columns: {columns}',
  importFilter: 'Show rows',
  importAll: 'All',
  importRow: 'Row',
  importCode: 'Code',
  importStatus: 'Status',
  importDetails: 'Details',
  importStatusNew: 'New',
  importStatusChanged: 'Changed',
  importStatusUnchanged: 'Unchanged',
  importStatusError: 'Error',
  importStatusCreated: 'Created',
  importStatusUpdated: 'Updated',
  importNoRows: 'No rows with this status.',
  importMore: 'Show all {count} rows',
  importApplyOne: 'Import 1 row',
  importApply: 'Import {count} rows',
  importApplying: 'Importing…',
  importErrorsSkipped: 'Rows with errors are skipped.',
  importNothing: 'Nothing to import: every row is unchanged or has an error.',
  importNoApply: 'You can check files but not import them.',
  importBusy: 'This import is running now. Read it again in a moment.',
  importApplyFailed:
    'The import could not be finished. Read it again to see what was saved.',
  importAnother: 'Import another file',
  importChangeRoles: 'roles',
  importChangeAddress: 'address',
  importChangeName: 'name',
  importChangeContact: 'contact',
  importChangePaymentDays: 'payment days',
  importChangeCurrency: 'currency',
  importChangeLanguage: 'language',
  importChangeKind: 'kind',
  importChangeSalesPrice: 'sales price',
  importChangePurchasePrice: 'purchase price',
  importChangeSupplier: 'supplier',
  importChangeLeadTime: 'lead time in days',
  importChangeSupplierNumber: 'supplier article number',
  importChangeMinimumStock: 'minimum stock',
  importChangeVat: 'VAT rate',
  importErrorVat: 'VAT rate: 19, 7 or 0 percent.',
  importChangeTariff: 'customs tariff number',
  importChangeOrigin: 'country of origin',
  importChangeWeight: 'net weight',
  importChangeClass: 'class',
  importChangeAttributes: 'attributes',
  importChangeTags: 'tags',
  importErrorClass: 'There is no class {class}. There are: {names}.',
  importErrorClassMissing:
    'Name the class the attributes belong to. There are: {names}.',
  importErrorClassStays:
    'The article already has another class, and that stays.',
  importErrorNoClasses: 'There are no classes yet. Create one first.',
  importErrorClassDenied:
    'You may not assign a class or attributes. Leave these columns out.',
  importErrorTagsDenied: 'You may not tag articles. Leave this column out.',
  importErrorTags:
    'Tags: up to 20 per article with up to 40 characters each, separated by commas.',
  importErrorAttribute:
    '{name} is not an attribute of {class}. There are: {names}.',
  importErrorAttributeValue: '{value} does not fit {name}.',
  importErrorAttributeMissing: '{class} needs a value for {name}.',
  importErrorHeader:
    'no sheet names the template columns, such as sku and name for articles or code and name for partners',
  importErrorEmpty: 'the file has no rows',
  importWords:
    'upload spreadsheet Excel CSV articles customers suppliers opening stock stocktaking inventory count',
  importStockHint:
    'With the column quantity, or on a sheet of its own, the article file also brings the opening stock. You book it as the next step.',
  importStockHeading: 'Stock from this file',
  importStockChecking: 'Checking the stock in this file…',
  importStockFoundOne: 'The file also names the stock of 1 article.',
  importStockFound: 'The file also names the stock of {count} articles.',
  importStockErrors: 'Rows with errors: {count}.',
  importStockOpen: 'Review and book stock',
  importErrorNoQuantity: 'no row has a quantity',
  importChangeCleared: '{field} cleared',
  importColumnCode: 'Customer/supplier number',
  importColumnName: 'Name',
  importColumnRoles: 'Role',
  importColumnContact: 'Contact',
  importColumnStreet: 'Street',
  importColumnPostalCode: 'Postal code',
  importColumnCity: 'City',
  importColumnCountry: 'Country',
  importColumnPaymentDays: 'Payment days',
  importColumnCurrency: 'Currency',
  importColumnLanguage: 'Language',
  importColumnKind: 'Kind',
  importColumnUnit: 'Unit',
  importColumnStockUnit: 'Stock unit',
  importColumnSalesPrice: 'Sales price',
  importColumnPurchasePrice: 'Purchase price',
  importColumnPricePer: 'Price per',
  importColumnSupplier: 'Supplier number',
  importColumnLeadTime: 'Lead time in days',
  importErrorMerged: 'Merged into {partner}; change that partner',
  importErrorRepeat: 'Same {key} as row {row}',
  importErrorCodeMissing: 'Customer/supplier number missing',
  importErrorCode:
    'Customer/supplier number: up to 32 letters, digits or hyphens',
  importErrorSku: 'Article no.: up to 32 letters, digits or hyphens',
  importErrorName: 'Name missing or too long',
  importErrorNoArticle:
    'There is no article with this number. A new article needs a name.',
  importErrorRoles: 'Role must be customer, supplier or both',
  importErrorKind:
    'Kind must be goods, machine, spare_part, bought_in_part or service',
  importErrorPricePer:
    'Price per and unit: a positive number per unit such as EA',
  importErrorPurchasePriceDenied:
    'You may not see or change purchase prices; leave out the column purchase_price',
  importErrorPrice:
    '{column}: a number with currency (EUR), up to 6 decimals, or - to clear it. Write 1250 or 1250.00: 1.250 and 1,250 can be read two ways.',
  importErrorSupplier: '{code} is not a supplier of this company',
  importErrorDays: '{column}: whole days from 0 to 365',
  importErrorSupplierPair:
    'Fill in supplier number and lead time together, or - as supplier number to clear it',
  importErrorProfile:
    'Fill in the whole address with street, postal code and city, or none of it. Missing: {columns}',
  importErrorAddress:
    'Address: street, postal code and city up to 120 characters, country as two letters (DE)',
  importErrorPerson:
    'Contact: a name, a valid email address and a phone number of up to 40 characters',
  importErrorContact:
    'Contact up to 120 characters, currency as three letters (EUR), language as two (de)',
  importErrorMeanwhile: 'Changed meanwhile. Import the file again.',
  importErrorRegistered: 'Created meanwhile. Import the file again.',
  importErrorNoSupplier: 'The preferred supplier is no longer a supplier.',
  importErrorNeedsKind:
    'Fill in the kind to import prices, a supplier or a minimum stock.',
  importErrorSupplierNumber:
    'Supplier article number: up to 64 characters, or - to clear it',
  importErrorNumberNeedsSupplier:
    'A supplier article number needs a preferred supplier: fill in supplier number and lead time.',
  importErrorMinimumStock:
    'Minimum stock: whole pieces from 1 to 1000000, or - to clear it',
  importErrorMinimumMeasure:
    'Minimum stock: up to 1000000 {unit} with at most three decimals, or - to clear it',
  importErrorStockUnit: 'Stock unit: a known unit such as EA, M or KG',
  importErrorStockUnitKept:
    'Stock unit: the article is counted in {unit}. Change its unit on the article.',
  importErrorStockUnitService: 'Stock unit: a service is counted in H or LS',
  importErrorStockUnitDenied:
    'You may not set the units of an article. Leave the column Stock unit out.',
  importErrorServicePrice:
    'A service is priced per hour (unit H) or as a flat rate (unit LS).',
  importErrorServiceSupplier: 'A service has no preferred supplier.',
  importErrorServiceStock: 'A service has no minimum stock.',
  importErrorNotSaved: 'This row could not be saved. Import the file again.',
};

export const masterDataImportDe: typeof masterDataImportEn = {
  importTitle: 'Import',
  importIntro:
    'Kunden, Lieferanten und Artikel aus einer Tabelle. Gespeichert wird erst beim Importieren.',
  importSteps: 'Importschritte',
  importSources: 'Was importieren',
  importSourceMaster: 'Kunden, Lieferanten, Artikel',
  importStepUpload: 'Datei',
  importStepCheck: 'Änderungen prüfen',
  importStepResult: 'Ergebnis',
  importStepApply: 'Importieren',
  importDenied:
    'Du kannst in dieser Firma und Organisation keine Stammdaten importieren.',
  importReading: 'Import wird gelesen…',
  importMissing: 'Diesen Import gibt es nicht mehr. Lade die Datei neu hoch.',
  importUnavailable:
    'Der Import konnte nicht gelesen werden. Versuch es gleich noch einmal.',
  importRetry: 'Erneut lesen',
  importUploadHeading: 'Tabelle hochladen',
  importDropHint:
    'CSV- oder Excel-Datei (XLSX) hier ablegen, höchstens 2000 Zeilen und 1 MB.',
  importChooseFile: 'Datei wählen',
  importChecking: '{name} wird geprüft…',
  importTooLarge:
    'Die Datei ist größer als 1 MB oder hat mehr als 2000 Zeilen.',
  importWrongType: 'Lade eine CSV- oder Excel-Datei (XLSX) hoch.',
  importUnreadable: 'Die Datei konnte nicht gelesen werden: {detail}',
  importUploadFailed:
    'Die Datei konnte nicht geprüft werden. Versuch es gleich noch einmal.',
  importTemplates: 'Spaltenvorlagen',
  importTemplatePartners: 'Kunden und Lieferanten',
  importTemplateArticles: 'Artikel',
  importTemplateHint:
    'Importiere Lieferanten vor den Artikeln, die sie nennen. Dieselbe Datei noch einmal zu importieren legt nichts doppelt an.',
  importKindPartners: 'Kunden und Lieferanten',
  importKindArticles: 'Artikel',
  importCheckedOn: 'Geprüft {date}',
  importAppliedOn: 'Importiert {date}',
  importIgnored: 'Nicht gelesene Spalten: {columns}',
  importFilter: 'Zeilen zeigen',
  importAll: 'Alle',
  importRow: 'Zeile',
  importCode: 'Nummer',
  importStatus: 'Status',
  importDetails: 'Details',
  importStatusNew: 'Neu',
  importStatusChanged: 'Geändert',
  importStatusUnchanged: 'Unverändert',
  importStatusError: 'Fehler',
  importStatusCreated: 'Angelegt',
  importStatusUpdated: 'Aktualisiert',
  importNoRows: 'Keine Zeilen mit diesem Status.',
  importMore: 'Alle {count} Zeilen zeigen',
  importApplyOne: '1 Zeile importieren',
  importApply: '{count} Zeilen importieren',
  importApplying: 'Wird importiert…',
  importErrorsSkipped: 'Zeilen mit Fehlern werden übersprungen.',
  importNothing:
    'Nichts zu importieren: Jede Zeile ist unverändert oder hat einen Fehler.',
  importNoApply: 'Du kannst Dateien prüfen, aber nicht importieren.',
  importBusy: 'Dieser Import läuft gerade. Lies ihn gleich noch einmal.',
  importApplyFailed:
    'Der Import konnte nicht abgeschlossen werden. Lies ihn erneut, um zu sehen, was gespeichert wurde.',
  importAnother: 'Weitere Datei importieren',
  importChangeRoles: 'Rollen',
  importChangeAddress: 'Adresse',
  importChangeName: 'Name',
  importChangeContact: 'Ansprechpartner',
  importChangePaymentDays: 'Zahlungsziel',
  importChangeCurrency: 'Währung',
  importChangeLanguage: 'Sprache',
  importChangeKind: 'Art',
  importChangeSalesPrice: 'Verkaufspreis',
  importChangePurchasePrice: 'Einkaufspreis',
  importChangeSupplier: 'Lieferant',
  importChangeLeadTime: 'Lieferzeit in Tagen',
  importChangeSupplierNumber: 'Lieferantenartikelnummer',
  importChangeMinimumStock: 'Mindestbestand',
  importChangeVat: 'Umsatzsteuersatz',
  importErrorVat: 'Umsatzsteuer: 19, 7 oder 0 Prozent.',
  importChangeTariff: 'Zolltarifnummer',
  importChangeOrigin: 'Ursprungsland',
  importChangeWeight: 'Nettogewicht',
  importChangeClass: 'Klasse',
  importChangeAttributes: 'Merkmale',
  importChangeTags: 'Tags',
  importErrorClass: 'Eine Klasse {class} gibt es nicht. Es gibt: {names}.',
  importErrorClassMissing:
    'Nenn die Klasse, zu der die Merkmale gehören. Es gibt: {names}.',
  importErrorClassStays:
    'Der Artikel hat schon eine andere Klasse, und die bleibt.',
  importErrorNoClasses: 'Es gibt noch keine Klassen. Leg zuerst eine an.',
  importErrorClassDenied:
    'Du darfst Klasse und Merkmale nicht zuordnen. Lass diese Spalten weg.',
  importErrorTagsDenied:
    'Du darfst Artikel nicht taggen. Lass diese Spalte weg.',
  importErrorTags:
    'Tags: bis zu 20 je Artikel mit bis zu 40 Zeichen, durch Kommas getrennt.',
  importErrorAttribute:
    '{name} ist kein Merkmal von {class}. Es gibt: {names}.',
  importErrorAttributeValue: '{value} passt nicht zu {name}.',
  importErrorAttributeMissing: '{class} braucht einen Wert für {name}.',
  importErrorHeader:
    'auf keinem Blatt stehen die Spalten der Vorlage, zum Beispiel sku und name für Artikel oder code und name für Geschäftspartner',
  importErrorEmpty: 'die Datei enthält keine Zeilen',
  importWords:
    'einlesen Tabelle Excel CSV Artikel Kunden Lieferanten Anfangsbestand Bestand Inventur',
  importStockHint:
    'Mit der Spalte Menge (quantity) oder einem eigenen Blatt bringt die Artikeldatei den Anfangsbestand gleich mit. Du buchst ihn im nächsten Schritt.',
  importStockHeading: 'Bestand aus dieser Datei',
  importStockChecking: 'Der Bestand in der Datei wird geprüft…',
  importStockFoundOne: 'Die Datei nennt auch den Bestand von 1 Artikel.',
  importStockFound: 'Die Datei nennt auch den Bestand von {count} Artikeln.',
  importStockErrors: 'Zeilen mit Fehlern: {count}.',
  importStockOpen: 'Bestand ansehen und buchen',
  importErrorNoQuantity: 'in keiner Zeile steht eine Menge',
  importChangeCleared: '{field} geleert',
  importColumnCode: 'Kunden-/Lieferantennummer',
  importColumnName: 'Name',
  importColumnRoles: 'Rolle',
  importColumnContact: 'Ansprechpartner',
  importColumnStreet: 'Straße',
  importColumnPostalCode: 'Postleitzahl',
  importColumnCity: 'Ort',
  importColumnCountry: 'Land',
  importColumnPaymentDays: 'Zahlungsziel in Tagen',
  importColumnCurrency: 'Währung',
  importColumnLanguage: 'Sprache',
  importColumnKind: 'Art',
  importColumnUnit: 'Einheit',
  importColumnStockUnit: 'Lagereinheit',
  importColumnSalesPrice: 'Verkaufspreis',
  importColumnPurchasePrice: 'Einkaufspreis',
  importColumnPricePer: 'Preis pro',
  importColumnSupplier: 'Lieferantennummer',
  importColumnLeadTime: 'Lieferzeit in Tagen',
  importErrorMerged:
    'Mit {partner} zusammengeführt; ändere bitte diesen Partner',
  importErrorRepeat: 'Gleiche Angabe {key} wie in Zeile {row}',
  importErrorCodeMissing: 'Kunden-/Lieferantennummer fehlt',
  importErrorCode:
    'Kunden-/Lieferantennummer: bis zu 32 Buchstaben, Ziffern oder Bindestriche',
  importErrorSku:
    'Artikelnummer: bis zu 32 Buchstaben, Ziffern oder Bindestriche',
  importErrorName: 'Name fehlt oder ist zu lang',
  importErrorNoArticle:
    'Es gibt keinen Artikel mit dieser Nummer. Ein neuer Artikel braucht einen Namen.',
  importErrorRoles: 'Rolle muss customer, supplier oder both sein',
  importErrorKind:
    'Art muss goods, machine, spare_part, bought_in_part oder service sein',
  importErrorPricePer:
    'Preis pro und Einheit: eine positive Zahl je Einheit, etwa EA (Stück)',
  importErrorPurchasePriceDenied:
    'Einkaufspreise darfst du nicht sehen oder ändern; lass die Spalte purchase_price weg',
  importErrorPrice:
    '{column}: eine Zahl mit Währung (EUR), bis zu 6 Nachkommastellen, oder - zum Leeren. Schreib 1250 oder 1250,00: „1.250“ und „1,250“ sind nicht eindeutig.',
  importErrorSupplier: '{code} ist kein Lieferant dieser Firma',
  importErrorDays: '{column}: ganze Tage von 0 bis 365',
  importErrorSupplierPair:
    'Lieferantennummer und Lieferzeit zusammen ausfüllen, oder - als Lieferantennummer zum Leeren',
  importErrorProfile:
    'Fülle die ganze Adresse mit Straße, Postleitzahl und Ort aus oder nichts davon. Es fehlt: {columns}',
  importErrorAddress:
    'Adresse: Straße, Postleitzahl und Ort bis 120 Zeichen, Land mit zwei Buchstaben (DE)',
  importErrorPerson:
    'Ansprechpartner: ein Name, eine gültige E-Mail-Adresse und eine Telefonnummer bis 40 Zeichen',
  importErrorContact:
    'Ansprechpartner bis 120 Zeichen, Währung mit drei Buchstaben (EUR), Sprache mit zwei (de)',
  importErrorMeanwhile:
    'Inzwischen geändert. Bitte die Datei erneut importieren.',
  importErrorRegistered:
    'Inzwischen angelegt. Bitte die Datei erneut importieren.',
  importErrorNoSupplier: 'Der bevorzugte Lieferant ist kein Lieferant mehr.',
  importErrorNeedsKind:
    'Für Preise, einen Lieferanten oder einen Mindestbestand bitte die Art ausfüllen.',
  importErrorSupplierNumber:
    'Lieferantenartikelnummer: bis zu 64 Zeichen, oder - zum Leeren',
  importErrorNumberNeedsSupplier:
    'Eine Lieferantenartikelnummer braucht einen bevorzugten Lieferanten: bitte Lieferantennummer und Lieferzeit ausfüllen.',
  importErrorMinimumStock:
    'Mindestbestand: ganze Stück von 1 bis 1000000, oder - zum Leeren',
  importErrorMinimumMeasure:
    'Mindestbestand: bis 1000000 {unit} mit höchstens drei Nachkommastellen, oder - zum Leeren',
  importErrorStockUnit:
    'Lagereinheit: eine bekannte Einheit, etwa EA (Stück), M oder KG',
  importErrorStockUnitKept:
    'Lagereinheit: Der Artikel zählt in {unit}. Ändere die Einheit am Artikel.',
  importErrorStockUnitService:
    'Lagereinheit: Eine Dienstleistung zählt in H oder LS',
  importErrorStockUnitDenied:
    'Du darfst die Einheiten eines Artikels nicht festlegen. Lass die Spalte Lagereinheit weg.',
  importErrorServicePrice:
    'Eine Dienstleistung hat einen Preis pro Stunde (Einheit H) oder eine Pauschale (Einheit LS).',
  importErrorServiceSupplier:
    'Eine Dienstleistung hat keinen bevorzugten Lieferanten.',
  importErrorServiceStock: 'Eine Dienstleistung hat keinen Mindestbestand.',
  importErrorNotSaved:
    'Diese Zeile konnte nicht gespeichert werden. Bitte die Datei erneut importieren.',
};
