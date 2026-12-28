import type { WarehouseResult } from './warehouse-api';

export const kanbanEn = {
  kanbanTitle: 'Kanban replenishment',
  kanbanGoal: 'Open Kanban replenishment',
  kanbanIntro:
    'Signal an empty container and move one full container between managed bins. A refill does not record consumption.',
  kanbanRequests: 'Replenishment requests',
  kanbanPoint: 'Replenishment point',
  kanbanPoints: 'Replenishment points',
  kanbanPointsEmpty: 'No replenishment point has been set up yet.',
  kanbanSearchInvalid:
    'Search Kanban by the ID of a replenishment point, or use the filters.',
  kanbanNew: 'Set up a replenishment point',
  kanbanEdit: 'Edit replenishment point',
  kanbanBins: 'From where to where',
  kanbanNext:
    'Check the settings first. Nothing is saved until you confirm them on the next step.',
  kanbanVersion: 'Version',
  kanbanNoVersion: 'Without version',
  kanbanVersionHint: 'The containers are filled from this stock.',
  kanbanChooseVersion:
    'This article is in stock in several versions. Choose which one is refilled.',
  kanbanInvalidContainer:
    'Enter the container size as whole pieces from 1 to 1000000.',
  kanbanInvalidMeasure:
    'Enter what a container holds: more than 0 up to 1,000,000 with at most three decimals.',
  kanbanChooseBins: 'Choose the source bin and the destination bin.',
  kanbanSameBin: 'Choose two different bins for source and destination.',
  kanbanPointLink: 'Open replenishment point',
  kanbanPointId: 'Point ID',
  kanbanPointRevision: 'Point revision',
  kanbanRequestId: 'Request ID',
  kanbanContainer: 'Container size',
  kanbanSourceWarehouse: 'Source warehouse',
  kanbanDestinationWarehouse: 'Destination warehouse',
  kanbanSource: 'Source bin',
  kanbanDestination: 'Destination bin',
  kanbanUnnamedBin: 'Bin name and code unavailable',
  kanbanCurrentBin: 'Current bin',
  kanbanReviewPoint: 'Review point settings',
  kanbanSavePoint: 'Save point',
  kanbanPointPaused:
    'This point is paused. New signals and outstanding refills are blocked.',
  kanbanPointActive: 'Point is active',
  kanbanPointChange:
    'Changes apply to later signals. Outstanding requests keep their original item, bins and container size.',
  kanbanSignal: 'Signal empty container',
  kanbanSignalReview: 'Review empty-container signal',
  kanbanSignalHint:
    'Record one occurrence of an empty container. Signaling does not hold or move stock.',
  kanbanOutstanding: 'Outstanding',
  kanbanPaused: 'Paused',
  kanbanCompleted: 'Completed',
  kanbanAllStatuses: 'All statuses',
  kanbanStatus: 'Status',
  kanbanSignaled: 'Signaled at',
  kanbanRequest: 'Replenishment request',
  kanbanEmpty: 'No requests match these filters.',
  kanbanCurrentBalances: 'Current bin stock',
  kanbanPosted: 'Recorded movement',
  kanbanPostedAt: 'Posted at',
  kanbanMovementId: 'Movement ID',
  kanbanFrozen: 'Settings when the container was reported empty',
  kanbanReviewBins: 'Check the stock in both bins',
  kanbanReviewRefill: 'Review refill',
  kanbanFulfill: 'Post refill',
  kanbanAbsentBalance: 'No balance is recorded for this item in the bin.',
  kanbanAbsentDestination:
    'None of this article is in the bin yet. It can be refilled.',
  kanbanIncompleteEvidence:
    'Stock or bins could not be read completely, so the refill cannot be prepared.',
  kanbanInactiveBin: 'This warehouse or bin is inactive.',
  kanbanNotEnough:
    'The source bin does not hold enough free stock for a full container. Reserved stock stays where it is.',
  kanbanCheck: 'Check whether it was saved',
  kanbanReplay: 'Send again',
  kanbanDenied:
    'You do not have the permission for this in the selected company.',
  kanbanMissing: 'No Kanban record matches in this company and organization.',
  kanbanJournalMissing: 'The matching journal entry could not be read.',
  kanbanJournalIncomplete:
    'No matching posting was found in the latest 250 entries. Open the warehouse journal to browse older entries.',
  kanbanStale:
    'This was refused. The settings, the bins or the stock may have changed, or you may no longer do this. Read the current state and check again.',
  kanbanUncertain:
    'It is not certain whether this was saved. Check first; sending it again does not save it twice.',
  kanbanUseSameSignal:
    'For the same empty container, check the request or send this signal again. Only report the container again when it is empty the next time.',
  kanbanAnotherPosting:
    'Something different from what you checked was already saved. What you see here is what counts.',
  kanbanRecorded: 'Saved.',
  kanbanReadOnly:
    'You can read this request. Posting the refill also needs the permissions for warehouse layout, stock and Kanban refills.',
  kanbanNoLayout:
    'Warehouse layout access is needed to choose bins for a point.',
};

