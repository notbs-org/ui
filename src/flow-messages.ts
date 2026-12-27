// Guided flows and the first setup of a company (ui: Abläufe).
export const flowEn = {
  flows: 'Guided flows',
  flowsIntro:
    'Step by step through the real screens. You can pause at any time.',
  flowsHelp: 'New here? Follow a whole flow step by step.',
  flowShow: 'Show me',
  flowSelf: 'I do it myself',
  flowSteps: '{count} steps · {minutes} min.',
  flowNone: 'With your rights there is no guided flow to show here.',
  flowStep: '{step} of {count}',
  flowNext: 'Next',
  flowDo: 'Do it',
  flowBack: 'Back',
  flowPause: 'Pause',
  flowResume: 'Continue “{flow}”',
  flowStop: 'End the flow',
  flowFinish: 'Finish',
  flowMore: 'More flows',
  flowSaves: 'It continues as soon as you have saved.',
  flowWorking: 'One moment …',
  flowAway: 'This step is not on the page you see.',
  flowFailed: 'That did not work here. Do the marked step yourself.',
  flowDoes: 'This carries out “{action}”: {record}, {company}.',
  flowChoose: 'Choose something here first.',
  flowElsewhere: 'This flow is waiting elsewhere',
  flowElsewhereText: 'It belongs to {record}, {company}. Nothing is done here.',
  flowReturn: 'Back to the flow',
  flowOpen: 'Not finished yet',
  flowSkip: 'Skip',
  flowCalc: 'From calculation to quotation',
  flowCalcText: 'Add up what a job costs and turn it into a quotation.',
  flowCalcStart: 'Start a calculation',
  flowCalcStartText:
    'It stays internal: the customer never sees your costs. A customer is not needed yet.',
  flowCalcCustomer: 'Who is it for?',
  flowCalcCustomerText:
    'Choose the customer, or leave it open and add them later.',
  flowCalcPackage: 'What do you sell?',
  flowCalcPackageText:
    'A package is what the customer later reads as one position, such as a machine or its installation.',
  flowCalcPackageExample: 'Handling unit',
  flowCalcCost: 'What does it cost you?',
  flowCalcCostText:
    'Add material, working hours or anything else. Purchase prices and hourly rates come from the article.',
  flowCalcCostExample: 'Assembly',
  flowCalcPrice: 'Your price',
  flowCalcPriceText:
    'Markup and reserve turn the costs into the price. Here you see at once what is left for you.',
  flowCalcOffer: 'Turn it into a quotation',
  flowCalcOfferText:
    'The quotation gets the packages and prices, not the costs.',
  flowCalcDone: 'Done: the quotation is ready',
  flowCalcDoneText:
    'Check it above under “Offer for the customer” and issue it. If the calculation changes, take the new prices over the same way.',
  flowReceipt: 'From delivery to shelf',
  flowReceiptText: 'Check what has arrived and book it onto the shelf.',
  flowReceiptNothing:
    'There is no open purchase order, so there is nothing to receive.',
  flowReceiptOrder: 'What is expected?',
  flowReceiptOrderText:
    'A delivery belongs to a purchase order. Compare the delivery note with what is still open here.',
  flowReceiptBook: 'Book what has arrived',
  flowReceiptBookText:
    'Everything there? One click books it. Did only a part arrive, or does it go elsewhere? Drag the article onto its shelf, or tap it. The rest stays open.',
  flowReceiptDone: 'Done: the goods are in stock',
  flowReceiptDoneText:
    'Sales and assembly can use them right away. The purchase order shows what is still missing.',
  flowSale: 'From quotation to invoice',
  flowSaleText: 'Write a quotation, have it accepted, deliver and invoice.',
  flowSaleCustomer: 'Who is the quotation for?',
  flowSaleCustomerText:
    'Type the first letters of the customer and choose them. A new customer is created right here.',
  flowSaleArticle: 'What do you offer?',
  flowSaleArticleText:
    'Choose the article. The price comes from the catalog; quantity, price and discount can be changed.',
  flowSaleCreate: 'Create the quotation',
  flowSaleCreateText:
    'It is a draft first. You can still change everything afterwards.',
  flowSaleIssue: 'Issue it for the customer',
  flowSaleIssueText:
    'With the date it is valid until, the quotation gets its fixed PDF. You can send it straight from here.',
  flowSaleAccept: 'The customer says yes',
  flowSaleAcceptText:
    'One step records the acceptance and creates the order. The goods are reserved automatically.',
  flowSaleShip: 'Deliver',
  flowSaleShipText:
    'Open the order and ship what is ready. The stock is booked out and the delivery note is written.',
  flowSaleInvoice: 'Send the invoice',
  flowSaleInvoiceText:
    'The invoice takes everything from the delivery. You only choose the payment term.',
  flowSaleDone: 'Done: this is the invoice',
  flowSaleDoneText:
    'Open it as a PDF, send it or record the payment. Quotation, order and delivery note stay linked to it.',
  setupArea: 'Setup',
  setupTitle: 'Set up your company',
  setupIntro: 'What is done, and what is still missing before the first sale.',
  setupUnchecked: 'Could not be checked just now.',
  setupWords: 'set up your company first start checklist',
  flowsWords: 'guided demo tour training show me',
  setupDone: '{done} of {count} done',
  setupHint:
    'You can work on anything else at any time. The list stays here until everything is done or you hide it.',
  setupHide: 'Hide',
  setupChange: 'Change',
  setupOpen: 'Open',
  setupCompany: 'Company details and logo',
  setupCompanyText: 'They appear on quotations, delivery notes and invoices.',
  setupTaxId:
    'Your tax number or VAT ID is missing: an invoice needs one of the two.',
  setupUsers: 'Invite colleagues',
  setupAlone: 'I work alone',
  setupAloneSet: 'You work alone.',
  setupAloneUndo: 'Undo',
  setupUsersText: 'Everyone gets their own sign-in and only the rights needed.',
  setupData: 'Import articles and customers',
  setupDataText: 'From your spreadsheet as a CSV file, or one by one.',
  setupWarehouse: 'Create the warehouse',
  setupWarehouseText: 'One warehouse is enough to start; add shelves later.',
  setupMail: 'Connect e-mail',
  setupMailText:
    'Send quotations and invoices straight from the record. Needs an active mailbox for sales or for everything.',
  setupQuotation: 'Write the first quotation',
  setupQuotationText: 'Choose a customer and articles, enter the quantity.',
};

