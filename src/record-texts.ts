import type { OwnerText } from './record-file-api';

// Translations of the owners' timeline, stage and reason keys
// (record-timeline-v1, record-stage-v1). `{name}` takes the entry's
// parameter. Variants: `#detail` is the line under an entry's title,
// `#short` a reason's badge on a card, `#next` the step a reason suggests
// when the owner sends no next step of its own. A parameter may choose the
// wording, with `#` for its value: `{n|one|other}` and `{n|zero|one|other}`
// by count, `{name?shown|else}` when it is set (not empty, 0 or false) and
// `{name!shown}` when it is not. An unknown key shows the owner's English
// text; a missing parameter drops the variant (or falls back to the
// owner's text for a title).
// Adding an area means adding its keys here, not new components.
const en: Record<string, string> = {
  // Customer orders (Sales)
  'sales-order.created': 'Order drafted',
  'sales-order.converted': 'Order created from quotation {quotation}',
  'sales-order.confirmed': 'Order {number} confirmed',
  'sales-order.changed': 'Order changed',
  'sales-order.date-changed': 'Delivery date moved: {from} → {to}',
  'sales-order.changed#detail': 'Revision {revision}',
  'sales-order.remainder-cancelled': 'Open rest cancelled',
  'sales-order.remainder-cancelled#detail': '{reason}',
  'sales-order.cancelled': 'Order cancelled',
  'sales-order.cancelled#detail': '{reason}',
  'sales-order.shipped': 'Delivered with delivery note {delivery_note}',
  'sales-order.shipped#detail': 'Serial numbers {serials}',
  'sales-order.service-done': 'Service done: {line}',
  'sales-quotation.created': 'Quotation drafted for {customer}',
  'sales-quotation.created-without-customer':
    'Quotation drafted, customer still open',
  'sales-quotation.issued': 'Quotation {number} issued',
  'sales-quotation.issued#detail': 'Valid until {valid_until}',
  'sales-quotation.version-issued':
    'Version {version} of quotation {number} issued',
  'sales-quotation.version-issued#detail': 'Valid until {valid_until}',
  'sales-quotation.accepted': 'Customer accepted the quotation',
  'sales-quotation.declined': 'Customer declined the quotation',
  'sales-quotation.converted': 'Quotation turned into an order',
  'sales-invoice.issued': 'Invoice {number} issued',
  'sales-invoice.issued#detail': '{total} · due {due_date}',
  'sales-invoice.cancelled': 'Invoice {invoice} cancelled with {number}',
  'sales-invoice.cancelled#detail': '{reason}',
  'sales-invoice.credited': '{total} credited with {number}',
  'sales-invoice.credited#detail': '{reason}',
  'sales-invoice.refund-recorded': '{amount} paid back to the customer',
  'sales-invoice.payment-recorded': 'Payment of {amount} recorded',
  'sales-invoice.payment-recorded#detail':
    '{cash_discount?Cash discount #. |}Remaining {remaining}',
  'sales-invoice.payment-reversed': 'Payment of {amount} taken back',
  'sales-invoice.payment-reversed#detail': '{reason}',
  // Purchase orders (Procurement)
  'order-purchase-order.drafted': 'Purchase order drafted for {supplier}',
  'order-purchase-order.issued': 'Purchase order {number} issued',
  'order-purchase-order.issued#detail': '{supplier} · expected {expected_date}',
  'order-purchase-order.confirmed': 'Delivery date confirmed',
  'order-purchase-order.confirmed#detail':
    '{supplier} · {expected_date} → {delivery_date}{late_parts?, late: #}',
  'order-purchase-order.cancelled': 'Purchase order cancelled',
  'order-purchase-order.cancelled#detail': '{reason}',
  // Goods receipts (Inventory)
  'goods-receipt.received':
    'Goods received{purchase_order? for #}{complete!, partial delivery}',
  'goods-receipt.received#detail': '{lines}{reserved?, # of them reserved}',
  // Assembly orders (Manufacturing)
  'assembly-order.created': 'Assembly order {number} created',
  'assembly-order.created#detail': '{lines}',
  'assembly-order.completed': 'Assembled for {number}',
  'assembly-order.completed#detail': '{lines}',
  'assembly-order.lowered':
    'Assembly order {number}: {quantity} instead of {lines}',
  'assembly-order.taken-back': 'Report taken back for {number}',
  'assembly-order.taken-back#detail': '{lines} · {reason}',
  // Documents linked to the record (Documents)
  'document.linked': 'Document added: {title}',
  'document.revised': 'Document revised: {title}',
  'document.revised#detail': 'Version {version}',
  // Mail (Documents)
  'mail.received': 'Mail received: {subject}',
  'mail.received#detail': 'From {from}',
  'mail.sent': 'Mail sent: {subject}',
  'mail.sent#detail': 'To {to}',
  'mail.failed': 'Mail not delivered: {subject}',
  'mail.failed#detail': 'To {to}',
  // Customer order stages and reasons
  'sales-order.stage.received': 'Order received',
  'sales-order.stage.procurement': 'Procurement',
  'sales-order.stage.production': 'Production',
  'sales-order.stage.inspection': 'Inspection',
  'sales-order.stage.shipment': 'Delivery',
  'sales-order.stage.invoicing': 'Invoicing',
  'sales-order.stage.payment': 'Payment',
  'sales-order.stage.done': 'Done',
  'sales-order.reason.missing-parts':
    '{parts|# article is|# articles are} neither in stock nor ordered.',
  'sales-order.reason.missing-parts#short': 'Parts missing',
  'sales-order.reason.missing-parts#next':
    'Order the missing parts from the order, or reserve stock.',
  'sales-order.reason.supply-after-due':
    'Purchase order {purchase_order} is expected on {supply_date}, after the delivery date {due_date}.',
  'sales-order.reason.supply-after-due#short': 'Goods too late',
  'sales-order.reason.supply-after-due#next':
    'Ask the supplier for an earlier delivery or agree a new date with the customer.',
  'sales-order.reason.draft-after-due':
    'A purchase order is still a draft and not sent; it plans the goods for {supply_date}, after the delivery date {due_date}.',
  'sales-order.reason.draft-after-due#short': 'Not ordered yet',
  'sales-order.reason.draft-after-due#next':
    'Send the purchase order, or agree a new date with the customer.',
  'sales-order.reason.purchase-overdue':
    'Purchase order {purchase_order} has been overdue since {supply_date}.',
  'sales-order.reason.purchase-overdue#short': 'Purchase overdue',
  'sales-order.reason.purchase-overdue#next':
    'Ask the supplier when the goods will arrive.',
  'sales-order.reason.assembly-after-due':
    'Assembly order {assembly_order} is ready on {ready_date}{own_build? at the earliest}, after the delivery date {due_date}: {part}{purchase_order? from #}{was_due? has been overdue since #}{supply_date? arrives on #}{own_build? is built in-house, date open}{to_order? is not ordered yet}{stock? is there}, plus {lead_time_days|# day|# days} of assembly.',
  'sales-order.reason.assembly-after-due#short':
    '{own_build?Date open|Part late}',
  'sales-order.reason.assembly-after-due#next':
    '{own_build?First settle when your own production is done. The earliest delivery date is then|Propose as the new delivery date to the customer:} {ready_date}.',
  'sales-order.reason.date-unchecked':
    'Whether the delivery date holds could not be checked.',
  'sales-order.reason.date-unchecked#short': 'Date not checked',
  'sales-order.reason.work-after-due':
    'The work steps end on {ready_date}, too late for the delivery date {due_date}.',
  'sales-order.reason.work-after-due#short': 'Work too late',
  'sales-order.reason.work-after-due#next':
    'Bring the work forward or agree a new date with the customer.',
  'sales-order.reason.late': 'The delivery date {due_date} has passed.',
  'sales-order.reason.late#short': 'Overdue',
  'sales-order.reason.late#next':
    'Agree a new delivery date with the customer.',
  'sales-order.reason.invoice-overdue':
    'Invoice {invoice} was due on {due_date}.',
  'sales-order.reason.invoice-overdue#short': 'Invoice overdue',
  'sales-order.reason.invoice-overdue#next': 'Send a payment reminder.',
  // The next step Sales suggests for an order (record-stage-v1 next_step)
  'sales-order.next.confirm': 'Confirm the order.',
  'sales-order.next.order-part':
    'Order {missing} × {sku}: it is neither reserved nor ordered. Create the purchase order from the purchase proposal.{more_parts|| # more article is missing.| # more articles are missing.}',
  'sales-order.next.assemble-part':
    'Create the assembly order for {missing} × {sku}.{more_parts|| # more article is missing.| # more articles are missing.}',
  'sales-order.next.build-part':
    'Build {missing} × {sku}: you make this part yourselves.{more_parts|| # more article is missing.| # more articles are missing.}',
  'sales-order.next.ask-buyer':
    'Someone from purchasing can order the missing parts.',
  'sales-order.next.set-supplier':
    'Set the preferred supplier of {sku}: the purchase proposal cannot order the {missing} missing yet.{more_parts|| # more article is missing.| # more articles are missing.}',
  'sales-order.next.issue-purchase-order':
    'Send the drafted purchase order{supplier? to #}.',
  'sales-order.next.expedite-purchase-order':
    'Ask {supplier?#|the supplier} to deliver {purchase_order} by {due_date} instead of {supply_date}, or agree a later delivery date with the customer.',
  'sales-order.next.chase-purchase-order':
    'Ask {supplier?#|the supplier} when {purchase_order} will arrive; it was due on {supply_date}.',
  'sales-order.next.ship-late':
    'Ship the order now: the delivery date {due_date} has passed.',
  'sales-order.next.agree-date':
    'Agree a new delivery date with the customer: {due_date} has passed.',
  'sales-order.next.remind-invoice':
    'Remind the customer of invoice {invoice}, due on {due_date}.',
  'sales-order.next.await-goods':
    'Wait for {purchase_order}{supplier? from #}, expected on {supply_date}.',
  'sales-order.next.propose-date':
    'Propose {ready_date} as the new delivery date to the customer, or ask {supplier?#|the supplier} to deliver {part} earlier.',
  'sales-order.next.propose-new-date':
    'Propose {ready_date} as the new delivery date to the customer.',
  'sales-order.next.advance-work':
    'Bring the work forward, or agree a later delivery date with the customer.',
  'sales-order.next.finish-work':
    'Build the order and report the finished pieces.',
  'sales-order.next.ship': 'Ship the order: all parts are there.',
  'sales-order.next.do-service': 'Do “{service}” and mark it done.',
  'sales-order.next.invoice': 'Invoice what was delivered or done.',
  'sales-order.next.await-payment': "Wait for the customer's payment.",
  // Open steps of the task list (work-item-v1, Registry workspace tasks)
  'task.mail-new': 'New mail: {subject}',
  'task.mailbox-failing': 'Mail from {mailbox} is not arriving',
  'task.article-duplicate': 'Possible duplicate articles: {left} and {right}',
  'task.partner-duplicate': 'Possible duplicate partners: {left} and {right}',
  'task.assistant-request': 'Your mail to the assistant: {subject}',
  'task.quotation-issue': 'Finish and send the quotation for {customer}',
  'task.quotation-customer': 'Choose the customer for quotation “{subject}”',
  'task.quotation-convert':
    'Quotation {quotation} was accepted: create the order',
  'task.sales-order-confirm': 'Confirm the order of {customer}',
  'task.sales-order-blocked': 'Order {order} for {customer} is blocked',
  'task.sales-order-at-risk': 'Order {order} for {customer} is at risk',
  'task.purchase-order-unconfirmed':
    'Purchase order {purchase_order} is not confirmed by {supplier}',
  'task.purchase-order-overdue':
    'Purchase order {purchase_order} from {supplier} is overdue',
  'task.goods-receipt-expected':
    'Goods expected for purchase order {purchase_order} from {supplier}',
  'task.supplier-invoice-check': 'Check invoice {invoice} from {supplier}',
  'task.supplier-invoice-overdue':
    'Invoice {invoice} from {supplier} is due for payment',
  'task.recurring-invoice-due': 'Issue the invoice “{title}” for {customer}',
  'task.sales-invoice-overdue': 'Invoice {invoice} to {customer} is overdue',
  'task.note-reminder': '{partner}: {note}',
  'task.quotation-follow-up': 'Ask {customer} about quotation {quotation}',
  'task.sales-order-ship': 'Ship order {order} to {customer}',
  'task.supplier-confirmation-mail':
    'Apply the confirmation from {from}: {subject}',
  'task.reorder': 'Reorder {article}: below its minimum stock',
  'task.assembly-order-complete':
    'Assemble {article} for order {order} ({assembly_order})',
  'task.service-case': '{case}: {problem} ({unit})',
  'task.assistant-proposal': '{summary}',
  // Notifications (Registry workspace inbox)
  'notification.task.taken-over': '{person} took over a task of your area',
  'notification.task.back-to-area':
    '{person} is away: the task is open in your area again',
  'notification.sales-order.blocked': 'Order {order} of {customer} is blocked',
  'notification.sales-order.at-risk': 'Order {order} of {customer} is at risk',
  'notification.mail.high-priority':
    'High-priority mail from {from}: {subject}',
  'notification.mail.assigned': 'Mail from {from} was assigned: {subject}',
  'notification.purchase-order.confirmed':
    '{supplier} confirmed purchase order {purchase_order} for {date}',
  'notification.purchase-order.overdue':
    'Purchase order {purchase_order} from {supplier} is overdue',
  'notification.sales-invoice.overdue':
    'Invoice {invoice} to {customer} is overdue',
  'notification.assistant.proposal-ready': 'The assistant prepared: {summary}',
  'notification.export.finished':
    'The export of {invoices} invoices from {from} to {to} is ready',
  // Customer and supplier files (Registry workspace)
  'partner-file.note': '{text}',
  'partner-file.reminder': 'Reminder: {text}',
  'partner-file.next.reminder': '{name} wanted to come back to it.',
  'partner-file.sales-order': 'Order {number?#|draft}',
  'partner-file.sales-order#detail':
    '{total} {currency}{due_date? · delivery #}',
  'partner-file.delivery': 'Delivered with delivery note {delivery_note}',
  'partner-file.sales-quotation': 'Quotation {number?#|draft}',
  'partner-file.sales-quotation#detail':
    '{total} {currency}{valid_until? · valid until #}',
  'partner-file.sales-invoice': 'Invoice {number}',
  'partner-file.sales-invoice#detail': '{total} {currency} · due {due_date}',
  'partner-file.purchase-order': 'Purchase order {number?#|draft}',
  'partner-file.purchase-order#detail':
    '{due_date?due #}{total? · #}{currency? #}',
  'partner-file.goods-receipt':
    'Goods received{purchase_order? for #}{complete!, partial delivery}',
  'partner-file.goods-receipt#detail': '{lines}',
  'partner-file.supplier-invoice': 'Supplier invoice {number}',
  'partner-file.supplier-invoice#detail': '{total} {currency} · due {due_date}',
  'partner-file.order-at-risk': 'Order {order} is at risk',
  'partner-file.invoice-overdue': 'Invoice {invoice} was due on {due_date}',
  'partner-file.next.remind-invoice':
    'Remind the customer of invoice {invoice}.',
  'partner-file.purchase-overdue':
    'Purchase order {purchase_order} was due on {due_date}',
  'partner-file.next.chase-purchase-order':
    'Ask the supplier when {purchase_order} will arrive.',
  'partner-file.supplier-invoice-overdue':
    'Invoice {invoice} was due for payment on {due_date}',
  'partner-file.next.pay-invoice': 'Pay invoice {invoice}.',
  'partner-file.supplier-invoice-deviation':
    'Invoice {invoice} does not match the purchase order',
  'partner-file.next.check-invoice':
    'Check invoice {invoice} and approve or dispute it.',
  'partner-file.mail-unanswered': 'Mail not answered yet: {subject}',
  'partner-file.next.answer-mail': 'Answer the mail.',
  'partner-file.service-case': '{number} on {serial_number}: {problem}',
  'partner-file.next.assign-service-case':
    'Nobody looks after it yet: say who takes it.',
  'partner-file.next.do-service-case': '{assignee} looks after it.',
  'partner-file.purchase-delays-order':
    'Purchase order {purchase_order} comes on {confirmed_date} instead of {expected_date}, after the delivery date {due_date} of order {order}.',
  'partner-file.purchase-delayed':
    'Purchase order {purchase_order} comes on {confirmed_date} instead of {expected_date}.',
  'partner-file.next.expedite-purchase-order':
    'Ask the supplier to deliver earlier, or agree a new date for {order} with the customer.',
  'partner-file.next.check-customer-order':
    'Ask the supplier to deliver earlier, or check the date of the customer order.',
  // Owner state words on linked records
  'state.draft': 'Draft',
  'state.issued': 'Issued',
  'state.confirmed': 'Confirmed',
  'state.accepted': 'Accepted',
  'state.declined': 'Declined',
  'state.cancelled': 'Cancelled',
  'state.received': 'Received',
  'state.completed': 'Assembled',
  'state.open': 'Open',
  'state.paid': 'Paid',
  'state.partly_paid': 'Partly paid',
  'state.partly_received': 'Partly received',
  'state.partly_shipped': 'Partly delivered',
  'state.shipped': 'Delivered',
  'state.sent': 'Sent',
  'state.failed': 'Not delivered',
};

