export const stockCorrectionEn = {
  stockGroup: 'Stock',
  stockImportIntro:
    'Opening stock or counted stock from a spreadsheet. Nothing is booked before you book it.',
  stockImportHint:
    'One row per article no. with the counted pieces. Without a reason, new articles are booked as "Opening stock", others as "Stock count". A column with the location puts the goods on that shelf; a missing one is created.',
  stockImportDropHint:
    'Drop a CSV or Excel file (XLSX) here, at most 2000 rows and 1 MB.',
  stockImportTooLarge:
    'The file is larger than 1 MB or has more than 2000 rows.',
  stockImportKind: 'Stock',
  stockImportIgnored: 'Not read for the stock: {columns}',
  stockImportUncountedOne: '1 row without a quantity is left out.',
  stockImportUncounted: '{count} rows without a quantity are left out.',
  stockImportTemplate: 'Stock count',
  stockImportDenied: 'You cannot book stock in this company and organization.',
  stockImportApplyOne: 'Book 1 row',
  stockImportApply: 'Book {count} rows',
  stockImportReplaces:
    'The file replaces the stock with the counted pieces. If goods came in or went out since the count, count again.',
  stockImportNothing:
    'Nothing to book: every row is unchanged or has an error.',
  stockBookedOn: 'Booked {date}',
  importStatusBooked: 'Booked',
  stockStatusOpening: 'Opening stock',
  stockExpected: 'Expected',
  stockCounted: 'Counted',
  stockWithdrawals: 'These orders give reserved pieces back and wait again',
  stockAllocations: 'These orders get pieces',
  stockOrderHidden: 'A sales order you cannot open',
  stockDelivery: 'delivery {date}',
  stockNoWarehouse: 'This company has no warehouse yet. Set one up first.',
  stockErrorSkuMissing: 'Article no. missing',
  stockErrorSku: '{sku} is not a valid article no.',
  stockErrorUnknownArticle: 'There is no article with this number',
  stockErrorService: 'A service has no stock',
  stockErrorLocation:
    'This storage location cannot be used: it is closed, holds others or has no usable name',
  stockLocationNew: 'New',
  stockErrorHeader: 'no sheet has the columns sku and quantity',
  stockCorrectionWords: 'stocktaking inventory count',
  stockErrorRevision: 'Material revision is not valid',
  stockErrorQuantityMissing: 'Quantity missing',
  stockErrorQuantity: 'Quantity {value}: whole pieces from 0 to 1000000',
  stockErrorMeasure:
    'Quantity {value}: 0 to 1000000 {unit} with at most three decimals',
  stockErrorUnit: '{unit} is not a unit such as EA, KG or M',
  stockErrorOtherUnit:
    '{sku} is kept in {kept}, not in {unit}. Name its quantity in {kept}.',
  stockErrorReason: 'Reason longer than 200 characters',
  stockErrorHeld:
    'Warehouse work holds reserved pieces that would have to be taken back',
  stockErrorVersions:
    'In stock in several versions. Count each version separately under "Correct stock".',
  stockErrorChanged: 'The stock changed since the check. Check the file again.',
  stockCorrectionTitle: 'Correct stock',
  stockCorrectionIntro:
    'Book what you counted. You see first what changes and which orders are affected.',
  stockCorrectionSteps: 'Correction steps',
  stockStepCount: 'Count',
  stockStepCheck: 'Check the difference',
  stockStepResult: 'Result',
  stockResultHeading: 'Booked correction',
  stockNotBooked: 'Not booked yet',
  stockChangeCount: 'Change the count',
  stockCorrectionDenied:
    'You cannot read stock in this company and organization.',
  stockCountHeading: 'What did you count?',
  stockCountScope:
    'This counts the whole stock of the article: every place, and what lies without one.',
  stockCountSpread: 'It lies in: {places}',
  stockCountUnshelved: 'without a place',
  stockCountOnePlace: 'Counted one place only? Count that place',
  stockCountedPieces: 'Counted pieces (EA)',
  stockCountedMeasure: 'Counted quantity',
  stockVersion: 'Article version',
  stockVersionChoose: 'Choose a version',
  stockVersionHint:
    'This article is in stock in several versions. Count each version separately.',
  stockReason: 'Reason',
  stockReasonHint: 'For example: stock count, broken in transport.',
  stockCheck: 'Check',
  stockCheckAgain: 'Check again',
  stockChecking: 'Checking…',
  stockInvalidSku:
    'Enter the article no.: up to 32 capital letters, digits or hyphens.',
  stockInvalidRevision: 'Enter a material revision or leave it empty.',
  stockInvalidCounted: 'Enter whole pieces from 0 to 1,000,000.',
  stockInvalidMeasured:
    'Enter a quantity from 0 to 1,000,000 with at most three decimals.',
  stockInvalidReason: 'Enter a reason of up to 200 characters.',
  stockPreviewHeading: 'What would be booked',
  stockDifference: 'Difference',
  stockAvailableAfter: 'Available afterwards',
  stockNoChange: 'The count equals the expected stock. Nothing to book.',
  stockOtherRevisions:
    'This article is in stock with another material revision: {revisions}. If you counted those pieces, enter it above and check again.',
  stockRefused:
    'Cannot book now: the company has no warehouse yet, or warehouse work holds pieces that would have to be taken back.',
  stockPreviewFailed: 'The count could not be checked. Try again in a moment.',
  stockBook: 'Book correction',
  stockBooking: 'Booking…',
  stockChangedSince: 'The stock changed since the check. Check again.',
  stockNothingToBook: 'Nothing to book: the count equals the stock.',
  stockBookDenied: 'You can check counts but not book them.',
  stockBookLost:
    'The answer did not arrive. Book again: the correction is not booked twice.',
  stockAnother: 'Correct another article',
  stockHistory: 'Earlier corrections',
  stockHistoryEmpty: 'No corrections for this article yet.',
  stockHistoryFailed: 'Earlier corrections could not be read.',
  stockDate: 'Date',
  stockChange: 'Change',
  stockCorrectionOrders: 'Orders',
  stockCorrect: 'Correct stock',
  stockImportLink: 'Import a stock count from a spreadsheet',
};