export const kanbanDe: Record<keyof typeof kanbanEn, string> = {
  kanbanTitle: 'Kanban-Nachschub',
  kanbanGoal: 'Kanban-Nachschub öffnen',
  kanbanIntro:
    'Einen leeren Behälter melden und einen vollen Behälter zwischen geführten Lagerplätzen umbuchen. Das Auffüllen bucht keinen Verbrauch.',
  kanbanRequests: 'Nachschubanforderungen',
  kanbanPoint: 'Nachschubpunkt',
  kanbanPoints: 'Nachschubpunkte',
  kanbanPointsEmpty: 'Es ist noch kein Nachschubpunkt eingerichtet.',
  kanbanSearchInvalid:
    'Suche in Kanban nach der ID eines Nachschubpunkts oder verwende die Filter.',
  kanbanNew: 'Nachschubpunkt einrichten',
  kanbanEdit: 'Nachschubpunkt bearbeiten',
  kanbanBins: 'Von wo nach wo',
  kanbanNext:
    'Prüfe zuerst die Einstellungen. Gespeichert wird erst, wenn du sie im nächsten Schritt bestätigst.',
  kanbanVersion: 'Version',
  kanbanNoVersion: 'Ohne Version',
  kanbanVersionHint: 'Aus diesem Bestand werden die Behälter gefüllt.',
  kanbanChooseVersion:
    'Von diesem Artikel liegen mehrere Versionen im Lager. Wähle, welche nachgefüllt wird.',
  kanbanInvalidContainer:
    'Gib die Behältergröße als ganze Stückzahl von 1 bis 1000000 ein.',
  kanbanInvalidMeasure:
    'Gib ein, was ein Behälter fasst: mehr als 0 bis 1.000.000 mit höchstens drei Nachkommastellen.',
  kanbanChooseBins: 'Wähle den Quelllagerplatz und den Ziellagerplatz.',
  kanbanSameBin: 'Wähle für Quelle und Ziel verschiedene Lagerplätze.',
  kanbanPointLink: 'Nachschubpunkt öffnen',
  kanbanPointId: 'Punkt-ID',
  kanbanPointRevision: 'Punktrevision',
  kanbanRequestId: 'Anforderungs-ID',
  kanbanContainer: 'Behältergröße',
  kanbanSourceWarehouse: 'Quelllager',
  kanbanDestinationWarehouse: 'Ziellager',
  kanbanSource: 'Quelllagerplatz',
  kanbanDestination: 'Ziellagerplatz',
  kanbanUnnamedBin: 'Name und Code des Lagerplatzes nicht verfügbar',
  kanbanCurrentBin: 'Aktueller Lagerplatz',
  kanbanReviewPoint: 'Punkteinstellungen prüfen',
  kanbanSavePoint: 'Punkt speichern',
  kanbanPointPaused:
    'Dieser Punkt ist pausiert. Neue Leermeldungen und offene Auffüllungen sind gesperrt.',
  kanbanPointActive: 'Punkt ist aktiv',
  kanbanPointChange:
    'Änderungen gelten für spätere Meldungen. Offene Anforderungen behalten Artikel, Lagerplätze und Behältergröße.',
  kanbanSignal: 'Leeren Behälter melden',
  kanbanSignalReview: 'Leermeldung prüfen',
  kanbanSignalHint:
    'Eine Leerung erfassen. Die Meldung reserviert und bewegt keinen Bestand.',
  kanbanOutstanding: 'Offen',
  kanbanPaused: 'Pausiert',
  kanbanCompleted: 'Abgeschlossen',
  kanbanAllStatuses: 'Alle Status',
  kanbanStatus: 'Status',
  kanbanSignaled: 'Gemeldet am',
  kanbanRequest: 'Nachschubanforderung',
  kanbanEmpty: 'Keine Anforderungen entsprechen diesen Filtern.',
  kanbanCurrentBalances: 'Aktueller Lagerplatzbestand',
  kanbanPosted: 'Gebuchte Bewegung',
  kanbanPostedAt: 'Gebucht am',
  kanbanMovementId: 'Bewegungs-ID',
  kanbanFrozen: 'Einstellungen zum Zeitpunkt der Leermeldung',
  kanbanReviewBins: 'Bestand an beiden Lagerplätzen prüfen',
  kanbanReviewRefill: 'Auffüllung prüfen',
  kanbanFulfill: 'Auffüllung buchen',
  kanbanAbsentBalance:
    'Für diesen Artikel ist am Lagerplatz kein Bestand erfasst.',
  kanbanAbsentDestination:
    'An diesem Lagerplatz liegt der Artikel noch nicht. Er kann aufgefüllt werden.',
  kanbanIncompleteEvidence:
    'Bestand oder Lagerplätze konnten nicht vollständig gelesen werden. Die Auffüllung lässt sich deshalb nicht vorbereiten.',
  kanbanInactiveBin: 'Dieses Lager oder dieser Lagerplatz ist inaktiv.',
  kanbanNotEnough:
    'Am Quelllagerplatz ist nicht genug freier Bestand für einen vollen Behälter. Reservierter Bestand bleibt liegen.',
  kanbanCheck: 'Prüfen, ob gespeichert wurde',
  kanbanReplay: 'Erneut senden',
  kanbanDenied: 'Dafür fehlt dir in diesem Unternehmen die Berechtigung.',
  kanbanMissing:
    'In diesem Unternehmen und dieser Organisation gibt es dazu keinen Kanban-Eintrag.',
  kanbanJournalMissing:
    'Der passende Journaleintrag konnte nicht gelesen werden.',
  kanbanJournalIncomplete:
    'Unter den letzten 250 Einträgen wurde keine passende Buchung gefunden. Ältere Einträge stehen im Lagerjournal.',
  kanbanStale:
    'Das wurde abgelehnt. Einstellungen, Lagerplätze oder Bestand können sich geändert haben, oder dir fehlt inzwischen die Berechtigung. Lies den aktuellen Stand und prüfe erneut.',
  kanbanUncertain:
    'Es ist nicht sicher, ob gespeichert wurde. Prüfe das zuerst; erneutes Senden speichert nicht doppelt.',
  kanbanUseSameSignal:
    'Prüfe für denselben leeren Behälter die Anforderung oder sende diese Meldung erneut. Melde den Behälter erst wieder, wenn er das nächste Mal leer ist.',
  kanbanAnotherPosting:
    'Gespeichert ist bereits etwas anderes, als du geprüft hast. Es gilt, was hier steht.',
  kanbanRecorded: 'Gespeichert.',
  kanbanReadOnly:
    'Du kannst diese Anforderung lesen. Zum Auffüllen brauchst du auch die Rechte für Lagerlayout, Bestand und Kanban-Auffüllung.',
  kanbanNoLayout:
    'Zum Auswählen von Lagerplätzen ist Lesezugriff auf das Lagerlayout erforderlich.',
};

export const kanbanReadNotice = {
  denied: 'kanbanDenied',
  missing: 'kanbanMissing',
  unavailable: 'stockOwnerUnavailable',
  invalid: 'warehouseInvalid',
  failed: 'warehouseReadFailed',
  stale: 'warehouseStale',
  conflict: 'kanbanStale',
} as const satisfies Record<
  Exclude<WarehouseResult<unknown>['kind'], 'ok'>,
  string
>;