const de: Record<string, string> = {
  'sales-order.created': 'Auftrag angelegt',
  'sales-order.converted': 'Auftrag aus Angebot {quotation} angelegt',
  'sales-order.confirmed': 'Auftrag {number} bestätigt',
  'sales-order.changed': 'Auftrag geändert',
  'sales-order.date-changed': 'Liefertermin geändert: {from} → {to}',
  'sales-order.changed#detail': 'Revision {revision}',
  'sales-order.remainder-cancelled': 'Offener Rest storniert',
  'sales-order.remainder-cancelled#detail': '{reason}',
  'sales-order.cancelled': 'Auftrag storniert',
  'sales-order.cancelled#detail': '{reason}',
  'sales-order.shipped': 'Ausgeliefert mit Lieferschein {delivery_note}',
  'sales-order.shipped#detail': 'Seriennummern {serials}',
  'sales-order.service-done': 'Dienstleistung erledigt: {line}',
  'sales-quotation.created': 'Angebot für {customer} angelegt',
  'sales-quotation.created-without-customer':
    'Angebot angelegt, Kunde noch offen',
  'sales-quotation.issued': 'Angebot {number} ausgegeben',
  'sales-quotation.issued#detail': 'Gültig bis {valid_until}',
  'sales-quotation.version-issued':
    'Version {version} von Angebot {number} ausgegeben',
  'sales-quotation.version-issued#detail': 'Gültig bis {valid_until}',
  'sales-quotation.accepted': 'Kunde hat das Angebot angenommen',
  'sales-quotation.declined': 'Kunde hat das Angebot abgelehnt',
  'sales-quotation.converted': 'Angebot in Auftrag übernommen',
  'sales-invoice.issued': 'Rechnung {number} gestellt',
  'sales-invoice.issued#detail': '{total} · fällig {due_date}',
  'sales-invoice.cancelled': 'Rechnung {invoice} storniert mit {number}',
  'sales-invoice.cancelled#detail': '{reason}',
  'sales-invoice.credited': '{total} gutgeschrieben mit {number}',
  'sales-invoice.credited#detail': '{reason}',
  'sales-invoice.refund-recorded': '{amount} an den Kunden zurückgezahlt',
  'sales-invoice.payment-recorded': 'Zahlung über {amount} erfasst',
  'sales-invoice.payment-recorded#detail':
    '{cash_discount?Skonto #. |}Offen {remaining}',
  'sales-invoice.payment-reversed': 'Zahlung über {amount} zurückgenommen',
  'sales-invoice.payment-reversed#detail': '{reason}',
  'order-purchase-order.drafted': 'Bestellung für {supplier} angelegt',
  'order-purchase-order.issued': 'Bestellung {number} ausgelöst',
  'order-purchase-order.issued#detail': '{supplier} · erwartet {expected_date}',
  'order-purchase-order.confirmed': 'Liefertermin bestätigt',
  'order-purchase-order.confirmed#detail':
    '{supplier} · {expected_date} → {delivery_date}{late_parts?, verspätet: #}',
  'order-purchase-order.cancelled': 'Bestellung storniert',
  'order-purchase-order.cancelled#detail': '{reason}',
  'goods-receipt.received':
    'Wareneingang{purchase_order? zu #}{complete! (Teillieferung)}',
  'goods-receipt.received#detail': '{lines}{reserved?, davon # reserviert}',
  'assembly-order.created': 'Montageauftrag {number} angelegt',
  'assembly-order.created#detail': '{lines}',
  'assembly-order.completed': 'Fertig montiert für {number}',
  'assembly-order.completed#detail': '{lines}',
  'assembly-order.lowered': 'Montageauftrag {number}: {quantity} statt {lines}',
  'assembly-order.taken-back': 'Fertigmeldung zurückgenommen für {number}',
  'assembly-order.taken-back#detail': '{lines} · {reason}',
  'document.linked': 'Dokument hinzugefügt: {title}',
  'document.revised': 'Dokument überarbeitet: {title}',
  'document.revised#detail': 'Version {version}',
  'mail.received': 'Mail erhalten: {subject}',
  'mail.received#detail': 'Von {from}',
  'mail.sent': 'Mail gesendet: {subject}',
  'mail.sent#detail': 'An {to}',
  'mail.failed': 'Mail nicht zugestellt: {subject}',
  'mail.failed#detail': 'An {to}',
  'sales-order.stage.received': 'Auftragseingang',
  'sales-order.stage.procurement': 'Beschaffung',
  'sales-order.stage.production': 'Fertigung',
  'sales-order.stage.inspection': 'Prüfung',
  'sales-order.stage.shipment': 'Lieferung',
  'sales-order.stage.invoicing': 'Fakturierung',
  'sales-order.stage.payment': 'Zahlung',
  'sales-order.stage.done': 'Abgeschlossen',
  'sales-order.reason.missing-parts':
    '{parts|# Artikel ist|# Artikel sind} weder am Lager noch bestellt.',
  'sales-order.reason.missing-parts#short': 'Teile fehlen',
  'sales-order.reason.missing-parts#next':
    'Fehlende Teile aus dem Auftrag bestellen oder Bestand reservieren.',
  'sales-order.reason.supply-after-due':
    'Bestellung {purchase_order} wird erst am {supply_date} erwartet, nach dem Liefertermin {due_date}.',
  'sales-order.reason.supply-after-due#short': 'Ware zu spät',
  'sales-order.reason.supply-after-due#next':
    'Frühere Lieferung mit dem Lieferanten klären oder neuen Termin mit dem Kunden abstimmen.',
  'sales-order.reason.draft-after-due':
    'Eine Bestellung ist noch ein Entwurf und nicht verschickt; geplant ist die Ware für den {supply_date}, nach dem Liefertermin {due_date}.',
  'sales-order.reason.draft-after-due#short': 'Noch nicht bestellt',
  'sales-order.reason.draft-after-due#next':
    'Bestellung verschicken oder neuen Termin mit dem Kunden abstimmen.',
  'sales-order.reason.purchase-overdue':
    'Bestellung {purchase_order} ist seit {supply_date} überfällig.',
  'sales-order.reason.purchase-overdue#short': 'Bestellung überfällig',
  'sales-order.reason.purchase-overdue#next':
    'Beim Lieferanten nachfragen, wann die Ware kommt.',
  'sales-order.reason.assembly-after-due':
    'Montageauftrag {assembly_order} ist {own_build?frühestens|erst} am {ready_date} fertig, nach dem Liefertermin {due_date}: {part}{purchase_order? aus #}{was_due? ist seit # überfällig}{supply_date? kommt am #}{own_build? ist Eigenfertigung, Termin offen}{to_order? ist noch nicht bestellt}{stock? ist da}, dazu {lead_time_days|# Tag|# Tage} Montage.',
  'sales-order.reason.assembly-after-due#short':
    '{own_build?Termin offen|Teil verspätet}',
  'sales-order.reason.assembly-after-due#next':
    '{own_build?Erst klären, wann die eigene Fertigung fertig ist. Frühester Liefertermin ist dann der|Dem Kunden als neuen Liefertermin vorschlagen: den} {ready_date}.',
  'sales-order.reason.date-unchecked':
    'Ob der Liefertermin hält, ließ sich nicht prüfen.',
  'sales-order.reason.date-unchecked#short': 'Termin nicht prüfbar',
  'sales-order.reason.work-after-due':
    'Die Arbeitsschritte enden am {ready_date}, zu spät für den Liefertermin {due_date}.',
  'sales-order.reason.work-after-due#short': 'Arbeit zu spät',
  'sales-order.reason.work-after-due#next':
    'Arbeit vorziehen oder mit dem Kunden einen neuen Termin vereinbaren.',
  'sales-order.reason.late': 'Der Liefertermin {due_date} ist überschritten.',
  'sales-order.reason.late#short': 'Termin überschritten',
  'sales-order.reason.late#next':
    'Neuen Liefertermin mit dem Kunden abstimmen.',
  'sales-order.reason.invoice-overdue':
    'Rechnung {invoice} war am {due_date} fällig.',
  'sales-order.reason.invoice-overdue#short': 'Rechnung überfällig',
  'sales-order.reason.invoice-overdue#next': 'Zahlungserinnerung senden.',
  'sales-order.next.confirm': 'Auftrag bestätigen.',
  'sales-order.next.order-part':
    '{missing} × {sku} bestellen: weder reserviert noch bestellt. Bestellung aus dem Bestellvorschlag anlegen.{more_parts|| # weiterer Artikel fehlt.| # weitere Artikel fehlen.}',
  'sales-order.next.assemble-part':
    'Montageauftrag für {missing} × {sku} anlegen.{more_parts|| # weiterer Artikel fehlt.| # weitere Artikel fehlen.}',
  'sales-order.next.build-part':
    '{missing} × {sku} bauen: Dieses Teil fertigt ihr selbst.{more_parts|| # weiterer Artikel fehlt.| # weitere Artikel fehlen.}',
  'sales-order.next.ask-buyer':
    'Die fehlenden Teile kann jemand aus dem Einkauf bestellen.',
  'sales-order.next.set-supplier':
    'Lieferanten für {sku} festlegen: Der Bestellvorschlag kann die {missing} fehlenden noch nicht bestellen.{more_parts|| # weiterer Artikel fehlt.| # weitere Artikel fehlen.}',
  'sales-order.next.issue-purchase-order':
    'Bestellentwurf {supplier?an # }senden.',
  'sales-order.next.expedite-purchase-order':
    'Bei {supplier?#|dem Lieferanten} Lieferung von {purchase_order} bis {due_date} statt {supply_date} anfragen oder mit dem Kunden einen späteren Liefertermin vereinbaren.',
  'sales-order.next.chase-purchase-order':
    'Bei {supplier?#|dem Lieferanten} nachfragen, wann {purchase_order} kommt; sie war am {supply_date} fällig.',
  'sales-order.next.ship-late':
    'Auftrag jetzt versenden: der Liefertermin {due_date} ist überschritten.',
  'sales-order.next.agree-date':
    'Neuen Liefertermin mit dem Kunden vereinbaren: der {due_date} ist überschritten.',
  'sales-order.next.remind-invoice':
    'Kunden an Rechnung {invoice} erinnern, fällig am {due_date}.',
  'sales-order.next.await-goods':
    'Auf {purchase_order}{supplier? von #} warten, erwartet am {supply_date}.',
  'sales-order.next.propose-date':
    'Dem Kunden den {ready_date} als neuen Liefertermin vorschlagen oder {supplier?#|den Lieferanten} bitten, {part} früher zu liefern.',
  'sales-order.next.propose-new-date':
    'Dem Kunden den {ready_date} als neuen Liefertermin vorschlagen.',
  'sales-order.next.advance-work':
    'Arbeit vorziehen oder mit dem Kunden einen späteren Liefertermin vereinbaren.',
  'sales-order.next.finish-work':
    'Auftrag fertigen und die fertigen Stücke melden.',
  'sales-order.next.ship': 'Auftrag versenden: alle Teile sind da.',
  'sales-order.next.do-service':
    '„{service}“ erledigen und als erledigt markieren.',
  'sales-order.next.invoice':
    'Rechnung für Geliefertes und Erledigtes stellen.',
  'sales-order.next.await-payment': 'Auf die Zahlung des Kunden warten.',
  'task.mail-new': 'Neue Mail: {subject}',
  'task.mailbox-failing': 'Es kommen keine Mails an: {mailbox}',
  'task.article-duplicate': 'Mögliche Artikel-Dublette: {left} und {right}',
  'task.partner-duplicate': 'Mögliche Partner-Dublette: {left} und {right}',
  'task.assistant-request': 'Deine Mail an den Assistenten: {subject}',
  'task.quotation-issue': 'Angebot für {customer} fertigstellen und senden',
  'task.quotation-customer': 'Kunden für Angebot „{subject}“ wählen',
  'task.quotation-convert':
    'Angebot {quotation} wurde angenommen: Auftrag anlegen',
  'task.sales-order-confirm': 'Auftrag von {customer} bestätigen',
  'task.sales-order-blocked': 'Auftrag {order} für {customer} ist blockiert',
  'task.sales-order-at-risk': 'Auftrag {order} für {customer} ist gefährdet',
  'task.purchase-order-unconfirmed':
    'Bestellung {purchase_order} ist von {supplier} nicht bestätigt',
  'task.purchase-order-overdue':
    'Bestellung {purchase_order} bei {supplier} ist überfällig',
  'task.goods-receipt-expected':
    'Ware erwartet: Bestellung {purchase_order} von {supplier}',
  'task.supplier-invoice-check': 'Rechnung {invoice} von {supplier} prüfen',
  'task.supplier-invoice-overdue':
    'Rechnung {invoice} von {supplier} ist zur Zahlung fällig',
  'task.recurring-invoice-due': 'Rechnung „{title}“ an {customer} stellen',
  'task.sales-invoice-overdue':
    'Rechnung {invoice} an {customer} ist überfällig',
  'task.note-reminder': '{partner}: {note}',
  'task.quotation-follow-up':
    'Bei {customer} zu Angebot {quotation} nachfassen',
  'task.sales-order-ship': 'Auftrag {order} an {customer} liefern',
  'task.supplier-confirmation-mail':
    'Bestätigung von {from} übernehmen: {subject}',
  'task.reorder': '{article} nachbestellen: unter Mindestbestand',
  'task.assembly-order-complete':
    '{article} für Auftrag {order} montieren ({assembly_order})',
  'task.service-case': '{case}: {problem} ({unit})',
  'task.assistant-proposal': '{summary}',
  'notification.task.taken-over':
    '{person} hat eine Aufgabe aus deinem Bereich übernommen',
  'notification.task.back-to-area':
    '{person} ist abwesend: die Aufgabe ist wieder in deinem Bereich offen',
  'notification.sales-order.blocked':
    'Auftrag {order} von {customer} ist blockiert',
  'notification.sales-order.at-risk':
    'Auftrag {order} von {customer} ist gefährdet',
  'notification.mail.high-priority': 'Wichtige Mail von {from}: {subject}',
  'notification.mail.assigned': 'Mail von {from} wurde zugeordnet: {subject}',
  'notification.purchase-order.confirmed':
    '{supplier} hat Bestellung {purchase_order} für {date} bestätigt',
  'notification.purchase-order.overdue':
    'Bestellung {purchase_order} von {supplier} ist überfällig',
  'notification.sales-invoice.overdue':
    'Rechnung {invoice} an {customer} ist überfällig',
  'notification.assistant.proposal-ready':
    'Der Assistent hat vorbereitet: {summary}',
  'notification.export.finished':
    'Der Export von {invoices} Rechnungen vom {from} bis {to} ist fertig',
  'partner-file.note': '{text}',
  'partner-file.reminder': 'Wiedervorlage: {text}',
  'partner-file.next.reminder': '{name} wollte darauf zurückkommen.',
  'partner-file.sales-order': 'Auftrag {number?#|(Entwurf)}',
  'partner-file.sales-order#detail':
    '{total} {currency}{due_date? · Liefertermin #}',
  'partner-file.delivery': 'Ausgeliefert mit Lieferschein {delivery_note}',
  'partner-file.sales-quotation': 'Angebot {number?#|(Entwurf)}',
  'partner-file.sales-quotation#detail':
    '{total} {currency}{valid_until? · gültig bis #}',
  'partner-file.sales-invoice': 'Rechnung {number}',
  'partner-file.sales-invoice#detail': '{total} {currency} · fällig {due_date}',
  'partner-file.purchase-order': 'Bestellung {number?#|(Entwurf)}',
  'partner-file.purchase-order#detail':
    '{due_date?Termin #}{total? · #}{currency? #}',
  'partner-file.goods-receipt':
    'Wareneingang{purchase_order? zu #}{complete! (Teillieferung)}',
  'partner-file.goods-receipt#detail': '{lines}',
  'partner-file.supplier-invoice': 'Lieferantenrechnung {number}',
  'partner-file.supplier-invoice#detail':
    '{total} {currency} · fällig {due_date}',
  'partner-file.order-at-risk': 'Auftrag {order} ist gefährdet',
  'partner-file.invoice-overdue': 'Rechnung {invoice} war am {due_date} fällig',
  'partner-file.next.remind-invoice': 'Kunden an Rechnung {invoice} erinnern.',
  'partner-file.purchase-overdue':
    'Bestellung {purchase_order} war am {due_date} fällig',
  'partner-file.next.chase-purchase-order':
    'Beim Lieferanten nachfragen, wann {purchase_order} kommt.',
  'partner-file.supplier-invoice-overdue':
    'Rechnung {invoice} war am {due_date} zu zahlen',
  'partner-file.next.pay-invoice': 'Rechnung {invoice} bezahlen.',
  'partner-file.supplier-invoice-deviation':
    'Rechnung {invoice} passt nicht zur Bestellung',
  'partner-file.next.check-invoice':
    'Rechnung {invoice} prüfen und freigeben oder beanstanden.',
  'partner-file.mail-unanswered': 'Mail noch nicht beantwortet: {subject}',
  'partner-file.next.answer-mail': 'Mail beantworten.',
  'partner-file.service-case': '{number} an {serial_number}: {problem}',
  'partner-file.next.assign-service-case':
    'Noch niemand zuständig: Lege fest, wer übernimmt.',
  'partner-file.next.do-service-case': '{assignee} kümmert sich darum.',
  'partner-file.purchase-delays-order':
    'Bestellung {purchase_order} kommt erst am {confirmed_date} statt am {expected_date}, nach dem Liefertermin {due_date} von Auftrag {order}.',
  'partner-file.purchase-delayed':
    'Bestellung {purchase_order} kommt erst am {confirmed_date} statt am {expected_date}.',
  'partner-file.next.expedite-purchase-order':
    'Frühere Lieferung mit dem Lieferanten klären oder neuen Termin für {order} mit dem Kunden abstimmen.',
  'partner-file.next.check-customer-order':
    'Frühere Lieferung mit dem Lieferanten klären oder den Termin des Kundenauftrags prüfen.',
  'state.draft': 'Entwurf',
  'state.issued': 'Ausgegeben',
  'state.confirmed': 'Bestätigt',
  'state.accepted': 'Angenommen',
  'state.declined': 'Abgelehnt',
  'state.cancelled': 'Storniert',
  'state.received': 'Eingegangen',
  'state.completed': 'Fertig montiert',
  'state.open': 'Offen',
  'state.paid': 'Bezahlt',
  'state.partly_paid': 'Teilweise bezahlt',
  'state.partly_received': 'Teilweise eingegangen',
  'state.partly_shipped': 'Teilweise ausgeliefert',
  'state.shipped': 'Ausgeliefert',
  'state.sent': 'Gesendet',
  'state.failed': 'Nicht zugestellt',
};