export const stockCorrectionDe: typeof stockCorrectionEn = {
  stockGroup: 'Bestand',
  stockImportIntro:
    'Anfangsbestand oder gezählter Bestand aus einer Tabelle. Gebucht wird erst, wenn du buchst.',
  stockImportHint:
    'Eine Zeile pro Artikelnummer mit den gezählten Stück. Ohne Grund werden neue Artikel als „Anfangsbestand“ gebucht, andere als „Inventur“. Eine Spalte Lagerplatz legt die Ware gleich dorthin; fehlende Plätze werden angelegt.',
  stockImportDropHint:
    'CSV- oder Excel-Datei (XLSX) hier ablegen, höchstens 2000 Zeilen und 1 MB.',
  stockImportTooLarge:
    'Die Datei ist größer als 1 MB oder hat mehr als 2000 Zeilen.',
  stockImportKind: 'Bestand',
  stockImportIgnored: 'Für den Bestand nicht gelesen: {columns}',
  stockImportUncountedOne: '1 Zeile ohne Menge bleibt außen vor.',
  stockImportUncounted: '{count} Zeilen ohne Menge bleiben außen vor.',
  stockImportTemplate: 'Inventur',
  stockImportDenied:
    'Du kannst in dieser Firma und Organisation keinen Bestand buchen.',
  stockImportApplyOne: '1 Zeile buchen',
  stockImportApply: '{count} Zeilen buchen',
  stockImportReplaces:
    'Die Datei ersetzt den Bestand durch die gezählte Menge. Kam oder ging seit der Zählung Ware, zähle neu.',
  stockImportNothing:
    'Nichts zu buchen: Jede Zeile ist unverändert oder fehlerhaft.',
  stockBookedOn: 'Gebucht {date}',
  importStatusBooked: 'Gebucht',
  stockStatusOpening: 'Anfangsbestand',
  stockExpected: 'Erwartet',
  stockCounted: 'Gezählt',
  stockWithdrawals:
    'Diese Aufträge geben reservierte Stück zurück und warten wieder',
  stockAllocations: 'Diese Aufträge bekommen Stück',
  stockOrderHidden: 'Ein Kundenauftrag, den du nicht öffnen kannst',
  stockDelivery: 'Lieferung {date}',
  stockNoWarehouse:
    'Diese Firma hat noch kein Lager. Bitte zuerst eines einrichten.',
  stockErrorSkuMissing: 'Artikelnummer fehlt',
  stockErrorSku: '{sku} ist keine gültige Artikelnummer',
  stockErrorUnknownArticle: 'Es gibt keinen Artikel mit dieser Nummer',
  stockErrorService: 'Eine Dienstleistung hat keinen Bestand',
  stockErrorLocation:
    'Dieser Lagerplatz geht nicht: Er ist geschlossen, enthält andere Plätze oder hat keinen brauchbaren Namen',
  stockLocationNew: 'Neu',
  stockErrorHeader:
    'auf keinem Blatt stehen die Spalten sku und quantity (oder Artikelnummer und Menge)',
  stockCorrectionWords: 'Inventur zählen',
  stockErrorRevision: 'Materialrevision ist ungültig',
  stockErrorQuantityMissing: 'Menge fehlt',
  stockErrorQuantity: 'Menge {value}: ganze Stück von 0 bis 1000000',
  stockErrorMeasure:
    'Menge {value}: 0 bis 1000000 {unit} mit höchstens drei Nachkommastellen',
  stockErrorUnit: '{unit} ist keine Einheit wie EA (Stück), KG oder M',
  stockErrorOtherUnit:
    '{sku} wird in {kept} geführt, nicht in {unit}. Gib die Menge in {kept} an.',
  stockErrorReason: 'Grund länger als 200 Zeichen',
  stockErrorHeld:
    'Lagerarbeit hält reservierte Stück, die zurückgenommen werden müssten',
  stockErrorVersions:
    'Mehrere Versionen auf Lager. Zähle jede Version einzeln unter „Bestand korrigieren“.',
  stockErrorChanged:
    'Der Bestand hat sich seit der Prüfung geändert. Bitte die Datei erneut prüfen.',
  stockCorrectionTitle: 'Bestand korrigieren',
  stockCorrectionIntro:
    'Buche, was du gezählt hast. Vorher siehst du, was sich ändert und welche Aufträge betroffen sind.',
  stockCorrectionSteps: 'Korrekturschritte',
  stockStepCount: 'Zählen',
  stockStepCheck: 'Abweichung prüfen',
  stockStepResult: 'Ergebnis',
  stockResultHeading: 'Gebuchte Korrektur',
  stockNotBooked: 'Noch nicht gebucht',
  stockChangeCount: 'Zählung ändern',
  stockCorrectionDenied:
    'Du kannst in dieser Firma und Organisation keinen Bestand lesen.',
  stockCountHeading: 'Was hast du gezählt?',
  stockCountScope:
    'Hier zählt der gesamte Bestand des Artikels: alle Lagerplätze und was ohne Platz liegt.',
  stockCountSpread: 'Er liegt auf: {places}',
  stockCountUnshelved: 'ohne Lagerplatz',
  stockCountOnePlace: 'Nur einen Lagerplatz gezählt? Diesen Platz zählen',
  stockCountedPieces: 'Gezählte Stück',
  stockCountedMeasure: 'Gezählte Menge',
  stockVersion: 'Artikelversion',
  stockVersionChoose: 'Version wählen',
  stockVersionHint:
    'Von diesem Artikel liegen mehrere Versionen auf Lager. Zähle jede Version einzeln.',
  stockReason: 'Grund',
  stockReasonHint: 'Zum Beispiel: Inventur, beim Transport beschädigt.',
  stockCheck: 'Prüfen',
  stockCheckAgain: 'Erneut prüfen',
  stockChecking: 'Wird geprüft…',
  stockInvalidSku:
    'Artikelnummer eingeben: bis zu 32 Großbuchstaben, Ziffern oder Bindestriche.',
  stockInvalidRevision: 'Materialrevision eingeben oder leer lassen.',
  stockInvalidCounted: 'Gib ganze Stück von 0 bis 1.000.000 ein.',
  stockInvalidMeasured:
    'Gib eine Menge von 0 bis 1.000.000 mit höchstens drei Nachkommastellen ein.',
  stockInvalidReason: 'Einen Grund mit bis zu 200 Zeichen eingeben.',
  stockPreviewHeading: 'Was gebucht würde',
  stockDifference: 'Differenz',
  stockAvailableAfter: 'Danach verfügbar',
  stockNoChange:
    'Die Zählung entspricht dem erwarteten Bestand. Nichts zu buchen.',
  stockOtherRevisions:
    'Dieser Artikel liegt mit einer anderen Materialrevision im Lager: {revisions}. Wenn du diese Stücke gezählt hast, trage sie oben ein und prüfe erneut.',
  stockRefused:
    'Jetzt nicht buchbar: Die Firma hat noch kein Lager, oder Lagerarbeit hält Stück, die zurückgenommen werden müssten.',
  stockPreviewFailed:
    'Die Zählung konnte nicht geprüft werden. Bitte gleich noch einmal versuchen.',
  stockBook: 'Korrektur buchen',
  stockBooking: 'Wird gebucht…',
  stockChangedSince:
    'Der Bestand hat sich seit der Prüfung geändert. Bitte erneut prüfen.',
  stockNothingToBook: 'Nichts zu buchen: Die Zählung entspricht dem Bestand.',
  stockBookDenied: 'Du kannst Zählungen prüfen, aber nicht buchen.',
  stockBookLost:
    'Die Antwort kam nicht an. Bitte erneut buchen: Die Korrektur wird nicht doppelt gebucht.',
  stockAnother: 'Anderen Artikel korrigieren',
  stockHistory: 'Frühere Korrekturen',
  stockHistoryEmpty: 'Für diesen Artikel gibt es noch keine Korrekturen.',
  stockHistoryFailed: 'Frühere Korrekturen konnten nicht gelesen werden.',
  stockDate: 'Datum',
  stockChange: 'Änderung',
  stockCorrectionOrders: 'Aufträge',
  stockCorrect: 'Bestand korrigieren',
  stockImportLink: 'Inventur aus einer Tabelle importieren',
};
