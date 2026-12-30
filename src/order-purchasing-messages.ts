// Purchasing for a confirmed Sales order (core#660, ui#349).
export const orderPurchasingEn = {
  orderPurchaseList: 'Purchase orders for Sales orders and stock',
  orderPurchaseListRetry: 'Read these purchase orders again',
  orderPurchaseListEmpty:
    'No purchase orders were raised for Sales orders or for stock.',
  orderPurchaseListNoOverdue: 'No purchase order is overdue.',
  orderPurchaseListOrder: 'Purchase order',
  orderPurchaseListSupplier: 'Supplier',
  orderPurchaseListSalesOrder: 'Bought for',
  orderPurchaseListForStock: 'For stock',
  orderPurchaseListForSalesOrder: 'For a sales order',
  orderPurchaseListOpenSalesOrder: 'Open Sales order',
  orderPurchasingReceiptsShow: 'Show receipts',
  orderPurchasing: 'What is missing',
  orderPurchasingPart: 'Part',
  orderPurchasingNeeded: 'Needed',
  orderPurchasingInStock: 'In stock',
  orderPurchasingAvailable: 'Free',
  orderPurchasingReserved: 'Reserved',
  orderPurchasingDrafted: 'Drafted',
  orderPurchasingOrdered: 'Ordered',
  orderPurchasingMissing: 'To order',
  orderPurchasingNotTracked: 'not tracked',
  orderPurchasingNothingMissing: 'Nothing has to be ordered for this order.',
  orderPurchasingAllLate: 'Everything is ordered or in stock, but {late}.',
  orderPurchasingOnlyDrafted:
    'Not ordered yet, only drafted: {parts}. Issue the purchase order and send it to the supplier.',
  orderLatePurchase: 'Open purchase order {number}',
  orderLateSupply: '{part} comes {days} too late ({date})',
  orderPurchasingReservedOf: '{all} reserved, {own} of them for this order',
  orderPurchasingBlocked:
    'Inventory has a later change of this order that it could not apply yet. The figures show the last applied state.',
  orderPurchasingCancelled:
    'This order was cancelled. Cancel the purchase orders nobody needs any more.',
  orderPurchasingDenied:
    'This organization does not let you read what is missing for this order.',
  orderPurchasingMissingOrder:
    'No purchase has been planned for this order yet.',
  orderPurchasingUnavailable:
    'Procurement could not report what is missing. Try again later.',
  orderPurchasingPropose: 'Order the missing parts',
  orderPurchasingBuild: 'Build the assemblies',
  orderPurchasingProposal: 'Proposed purchase orders',
  orderPurchasingProposalIntro:
    'One purchase order per preferred supplier, priced with the article purchase price. Nothing is saved until you create the drafts; no supplier is contacted.',
  orderPurchasingExpected: 'Expected',
  purchaseDueConfirmed: 'confirmed by the supplier',
  purchaseDueConfirmedByMail: 'confirmed by the supplier by mail',
  purchaseDueExpected: 'not confirmed yet',
  purchaseOrderLines: 'Lines',
  purchaseOrderQuantity: 'Quantity',
  purchaseOrderArticle: 'Article',
  purchaseOrderNet: 'Net',
  purchaseOrderSupplierNumber: 'Supplier no.',
  orderPurchasingLeadTime: 'Lead time',
  orderPurchasingDays: 'days',
  orderPurchasingUnitPrice: 'Unit price',
  orderPurchasingNet: 'Net',
  orderPurchasingTotal: 'Total',
  orderPurchasingUnresolved: 'Parts that cannot be proposed',
  orderPurchasingSetSupplier: 'Set supplier',
  orderPurchasingSetPrice: 'Set purchase price',
  orderPurchasingReason_unknown_article: 'No article in master data',
  orderPurchasingReason_discontinued: 'The article is discontinued',
  orderPurchasingReason_assembled: 'You build it yourself',
  orderPurchasingReason_incompatible_version:
    'The current article version does not fit the ordered one',
  orderPurchasingBuyerNeeded:
    'Someone in purchasing can order the missing parts.',
  orderPurchasingPackedNeeded: '{quantity} needed',
  orderPurchasingPackedOver: '{quantity} more than needed',
  orderPurchasingReason_no_preferred_supplier:
    'No preferred supplier on the article',
  orderPurchasingReason_supplier_unavailable:
    'The preferred supplier is not available',
  orderPurchasingReason_no_purchase_price: 'No purchase price on the article',
  orderPurchasingReason_purchase_price_withheld:
    'You may not see its purchase price; someone from purchasing orders it',
  orderPurchasingReason_price_unit_mismatch:
    'The purchase price is for another unit than the article is counted in',
  orderPurchasingNoProposal: 'No purchase order can be proposed.',
  orderPurchasingCreate: 'Create draft purchase orders',
  orderPurchasingCreating: 'Creating the drafts…',
  orderPurchasingConflict:
    'Someone else changed the purchase orders of this order. The proposal was read again; check it and create the drafts again.',
  orderPurchasingUnknown:
    'The answer was lost. Create the drafts again; none is created twice.',
  orderPurchasingWriteDenied:
    'This organization does not let you create or change these purchase orders.',
  orderPurchasingInvalid:
    'No drafts were created. Check the quantities and suppliers.',
  orderPurchasingOrders: 'Purchase orders for this order',
  orderPurchasingNoOrders: 'No purchase orders were raised for this order.',
  orderPurchasingDraft: 'Draft',
  orderPurchasingIssued: 'Issued',
  orderPurchasingCancelledState: 'Cancelled',
  orderPurchasingOverdue: 'Overdue',
  orderPurchasingSettleDate: 'Settle the date',
  orderPurchasingCountMissing: 'Missing parts: {count}',
  orderPurchasingCountDraft: 'Draft orders: {count}',
  orderPurchasingCountOrdered: 'Orders on their way: {count}',
  orderPurchasingCountLate: 'Overdue: {count}',
  orderPurchasingCountReceived: 'Received: {count}',
  orderPurchasingIssue: 'Issue',
  orderPurchasingIssueConfirm: 'Issue this purchase order',
  orderPurchasingIssueHelp:
    'The purchase order gets its number, and the expected date is today plus the longest lead time. Nothing is sent to the supplier.',
  orderPurchasingCancel: 'Cancel',
  orderPurchasingCancelConfirm: 'Cancel this purchase order',
  orderPurchasingCancelReason: 'Reason',
  orderPurchasingCancelHelp:
    'The quantities no longer count as on order. The reason is kept with the purchase order.',
  orderPurchasingReasonRequired:
    'Enter a reason of at most 500 characters without line breaks.',
  orderPurchasingStale:
    'The purchase order changed in the meantime. The list was read again.',
  orderPurchasingPartlyReceived: 'Partly received',
  orderPurchasingReceived: 'Received',
  orderPurchasingReceivedOf: 'received {received} of {ordered}',
  orderPurchasingConfirm: 'Supplier confirmation',
  orderPurchasingConfirmHelp:
    'Record the delivery date the supplier confirmed for the whole order. A later confirmation replaces this one; the order is overdue once the date has passed.',
  orderPurchasingConfirmedDate: 'Confirmed delivery date',
  orderPurchasingSupplierReference: 'Supplier reference',
  orderPurchasingConfirmSave: 'Save supplier confirmation',
  orderPurchasingConfirmInvalid:
    'Enter a date and a supplier reference of at most 64 characters without line breaks.',
  orderPurchasingReceive: 'Record receipt',
  orderPurchasingReceiveTooMuch:
    'Inventory did not accept the receipt: more than is open, or a line not on the order.',
  orderPurchasingReceiveUnknown:
    'Inventory did not confirm the receipt. Book it again; the same receipt is not booked twice.',
  orderPurchasingServed: 'These orders received the goods:',
  orderPurchasingDeliveryDate: 'delivery date',
  purchasingArea: 'Purchasing',
  orderPurchasingSupplierNumber: 'supplier no.',
  reorder: 'Reorder',
  reorderIntro:
    'Articles whose free stock plus what is on order or drafted, less what waiting Sales orders need, is below their minimum stock. The proposal buys each back up to its minimum from its preferred supplier.',
  reorderArticles: 'Below minimum stock',
  reorderArticle: 'Article',
  reorderMinimum: 'Minimum',
  reorderOnOrder: 'On order',
  reorderWaiting: 'Needed',
  reorderQuantity: 'Reorder',
  reorderNothing: 'No article is below its minimum stock.',
  reorderIncomplete:
    'There are more articles with a minimum stock that were not checked yet.',
  reorderProposal: 'Proposed purchase orders',
  reorderCreate: 'Create purchase order drafts',
  reorderCreateRole:
    'Purchase order drafts are created by the Purchasing role.',
  reorderCreatedList: 'Show all purchase orders for Sales orders and stock',
  reorderCreateHelp:
    'Saves each proposed purchase order as a draft for stock. Nothing is sent to a supplier.',
  reorderChanged:
    'What is on order changed meanwhile. The proposal was read again; check it and create the drafts again.',
  reorderDenied: 'Your role cannot read the reorder proposal.',
  reorderUnavailable: 'The reorder proposal could not be read. Try again.',
  reorderRetry: 'Read the proposal again',
  reorderSetMinimum:
    'Set a minimum stock in an article’s commercial facts to have it reordered.',
  stockOrders: 'Purchase orders for stock',
  stockOrdersCreated: 'Drafts created',
  stockOrderMenu: 'Stock order',
  stockOrderNew: 'New purchase order for stock',
  stockOrderNewIntro:
    'A purchase order without a Sales order, with exactly the lines you enter. Article lines go into the warehouse; text lines are bought but never stocked.',
  stockOrderSupplier: 'Supplier',
  stockOrderLines: 'Lines',
  stockOrderLineKind: 'Line kind',
  stockOrderLineArticle: 'Article',
  stockOrderLineText: 'Text line',
  stockOrderSku: 'Article no.',
  stockOrderText: 'Description',
  stockOrderQuantity: 'Quantity (pieces)',
  stockOrderPrice: 'Unit price in EUR per piece',
  stockOrderPriceUnit: 'Unit price in EUR',
  stockOrderPriceHelp:
    'Optional for an article: empty uses its purchase price. Required for a text line.',
  stockOrderAddLine: 'Add line',
  stockOrderRemoveLine: 'Remove line',
  stockOrderCreate: 'Create draft',
  stockOrderPriceEntry: 'a price from 0 with at most three decimals',
  stockOrderRefused:
    'Procurement refused the draft: an unknown article, a missing purchase price, more than one currency or a partner that is not a supplier.',
  stockOrderDenied: 'Your role cannot draft purchase orders.',
  stockOrderIssued: 'The purchase order was issued.',
};

