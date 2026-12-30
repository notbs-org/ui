export const assemblyEn = {
  assemblyUnits: 'Product files',
  assemblyUnitsHelp:
    'The file grows with the assembly: serial numbers and lots of the parts are recorded there.',
  assemblyUnitStart: 'Start product file',
  assemblyUnitFinished: 'finished',
  assemblyUnitBuilding: 'being built',
  assemblyBuildAhead: 'Build beforehand',
  assemblyBuildAheadColumn: 'Own assembly',
  assemblyBuildAheadDone: '{number} builds {count} × {sku} for this order.',
  assemblyGoesInto: 'Goes into',
  assemblyStepInstall: 'Build into {number}',
  assemblyOrders: 'Assembly orders',
  assemblyOrder: 'Assembly order',
  assemblySection: 'Assembly',
  stageAssembly: 'Assembly',
  taskAssembly: 'Assemble',
  assemblyStateOpen: 'Open',
  assemblyStateWaiting: 'Waiting for parts',
  assemblyStateReady: 'Can be built',
  assemblyStateStarted: 'Started',
  assemblyInWork: 'In assembly',
  assemblyBuildable: 'Can be built',
  assemblyBuildableOf: '{count} of {open}',
  assemblyTruncated:
    'There are more open assembly orders than are listed. Search for an article or order.',
  assemblyOpenNumber: 'Open {number}',
  assemblyPlanned: 'Planned work',
  assemblyFinishHelpInto:
    'Inventory books the components out and the finished pieces in. They are reserved for {number}.',
  assemblyNothingOpenInto: 'Everything is finished and reserved for {number}.',
  assemblyStateCompleted: 'Finished',
  assemblyStateCancelled: 'Cancelled',
  assemblyCancelledNote:
    'The reserved components were released; nothing more is assembled.',
  assemblySettingNoBom:
    'No bill of materials is released yet. Release one so its articles can be assembled.',
  assemblySettingBomsLeft:
    '“Manufacturing” stays in the menu because bills of materials are still released.',
  assemblySettingChanged:
    'Someone changed the setting meanwhile. It now shows the current state.',
  assemblyShow: 'Show',
  assemblyViewAll: 'All',
  assemblyArticle: 'Article',
  assemblySalesOrder: 'Order',
  assemblyCustomer: 'Customer',
  assemblyState: 'State',
  assemblyProgress: '{done} of {total} finished',
  assemblyEmpty:
    'No assembly orders yet. Create one on a Sales order line whose article has a released BOM.',
  assemblyNoneOpen: 'No open assembly orders: nothing is waiting to be built.',
  assemblyNoMatches: 'No assembly order matches.',
  assemblyLoadMore: 'Load more',
  assemblyReadDenied: 'You may not view assembly orders in this company.',
  assemblySignIn: 'Sign in to see assembly orders.',
  assemblyUnavailable: 'Assembly orders could not be read. Try again.',
  assemblyRetry: 'Read again',
  assemblyMissing: 'There is no such assembly order in this company.',
  searchPlaceholderAssembly: 'Search assembly orders, e.g. AO-00000001',
  assemblyBomRevision: 'Version',
  assemblyQuantity: 'Pieces',
  assemblyDone: 'Finished',
  assemblyOrderOpen: 'Open assembly order',
  assemblyStepParts: 'Parts available',
  assemblyStepPartsLate: 'Parts to follow',
  assemblyStepPartsMissing: 'Parts missing · {count} of {open} can be built',
  assemblyStepFinish: 'Build and report',
  assemblyStepDelivery: 'Delivery',
  assemblyComponents: 'Components',
  assemblyComponent: 'Component',
  assemblyPerUnit: 'Per piece',
  assemblyNeeded: 'Needed',
  assemblyReserved: 'Reserved',
  assemblyOutstanding: 'Outstanding',
  assemblyConsumed: 'Consumed',
  assemblyStockDenied:
    'You may not view the stock of the components. Ask for warehouse reading rights.',
  assemblyStockUnavailable:
    'The stock of the components could not be read. Try again.',
  assemblyOutstandingHint: 'Not in stock yet: {list}.',
  assemblyBuyMissing: 'What is missing',
  assemblyFinish: 'Report finished',
  assemblyFinishTitle: 'Report {number} finished',
  assemblyFinishHelp:
    'Inventory books the components out and the finished pieces in. What the order needs is reserved for it and ready to ship.',
  assemblyFinishQuantity: 'Finished pieces',
  assemblyFinishAllowed: 'The reserved components allow {count} of {open}.',
  assemblySerials: 'Serial numbers',
  assemblySerialsHelp:
    'Keep "automatic" to take the next numbers, or enter one per piece, separated by commas.',
  assemblySerialsAutomatic: 'automatic',
  assemblyFinished: 'Reported finished: {count} EA.',
  assemblyFinishInvalid: 'Enter whole pieces from 1 to {open}.',
  assemblySerialsCount:
    'Enter one serial number per piece, or keep "automatic".',
  assemblyShort:
    'Missing: {list}. If everything is finished anyway, report it; the parts are fitted later.',
  assemblyFinishAnyway: 'Finish anyway',
  assemblyFinishSteps: 'Not reported as done yet: {steps}. Finish anyway?',
  assemblyLower: 'Stop building the rest',
  assemblyLowerTitle: 'Build fewer pieces of {number}',
  assemblyLowerHelp:
    'The parts reserved for the remaining pieces are free again for other orders.',
  assemblyLowerQuantity: 'Pieces in all',
  assemblyLowerRange: '{done} finished, {total} planned.',
  assemblyLowerRangeUnits:
    '{done} finished, {units} with a started product file, {total} planned.',
  assemblyLowerNone: 'With 0 pieces the assembly order is cancelled.',
  assemblyLowerInvalid: 'Enter whole pieces from {least} to {most}.',
  assemblyLowered: 'It now builds {count} in all.',
  assemblyDropped: 'The assembly order is cancelled.',
  assemblyLate: 'To be fitted later: {list}.',
  assemblyLateFit: 'Parts fitted',
  assemblyLateFitted: 'Fitted and booked out.',
  assemblyOverCompletion:
    'Only {open} pieces are left to finish. The order was read again.',
  assemblyRefused: 'Not saved: {detail}',
  assemblyWriteDenied: 'You may not do this in this company.',
  assemblyWriteUnknown:
    'The answer was lost. Try again; nothing is booked twice.',
  assemblyCompletions: 'Finished pieces',
  assemblyTakeBack: 'Take back',
  assemblyTakeBackOf: 'Take back the report of {when}',
  assemblyTakeBackTitle: 'Take back finished pieces',
  assemblyTakeBackHelp:
    'For pieces reported by mistake. They leave the stock, their parts come back and are reserved for this order again.',
  assemblyTakeBackReport: 'Report',
  assemblyTakeBackSerials: 'Serial numbers',
  assemblyTakeBackQuantity: 'Pieces to take back',
  assemblyTakeBackReason: 'Reason',
  assemblyTakeBackNoReason: 'Enter a reason.',
  assemblyTakeBackNoSerial: 'Choose at least one serial number.',
  assemblyTakeBackInvalid: 'Enter whole pieces from 1 to {most}.',
  assemblyTakenBack: 'Taken back: {count} EA. They are open again.',
  assemblyTakenBackLine: 'Taken back: {pieces}',
  assemblyWhyOrderCancelled:
    'The customer order was cancelled. Correct the stock in the warehouse instead.',
  assemblyWhyShipped:
    'It has already been delivered. If pieces came back, correct the stock in the warehouse instead.',
  assemblyWhyInstalled: 'It is already built into another assembly.',
  assemblyWhyNotInStock:
    'The finished pieces are no longer in stock. Check the stock in the warehouse.',
  assemblyWhySerialUsed:
    'A serial number is already in use. Enter another one.',
  assemblyWhySerialUnknown:
    'A serial number is none of the finished pieces. Check it.',
  assemblyWhyFileStarted:
    'A product file is already started for this order. Finish it with its serial number.',
  assemblyNothingOpen:
    'Everything is finished; what the order needs is reserved for it and ready to ship.',
  assemblyCreate: 'Create assembly',
  assemblyCreateHelp:
    'Assemble {article} for order {order}. Inventory reserves the components; what is missing shows under "What is missing".',
  assemblyCreateQuantity: 'Pieces to assemble',
  assemblyOff:
    'Own assembly is switched off for this company. An administrator switches it on under Administration → Companies.',
  assemblyCreated: 'Assembly order {number} created.',
  assemblyNoBom:
    'This article has no released BOM; it is bought, not assembled.',
  assemblyNoneLeft:
    'Fewer pieces of this line are left to assemble. The order was read again.',
  assemblyToBuild: '{count} to assemble',
  assemblyOrderChanged: 'Order quantity changed',
  assemblySurplus:
    'The order needs only {ordered}. Built or planned beyond that: {count}.',
  assemblyOrderNeedsMore:
    'The order needs {ordered}. Built or planned so far: {planned}. The order shows whether pieces are still missing.',
  assemblyOrdersUnavailable:
    'The assembly orders of this order could not be read. Try again.',
  assistantProposalAssembly: 'Prepared: assembly order',
  assistantProposalAssemblyCompletion: 'Prepared: report assembly finished',
  assistantProposalOpenAssembly: 'Open the assembly order',
};

