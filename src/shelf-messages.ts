export const shelfEn = {
  shelfStock: 'Stock on shelves',
  shelfStockFigures:
    '{physical} in stock · {reserved} reserved · {available} available',
  shelfColumn: 'Shelf',
  shelfPieces: 'Pieces',
  shelfNone: 'On no shelf',
  shelfNoStock: 'Not in stock yet.',
  shelfUnavailable: 'Inventory is unavailable. Try again in a moment.',
  shelfRetry: 'Try again',
  shelfMove: 'Move',
  shelfMoveFrom: 'Move {pieces} from {shelf}',
  shelfMoveTo: 'To shelf',
  shelfMoveQuantity: 'Quantity ({unit})',
  shelfMoveSave: 'Move',
  shelfMoveInvalid:
    'Enter at most what lies there: whole pieces, or up to three decimals for metres, kilograms and the like.',
  shelfMoved: 'Moved {pieces} to {shelf}.',
  shelfMoveUnknown:
    'The answer did not arrive. Move again: the same move is not booked twice.',
  shelfMoveRefused: 'Inventory did not move the stock. Reload the page.',
  shelfMoveDenied: 'You may see the stock but not move it.',
  shelfFrom: 'From shelf',
  shelfUnnamed: 'No shelf',
  shelfAny: 'Any shelf',
  shelfLineFrom: 'From shelf for {line}',
  shelfOverview: 'Shelves',
  shelfOverviewIntro:
    'Every shelf of your warehouses with what lies on it, as Inventory counts it.',
  shelfOverviewEmpty:
    'No shelves are set up yet. Add them in the warehouse layout.',
  shelfOverviewDenied: 'Your role may not see the stock on shelves.',
  shelfNoMatches: 'No shelf or article on a shelf matches.',
  searchPlaceholderShelves: 'Search by shelf or article number',
  shelfArticles: 'Articles',
  shelfContents: 'On the shelf',
  shelfEmpty: 'Empty',
  refusalInventoryUnknownShelf:
    'This shelf does not exist in the warehouse of this line. Choose another shelf.',
  refusalInventoryShelfShort:
    'Less lies on the shelf than asked. Choose another shelf or a smaller quantity.',
};

export const shelfDe: Record<keyof typeof shelfEn, string> = {
  shelfOverview: 'Regale',
  shelfOverviewIntro:
    'Jedes Regal deiner Lager mit dem, was darauf liegt, so wie Inventory es zählt.',
  shelfOverviewEmpty:
    'Es sind noch keine Regale angelegt. Lege sie im Lagerlayout an.',
  shelfOverviewDenied:
    'Deine Rolle darf den Bestand in den Regalen nicht sehen.',
  shelfArticles: 'Artikel',
  shelfContents: 'Im Regal',
  shelfEmpty: 'Leer',
  shelfStock: 'Bestand in den Regalen',
  shelfStockFigures:
    '{physical} am Lager · {reserved} reserviert · {available} verfügbar',
  shelfColumn: 'Regal',
  shelfPieces: 'Stück',
  shelfNone: 'In keinem Regal',
  shelfNoStock: 'Noch nicht am Lager.',
  shelfNoMatches: 'Kein Regal und kein Artikel im Regal passt dazu.',
  searchPlaceholderShelves: 'Regal oder Artikelnummer suchen',
  shelfUnavailable:
    'Die Lagerverwaltung antwortet gerade nicht. Versuch es gleich noch einmal.',
  shelfRetry: 'Erneut versuchen',
  shelfMove: 'Umlagern',
  shelfMoveFrom: '{pieces} aus {shelf} umlagern',
  shelfMoveTo: 'Ins Regal',
  shelfMoveQuantity: 'Menge in {unit}',
  shelfMoveSave: 'Umlagern',
  shelfMoveInvalid:
    'Gib höchstens so viel ein, wie dort liegt: ganze Stück oder bei Meter, Kilogramm und Ähnlichem bis zu drei Stellen nach dem Komma.',
  shelfMoved: '{pieces} nach {shelf} umgelagert.',
  shelfMoveUnknown:
    'Die Antwort kam nicht an. Lager einfach noch einmal um: Dieselbe Umlagerung wird nicht doppelt gebucht.',
  shelfMoveRefused:
    'Die Lagerverwaltung hat nicht umgelagert. Lade den Bestand neu.',
  shelfMoveDenied: 'Du darfst den Bestand sehen, aber nicht umlagern.',
  shelfFrom: 'Aus Regal',
  shelfUnnamed: 'Kein Regal',
  shelfAny: 'Egal welches',
  shelfLineFrom: 'Aus Regal für {line}',
  refusalInventoryUnknownShelf:
    'Dieses Regal gibt es im Lager dieser Position nicht. Wähle ein anderes Regal.',
  refusalInventoryShelfShort:
    'Im Regal liegt weniger als angegeben. Wähle ein anderes Regal oder eine kleinere Menge.',
};