export const orderPurchasingDe: Record<keyof typeof orderPurchasingEn, string> =
  {
    orderPurchaseList: 'Bestellungen zu Kundenaufträgen und für das Lager',
    orderPurchaseListRetry: 'Diese Bestellungen neu lesen',
    orderPurchaseListEmpty:
      'Für Kundenaufträge und das Lager wurden keine Bestellungen angelegt.',
    orderPurchaseListNoOverdue: 'Keine Bestellung ist überfällig.',
    orderPurchaseListOrder: 'Bestellung',
    orderPurchaseListSupplier: 'Lieferant',
    orderPurchaseListSalesOrder: 'Bestellt für',
    orderPurchaseListForStock: 'Für das Lager',
    orderPurchaseListForSalesOrder: 'Für einen Kundenauftrag',
    orderPurchaseListOpenSalesOrder: 'Kundenauftrag öffnen',
    orderPurchasingReceiptsShow: 'Eingänge ansehen',
    orderPurchasing: 'Was fehlt',
    orderPurchasingPart: 'Teil',
    orderPurchasingNeeded: 'Bedarf',
    orderPurchasingInStock: 'Am Lager',
    orderPurchasingAvailable: 'Frei',
    orderPurchasingReserved: 'Reserviert',
    orderPurchasingDrafted: 'Im Entwurf',
    orderPurchasingOrdered: 'Bestellt',
    orderPurchasingMissing: 'Noch zu bestellen',
    orderPurchasingNotTracked: 'nicht geführt',
    orderPurchasingNothingMissing:
      'Für diesen Auftrag muss nichts bestellt werden.',
    orderPurchasingAllLate: 'Alles ist bestellt oder da, aber {late}.',
    orderPurchasingOnlyDrafted:
      'Noch nicht bestellt, nur im Entwurf: {parts}. Stelle die Bestellung aus und schicke sie an den Lieferanten.',
    orderLatePurchase: 'Bestellung {number} öffnen',
    orderLateSupply: '{part} kommt {days} zu spät ({date})',
    orderPurchasingReservedOf:
      '{all} reserviert, davon {own} für diesen Auftrag',
    orderPurchasingBlocked:
      'Das Lager hat eine spätere Änderung dieses Auftrags noch nicht übernehmen können. Die Zahlen zeigen den zuletzt übernommenen Stand.',
    orderPurchasingCancelled:
      'Dieser Auftrag wurde storniert. Storniere die Bestellungen, die niemand mehr braucht.',
    orderPurchasingDenied:
      'Diese Organisation erlaubt dir nicht zu lesen, was für diesen Auftrag fehlt.',
    orderPurchasingMissingOrder:
      'Für diesen Auftrag ist noch kein Einkauf geplant.',
    orderPurchasingUnavailable:
      'Procurement konnte nicht melden, was fehlt. Versuche es später erneut.',
    orderPurchasingPropose: 'Fehlende Teile bestellen',
    orderPurchasingBuild: 'Baugruppen fertigen',
    orderPurchasingProposal: 'Vorgeschlagene Bestellungen',
    orderPurchasingProposalIntro:
      'Eine Bestellung je bevorzugtem Lieferanten, bepreist mit dem Einkaufspreis des Artikels. Gespeichert wird erst, wenn du die Entwürfe anlegst; kein Lieferant wird kontaktiert.',
    orderPurchasingExpected: 'Erwartet',
    purchaseDueConfirmed: 'vom Lieferanten bestätigt',
    purchaseDueConfirmedByMail: 'vom Lieferanten per Mail bestätigt',
    purchaseDueExpected: 'noch nicht bestätigt',
    purchaseOrderLines: 'Positionen',
    purchaseOrderQuantity: 'Menge',
    purchaseOrderArticle: 'Artikel',
    purchaseOrderNet: 'Netto',
    purchaseOrderSupplierNumber: 'Lieferanten-Nr.',
    orderPurchasingLeadTime: 'Lieferzeit',
    orderPurchasingDays: 'Tage',
    orderPurchasingUnitPrice: 'Stückpreis',
    orderPurchasingNet: 'Netto',
    orderPurchasingTotal: 'Summe',
    orderPurchasingUnresolved: 'Teile ohne Vorschlag',
    orderPurchasingSetSupplier: 'Lieferant festlegen',
    orderPurchasingSetPrice: 'Einkaufspreis festlegen',
    orderPurchasingReason_unknown_article: 'Kein Artikel in den Stammdaten',
    orderPurchasingReason_discontinued: 'Der Artikel ist abgekündigt',
    orderPurchasingReason_assembled: 'Baut ihr selbst',
    orderPurchasingReason_incompatible_version:
      'Die aktuelle Artikelversion passt nicht zur bestellten',
    orderPurchasingBuyerNeeded:
      'Die fehlenden Teile kann jemand aus dem Einkauf bestellen.',
    orderPurchasingPackedNeeded: '{quantity} gebraucht',
    orderPurchasingPackedOver: '{quantity} über Bedarf',
    orderPurchasingReason_no_preferred_supplier:
      'Kein bevorzugter Lieferant am Artikel',
    orderPurchasingReason_supplier_unavailable:
      'Der bevorzugte Lieferant ist nicht verfügbar',
    orderPurchasingReason_no_purchase_price: 'Kein Einkaufspreis am Artikel',
    orderPurchasingReason_purchase_price_withheld:
      'Den Einkaufspreis siehst du nicht; bestellen kann es der Einkauf',
    orderPurchasingReason_price_unit_mismatch:
      'Der Einkaufspreis gilt für eine andere Einheit, als der Artikel gezählt wird',
    orderPurchasingNoProposal: 'Es lässt sich keine Bestellung vorschlagen.',
    orderPurchasingCreate: 'Bestellentwürfe anlegen',
    orderPurchasingCreating: 'Entwürfe werden angelegt…',
    orderPurchasingConflict:
      'Jemand anderes hat die Bestellungen dieses Auftrags geändert. Der Vorschlag wurde neu gelesen; prüfe ihn und lege die Entwürfe erneut an.',
    orderPurchasingUnknown:
      'Die Antwort ging verloren. Lege die Entwürfe erneut an; keiner entsteht doppelt.',
    orderPurchasingWriteDenied:
      'Diese Organisation erlaubt dir nicht, diese Bestellungen anzulegen oder zu ändern.',
    orderPurchasingInvalid:
      'Es wurden keine Entwürfe angelegt. Prüfe Mengen und Lieferanten.',
    orderPurchasingOrders: 'Bestellungen zu diesem Auftrag',
    orderPurchasingNoOrders: 'Zu diesem Auftrag gibt es keine Bestellungen.',
    orderPurchasingDraft: 'Entwurf',
    orderPurchasingIssued: 'Ausgelöst',
    orderPurchasingCancelledState: 'Storniert',
    orderPurchasingOverdue: 'Überfällig',
    orderPurchasingSettleDate: 'Termin klären',
    orderPurchasingCountMissing: 'Fehlende Teile: {count}',
    orderPurchasingCountDraft: 'Bestellentwürfe: {count}',
    orderPurchasingCountOrdered: 'Bestellungen unterwegs: {count}',
    orderPurchasingCountLate: 'Überfällig: {count}',
    orderPurchasingCountReceived: 'Eingegangen: {count}',
    orderPurchasingIssue: 'Auslösen',
    orderPurchasingIssueConfirm: 'Diese Bestellung auslösen',
    orderPurchasingIssueHelp:
      'Die Bestellung erhält ihre Nummer, der Liefertermin ist heute plus die längste Lieferzeit. An den Lieferanten wird nichts gesendet.',
    orderPurchasingCancel: 'Stornieren',
    orderPurchasingCancelConfirm: 'Diese Bestellung stornieren',
    orderPurchasingCancelReason: 'Grund',
    orderPurchasingCancelHelp:
      'Die Mengen gelten nicht mehr als bestellt. Der Grund bleibt an der Bestellung.',
    orderPurchasingReasonRequired:
      'Gib einen Grund mit höchstens 500 Zeichen ohne Zeilenumbruch ein.',
    orderPurchasingStale:
      'Die Bestellung wurde inzwischen geändert. Die Liste wurde neu gelesen.',
    orderPurchasingPartlyReceived: 'Teilweise eingegangen',
    orderPurchasingReceived: 'Eingegangen',
    orderPurchasingReceivedOf: '{received} von {ordered} eingegangen',
    orderPurchasingConfirm: 'Lieferantenbestätigung',
    orderPurchasingConfirmHelp:
      'Erfasse den Liefertermin, den der Lieferant für die ganze Bestellung bestätigt hat. Eine spätere Bestätigung ersetzt diese; nach dem Termin ist die Bestellung überfällig.',
    orderPurchasingConfirmedDate: 'Bestätigter Liefertermin',
    orderPurchasingSupplierReference: 'Referenz des Lieferanten',
    orderPurchasingConfirmSave: 'Lieferantenbestätigung speichern',
    orderPurchasingConfirmInvalid:
      'Gib ein Datum und eine Referenz mit höchstens 64 Zeichen ohne Zeilenumbruch ein.',
    orderPurchasingReceive: 'Eingang erfassen',
    orderPurchasingReceiveTooMuch:
      'Das Lager hat den Eingang nicht angenommen: mehr als offen oder eine Position, die nicht zur Bestellung gehört.',
    orderPurchasingReceiveUnknown:
      'Der Eingang wurde nicht bestätigt. Buche ihn erneut; derselbe Eingang wird nicht doppelt gebucht.',
    orderPurchasingServed: 'Diese Aufträge haben die Ware erhalten:',
    orderPurchasingDeliveryDate: 'Liefertermin',
    purchasingArea: 'Einkauf',
    orderPurchasingSupplierNumber: 'Lieferanten-Nr.',
    reorder: 'Nachbestellen',
    reorderIntro:
      'Artikel, deren freier Bestand plus Bestelltes und Entwürfe, abzüglich des Bedarfs wartender Kundenaufträge, unter dem Mindestbestand liegt. Der Vorschlag kauft jeden beim bevorzugten Lieferanten wieder bis zum Mindestbestand.',
    reorderArticles: 'Unter Mindestbestand',
    reorderArticle: 'Artikel',
    reorderMinimum: 'Mindestbestand',
    reorderOnOrder: 'Bestellt',
    reorderWaiting: 'Bedarf',
    reorderQuantity: 'Nachbestellen',
    reorderNothing: 'Kein Artikel liegt unter seinem Mindestbestand.',
    reorderIncomplete:
      'Es gibt weitere Artikel mit Mindestbestand, die noch nicht geprüft wurden.',
    reorderProposal: 'Vorgeschlagene Bestellungen',
    reorderCreate: 'Bestellentwürfe anlegen',
    reorderCreateRole: 'Bestellentwürfe darf die Rolle Einkauf anlegen.',
    reorderCreatedList:
      'Alle Bestellungen zu Kundenaufträgen und für das Lager',
    reorderCreateHelp:
      'Speichert jede vorgeschlagene Bestellung als Entwurf für das Lager. An Lieferanten wird nichts gesendet.',
    reorderChanged:
      'Das Bestellte hat sich inzwischen geändert. Der Vorschlag wurde neu gelesen; prüfe ihn und lege die Entwürfe erneut an.',
    reorderDenied: 'Deine Rolle darf den Nachbestellvorschlag nicht lesen.',
    reorderUnavailable:
      'Der Nachbestellvorschlag konnte nicht gelesen werden. Versuch es erneut.',
    reorderRetry: 'Vorschlag neu lesen',
    reorderSetMinimum:
      'Hinterlege in den kaufmännischen Daten eines Artikels einen Mindestbestand, damit er nachbestellt wird.',
    stockOrders: 'Bestellungen für das Lager',
    stockOrdersCreated: 'Angelegte Entwürfe',
    stockOrderMenu: 'Lagerbestellung',
    stockOrderNew: 'Neue Bestellung für das Lager',
    stockOrderNewIntro:
      'Eine Bestellung ohne Kundenauftrag, mit genau den Positionen, die du eingibst. Artikelpositionen gehen ins Lager; Textpositionen werden gekauft, aber nie eingelagert.',
    stockOrderSupplier: 'Lieferant',
    stockOrderLines: 'Positionen',
    stockOrderLineKind: 'Positionsart',
    stockOrderLineArticle: 'Artikel',
    stockOrderLineText: 'Textposition',
    stockOrderSku: 'Artikelnr.',
    stockOrderText: 'Beschreibung',
    stockOrderQuantity: 'Menge (Stück)',
    stockOrderPrice: 'Stückpreis in EUR',
    stockOrderPriceUnit: 'Einzelpreis in EUR',
    stockOrderPriceHelp:
      'Für einen Artikel optional: leer nimmt seinen Einkaufspreis. Für eine Textposition erforderlich.',
    stockOrderAddLine: 'Position hinzufügen',
    stockOrderRemoveLine: 'Position entfernen',
    stockOrderCreate: 'Entwurf anlegen',
    stockOrderPriceEntry: 'ein Preis ab 0 mit höchstens drei Nachkommastellen',
    stockOrderRefused:
      'Der Entwurf wurde abgelehnt: unbekannter Artikel, fehlender Einkaufspreis, mehr als eine Währung oder ein Partner, der kein Lieferant ist.',
    stockOrderDenied: 'Deine Rolle darf keine Bestellungen entwerfen.',
    stockOrderIssued: 'Die Bestellung wurde ausgelöst.',
  };