export const assemblyDe: Record<keyof typeof assemblyEn, string> = {
  assemblyUnits: 'Produktakten',
  assemblyUnitsHelp:
    'Die Akte wächst mit der Montage: Dort werden Seriennummern und Chargen der Teile erfasst.',
  assemblyUnitStart: 'Produktakte beginnen',
  assemblyUnitFinished: 'fertig',
  assemblyUnitBuilding: 'im Bau',
  assemblyBuildAhead: 'Vormontieren',
  assemblyBuildAheadColumn: 'Eigene Montage',
  assemblyBuildAheadDone: '{number} baut {count} × {sku} für diesen Auftrag.',
  assemblyGoesInto: 'Wird eingebaut in',
  assemblyStepInstall: 'Einbauen in {number}',
  assemblyOrders: 'Montageaufträge',
  assemblyOrder: 'Montageauftrag',
  assemblySection: 'Montage',
  stageAssembly: 'Montage',
  taskAssembly: 'Montieren',
  assemblyStateOpen: 'Offen',
  assemblyStateWaiting: 'Wartet auf Teile',
  assemblyStateReady: 'Kann gebaut werden',
  assemblyStateStarted: 'Begonnen',
  assemblyInWork: 'In Montage',
  assemblyBuildable: 'Baubar',
  assemblyBuildableOf: '{count} von {open}',
  assemblyTruncated:
    'Es gibt mehr offene Montageaufträge, als hier stehen. Such nach einem Artikel oder Auftrag.',
  assemblyOpenNumber: '{number} öffnen',
  assemblyPlanned: 'Geplante Arbeit',
  assemblyFinishHelpInto:
    'Das Lager bucht die Komponenten aus und die fertigen Stück ein. Sie sind für {number} reserviert.',
  assemblyNothingOpenInto: 'Alles ist fertig und für {number} reserviert.',
  assemblyStateCompleted: 'Fertig',
  assemblyStateCancelled: 'Storniert',
  assemblyCancelledNote:
    'Die reservierten Komponenten sind wieder frei; es wird nichts mehr montiert.',
  assemblySettingNoBom:
    'Noch keine Stückliste ist freigegeben. Gib eine frei, damit ihre Artikel montiert werden können.',
  assemblySettingBomsLeft:
    '„Fertigung“ bleibt im Menü, weil noch Stücklisten freigegeben sind.',
  assemblySettingChanged:
    'Die Einstellung wurde inzwischen geändert. Sie zeigt jetzt den aktuellen Stand.',
  assemblyShow: 'Anzeigen',
  assemblyViewAll: 'Alle',
  assemblyArticle: 'Artikel',
  assemblySalesOrder: 'Auftrag',
  assemblyCustomer: 'Kunde',
  assemblyState: 'Stand',
  assemblyProgress: '{done} von {total} fertig',
  assemblyEmpty:
    'Noch keine Montageaufträge. Lege einen an einer Auftragsposition an, deren Artikel eine freigegebene Stückliste hat.',
  assemblyNoneOpen:
    'Keine offenen Montageaufträge: Es wartet nichts darauf, gebaut zu werden.',
  assemblyNoMatches: 'Kein Montageauftrag passt.',
  assemblyLoadMore: 'Mehr laden',
  assemblyReadDenied: 'Du darfst in dieser Firma keine Montageaufträge sehen.',
  assemblySignIn: 'Melde dich an, um Montageaufträge zu sehen.',
  assemblyUnavailable:
    'Montageaufträge konnten nicht gelesen werden. Versuche es erneut.',
  assemblyRetry: 'Erneut lesen',
  assemblyMissing: 'Diesen Montageauftrag gibt es in dieser Firma nicht.',
  searchPlaceholderAssembly: 'Montageaufträge suchen, z. B. AO-00000001',
  assemblyBomRevision: 'Version',
  assemblyQuantity: 'Stück',
  assemblyDone: 'Fertig',
  assemblyOrderOpen: 'Montageauftrag öffnen',
  assemblyStepParts: 'Teile verfügbar',
  assemblyStepPartsLate: 'Teile folgen',
  assemblyStepPartsMissing: 'Teile fehlen · {count} von {open} baubar',
  assemblyStepFinish: 'Bauen und fertigmelden',
  assemblyStepDelivery: 'Lieferung',
  assemblyComponents: 'Komponenten',
  assemblyComponent: 'Komponente',
  assemblyPerUnit: 'Je Stück',
  assemblyNeeded: 'Benötigt',
  assemblyReserved: 'Reserviert',
  assemblyOutstanding: 'Ausstehend',
  assemblyConsumed: 'Verbraucht',
  assemblyStockDenied:
    'Du darfst den Bestand der Komponenten nicht sehen. Frag nach Leserechten für das Lager.',
  assemblyStockUnavailable:
    'Der Bestand der Komponenten konnte nicht gelesen werden. Versuche es erneut.',
  assemblyOutstandingHint: 'Noch nicht am Lager: {list}.',
  assemblyBuyMissing: 'Was fehlt',
  assemblyFinish: 'Fertig melden',
  assemblyFinishTitle: '{number} fertig melden',
  assemblyFinishHelp:
    'Das Lager bucht die Komponenten ab und die fertigen Stücke zu. Was der Auftrag braucht, ist für ihn reserviert und versandbereit.',
  assemblyFinishQuantity: 'Fertige Stück',
  assemblyFinishAllowed:
    'Die reservierten Komponenten reichen für {count} von {open}.',
  assemblySerials: 'Seriennummern',
  assemblySerialsHelp:
    'Lass „automatisch“ stehen für die nächsten Nummern oder trage je Stück eine ein, durch Komma getrennt.',
  assemblySerialsAutomatic: 'automatisch',
  assemblyFinished: 'Fertig gemeldet: {count} Stück.',
  assemblyFinishInvalid: 'Gib ganze Stück von 1 bis {open} ein.',
  assemblySerialsCount:
    'Trage je Stück eine Seriennummer ein oder lass „automatisch“ stehen.',
  assemblyShort:
    'Es fehlen: {list}. Ist trotzdem alles fertig, melde es fertig; die Teile werden nachgereicht.',
  assemblyFinishAnyway: 'Trotzdem fertig melden',
  assemblyFinishSteps:
    'Noch nicht als erledigt gemeldet: {steps}. Trotzdem fertig melden?',
  assemblyLower: 'Rest nicht mehr bauen',
  assemblyLowerTitle: 'Weniger Stück von {number} bauen',
  assemblyLowerHelp:
    'Die Teile, die für die übrigen Stücke reserviert sind, werden wieder frei für andere Aufträge.',
  assemblyLowerQuantity: 'Stück insgesamt',
  assemblyLowerRange: '{done} fertig, {total} geplant.',
  assemblyLowerRangeUnits:
    '{done} fertig, {units} mit begonnener Produktakte, {total} geplant.',
  assemblyLowerNone: 'Mit 0 Stück wird der Montageauftrag storniert.',
  assemblyLowerInvalid: 'Gib ganze Stück von {least} bis {most} ein.',
  assemblyLowered: 'Gebaut werden jetzt insgesamt {count} Stück.',
  assemblyDropped: 'Der Montageauftrag ist storniert.',
  assemblyLate: 'Wird nachgereicht: {list}.',
  assemblyLateFit: 'Teile nachgereicht',
  assemblyLateFitted: 'Nachgereicht und ausgebucht.',
  assemblyOverCompletion:
    'Nur noch {open} Stück sind offen. Der Auftrag wurde neu gelesen.',
  assemblyRefused: 'Nicht gespeichert: {detail}',
  assemblyWriteDenied: 'Das darfst du in dieser Firma nicht.',
  assemblyWriteUnknown:
    'Die Antwort ging verloren. Versuche es erneut; nichts wird doppelt gebucht.',
  assemblyCompletions: 'Fertigmeldungen',
  assemblyTakeBack: 'Zurücknehmen',
  assemblyTakeBackOf: 'Meldung von {when} zurücknehmen',
  assemblyTakeBackTitle: 'Fertige Stück zurücknehmen',
  assemblyTakeBackHelp:
    'Für versehentlich gemeldete Stück. Sie gehen aus dem Lager, ihre Teile kommen zurück und sind wieder für diesen Auftrag reserviert.',
  assemblyTakeBackReport: 'Meldung',
  assemblyTakeBackSerials: 'Seriennummern',
  assemblyTakeBackQuantity: 'Stück zurücknehmen',
  assemblyTakeBackReason: 'Grund',
  assemblyTakeBackNoReason: 'Gib einen Grund ein.',
  assemblyTakeBackNoSerial: 'Wähle mindestens eine Seriennummer.',
  assemblyTakeBackInvalid: 'Gib ganze Stück von 1 bis {most} ein.',
  assemblyTakenBack: 'Zurückgenommen: {count} Stück. Sie sind wieder offen.',
  assemblyTakenBackLine: 'Zurückgenommen: {pieces}',
  assemblyWhyOrderCancelled:
    'Der Kundenauftrag wurde storniert. Korrigiere stattdessen den Bestand im Lager.',
  assemblyWhyShipped:
    'Das Stück ist schon ausgeliefert. Sind Stücke zurückgekommen, korrigiere stattdessen den Bestand im Lager.',
  assemblyWhyInstalled:
    'Das Stück ist schon in eine andere Baugruppe eingebaut.',
  assemblyWhyNotInStock:
    'Die fertigen Stück sind nicht mehr im Lager. Prüfe dort den Bestand.',
  assemblyWhySerialUsed:
    'Eine Seriennummer ist schon vergeben. Gib eine andere ein.',
  assemblyWhySerialUnknown:
    'Eine Seriennummer gehört zu keinem fertigen Stück. Prüfe sie.',
  assemblyWhyFileStarted:
    'Für diesen Auftrag ist schon eine Produktakte begonnen. Melde sie mit ihrer Seriennummer fertig.',
  assemblyNothingOpen:
    'Alles fertig; was der Auftrag braucht, ist für ihn reserviert und versandbereit.',
  assemblyCreate: 'Montage anlegen',
  assemblyCreateHelp:
    '{article} für Auftrag {order} montieren. Das Lager reserviert die Komponenten; was fehlt, steht unter „Was fehlt“.',
  assemblyCreateQuantity: 'Zu montierende Stück',
  assemblyOff:
    'Eigene Montage ist für diese Firma ausgeschaltet. Eine Administratorin oder ein Administrator schaltet sie unter Administration → Firmen ein.',
  assemblyCreated: 'Montageauftrag {number} angelegt.',
  assemblyNoBom:
    'Dieser Artikel hat keine freigegebene Stückliste; er wird gekauft, nicht montiert.',
  assemblyNoneLeft:
    'Für diese Position sind weniger Stück offen. Der Auftrag wurde neu gelesen.',
  assemblyToBuild: '{count} zu montieren',
  assemblyOrderChanged: 'Auftragsmenge geändert',
  assemblySurplus:
    'Der Auftrag braucht nur {ordered}. Darüber hinaus gebaut oder geplant: {count}.',
  assemblyOrderNeedsMore:
    'Der Auftrag braucht {ordered}. Bisher gebaut oder geplant: {planned}. Ob noch Stücke fehlen, steht im Auftrag.',
  assemblyOrdersUnavailable:
    'Die Montageaufträge dieses Auftrags konnten nicht gelesen werden. Versuche es erneut.',
  assistantProposalAssembly: 'Vorbereitet: Montageauftrag',
  assistantProposalAssemblyCompletion: 'Vorbereitet: Montage fertig melden',
  assistantProposalOpenAssembly: 'Montageauftrag öffnen',
};