export const recordTexts = { en, de } as const;
export type RecordLocale = keyof typeof recordTexts;

const day = /^\d{4}-\d{2}-\d{2}$/;
const instant = /^\d{4}-\d{2}-\d{2}T/;
const amount = /^(-?\d{1,15}(?:\.\d{1,6})?)( [A-Z]{3})?$/;
const amountParams = new Set(['total', 'amount', 'remaining']);

/** An owner's `2832.20 EUR` in the reader's number signs; other text stays. */
export function recordAmount(locale: RecordLocale, value: string): string {
  const [, figure, currency = ''] = amount.exec(value) ?? [];
  return figure === undefined
    ? value
    : new Intl.NumberFormat(locale, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(Number(figure)) + currency;
}

// `Jan 5, 2027`, as in the lists: 01/05/2027 is another day to many readers.
const dates: Record<RecordLocale, Intl.DateTimeFormatOptions> = {
  en: { dateStyle: 'medium' },
  de: { day: '2-digit', month: '2-digit' },
};

function param(locale: RecordLocale, name: string, value: string) {
  if (day.test(value))
    return new Intl.DateTimeFormat(locale, {
      ...dates[locale],
      timeZone: 'UTC',
    }).format(new Date(`${value}T00:00:00Z`));
  // The end of a period: the last day before it, where the reader is.
  if (instant.test(value) && !Number.isNaN(Date.parse(value)))
    return new Intl.DateTimeFormat(locale, dates[locale]).format(
      new Date(Date.parse(value) - 1),
    );
  return amountParams.has(name) ? recordAmount(locale, value) : value;
}

const count = /^\d{1,9}$/;
const set = (value: string | undefined) =>
  value !== undefined && value !== '' && value !== '0' && value !== 'false';

function fill(
  template: string,
  locale: RecordLocale,
  params: Readonly<Record<string, string>>,
) {
  let complete = true;
  const result = template.replace(
    /\{([a-z_]+)(?:([|?!])([^{}]*))?\}/g,
    (_, name: string, choice?: string, words = '') => {
      const value = params[name];
      const shown = (text: string) =>
        value === undefined
          ? text
          : text.replaceAll('#', param(locale, name, value));
      if (choice === '?') {
        const [then = '', otherwise = ''] = words.split('|');
        return set(value) ? shown(then) : otherwise;
      }
      if (choice === '!') return set(value) ? '' : words;
      if (choice === '|') {
        const forms = words.split('|');
        // A zero form also stands for a count the owner left out.
        if (forms.length === 3 && !set(value)) return forms[0];
        if (value === undefined || !count.test(value)) {
          complete = false;
          return '';
        }
        const form =
          new Intl.PluralRules(locale).select(Number(value)) === 'one'
            ? forms.at(-2)
            : forms.at(-1);
        return shown(form ?? '');
      }
      if (value === undefined) {
        complete = false;
        return '';
      }
      return param(locale, name, value);
    },
  );
  // A German day ("23.12.") ending a sentence keeps one full stop.
  return complete ? result.replace(/(\d\.)\./g, '$1') : null;
}

/** A text that is only a key, such as `sales-order.reason.short`. */
const keyLike = /^[a-z0-9_-]+(?:[.#][a-z0-9_-]+)+$/i;

/** The owner's text in the reader's language, or the owner's English; never
 * a bare key: a text this Workspace does not know yet reads as a hint to look
 * at the record. */
export function recordTitle(locale: RecordLocale, text: OwnerText) {
  const template = recordTexts[locale][text.key];
  const shown = (template && fill(template, locale, text.params)) || text.text;
  return shown.trim() && !keyLike.test(shown.trim())
    ? shown
    : locale === 'de'
      ? 'Bitte den Vorgang ansehen'
      : 'Please look at the record';
}

/** A variant of an owner text, or null when it has none here. */
export function recordVariant(
  locale: RecordLocale,
  text: Pick<OwnerText, 'key' | 'params'>,
  variant: 'detail' | 'short' | 'next',
) {
  const template = recordTexts[locale][`${text.key}#${variant}`];
  return template ? fill(template, locale, text.params) : null;
}

/** An owner's state word on a linked record, or the word itself. */
export function recordState(locale: RecordLocale, state: string) {
  return recordTexts[locale][`state.${state}`] ?? state;
}