export const flowDe: Record<keyof typeof flowEn, string> = {
  flows: 'Abläufe',
  flowsIntro:
    'Schritt für Schritt durch die echten Masken. Anhalten geht jederzeit.',
  flowsHelp: 'Neu hier? Geh einen ganzen Ablauf Schritt für Schritt durch.',
  flowShow: 'Zeig es mir',
  flowSelf: 'Ich mache es selbst',
  flowSteps: '{count} Schritte · {minutes} Min.',
  flowNone: 'Mit deinen Rechten gibt es hier keinen Ablauf zu zeigen.',
  flowStep: '{step} von {count}',
  flowNext: 'Weiter',
  flowDo: 'Ausführen',
  flowBack: 'Zurück',
  flowPause: 'Pause',
  flowResume: '„{flow}“ fortsetzen',
  flowStop: 'Ablauf beenden',
  flowFinish: 'Fertig',
  flowMore: 'Weitere Abläufe',
  flowSaves: 'Es geht weiter, sobald du gespeichert hast.',
  flowWorking: 'Einen Moment …',
  flowAway: 'Dieser Schritt ist auf der angezeigten Seite nicht zu sehen.',
  flowFailed:
    'Das hat hier nicht geklappt. Mach den markierten Schritt selbst.',
  flowDoes: 'Ausgeführt wird „{action}“: {record}, {company}.',
  flowChoose: 'Wähle hier zuerst etwas aus.',
  flowElsewhere: 'Dieser Ablauf wartet woanders',
  flowElsewhereText:
    'Er gehört zu {record}, {company}. Hier wird nichts ausgeführt.',
  flowReturn: 'Zurück zum Ablauf',
  flowOpen: 'Noch nicht abgeschlossen',
  flowSkip: 'Überspringen',
  flowCalc: 'Von der Kalkulation zum Angebot',
  flowCalcText: 'Zusammenrechnen, was ein Auftrag kostet, und anbieten.',
  flowCalcStart: 'Kalkulation anfangen',
  flowCalcStartText:
    'Sie bleibt intern: Der Kunde sieht deine Kosten nie. Einen Kunden brauchst du noch nicht.',
  flowCalcCustomer: 'Für wen ist sie?',
  flowCalcCustomerText:
    'Wähle den Kunden, oder lass ihn offen und trag ihn später ein.',
  flowCalcPackage: 'Was verkaufst du?',
  flowCalcPackageText:
    'Ein Paket ist das, was der Kunde später als eine Position liest, zum Beispiel eine Maschine oder ihre Montage.',
  flowCalcPackageExample: 'Handhabungseinheit',
  flowCalcCost: 'Was kostet es dich?',
  flowCalcCostText:
    'Trag Material, Arbeitsstunden oder anderes ein. Einkaufspreise und Stundensätze kommen vom Artikel.',
  flowCalcCostExample: 'Montage',
  flowCalcPrice: 'Dein Preis',
  flowCalcPriceText:
    'Aufschlag und Reserve machen aus den Kosten den Preis. Hier siehst du sofort, was dir bleibt.',
  flowCalcOffer: 'Ein Angebot daraus machen',
  flowCalcOfferText:
    'Das Angebot bekommt die Pakete und Preise, nicht die Kosten.',
  flowCalcDone: 'Fertig: Das Angebot steht',
  flowCalcDoneText:
    'Prüf es oben unter „Angebot für den Kunden“ und gib es aus. Ändert sich die Kalkulation, übernimmst du die neuen Preise genauso.',
  flowReceipt: 'Vom Wareneingang ins Regal',
  flowReceiptText: 'Prüfen, was angekommen ist, und ins Regal buchen.',
  flowReceiptNothing: 'Es gibt keine offene Bestellung, also nichts zu buchen.',
  flowReceiptOrder: 'Was wird erwartet?',
  flowReceiptOrderText:
    'Eine Lieferung gehört zu einer Bestellung. Vergleiche den Lieferschein mit dem, was hier noch offen ist.',
  flowReceiptBook: 'Buchen, was da ist',
  flowReceiptBookText:
    'Alles da? Ein Klick bucht es. Kam nur ein Teil oder soll es woanders hin? Zieh den Artikel in sein Regal oder tipp ihn an. Der Rest bleibt offen.',
  flowReceiptDone: 'Fertig: Die Ware ist im Bestand',
  flowReceiptDoneText:
    'Verkauf und Montage können sie sofort nutzen. In der Bestellung siehst du, was noch fehlt.',
  flowSale: 'Vom Angebot bis zur Rechnung',
  flowSaleText: 'Angebot schreiben, annehmen lassen, liefern und abrechnen.',
  flowSaleCustomer: 'Für wen ist das Angebot?',
  flowSaleCustomerText:
    'Tippe die ersten Buchstaben des Kunden ein und wähle ihn aus. Ist er neu, legst du ihn gleich hier an.',
  flowSaleArticle: 'Was bietest du an?',
  flowSaleArticleText:
    'Wähle den Artikel. Der Preis kommt aus dem Katalog; Menge, Preis und Rabatt kannst du ändern.',
  flowSaleCreate: 'Angebot anlegen',
  flowSaleCreateText:
    'Es ist zuerst ein Entwurf. Du kannst danach noch alles ändern.',
  flowSaleIssue: 'Für den Kunden ausgeben',
  flowSaleIssueText:
    'Mit dem Gültigkeitsdatum bekommt das Angebot sein festes PDF. Du kannst es gleich von hier verschicken.',
  flowSaleAccept: 'Der Kunde sagt ja',
  flowSaleAcceptText:
    'Ein Schritt hält die Annahme fest und legt den Auftrag an. Die Ware wird automatisch reserviert.',
  flowSaleShip: 'Liefern',
  flowSaleShipText:
    'Öffne den Auftrag und versende, was bereitliegt. Der Bestand wird ausgebucht und der Lieferschein geschrieben.',
  flowSaleInvoice: 'Rechnung stellen',
  flowSaleInvoiceText:
    'Die Rechnung übernimmt alles aus der Lieferung. Du wählst nur das Zahlungsziel.',
  flowSaleDone: 'Fertig: Das ist die Rechnung',
  flowSaleDoneText:
    'Öffne sie als PDF, verschicke sie oder erfasse die Zahlung. Angebot, Auftrag und Lieferschein bleiben mit ihr verknüpft.',
  setupArea: 'Einrichtung',
  setupTitle: 'Deine Firma einrichten',
  setupIntro: 'Was erledigt ist und was vor dem ersten Verkauf noch fehlt.',
  setupUnchecked: 'Das ließ sich gerade nicht prüfen.',
  setupWords: 'Firma einrichten Ersteinrichtung Checkliste',
  flowsWords: 'geführte Demo Tour Schulung zeig es mir',
  setupDone: '{done} von {count} erledigt',
  setupHint:
    'Du kannst jederzeit anders weiterarbeiten. Die Liste bleibt hier, bis alles erledigt ist oder du sie ausblendest.',
  setupHide: 'Ausblenden',
  setupChange: 'Ändern',
  setupOpen: 'Öffnen',
  setupCompany: 'Firmendaten und Logo',
  setupCompanyText: 'Sie stehen auf Angeboten, Lieferscheinen und Rechnungen.',
  setupTaxId:
    'Deine Steuernummer oder USt-IdNr. fehlt: Eine Rechnung braucht eine von beiden.',
  setupUsers: 'Mitarbeiter einladen',
  setupAlone: 'Ich arbeite allein',
  setupAloneSet: 'Du arbeitest allein.',
  setupAloneUndo: 'Zurücknehmen',
  setupUsersText:
    'Jeder bekommt seinen eigenen Zugang und nur die Rechte, die er braucht.',
  setupData: 'Artikel und Kunden einlesen',
  setupDataText: 'Aus deiner Tabelle als CSV-Datei oder einzeln.',
  setupWarehouse: 'Lager anlegen',
  setupWarehouseText:
    'Ein Lager genügt für den Anfang, Lagerplätze kommen später dazu.',
  setupMail: 'E-Mail verbinden',
  setupMailText:
    'Verschicke Angebote und Rechnungen direkt aus dem Beleg. Dafür braucht es ein aktives Postfach für den Vertrieb oder für alles.',
  setupQuotation: 'Erstes Angebot schreiben',
  setupQuotationText: 'Kunde und Artikel wählen, Menge eintragen.',
};
