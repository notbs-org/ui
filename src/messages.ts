import { serviceInvoiceDe, serviceInvoiceEn } from './service-invoice-messages';
import { controlsDe, controlsEn } from './controls-messages';
import { articleNewDe, articleNewEn } from './article-new-messages';
import { recordNewDe, recordNewEn } from './record-new-messages';
import { assistantSheetDe, assistantSheetEn } from './assistant-sheet-messages';
import { bomExplorerDe, bomExplorerEn } from './bom-explorer-messages';
import { refusalDe, refusalEn } from './refusal-messages';
import { stockRunDe, stockRunEn } from './stock-run-messages';
import { workingTimeDe, workingTimeEn } from './working-time-messages';
import { workloadDe, workloadEn } from './workload-messages';
import { mcpDe, mcpEn } from './mcp-messages';
import { assemblyDe, assemblyEn } from './assembly-order-messages';
import { pimDe, pimEn } from './article-pim-messages';
import { documentsDe, documentsEn } from './documents-messages';
import { documentsInboxDe, documentsInboxEn } from './documents-inbox-messages';
import {
  articleStructureDe,
  articleStructureEn,
} from './article-structure-messages';
import {
  classificationDe,
  classificationEn,
} from './article-classification-messages';
import {
  articleUnitRolesDe,
  articleUnitRolesEn,
} from './article-unit-roles-messages';
import {
  classificationHelpDe,
  classificationHelpEn,
} from './classification-help-messages';
import {
  purchaseDirectoryDe,
  purchaseDirectoryEn,
} from './purchase-directory-messages';
import { goodsReceiptDe, goodsReceiptEn } from './goods-receipt-messages';
import { shelfDe, shelfEn } from './shelf-messages';
import { aiModelsDe, aiModelsEn } from './workspace-models-messages';
import { companyProfileDe, companyProfileEn } from './company-profile-messages';
import { tagsDe, tagsEn } from './tags-messages';
import {
  masterDataImportDe,
  masterDataImportEn,
} from './master-data-import-messages';
import { accessDe, accessEn } from './access-messages';
import { administrationDe, administrationEn } from './administration-messages';
import {
  notificationsDe,
  notificationsEn,
} from './workspace-notifications-messages';

import { warehouseDe, warehouseEn } from './warehouse-messages';
import { pagePatternsDe, pagePatternsEn } from './page-patterns-messages';
import { kanbanDe, kanbanEn } from './kanban-messages';
import { calculationDe, calculationEn } from './calculation-messages';
import { quotationDe, quotationEn } from './quotation-messages';
import { navigatorDe, navigatorEn } from './navigator-messages';
import { partnerNotesDe, partnerNotesEn } from './partner-notes-messages';
import { partnerFileDe, partnerFileEn } from './partner-file-messages';
import { partnerPageDe, partnerPageEn } from './partner-page-messages';
import { supplyDe, supplyEn } from './supply-messages';
import { measuredDe, measuredEn } from './measured-definition-messages';
import { salesOrderDe, salesOrderEn } from './sales-order-messages';
import { orderCostsDe, orderCostsEn } from './order-costs-messages';
import { taxCaseDe, taxCaseEn } from './tax-case-messages';
import { recordFileDe, recordFileEn } from './record-file-messages';
import { workspaceTasksDe, workspaceTasksEn } from './workspace-tasks-messages';
import { workspaceTodayDe, workspaceTodayEn } from './workspace-today-messages';
import { salesBillingDe, salesBillingEn } from './sales-billing-messages';
import { salesInvoiceDe, salesInvoiceEn } from './sales-invoice-messages';
import { openItemsDe, openItemsEn } from './open-items-messages';
import {
  supplierInvoiceDe,
  supplierInvoiceEn,
} from './supplier-invoice-messages';
import { releaseUpdateDe, releaseUpdateEn } from './release-update-messages';
import { mailDe, mailEn } from './mail-messages';
import { mailWorkDe, mailWorkEn } from './mail-work-messages';
import { articleVersionDe, articleVersionEn } from './article-version-messages';
import {
  priceDevelopmentDe,
  priceDevelopmentEn,
} from './price-development-messages';
import { deliveredUnitDe, deliveredUnitEn } from './delivered-unit-messages';
import {
  orderPurchasingDe,
  orderPurchasingEn,
} from './order-purchasing-messages';
import { orderShippingDe, orderShippingEn } from './order-shipping-messages';
import {
  workspaceAssistantDe,
  workspaceAssistantEn,
} from './workspace-assistant-messages';
import {
  assistantPackageDe,
  assistantPackageEn,
} from './assistant-package-messages';
import { logsV2De, logsV2En } from './diagnostic-logs-v2-messages';
import { runtimeV2De, runtimeV2En } from './runtime-v2-messages';
import { stockCountDe, stockCountEn } from './stock-count-messages';
import { flowDe, flowEn } from './flow-messages';
import { serviceLineDe, serviceLineEn } from './service-line-messages';
import { orderRemainderDe, orderRemainderEn } from './order-remainder-messages';
import { deliveryDateDe, deliveryDateEn } from './delivery-date-messages';
import {
  stockCorrectionDe,
  stockCorrectionEn,
} from './stock-correction-messages';
import {
  articleCommercialDe,
  articleCommercialEn,
} from './article-commercial-messages';
import { orderConfirmDe, orderConfirmEn } from './order-confirm-messages';

const en = {
  ...controlsEn,
  ...articleNewEn,
  ...recordNewEn,
  ...assistantSheetEn,
  ...refusalEn,
  ...pagePatternsEn,
  ...bomExplorerEn,
  ...stockRunEn,
  ...assemblyEn,
  ...mcpEn,
  ...workingTimeEn,
  ...workloadEn,
  ...aiModelsEn,
  ...companyProfileEn,
  ...tagsEn,
  ...masterDataImportEn,
  ...stockCorrectionEn,
  ...flowEn,
  ...serviceLineEn,
  ...orderRemainderEn,
  ...orderCostsEn,
  ...taxCaseEn,
  ...deliveryDateEn,
  ...administrationEn,
  ...accessEn,
  ...notificationsEn,
  ...purchaseDirectoryEn,
  ...goodsReceiptEn,
  ...shelfEn,
  ...warehouseEn,
  ...kanbanEn,
  ...calculationEn,
  ...quotationEn,
  ...navigatorEn,
  ...partnerFileEn,
  ...partnerNotesEn,
  ...partnerPageEn,
  ...supplyEn,
  ...measuredEn,
  ...salesOrderEn,
  ...recordFileEn,
  ...workspaceTasksEn,
  ...workspaceTodayEn,
  ...salesInvoiceEn,
  ...salesBillingEn,
  ...serviceInvoiceEn,
  ...supplierInvoiceEn,
  ...openItemsEn,
  ...orderPurchasingEn,
  ...releaseUpdateEn,
  ...mailEn,
  ...mailWorkEn,
  ...articleVersionEn,
  ...priceDevelopmentEn,
  ...deliveredUnitEn,
  printLabel: 'Label',
  printLabelDenied: 'You may not print this label.',
  printLabelFailed: 'The label could not be loaded. Try again.',
  ...orderShippingEn,
  ...workspaceAssistantEn,
  ...assistantPackageEn,
  ...logsV2En,
  ...runtimeV2En,
  ...stockCountEn,
  ...articleCommercialEn,
  ...orderConfirmEn,
  ...classificationEn,
  ...classificationHelpEn,
  ...articleUnitRolesEn,
  ...pimEn,
  ...documentsEn,
  ...documentsInboxEn,
  ...articleStructureEn,
  bomReadGrant: 'You may not see BOMs in this company.',
  bomComponentInvalid:
    'Enter up to 1,000,000: whole pieces, or at most three decimals for metres, kilograms and the like.',
  bomDuplicate:
    'That article no. and revision are already in use. Nothing was changed.',
  bomRejected:
    'This was not accepted. Check the articles, revisions and quantities, and that no assembly contains itself.',
  bomUnknown:
    'The answer was lost. Check whether the BOM was saved before you save it again.',
  bomReadMissing: 'There is no BOM for this article no. and revision.',
  bomDenied: 'You may not see or change these BOMs, or your session expired.',
  quoteCurrency: 'Currency',
  quoteBasis: 'Price basis (per)',
  priceBasisMeaning:
    'The price basis is how many of the price unit the quoted amount pays for. It can differ from the quantity you want to buy.',
  priceBasisExample:
    'Example: For EUR 45 per 100 pieces, enter 45 as the price amount, EUR as the currency, 100 as the basis and EA as the price unit.',
  quoteCurrencyMeaning:
    'Use the currency of the supplier’s quote. Currencies are not converted.',
  quoteCurrencyExample: 'Example: EUR means euros; USD means US dollars.',
  manualPurchaseGuide: 'Manual purchase draft guide',
  manualPurchaseGuidePreview:
    'Preview checks the requested whole-piece quantity and, where available, looks up the article. A description without an article stays unverified. Preview creates no draft.',
  manualPurchaseGuideSave:
    'Save draft records an internal purchase request for review. It does not record a supplier quote, approve spending, place an order or receive stock. Reopen reads the saved draft in the same scope.',
  manualPurchasePiecesHint:
    'Pieces (EA), a whole number up to 999,999. Empty means 1.',
  supplierConfirmationSameDay: 'Same day',
  supplierConfirmationOneDayLater: '1 day later',
  supplierConfirmationOneDayEarlier: '1 day earlier',
  supplierConfirmationDaysLater: '{days} days later',
  supplierConfirmationDaysEarlier: '{days} days earlier',
  manualPurchaseTitle: 'Prepare a purchase draft',
  manualPurchaseIntro:
    'Write down what you need and check the preview. Supplier and price follow later.',
  manualPurchaseInput: 'Purchase request',
  manualPurchasePrompt: 'Describe what you need to buy',
  manualPurchaseHint:
    'Article name, article number or your own description. Without a matching article the text is saved as an unverified description.',
  manualPurchaseDescription: 'Description',
  manualPurchasePieces: 'Number of pieces',
  manualPurchaseQuantity: 'Quantity',
  manualPurchaseUnit: 'Unit',
  manualPurchasePrice: 'Unit price',
  manualPurchaseSource: 'Source reference',
  manualPurchaseArticle: 'Matched article',
  manualPurchasePreview: 'Preview request',
  manualPurchaseReview: 'Review purchase draft',
  manualPurchaseReviewReady: 'Review the interpreted request before saving.',
  manualPurchaseDenied:
    'This action requires permission in the selected organization.',
  manualPurchaseSignInRequired: 'Sign in to open this purchase draft.',
  manualPurchasePreviewing: 'Interpreting the request …',
  manualPurchaseSaving: 'Saving the draft …',
  manualPurchaseOpening: 'Opening the draft …',
  manualPurchaseUnavailable: 'The service is unavailable. Try again.',
  manualPurchaseInputInvalid:
    'Check the request format and enter a whole quantity from 1 to 999999.',
  manualPurchaseAmbiguous: 'Several articles match. Select one to preview it.',
  manualPurchaseMore: 'Only the first five matching articles are shown.',
  manualPurchaseNoMatch:
    'No matching article in this organization. Check the exact name or use an unverified description.',
  manualPurchaseUnverified: 'This description has no verified article match.',
  manualPurchaseUnresolved: 'Supplier and unit price are unresolved.',
  manualPurchaseNonBinding:
    'Saving creates a draft only. It does not place an order.',
  manualPurchaseSave: 'Save draft',
  manualPurchaseRetrySave: 'Retry the same save',
  manualPurchaseUncertain:
    'The save could not be confirmed. Retry the same save to avoid creating a duplicate.',
  manualPurchaseConflict:
    'The draft conflicts with an existing save. Review a new preview before saving.',
  manualPurchaseRejected:
    'The draft was rejected. Check your request and preview again.',
  manualPurchaseSaved: 'Draft saved.',
  manualPurchaseOpened: 'Draft opened.',
  manualPurchaseSavedTitle: 'Saved purchase draft',
  manualPurchaseDetails: 'Draft details',
  manualPurchaseSavedNonBinding:
    'This draft is non-binding. No purchase order was placed by saving it.',
  manualPurchaseId: 'Draft ID',
  manualPurchaseMissing: 'Still open',
  manualPurchaseRecord: 'Record',
  manualPurchaseNotFound:
    'No draft was found for this ID in the selected organization.',
  manualPurchaseReopen: 'Open saved draft',
  manualPurchaseRetryOpen: 'Retry opening draft',
  manualPurchaseScopeChanged:
    'Access changed. Open the draft again to check it in the current organization.',
  manualPurchaseNew: 'Prepare another draft',
  articleSearch: 'Article search',
  articleNameSearch: 'Find articles by name',
  articleSearchSubmit: 'Search',
  articleSearchResults: 'Search results',
  articleSearchUseWorkspace: 'Enter your search in the Workspace input above.',
  articleSearchPending: 'Searching …',
  articleSearchFound: 'Matching articles',
  articleSearchEmpty: 'No matching articles in this organization.',
  articleSearchDenied:
    'You do not have permission to search articles in this company.',
  articleSearchUnavailable: 'Article search unavailable. Try again.',
  articleSearchFilter: 'Interpreted filter',
  articleSearchValue: 'Value',
  articleSearchScope: 'Organization',
  articleSearchMore:
    'More matches exist. There is no next page; search by exact article no. to narrow the results.',
  articleContinuationOrigin: 'Exact-name search',
  articleFollowUp: 'Follow-up',
  articleFollowUpHint:
    'Use “Only article no. NM-1000” with a displayed article no.',
  articleFollowUpSubmit: 'Run follow-up',
  articleSelectSku: 'Choose a displayed article no.',
  articleSelectPlaceholder: 'Select an article no.',
  articleSelectionSubmit: 'Check selected article no.',
  articleContinuationClear: 'Clear search context',
  articleContinuationChoose:
    'Several articles match. Choose one by article no.',
  articleContinuationPending: 'Checking the selected article …',
  articleContinuationConfirmed: 'Article selected.',
  articleContinuationUnsupported:
    'Use “Only article no. NM-1000” or choose a displayed article no.',
  articleContinuationUnshown:
    'That article no. was not displayed. Search for it separately.',
  articleContinuationStale:
    'The selected article changed or is no longer available. Search again.',
  articleContinuationExpired: 'The search context expired. Search again.',
  administration: 'Administration',
  platformContext: 'Platform operations',
  healthIntro:
    'Observe the actual readiness of configured applications. These readings are not container states or logs.',
  applicationHealth: 'Application health',
  modelCapabilities: 'Optional model capabilities',
  modelCapabilitiesIntro:
    'Registry reports its local configuration and whether an adapter can be called locally at the time of the check. It does not contact the provider or verify end-to-end availability.',
  modelClassicSearch: 'Classic business search works without AI.',
  modelCheckStatus: 'Check model status',
  modelStatusIdle: 'Model status has not been checked in this view.',
  modelStatusLoading: 'Checking model status…',
  modelStatusDenied: 'Access denied to model status.',
  modelStatusUnavailable:
    'Model status is currently unavailable. Try checking again later.',
  modelChat: 'Chat (fast route)',
  modelWorkspaceAssistant: 'Assistant',
  modelUnknown: 'Unknown — no usable capability report',
  modelUsableLocally: 'Configured and locally usable',
  modelNotConfigured: 'Not configured',
  modelConfiguredUnusable: 'Configured but unusable',
  modelReasonDisabled: 'the models are switched off',
  modelReasonUnrouted: 'no model is chosen',
  modelReasonPolicy: 'the choice of models is invalid',
  modelReasonMissingProfile: 'the chosen model does not exist any more',
  modelReasonUnsupportedCapability: 'the model cannot do this',
  modelReasonInvalidProvider: 'the settings of the provider are invalid',
  modelReasonInvalidSecret: 'the access key is invalid',
  modelReasonInvalidTrustAnchor: 'the certificate for the provider is invalid',
  modelReasonUnknown: 'unknown reason',
  healthObservedAt: 'Observed at',
  healthService: 'Service',
  healthReadiness: 'Readiness',
  healthReady: 'Ready',
  healthUnready: 'Unready',
  healthUnreachable: 'Not responding',
  jetstreamCounters: 'JetStream counters',
  jetstreamInventorySales: 'Sales orders to Inventory',
  jetstreamInventoryPurchases: 'Purchase orders to Inventory',
  jetstreamProcurementReceipts: 'Goods receipts to Purchasing',
  jetstreamSalesShipments: 'Shipments to Sales',
  jetstreamMessages: 'Stored messages',
  jetstreamBytes: 'Stored bytes',
  jetstreamPending: 'Awaiting delivery',
  jetstreamAckPending: 'Awaiting acknowledgement',
  jetstreamRedelivered: 'Redelivered messages',
  jetstreamNotObserved: 'No current observation',
  relayHeartbeat: 'Article changes to other areas',
  relayHeartbeatIntro:
    'Shows when the service that passes article changes on to Sales, Purchasing and the Warehouse last reported. It says nothing about whether the other services are ready.',
  relayHeartbeatWaiting: 'Waiting for the first report',
  relayHeartbeatFresh: 'Reported recently',
  relayHeartbeatStale: 'Report overdue',
  relayHeartbeatDisabled: 'Reports switched off',
  relayHeartbeatUnavailable: 'Reports could not be read',
  relayHeartbeatInterval: 'Reports every (seconds)',
  relayHeartbeatInstance: 'Reporting instance',
  relayHeartbeatAge: 'Seconds since the last report',
  runtimeObservedAt: 'Runtime scan observed at',
  runtimeExpiresAt: 'Runtime scan expires at',
  diagnosticsMasterData: 'Master data',
  diagnosticsArticleRelay: 'Article change delivery',
  logsIntro:
    'Only reviewed diagnostic events from the optional log source are shown, not raw logs.',
  salesOrders: 'Sales orders',
  salesIntro: 'Find, save and confirm customer orders.',
  salesReadRequired: 'You may not see sales orders in this company.',
  salesListSignIn: 'Sign in through Workspace access to find sales orders.',
  salesSaveDraft: 'Save draft',
  salesSavedOrders: 'Saved orders',
  salesOpenOrder: 'Open saved order',
  salesOpenConfirmedOrder: 'Open confirmed order',
  salesOrderDetail: 'Customer order',
  salesNavigation: 'Sales order navigation',
  salesOrderDetailIntro:
    'Read the saved customer, line and price from Sales. Opening this link does not change the order.',
  salesOrderId: 'Technical order ID',
  salesCustomerId: 'Technical customer ID',
  salesCustomerCode: 'Customer code',
  salesOrderNumber: 'Order number',
  salesUnnumberedDraft: 'Draft order',
  salesUnnumberedLegacy: 'Legacy order · no order number',
  salesNumberUnavailable: 'Order number unavailable',
  salesSearchField: 'Search orders by',
  salesBrowseOrders: 'Browse all orders',
  salesRetryList: 'Retry order list',
  salesInvalidSearch:
    'This is not a valid value for the selected search field.',
  salesNoMatches:
    'No orders match this reference in the selected organization.',
  salesAmbiguousNumber:
    'More than one order has this number. Search by something else to find the right one.',
  salesCustomerDiscovery: 'Customer name or code',
  chooseSupplier: 'Choose supplier',
  chooseCustomer: 'Choose customer',
  salesCustomerRefine:
    'More customers match. Narrow the name or code if needed.',
  salesNoCustomers: 'No matching customers.',
  salesCustomerDenied: 'Customer lookup is denied in this organization.',
  salesWriteDenied: 'You have no permission for this in this company.',
  salesWorkspaceGoal: 'Find sales orders',
  salesUnitPrice: 'Price per unit',
  /** After a price or a price label, in a company whose prices include VAT. */
  inclVat: 'incl. VAT',
  salesOrderSignIn: 'Sign in through Workspace access to open this order.',
  salesOrderMissing:
    'No matching order was found in the selected organization.',
  salesOrderUnavailable: 'The order could not be loaded. Try again.',
  salesRetryOrder: 'Read order again',
  salesOrderGuide: 'Help with saved customer orders',
  salesOrderGuideStatus:
    'A draft records the proposed terms. Confirmation commits those terms; it does not prove stock is reserved or shipped. Review and confirm a draft separately in Sales orders if you have permission.',
  tableScrollHint:
    'Scroll sideways for more columns. Use the arrow keys when the table region is focused.',
  salesOrderTotal: 'Order total',
  salesOrderLine: 'Order line',
  salesNoOrders: 'No orders in this organization.',
  salesOrderStatus: 'Status',
  salesActions: 'Actions',
  salesStatusDraft: 'Draft',
  salesStatusConfirmed: 'Confirmed',
  salesReviewConfirmation: 'Review confirmation',
  salesConfirmationHelp:
    'Confirmation commits the saved commercial terms. Check the reservation separately for available stock.',
  salesConfirm: 'Confirm order',
  salesCancelReview: 'Cancel review',
  salesConfirmationSaved:
    'Order confirmed. Check the reservation for the Inventory outcome.',
  salesConfirmationStale:
    'The order no longer matches this draft. Reopen Sales to see its current status.',
  reservationLink: 'Check reservation',
  reservationIntro:
    'Inventory reserves eligible finished stock. An outstanding quantity is not a purchase or shipment commitment.',
  reservationDenied:
    'You do not have permission to read reservations in this organization.',
  reservationRequested: 'Still needed',
  reservationReserved: 'Reserved',
  reservationOutstanding: 'Outstanding',
  reservationWarehouse: 'Warehouse ID',
  reservationEvent: 'Source event ID',
  reservationTrace: 'Inventory trace',
  reservationMissing: 'No reservation has been recorded for this line yet.',
  reservationRefresh: 'Refresh reservation',
  stepByName: 'by {name}',
  stepByYou: 'by you',
  stepByOther: 'by another user',
  purchaseOrderId: 'Purchase order ID',
  purchaseDenied: 'Purchase order access was denied or your session expired.',
  receiptId: 'Receipt ID',
  salesInvalid:
    'Choose an eligible customer and article and enter 1–1,000,000 whole pieces.',
  partners: 'Business partners',
  partnersIntro:
    'Browse or find customers and suppliers in the selected organization.',
  partnerGrantRequired: 'You may not see business partners in this company.',
  partnerSignInRequired:
    'Sign in to browse business partners in your organization.',
  partnerRole: 'Role',
  customer: 'Customer',
  supplier: 'Supplier',
  allPartners: 'All partners',
  partnerCode: 'Partner code',
  deliveryAddress: 'Delivery address',
  paymentDays: 'Payment term in days',
  nextPage: 'Next page',
  noPartners: 'No partners match this filter.',
  partnerCatalog: 'Partner catalog',
  partnerSearch: 'Partner code or name',
  partnerSearchInvalid: 'Enter a partner code or name (1–120 characters).',
  partnerSearchEmpty:
    'No matching partners for this filter in the selected organization.',
  partnerSearchFound: 'Matching partners are shown below.',
  partnerSearchTruncated:
    'Results are incomplete. Refine the code or name to narrow the search.',
  partnerSearchRetry: 'Retry partner search',
  partnerPrevious: 'Previous page',
  partnerRetry: 'Retry partner list',
  partnerUnavailable:
    'Master Data could not provide business partners. Try again later.',
  partnerCatalogUnsupported:
    'This search or sort is unavailable. Try browsing by partner code, or choose one role for a limited lookup.',
  partnerLegacySearch:
    'This service offers only a limited lookup in its default order, without more pages or sorting.',
  partnerEdit: 'Edit partner details',
  partnerSave: 'Save partner',
  partnerReload: 'Reload partner',
  partnerCreateInvalid:
    'The partner code may hold only A–Z, digits and hyphens.',
  partnerCodeConflict:
    'This partner code is already registered. Find it in the catalog before trying a different code.',
  partnerCreateUncertain:
    'The answer was lost. Search for the code before you create the partner again.',
  partnerWriteDenied: 'You may not make this change in this company.',
  partnerWriteUnsupported:
    'This change is not possible, or the partner is no longer in this company.',
  partnerEditInvalid:
    'Master Data did not accept these details. Check them and try again.',
  partnerEditStale:
    'Someone else changed this partner. Check the details before you change them again.',
  partnerEditUnverified:
    'The answer was lost. Check the partner before you change it again.',
  partnerEditSaved: 'Partner saved.',
  partnerGoal: 'Browse business partners',
  partnerDetail: 'Business partner',
  partnerContactName: 'Contact',
  partnerContactNone: 'No contact person',
  partnerTermsDefaults:
    'Leave a field empty for the company default: 30 days, EUR and the language of the billing country.',
  partnerCurrency: 'Currency',
  partnerBilling: 'Billing address',
  partnerGuide: 'Business partner guide',
  partnerGuideBrowse:
    'Browse the selected organization or enter a code or name, such as NM-SUP. Choose Customer or Supplier to narrow the results.',
  partnerGuideSearchLimit:
    'Use Next page to continue in the selected order. Older services may only offer a limited lookup. Back to browsing clears the search and keeps the selected role.',
  partnerGuideReturn:
    'Open a partner code to read its profile. If you opened it from a filtered catalog, the Business partners link above the profile returns to the same company, organization and role filter without repeating your search.',
  partnerRoleMeaning:
    'You sell to a customer and buy from a supplier. A partner can have both roles.',
  partnerRoleExample:
    'Example: A company can buy spare parts from you and supply packaging to you.',
  paymentDaysMeaning:
    'The payment period recorded on the partner profile, in days.',
  paymentDaysExample:
    'Example: A value of 30 means a 30-day payment period. Check the invoice for its actual due date.',
  partnerProfileMissing:
    'No payment terms are recorded. “Edit partner details” adds them once an address is recorded.',
  partnerAddressesMissing: 'No billing or delivery address is recorded.',
  partnerNotFound:
    'No partner with this ID was found in the selected organization.',
  signIn: 'Sign in with Keycloak',
  signOut: 'Sign out',
  signInFailed: 'Sign-in failed. Start again from the access page.',
  signInNoRole:
    'Your account has no role yet, so there is nothing you may open. Ask your administrator for a role, then sign in again.',
  workspaceAccess: 'Workspace access',
  workspaceSignInHint:
    'Use your organization’s account. After signing in, check your company and organization. Sign out before switching accounts.',
  signInUnavailable: 'Sign-in is unavailable. Contact your administrator.',
  signInUnreachable:
    'Sign-in cannot be reached right now. Try again in a moment; if it stays like this, contact your administrator.',
  signInRetry: 'Try again',
  selectScope: 'Company and organization',
  shellScopeCompany: 'Company',
  manufacturing: 'Manufacturing',
  planningProduct: 'Article and version',
  salesArticleVersion: 'Article and version',
  planningPieces: 'Pieces',
  structure: 'Bill of materials',
  grossMaterials: 'Bought parts',
  skip: 'Skip to content',
  scope: 'No company selected',
  returnToRequestedView: 'Return to the requested view',
  recordScopeSelect:
    'This link belongs to another company. Select it above to open it.',
  recordScopeDenied:
    'This link belongs to a company where you may not open this.',
  shellSettings: 'Personal settings',
  accountAccess: 'Your access here',
  termExplain: 'Explain term',
  insightAvailable: 'Available',
  insightWarehousesShort: 'warehouses',
  articleFacts: 'Key facts',
  articleSections: 'Article sections',
  articleOverview: 'Overview',
  articleVersionsHistoryTab: 'Versions and history',
  articleHistory: 'History',
  articleHistoryIntro:
    'Every lifecycle and policy change keeps its before and after state, time and reason. Name changes raise the revision.',
  articleHistoryEmpty: 'No lifecycle or policy changes have been recorded.',
  articleHistoryWhen: 'When',
  articleHistoryChange: 'Change',
  articleHistoryReason: 'Reason',
  articleHistoryMore: 'Show older changes',
  articleHistoryPolicy: 'Standard references changed',
  catalogColumns: 'Columns',
  catalogColumnsReset: 'Default view',
  columnsLocal:
    'Your columns could not be saved. Open the list again to try once more.',
  columnsConflict:
    'Your columns changed on another device. The latest view is loaded. Please repeat your change.',
  catalogAssemblyFilter: 'Assembly or part',
  catalogAssemblies: 'Assemblies',
  catalogParts: 'Single parts',
  catalogAssembliesUnread: 'The assemblies could not be read. Try again.',
  catalogStatus: 'Status',
  catalogCategory: 'Category',
  stockAges: 'Stock age',
  stockAgesReadRequired:
    'Your role does not include stock and its postings in this organization.',
  stockAgesUnavailable:
    'Stock age is not available right now. Please try again.',
  stockAgesView: 'View',
  stockAgesSlow: 'Slow movers',
  stockAgesOld: 'Longest in stock',
  stockAgesPeriod: 'Period',
  stockAgesAll: 'All',
  stockAgesFrom: 'from {days} days',
  stockAgesOnHand: 'In stock',
  stockAgesIdle: 'Without an issue for',
  stockAgesLastIssue: 'Last issue',
  stockAgesNever: 'never',
  stockAgesSince: 'In stock since',
  stockAgesAtLeast: '{date} or earlier',
  stockAgesUsed: 'Used in 12 months',
  stockAgesRecorded: 'recorded since {date}',
  stockAgesRange: 'Lasts for',
  stockAgesBelowMonth: 'less than a month',
  stockAgesMonth: 'about 1 month',
  stockAgesMonths: 'about {months} months',
  stockAgesDay: '{days} day',
  stockAgesDays: '{days} days',
  stockAgesUnknown: 'not recorded',
  stockAgesMore: 'Only the first {count} articles are shown.',
  stockAgesEmpty: 'Nothing here: no article in stock has been lying that long.',
  articleUsedIn: 'Used in',
  articleUsedInNone: 'no bill of materials',
  articleUsedInOne: '1 bill of materials',
  articleUsedInMany: '{count} bills of materials',
  catalogue: 'Product catalogue',
  catalogueLeave: 'Back to the list',
  catalogueClasses: 'Categories',
  catalogueEmpty:
    'No article has a category yet. Assign one on the page of an article.',
  catalogueArticle: '{count} article',
  catalogueArticles: '{count} articles',
  catalogueNextBy: 'Narrow by',
  catalogueOrder: 'Order of characteristics',
  catalogueOrderHelp:
    'The first characteristics show in the article list and come first in the filters. Without an order of your own, those come first that tell the articles apart best.',
  catalogueUp: 'Move up',
  catalogueDown: 'Move down',
  catalogueOrderSave: 'Save order',
  catalogueOrderReset: 'Order automatically',
  catalogueOrderDenied:
    'Your role does not include changing characteristics in this organization.',
  catalogueOrderFailed: 'The order was not saved. Please try again.',
  catalogMoreCategories: 'Load more categories…',
  catalogCategoriesUnavailable:
    'Could not load all categories. Reload the page to try again.',
  catalogImages: 'Images',
  insightOrdered: 'Still to come',
  articleDeliveryTime: 'Delivery takes',
  articleDeliveryRange: '{from} to {to}',
  daysOne: '1 day',
  daysMany: '{days} days',
  insightLastPrice: 'Last purchase price',
  insightOrder: 'open purchase order',
  insightOrders: 'open purchase orders',
  termBom: 'BOM (bill of materials)',
  termBomMeaning:
    'The list of components and quantities needed to build one assembly.',
  termBomExample:
    'Example: one lift column needs 1 motor, 2 guide rails and 8 screws.',
  termEffectivityMeaning:
    'The period in which a BOM revision is valid for planning.',
  termEffectivityExample:
    'Example: revision B is valid from 1 March; earlier dates still use revision A.',
  termGross: 'Gross requirement',
  termGrossMeaning:
    'All components needed for a quantity, before stock and open orders are taken into account.',
  termGrossExample:
    'Example: 10 lift columns need 80 screws, even if 50 are in stock.',
  termReservation: 'Reservation',
  termReservationMeaning:
    'Stock that Inventory holds for a confirmed order line so it is not used elsewhere.',
  termReservationExample:
    'Example: 4 of 6 pieces are reserved; 2 pieces are still missing.',
  termKanban: 'Kanban',
  termKanbanMeaning:
    'Refilling a bin when a container becomes empty, instead of planning each movement.',
  termKanbanExample:
    'Example: the empty screw box at the line triggers moving one full box from the store.',
  termLocation: 'Location (bin)',
  termLocationMeaning: 'A place inside a warehouse where stock is kept.',
  termLocationExample: 'Example: shelf A-03 in the central store.',
  termIssuedOrder: 'Issued purchase order',
  termIssuedOrderMeaning:
    'An order that was sent to a supplier; drafts are not issued orders.',
  termIssuedOrderExample:
    'Example: PO-00000012 for 500 screws, confirmed for delivery on 20 March.',
  termShortage: 'Shortage',
  termShortageMeaning:
    'The part of a requirement that stock and reservations could not cover.',
  termShortageExample: 'Example: 80 screws needed, 50 reserved, 30 short.',
  warehouseGuidePurpose:
    'Warehouses show where stock is kept and what is reserved for orders.',
  warehouseGuideWork:
    'Open a warehouse to see its locations, stock and movements. Changes are only offered where your access allows them.',
  kanbanGuidePurpose:
    'Kanban signals that a container is empty and moves one full container to the managed bin.',
  kanbanGuideWork:
    'A refill moves stock between bins; it does not record consumption.',
  bomGuidePurpose:
    'The BOM Explorer shows what an assembly is made of and where a component is used.',
  bomGuideWork:
    'Search by article no. or name in the central search. Open a revision for its structure, or use Where used to see affected assemblies.',
  purchaseDirectoryGuidePurpose:
    'Check issued purchase orders for this organization. An overdue order can also be awaiting supplier confirmation.',
  purchaseDirectoryGuideWork:
    'Use the central search to find an order by number, supplier or article no. Remove the active filter above the results to return to the full list.',
  salesListGuidePurpose:
    'Review saved drafts and confirmed orders. Choose New order to enter one.',
  salesListGuideWork:
    'Use the central search to find an order by customer, order number or article no. Open a confirmed order to check reservations for each line.',
  warehouseGuide: 'About warehouses',
  kanbanGuide: 'About Kanban',
  bomGuide: 'About BOMs',
  purchaseDirectoryGuide: 'About purchase orders',
  salesListGuide: 'About sales orders',
  accountAccessView: 'View',
  accountAccessChange: 'View and change',
  shellMenu: 'Menu',
  shellModuleEntries: 'Sub-areas of {module}',
  simulationBadge: 'Simulation',
  shellSimulation: 'Simulation · Scenario settings (new tab)',
  shellSignedIn: 'Signed in',
  shellAccessExpiring: 'Sign-in access needs renewal soon.',
  shellAccessExpired: 'Sign in again to continue.',
  shellAccessRenewalRequired: 'Renew sign-in access to continue.',
  shellRenewAccess: 'Renew sign-in access',
  shellWorkspaceGoal: 'Workspace goal',
  searchShortcut: 'Ctrl K',
  shellCollapseRail: 'Collapse module labels',
  shellExpandRail: 'Expand module labels',
  buildDetails: 'Build details',
  buildCommit: 'Build',
  buildTime: 'Built on',
  buildUnknown: 'Unknown',
  versionRelease: 'Release',
  versionReload: 'Reload',
  versionReloadHint: 'Updated. Reload the page to use the new version.',
  versionComponent: 'Component',
  versionDiffers: 'differs from release',
  versionUpdateAvailable: 'Update available:',
  versionOpenSystem: 'Administration → System',
  versionWhatsNew: "What's new",
  versionNoChanges: 'No user-visible changes.',
  versionBuildsNotReported: 'Service builds are not reported right now.',
  versionBuildsHostAgent:
    'Service builds are reported once the host agent (nabsctl agent) answers.',
  versionWorkspaceUi: 'Workspace UI',
  versionDiagnostics: 'Diagnostics',
  versionRegistry: 'Registry',
  versionDocuments: 'Documents',
  versionSales: 'Sales',
  versionProcurement: 'Purchasing',
  versionInventory: 'Inventory',
  versionBackend: 'Backend',
  shellHealthRestricted: 'System health: ask an administrator for access',
  shellHealthLoading: 'Application checks: loading',
  shellHealthDenied: 'Application checks: access denied',
  shellHealthUnavailable: 'Application checks: unavailable',
  shellHealthUnknown: 'Application checks: no probe results',
  shellHealthStale: 'Application checks: stale',
  shellHealthReady: 'Application checks: ready',
  shellHealthWarning: 'Application checks: warning',
  shellRelayWarning: 'Article changes are reaching other areas late',
  shellStatusDetails: 'Status details',
  shellNotifications: 'Notifications',
  shellClose: 'Close',
  language: 'Language',
  theme: 'Theme',
  density: 'Density',
  systemTheme: 'System theme',
  lightTheme: 'Light theme',
  darkTheme: 'Dark theme',
  comfortable: 'Comfortable',
  compact: 'Compact',
  modules: 'Modules',
  navigation: 'Module navigation',
  help: 'View help',
  pageSettings: 'Page settings',
  pageTools: 'Settings and help',
  hidePageTools: 'Hide settings and help',
  showPageTools: 'Show settings and help',
  close: 'Close panel',
  breadcrumbs: 'Breadcrumbs',
  catalog: 'Catalog',
  workspace: 'Workspace',
  workspaceGoalLabel: 'What do you want to do?',
  workspaceGoalPlaceholder: 'Search or enter a goal',
  searchBack: 'Back',
  searchLeaveScope: 'Search everywhere instead',
  searchFollowUp: 'Ask the assistant…',
  assistantTitle: 'Assistant',
  assistantSend: 'Send',
  assistantYou: 'You',
  searchPagePlaceholder: 'Search this page or ask anything',
  searchFilterPage: 'Filter this page by',
  searchMore: 'more',
  searchAllArticles: 'Show all articles for “{text}”',
  searchAllPartners: 'Show all partners for “{text}”',
  searchOnThisPage: 'On this page',
  searchPageFor: 'Search for',
  searchActions: 'Actions',
  searchAsk: 'Ask',
  searchAskAssistant: 'Ask the assistant: “{text}”',
  searchArticle: 'Article',
  searchOpen: 'Open',
  searchKeysSelect: 'select',
  searchKeysOpen: 'open',
  searchKeysAsk: 'ask assistant',
  searchVerifiedScope: 'Only records of your company',
  searchHomeTitle: 'What do you need?',
  greetingMorning: 'Good morning',
  greetingAfternoon: 'Good afternoon',
  greetingEvening: 'Good evening',
  attentionToday: 'At a glance',
  attentionUnconfirmed: 'Purchase orders awaiting supplier confirmation',
  attentionQuotations: 'Quotations expiring within 7 days',
  attentionReorder: 'Articles to reorder',
  attentionRelease: 'Update available',
  attentionServiceUpdates: 'Services with an update',
  attentionChecks: 'Application checks not ready',
  attentionNothing: 'Nothing needs your attention right now.',
  attentionFailed: 'Some counts could not be loaded.',
  attentionRetry: 'Try again',
  recentRecords: 'Recently opened',
  frequentSearch: 'Frequently used',
  resetFrequentSearch: 'Reset frequently used suggestions',
  reuseSearch: 'Search again',
  rankingCadence: 'Reorder search suggestions with AI',
  rankingOff: 'Off',
  rankingDaily: 'Daily',
  rankingWeekly: 'Weekly',
  rankingFailed: 'Could not verify the search schedule. Read it again.',
  rankingDenied: 'Check your access to search settings in this organization.',
  rankingConflict:
    'Your schedule changed elsewhere. Read it again before saving.',
  pinRecord: 'Add to favorites for this session',
  unpinRecord: 'Remove from favorites',
  searchHomeRecent: 'Recent searches',
  workspaceConversation: 'Workspace conversation',
  workspaceHistoryOpened: 'Opened in Workspace.',
  workspaceHistoryAssistAnswered: 'Assistance returned a result.',
  articleIdentityMismatch: 'The service returned a different article.',
  workspaceAiUnavailable:
    'The assistant is not available here. Search and navigation still work.',
  assistantCancel: 'Cancel question',
  assistantCancelled: 'Question cancelled.',
  assistantClear: 'Clear conversation',
  assistantRecentGoals: 'Recent searches and goals',
  assistantCleared: 'Conversation cleared.',
  assistantLoading: 'Looking for an answer…',
  assistantWorking: 'Working on your question',
  assistantSlow: 'Taking a little longer …',
  assistantStepSearchArticles: 'Searching articles',
  assistantStepSearchArticlesDone: 'Articles searched',
  assistantStepSearchPartners: 'Searching business partners',
  assistantStepSearchPartnersDone: 'Business partners searched',
  assistantStepReadDocuments: 'Reading documents',
  assistantStepReadDocumentsDone: 'Documents read',
  assistantStepReadOrders: 'Reading orders',
  assistantStepReadOrdersDone: 'Orders read',
  assistantStepReadStock: 'Checking stock',
  assistantStepReadStockDone: 'Stock checked',
  assistantStepReadPurchases: 'Reading purchase orders',
  assistantStepReadPurchasesDone: 'Purchase orders read',
  assistantStepPrepareProposal: 'Preparing a proposal',
  assistantStepPrepareProposalDone: 'Proposal prepared',
  assistantStepOther: 'Checking further data',
  assistantStepOtherDone: 'Further data checked',
  assistantStepCount: '{count} found',
  assistantStepsTaken: 'Steps taken ({count})',
  assistantTableCaption: 'Result with {count} rows',
  assistantTableSingle: 'Result with one row',
  assistantTableShown: 'Showing {shown} of {total}.',
  assistantTableYes: 'yes',
  assistantTableNo: 'no',
  assistantTableMore: 'Show {count} more',
  assistantCopyCustomerText: 'Copy customer text',
  assistantCopied: 'Copied.',
  assistantCopyFailed: 'Copying did not work. Select the text instead.',
  assistantExamples: 'You can ask or say instead:',
  assistantInputInvalid: 'Please ask in at most about 500 characters.',
  assistantUnsupported:
    'I cannot help with this yet. Ask it differently or use the search.',
  assistantArticleFilter: 'Please name the exact article number.',
  assistantDenied:
    'Access was refused. Sign in again or ask your administrator for the permission.',
  assistantMissing:
    'The assistant is not set up here. Your administrator can set it up.',
  assistantModelOff:
    'No AI model is switched on here. Your administrator can switch one on.',
  assistantUnavailable:
    'The assistant cannot be reached right now. Please ask again later.',
  assistantTimeout: 'The answer took too long. Please ask again.',
  assistantLimit:
    'That is too much for one answer. Please ask for less at once.',
  assistantBudget:
    'The AI budget for this month is used up. Questions about one record still work.',
  assistantBusy:
    'Many questions at once right now. Please ask again in a minute.',
  assistantInvalid: 'The assistant gave no usable answer. Please ask again.',
  streamInterrupted: 'The answer was interrupted. Please ask again.',
  assistantWithheld:
    'No answer could be confirmed from the data. Check the sources below.',
  assistantEvidenceMissing: 'Master data returned nothing for this lookup.',
  assistantEvidenceRejected: 'Master data refused this lookup.',
  assistantEvidenceLimited: 'Only part of the results is shown.',
  assistantNoMatch: 'No matching entries found.',
  articleCatalog: 'Article catalog',
  articleEdit: 'Edit',
  articleRenameInvalid: 'Enter a name of 1–120 characters.',
  articleRenameConflict:
    'The article has changed meanwhile. Load it again before you edit.',
  articleRenameUnverified:
    'It is not certain whether the change was saved. Load the article again before you edit.',
  catalogQuery: 'Search by article no. or name',
  catalogClear: 'Clear filters',
  applyFilters: 'Apply filters',
  additionalFilters: 'Additional filters',
  activeFilters: 'Active filters',
  removeFilter: 'Remove filter',
  extendedSearch: 'Extended Search',
  requiredField: 'Required',
  requiredMissingOne: '1 field still missing',
  requiredMissingMany: '{count} fields still missing',
  requiredMissingFocus: 'Go to the first missing field',
  searchAllTypes: 'All types',
  searchArticles: 'Articles',
  searchPartners: 'Business partners',
  searchResultsFor: 'Results for',
  searchMails: 'Mails',
  searchObjectType: 'Filter by object type',
  searchStartInHeader:
    'Enter a keyword or business reference in the Workspace search above.',
  searchInvalidLink: 'This search link is invalid. Start a new search above.',
  searchLocalOnly:
    'This phrase stays in the current search view and cannot be reopened from its link.',
  catalogInvalid:
    'This search does not work with these filters. Change or clear them.',
  catalogTruncated:
    'The result is limited. Refine the search to see other matches.',
  catalogEmpty: 'No matching articles in this company.',
  catalogSignIn: 'Sign in to see the articles.',
  catalogDenied:
    'You do not have permission to see the articles in this company.',
  catalogUnavailable: 'The articles could not be loaded. Try again.',
  catalogSort: 'Sort by',
  columnSort: 'Column sorting',
  moreActions: 'More actions',
  salesKeepOrder: 'Keep order',
  sortPageOnly: 'Sorting applies to this page.',
  sortAscending: 'Ascending',
  csvColumn: 'Column',
  sortDescending: 'Descending',
  catalogRelevance: 'Relevance',
  catalogLegacyOrder: 'Service order',
  catalogPageEmpty:
    'No results remain on this page. Go back or start a new search.',
  catalogPrevious: 'Previous page',
  catalogNext: 'Next page',
  catalogPage: 'Page',
  pageOf: 'of',
  perPage: 'Per page',
  workspaceWorkflowLinks: 'Workspace workflows',
  workspaceGoalEmpty: 'Enter a goal.',
  workspaceGoalMissingSku: 'Add the exact article no.',
  workspaceGoalMissingName: 'Add the exact article name.',
  stockUnit: 'Unit',
  stockRevision: 'Material revision',
  stockNoRevision: 'Unrevisioned',
  stockPhysical: 'Physical',
  stockHeld: 'Held',
  stockNotEvidenced: 'Unknown',
  stockDenied:
    'Inventory denied access to the selected warehouse in this organization.',
  stockOwnerUnavailable:
    'Inventory could not verify a fresh, consistent snapshot. Check again later.',
  stockLoading: 'Checking Inventory…',
  workspaceGoalClarify:
    'This request did not match a supported goal. Check the guidance below or use the navigation.',
  workspaceGoalDenied: 'You do not have permission for this in this company.',
  workspaceGoalNotOpened: 'The workspace could not open this goal. Try again.',
  masterData: 'Master data',
  products: 'Articles',
  productIntro:
    'Browse articles here, or use Workspace search above to find an article no. or name.',
  favorites: 'Favorites',
  productGuide: 'Article guide',
  scopeMeaning:
    'You see the records of the company and organization chosen at the top left. If a saved link belongs to another company, switch to it there.',
  guideLookup:
    'Type an article no. or part of a name into the central search (Ctrl K). On this page it filters the catalog; elsewhere it shows matching articles with a preview.',
  guideCatalogColumns:
    'Select a category to filter by its characteristics. In list settings, select the characteristics to show as columns for that category.',
  guideArticleSearchLimit:
    'An exact name search shows up to 5 matches, with no next page. If more matches exist, search by exact article no. to identify the article.',
  guideRegister:
    'Enter an internal article no. and a name people can recognize. Save article creates the article in Master Data; it does not set units or post inventory.',
  glossary: 'Glossary',
  skuMeaning: 'Your internal number for this article.',
  skuExample: 'Example: BOLT-08.',
  stockUnitMeaning:
    'The stock unit is the base unit for expressing stock quantities. Article unit settings, where enabled, define the unit and increment; saving those settings does not post inventory.',
  stockUnitExample: 'Example: EA for individual pieces.',
  purchaseUnitMeaning:
    'The purchasing unit is how a purchase quantity is expressed. In article unit settings it defaults to the stock unit unless a purchasing pack is configured.',
  purchaseUnitExample:
    'Example: With 12 pieces (EA) per case (CASE), 2 CASE are 24 EA.',
  revisionMeaning:
    'A revision identifies a version of a record or configuration.',
  revisionExample:
    'Example: Revision 2 identifies version 2 of the same record.',
  access: 'Workspace access',
  token: 'Demo token',
  hint: 'Use the short-lived token from the local identity fixture. The credential is held in memory only, until reload.',
  useCredential: 'Use for this session',
  clearCredential: 'Clear session credential',
  credentialReady:
    'Credential stored for this session. The service verifies it on request.',
  credentialCleared: 'Session credential cleared.',
  register: 'Register article',
  lookup: 'Find by article ID',
  sku: 'Article no.',
  name: 'Name',
  id: 'Article ID',
  skuHint: '1–32 characters: A–Z, digits or hyphens.',
  skuNoSpaces: 'No spaces – use hyphens.',
  articleNameHint:
    'Use a recognizable name (up to 120 characters), such as M8 bolt.',
  save: 'Save',
  cancel: 'Cancel',
  discard: 'Discard unsaved changes?',
  details: 'Article details',
  revision: 'Revision',
  backToProducts: 'Back to articles',
  saved: 'Article registered.',
  loaded: 'Article retrieved.',
  pimHeading: 'Lifecycle, standard part and successors',
  pimPolicy: 'Lifecycle and company policy',
  pimLifecycle: 'Lifecycle',
  pimDraft: 'Draft',
  pimActive: 'Active',
  pimPhaseOut: 'Phase-out',
  pimObsolete: 'Obsolete',
  pimBlocked: 'Blocked',
  pimPreferred: 'Preferred part',
  pimPreferredYes: 'Preferred',
  pimPreferredNo: 'Not preferred',
  pimStandardKind: 'Part standard',
  pimRegular: 'Regular part',
  pimStandard: 'Standard part',
  pimCompanyStandard: 'Company standard part',
  pimDocumentUse: 'Use in new documents',
  pimUseAllowed: 'Allowed',
  pimUseDiscouraged: 'Discouraged',
  pimUseDenied: 'Denied',
  pimRevisionChanged: 'The article was changed meanwhile. Reload it.',
  pimPolicyDenied: 'You may not see these details of the article.',
  pimPolicyUnavailable: 'These details of the article could not be loaded.',
  pimPrimaryImage: 'Primary image',
  pimImageDenied: 'Access to article images is denied.',
  pimImageUnavailable: 'The article image could not be read.',
  pimImageStorageUnavailable: 'Article image storage is unavailable.',
  pimNoImage: 'No primary image is recorded.',
  busy: 'Request in progress …',
  lookupShowHits: 'Show hits',
  tokenMissing: 'Sign in to continue.',
  invalid: 'Check the article no. and name.',
  invalidId:
    'This link does not lead to a record. Open the record from its list.',
  duplicate: 'This article no. already exists. Please change the article no.',
  denied: 'You do not have permission for this in this company.',
  missing: 'No article found with this ID.',
  unavailable: 'Request failed. Try again.',
  retryArticle: 'Retry article retrieval',
  articleContextChanged:
    'The access context changed. Retrieve the article again in the selected context.',
};
const de: typeof en = {
  ...controlsDe,
  ...articleNewDe,
  ...recordNewDe,
  ...assistantSheetDe,
  ...refusalDe,
  ...pagePatternsDe,
  ...bomExplorerDe,
  ...stockRunDe,
  ...assemblyDe,
  ...mcpDe,
  ...workingTimeDe,
  ...workloadDe,
  ...aiModelsDe,
  ...companyProfileDe,
  ...tagsDe,
  ...masterDataImportDe,
  ...stockCorrectionDe,
  ...flowDe,
  ...serviceLineDe,
  ...orderRemainderDe,
  ...orderCostsDe,
  ...taxCaseDe,
  ...deliveryDateDe,
  ...administrationDe,
  ...accessDe,
  ...notificationsDe,
  ...purchaseDirectoryDe,
  ...goodsReceiptDe,
  ...shelfDe,
  ...warehouseDe,
  ...kanbanDe,
  ...calculationDe,
  ...quotationDe,
  ...navigatorDe,
  ...partnerFileDe,
  ...partnerNotesDe,
  ...partnerPageDe,
  ...supplyDe,
  ...measuredDe,
  ...salesOrderDe,
  ...recordFileDe,
  ...workspaceTasksDe,
  ...workspaceTodayDe,
  ...salesInvoiceDe,
  ...salesBillingDe,
  ...serviceInvoiceDe,
  ...supplierInvoiceDe,
  ...openItemsDe,
  ...orderPurchasingDe,
  ...releaseUpdateDe,
  ...mailDe,
  ...mailWorkDe,
  ...articleVersionDe,
  ...priceDevelopmentDe,
  ...deliveredUnitDe,
  printLabel: 'Etikett',
  printLabelDenied: 'Du darfst dieses Etikett nicht drucken.',
  printLabelFailed:
    'Das Etikett konnte nicht geladen werden. Versuche es noch einmal.',
  ...orderShippingDe,
  ...workspaceAssistantDe,
  ...assistantPackageDe,
  ...logsV2De,
  ...runtimeV2De,
  ...stockCountDe,
  ...articleCommercialDe,
  ...orderConfirmDe,
  ...classificationDe,
  ...classificationHelpDe,
  ...articleUnitRolesDe,
  ...pimDe,
  ...documentsDe,
  ...documentsInboxDe,
  ...articleStructureDe,
  bomReadGrant: 'Du darfst in dieser Firma keine Stücklisten sehen.',
  bomComponentInvalid:
    'Gib höchstens 1.000.000 ein: ganze Stück oder bei Meter, Kilogramm und Ähnlichem bis zu drei Stellen nach dem Komma.',
  bomDuplicate:
    'Artikelnummer und Revision sind schon belegt. Es wurde nichts geändert.',
  bomRejected:
    'Das wurde nicht angenommen. Prüfe Artikel, Revisionen und Mengen und dass keine Baugruppe sich selbst enthält.',
  bomUnknown:
    'Die Antwort ging verloren. Prüfe, ob die Stückliste gespeichert wurde, bevor du sie erneut speicherst.',
  bomReadMissing:
    'Zu dieser Artikelnummer und Revision gibt es keine Stückliste.',
  bomDenied:
    'Du darfst diese Stücklisten nicht sehen oder ändern, oder deine Sitzung ist abgelaufen.',
  quoteCurrency: 'Währung',
  quoteBasis: 'Preisbasis (je)',
  priceBasisMeaning:
    'Die Preisbasis gibt an, für wie viele Einheiten der angegebene Preis gilt. Diese Anzahl kann von der Einkaufsmenge abweichen.',
  priceBasisExample:
    'Beispiel: Bei 45 EUR je 100 Stück gibst du 45 als Preisbetrag, EUR als Währung, 100 als Preisbasis und EA als Preiseinheit ein.',
  quoteCurrencyMeaning:
    'Verwende die Währung des Lieferantenangebots. Währungen werden nicht umgerechnet.',
  quoteCurrencyExample: 'Beispiel: EUR steht für Euro, USD für US-Dollar.',
  manualPurchaseGuide: 'Hilfe zum manuellen Einkaufsentwurf',
  manualPurchaseGuidePreview:
    'Die Vorschau prüft die gewünschte Menge in ganzen Stück und sucht, sofern verfügbar, den Artikel. Eine Beschreibung ohne Artikel bleibt ungeprüft. Die Vorschau erstellt keinen Entwurf.',
  manualPurchaseGuideSave:
    'Entwurf speichern erfasst einen internen Einkaufsbedarf zur Prüfung. Dabei wird kein Lieferantenangebot erfasst, keine Ausgabe freigegeben, keine Bestellung ausgelöst und kein Bestand gebucht. Beim erneuten Öffnen wird der Entwurf im selben Geltungsbereich gelesen.',
  manualPurchasePiecesHint: 'Ganze Stück bis 999.999. Leer heißt 1.',
  supplierConfirmationSameDay: 'Am selben Tag',
  supplierConfirmationOneDayLater: '1 Tag später',
  supplierConfirmationOneDayEarlier: '1 Tag früher',
  supplierConfirmationDaysLater: '{days} Tage später',
  supplierConfirmationDaysEarlier: '{days} Tage früher',
  manualPurchaseTitle: 'Einkaufsentwurf vorbereiten',
  manualPurchaseIntro:
    'Schreib auf, was du brauchst, und sieh dir die Vorschau an. Lieferant und Preis kommen später dazu.',
  manualPurchaseInput: 'Einkaufsanfrage',
  manualPurchasePrompt: 'Beschreibe, was du einkaufen möchtest',
  manualPurchaseHint:
    'Artikelbezeichnung, Artikelnummer oder eine eigene Beschreibung. Ohne passenden Artikel wird der Text als ungeprüfte Beschreibung gespeichert.',
  manualPurchaseDescription: 'Beschreibung',
  manualPurchasePieces: 'Stückzahl',
  manualPurchaseQuantity: 'Menge',
  manualPurchaseUnit: 'Einheit',
  manualPurchasePrice: 'Stückpreis',
  manualPurchaseSource: 'Quellenangabe',
  manualPurchaseArticle: 'Gefundener Artikel',
  manualPurchasePreview: 'Anfrage prüfen',
  manualPurchaseReview: 'Einkaufsentwurf prüfen',
  manualPurchaseReviewReady: 'Prüfe die erkannte Anfrage vor dem Speichern.',
  manualPurchaseDenied:
    'Diese Aktion erfordert eine Berechtigung in der ausgewählten Organisation.',
  manualPurchaseSignInRequired:
    'Melde dich an, um diesen Einkaufsentwurf zu öffnen.',
  manualPurchasePreviewing: 'Anfrage wird ausgewertet …',
  manualPurchaseSaving: 'Entwurf wird gespeichert …',
  manualPurchaseOpening: 'Entwurf wird geöffnet …',
  manualPurchaseUnavailable:
    'Der Dienst ist nicht verfügbar. Versuche es erneut.',
  manualPurchaseInputInvalid:
    'Prüfe das Anfrageformat und gib eine ganze Stückzahl von 1 bis 999999 ein.',
  manualPurchaseAmbiguous:
    'Mehrere Artikel passen. Wähle einen für die Vorschau aus.',
  manualPurchaseMore: 'Nur die ersten fünf passenden Artikel werden angezeigt.',
  manualPurchaseNoMatch:
    'Kein passender Artikel in dieser Organisation. Prüfe die exakte Bezeichnung oder verwende eine ungeprüfte Beschreibung.',
  manualPurchaseUnverified:
    'Für diese Beschreibung wurde kein Artikel bestätigt.',
  manualPurchaseUnresolved: 'Lieferant und Stückpreis sind noch offen.',
  manualPurchaseNonBinding:
    'Beim Speichern entsteht nur ein Entwurf. Bestellt wird damit noch nichts.',
  manualPurchaseSave: 'Entwurf speichern',
  manualPurchaseRetrySave: 'Speichern wiederholen',
  manualPurchaseUncertain:
    'Das Speichern konnte nicht bestätigt werden. Wiederhole denselben Speichervorgang, um kein Duplikat zu erstellen.',
  manualPurchaseConflict:
    'Der Entwurf steht im Konflikt mit einer bestehenden Speicherung. Prüfe vor dem Speichern eine neue Vorschau.',
  manualPurchaseRejected:
    'Der Entwurf wurde abgelehnt. Prüfe die Anfrage und erstelle eine neue Vorschau.',
  manualPurchaseSaved: 'Entwurf gespeichert.',
  manualPurchaseOpened: 'Entwurf geöffnet.',
  manualPurchaseSavedTitle: 'Gespeicherter Einkaufsentwurf',
  manualPurchaseDetails: 'Entwurfsdetails',
  manualPurchaseSavedNonBinding:
    'Dieser Entwurf ist unverbindlich. Bestellt ist damit noch nichts.',
  manualPurchaseId: 'Entwurfs-ID',
  manualPurchaseMissing: 'Noch offen',
  manualPurchaseRecord: 'Datensatz',
  manualPurchaseNotFound:
    'Für diese ID wurde in der ausgewählten Organisation kein Entwurf gefunden.',
  manualPurchaseReopen: 'Gespeicherten Entwurf öffnen',
  manualPurchaseRetryOpen: 'Öffnen des Entwurfs erneut versuchen',
  manualPurchaseScopeChanged:
    'Der Zugriff hat sich geändert. Öffne den Entwurf erneut, um ihn in der aktuellen Organisation zu prüfen.',
  manualPurchaseNew: 'Weiteren Entwurf vorbereiten',
  articleSearch: 'Artikelsuche',
  articleNameSearch: 'Artikel nach Bezeichnung suchen',
  articleSearchSubmit: 'Suchen',
  articleSearchResults: 'Suchergebnisse',
  articleSearchUseWorkspace: 'Gib deine Suche oben im Arbeitsbereich ein.',
  articleSearchPending: 'Suche läuft …',
  articleSearchFound: 'Passende Artikel',
  articleSearchEmpty: 'Keine passenden Artikel in dieser Organisation.',
  articleSearchDenied: 'Du darfst in dieser Firma keine Artikel suchen.',
  articleSearchUnavailable: 'Artikelsuche nicht verfügbar. Versuche es erneut.',
  articleSearchFilter: 'Interpretierter Filter',
  articleSearchValue: 'Wert',
  articleSearchScope: 'Organisation',
  articleSearchMore:
    'Es gibt weitere Treffer, aber keine Folgeseite. Grenze die Suche mit der genauen Artikelnummer ein.',
  articleContinuationOrigin: 'Suche nach exakter Bezeichnung',
  articleFollowUp: 'Folgeabfrage',
  articleFollowUpHint:
    'Verwende „Nur Artikelnummer NM-1000“ mit einer angezeigten Artikelnummer.',
  articleFollowUpSubmit: 'Folgeabfrage ausführen',
  articleSelectSku: 'Angezeigte Artikelnummer wählen',
  articleSelectPlaceholder: 'Artikelnummer auswählen',
  articleSelectionSubmit: 'Gewählte Artikelnummer prüfen',
  articleContinuationClear: 'Suchkontext löschen',
  articleContinuationChoose:
    'Mehrere Artikel passen. Wähle einen anhand der Artikelnummer.',
  articleContinuationPending: 'Der gewählte Artikel wird geprüft …',
  articleContinuationConfirmed: 'Artikel ausgewählt.',
  articleContinuationUnsupported:
    'Verwende „Nur Artikelnummer NM-1000“ oder wähle eine angezeigte Artikelnummer.',
  articleContinuationUnshown:
    'Diese Artikelnummer wurde nicht angezeigt. Suche separat danach.',
  articleContinuationStale:
    'Der gewählte Artikel hat sich geändert oder ist nicht mehr verfügbar. Suche erneut.',
  articleContinuationExpired: 'Der Suchkontext ist abgelaufen. Suche erneut.',
  administration: 'Administration',
  platformContext: 'Plattformbetrieb',
  healthIntro:
    'Prüfe die Bereitschaft der konfigurierten Dienste. Das sind keine Containerzustände oder Logs.',
  applicationHealth: 'Anwendungsdiagnose',
  modelCapabilities: 'Optionale Modellfunktionen',
  modelCapabilitiesIntro:
    'Die Registry meldet ihre lokale Konfiguration und ob ein Adapter zum Prüfzeitpunkt lokal aufrufbar ist. Sie kontaktiert dabei keinen Anbieter und prüft keine durchgängige Verfügbarkeit.',
  modelClassicSearch:
    'Die klassische Suche nach Geschäftsdaten funktioniert ohne KI.',
  modelCheckStatus: 'Modellstatus prüfen',
  modelStatusIdle:
    'Der Modellstatus wurde in dieser Ansicht noch nicht geprüft.',
  modelStatusLoading: 'Modellstatus wird geprüft…',
  modelStatusDenied: 'Zugriff auf den Modellstatus verweigert.',
  modelStatusUnavailable:
    'Der Modellstatus ist derzeit nicht verfügbar. Prüfe ihn später erneut.',
  modelChat: 'Chat (schnelle Route)',
  modelWorkspaceAssistant: 'Assistent',
  modelUnknown: 'Unbekannt — kein auswertbarer Funktionsstatus',
  modelUsableLocally: 'Konfiguriert und lokal nutzbar',
  modelNotConfigured: 'Nicht konfiguriert',
  modelConfiguredUnusable: 'Konfiguriert, aber nicht nutzbar',
  modelReasonDisabled: 'die Modelle sind ausgeschaltet',
  modelReasonUnrouted: 'es ist kein Modell ausgewählt',
  modelReasonPolicy: 'die Auswahl der Modelle ist ungültig',
  modelReasonMissingProfile: 'das gewählte Modell gibt es nicht mehr',
  modelReasonUnsupportedCapability: 'das Modell kann das nicht',
  modelReasonInvalidProvider: 'die Einstellungen des Anbieters sind ungültig',
  modelReasonInvalidSecret: 'der Zugangsschlüssel ist ungültig',
  modelReasonInvalidTrustAnchor: 'das Zertifikat für den Anbieter ist ungültig',
  modelReasonUnknown: 'unbekannter Grund',
  healthObservedAt: 'Geprüft um',
  healthService: 'Dienst',
  healthReadiness: 'Bereitschaft',
  healthReady: 'Bereit',
  healthUnready: 'Nicht bereit',
  healthUnreachable: 'Keine Antwort',
  jetstreamCounters: 'JetStream-Zähler',
  jetstreamInventorySales: 'Kundenaufträge an die Lagerverwaltung',
  jetstreamInventoryPurchases: 'Bestellungen an die Lagerverwaltung',
  jetstreamProcurementReceipts: 'Wareneingänge an den Einkauf',
  jetstreamSalesShipments: 'Lieferungen an den Vertrieb',
  jetstreamMessages: 'Gespeicherte Nachrichten',
  jetstreamBytes: 'Gespeicherte Bytes',
  jetstreamPending: 'Warten auf Zustellung',
  jetstreamAckPending: 'Warten auf Bestätigung',
  jetstreamRedelivered: 'Erneut zugestellte Nachrichten',
  jetstreamNotObserved: 'Keine aktuelle Messung',
  relayHeartbeat: 'Artikeländerungen an andere Bereiche',
  relayHeartbeatIntro:
    'Zeigt, wann der Dienst, der Artikeländerungen an Verkauf, Einkauf und Lager weitergibt, zuletzt gemeldet hat. Über die Bereitschaft der anderen Dienste sagt das nichts.',
  relayHeartbeatWaiting: 'Warten auf die erste Meldung',
  relayHeartbeatFresh: 'Kürzlich gemeldet',
  relayHeartbeatStale: 'Meldung überfällig',
  relayHeartbeatDisabled: 'Meldungen ausgeschaltet',
  relayHeartbeatUnavailable: 'Meldungen konnten nicht gelesen werden',
  relayHeartbeatInterval: 'Meldet alle (Sekunden)',
  relayHeartbeatInstance: 'Meldende Instanz',
  relayHeartbeatAge: 'Sekunden seit der letzten Meldung',
  runtimeObservedAt: 'Containerzustände beobachtet um',
  runtimeExpiresAt: 'Containerbeobachtung gültig bis',
  diagnosticsMasterData: 'Stammdaten',
  diagnosticsArticleRelay: 'Weitergabe von Artikeländerungen',
  logsIntro:
    'Aus der optionalen Protokollquelle werden nur geprüfte Diagnoseereignisse angezeigt, keine Rohprotokolle.',
  salesOrders: 'Kundenaufträge',
  salesIntro: 'Finde, speichere und bestätige Kundenaufträge.',
  salesReadRequired: 'Du darfst in dieser Firma keine Kundenaufträge sehen.',
  salesListSignIn:
    'Melde dich über den Arbeitsbereichszugang an, um Kundenaufträge zu finden.',
  salesSaveDraft: 'Entwurf speichern',
  salesSavedOrders: 'Gespeicherte Aufträge',
  salesOpenOrder: 'Gespeicherten Auftrag öffnen',
  salesOpenConfirmedOrder: 'Bestätigten Auftrag öffnen',
  salesOrderDetail: 'Kundenauftrag',
  salesNavigation: 'Navigation zum Kundenauftrag',
  salesOrderDetailIntro:
    'Lies Kundendaten, Position und Preis wie vom Vertrieb gespeichert. Das Öffnen dieses Links ändert den Auftrag nicht.',
  salesOrderId: 'Technische Auftrags-ID',
  salesCustomerId: 'Technische Kunden-ID',
  salesCustomerCode: 'Kundencode',
  salesOrderNumber: 'Auftragsnummer',
  salesUnnumberedDraft: 'Auftragsentwurf',
  salesUnnumberedLegacy: 'Altauftrag · ohne Auftragsnummer',
  salesNumberUnavailable: 'Auftragsnummer nicht verfügbar',
  salesSearchField: 'Aufträge suchen nach',
  salesBrowseOrders: 'Alle Aufträge durchsuchen',
  salesRetryList: 'Auftragsliste erneut laden',
  salesInvalidSearch: 'Dieser Wert passt nicht zum gewählten Suchfeld.',
  salesNoMatches:
    'In dieser Organisation entspricht kein Auftrag der Referenz.',
  salesAmbiguousNumber:
    'Mehrere Aufträge haben diese Nummer. Suche nach etwas anderem, um den richtigen zu finden.',
  salesCustomerDiscovery: 'Kundenname oder Kundencode',
  chooseSupplier: 'Lieferant auswählen',
  chooseCustomer: 'Kunde auswählen',
  salesCustomerRefine:
    'Weitere Kunden passen. Grenze den Namen oder Code bei Bedarf ein.',
  salesNoCustomers: 'Keine passenden Kunden.',
  salesCustomerDenied:
    'Die Kundensuche ist in dieser Organisation nicht erlaubt.',
  salesWriteDenied: 'Dafür fehlt dir in dieser Firma das Recht.',
  salesWorkspaceGoal: 'Kundenaufträge finden',
  salesUnitPrice: 'Preis pro Einheit',
  inclVat: 'inkl. USt.',
  salesOrderSignIn:
    'Melde dich über den Arbeitsbereichszugang an, um diesen Auftrag zu öffnen.',
  salesOrderMissing:
    'In der ausgewählten Organisation wurde kein passender Auftrag gefunden.',
  salesOrderUnavailable:
    'Der Auftrag konnte nicht geladen werden. Versuche es erneut.',
  salesRetryOrder: 'Auftrag erneut abrufen',
  salesOrderGuide: 'Hilfe zu gespeicherten Kundenaufträgen',
  salesOrderGuideStatus:
    'Ein Entwurf hält die vorgeschlagenen Konditionen fest. Die Bestätigung macht sie verbindlich, belegt aber weder eine Reservierung noch einen Versand. Mit der nötigen Berechtigung kannst du einen Entwurf unter Kundenaufträge separat prüfen und bestätigen.',
  tableScrollHint:
    'Seitlich scrollen für weitere Spalten. Im fokussierten Tabellenbereich die Pfeiltasten verwenden.',
  salesOrderTotal: 'Auftragssumme',
  salesOrderLine: 'Auftragsposition',
  salesNoOrders: 'Keine Aufträge in dieser Organisation.',
  salesOrderStatus: 'Status',
  salesActions: 'Aktionen',
  salesStatusDraft: 'Entwurf',
  salesStatusConfirmed: 'Bestätigt',
  salesReviewConfirmation: 'Bestätigung prüfen',
  salesConfirmationHelp:
    'Die Bestätigung macht die gespeicherten Konditionen verbindlich. Verfügbaren Bestand siehst du separat in der Reservierung.',
  salesConfirm: 'Auftrag bestätigen',
  salesCancelReview: 'Prüfung abbrechen',
  salesConfirmationSaved:
    'Auftrag bestätigt. Das Ergebnis der Lagerverwaltung siehst du in der Reservierung.',
  salesConfirmationStale:
    'Der Auftrag entspricht nicht mehr diesem Entwurf. Öffne die Kundenaufträge erneut, um den aktuellen Status zu sehen.',
  reservationLink: 'Reservierung prüfen',
  reservationIntro:
    'Die Lagerverwaltung reserviert verfügbaren Fertigbestand. Eine Fehlmenge ist keine Kauf- oder Lieferzusage.',
  reservationDenied:
    'Für diese Organisation fehlt die Leseberechtigung für Reservierungen.',
  reservationRequested: 'Noch benötigt',
  reservationReserved: 'Reserviert',
  reservationOutstanding: 'Offen',
  reservationWarehouse: 'Lager-ID',
  reservationEvent: 'Quellereignis-ID',
  reservationTrace: 'Bestandsnachweis',
  reservationMissing:
    'Für diese Position wurde noch keine Reservierung erfasst.',
  reservationRefresh: 'Reservierung aktualisieren',
  stepByName: 'von {name}',
  stepByYou: 'von dir',
  stepByOther: 'von einer anderen Person',
  purchaseOrderId: 'Bestell-ID',
  purchaseDenied:
    'Der Zugriff auf Bestellungen wurde verweigert oder deine Sitzung ist abgelaufen.',
  receiptId: 'Wareneingangs-ID',
  salesInvalid:
    'Wähle einen berechtigten Kunden und einen Artikel und gib 1–1.000.000 ganze Stück ein.',
  partners: 'Geschäftspartner',
  partnersIntro:
    'Durchsuche den Katalog oder finde Kunden und Lieferanten in der ausgewählten Organisation.',
  partnerGrantRequired:
    'Du darfst in dieser Firma keine Geschäftspartner sehen.',
  partnerSignInRequired:
    'Melde dich an, um Geschäftspartner deiner Organisation zu sehen.',
  partnerRole: 'Rolle',
  customer: 'Kunde',
  supplier: 'Lieferant',
  allPartners: 'Alle Geschäftspartner',
  partnerCode: 'Partnernummer',
  deliveryAddress: 'Lieferanschrift',
  paymentDays: 'Zahlungsziel in Tagen',
  nextPage: 'Nächste Seite',
  noPartners: 'Keine Geschäftspartner für diesen Filter.',
  partnerCatalog: 'Geschäftspartnerkatalog',
  partnerSearch: 'Partnernummer oder Name',
  partnerSearchInvalid:
    'Gib eine Partnernummer oder einen Namen ein (1–120 Zeichen).',
  partnerSearchEmpty:
    'Keine passenden Geschäftspartner für diesen Filter in der ausgewählten Organisation.',
  partnerSearchFound: 'Passende Geschäftspartner stehen unten.',
  partnerSearchTruncated:
    'Die Ergebnisse sind unvollständig. Grenze die Suche mit einer genaueren Nummer oder einem genaueren Namen ein.',
  partnerSearchRetry: 'Geschäftspartner erneut suchen',
  partnerPrevious: 'Vorherige Seite',
  partnerRetry: 'Geschäftspartnerliste erneut abrufen',
  partnerUnavailable:
    'Die Geschäftspartner konnten nicht aus den Stammdaten abgerufen werden. Versuche es später erneut.',
  partnerCatalogUnsupported:
    'Diese Suche oder Sortierung ist nicht verfügbar. Verwende die Sortierung nach Partnernummer oder wähle eine Rolle für eine begrenzte Suche.',
  partnerLegacySearch:
    'Dieser Dienst bietet nur eine begrenzte Suche in seiner Standardreihenfolge, ohne weitere Seiten oder Sortierung.',
  partnerEdit: 'Geschäftspartnerdaten bearbeiten',
  partnerSave: 'Geschäftspartner speichern',
  partnerReload: 'Geschäftspartner erneut laden',
  partnerCreateInvalid:
    'Die Partnernummer darf nur A–Z, Ziffern und Bindestriche enthalten.',
  partnerCodeConflict:
    'Diese Partnernummer ist bereits registriert. Suche sie im Katalog, bevor du eine andere Nummer verwendest.',
  partnerCreateUncertain:
    'Die Antwort ging verloren. Suche nach der Nummer, bevor du den Partner erneut anlegst.',
  partnerWriteDenied: 'Du darfst diese Änderung in dieser Firma nicht machen.',
  partnerWriteUnsupported:
    'Diese Änderung ist nicht möglich, oder der Geschäftspartner gehört nicht mehr zu dieser Firma.',
  partnerEditInvalid:
    'Die Stammdaten haben diese Angaben nicht angenommen. Prüfe sie und versuche es erneut.',
  partnerEditStale:
    'Jemand anderes hat diesen Partner geändert. Prüfe die Daten, bevor du sie erneut änderst.',
  partnerEditUnverified:
    'Die Antwort ging verloren. Prüfe den Partner, bevor du ihn erneut änderst.',
  partnerEditSaved: 'Geschäftspartner gespeichert.',
  partnerGoal: 'Geschäftspartner durchsuchen',
  partnerDetail: 'Geschäftspartner',
  partnerContactName: 'Kontakt',
  partnerContactNone: 'Keine Kontaktperson',
  partnerTermsDefaults:
    'Lass ein Feld leer, dann gilt der Standard der Firma: 30 Tage, EUR und die Sprache des Rechnungslands.',
  partnerCurrency: 'Währung',
  partnerBilling: 'Rechnungsanschrift',
  partnerGuide: 'Geschäftspartnerhilfe',
  partnerGuideBrowse:
    'Blättere in der ausgewählten Organisation oder gib eine Partnernummer oder einen Namen ein, zum Beispiel NM-SUP. Wähle Kunde oder Lieferant, um die Ergebnisse einzugrenzen.',
  partnerGuideSearchLimit:
    '„Nächste Seite“ setzt die Liste in der gewählten Reihenfolge fort. Ältere Dienste bieten möglicherweise nur eine begrenzte Suche. „Zurück zum Blättern“ löscht die Suche und behält die gewählte Rolle bei.',
  partnerGuideReturn:
    'Öffne das Profil über die Partnernummer. Wenn du es aus einem gefilterten Katalog geöffnet hast, führt der Link „Geschäftspartner“ über dem Profil zurück zum selben Unternehmen, zur selben Organisation und zum selben Rollenfilter, ohne die Suche zu wiederholen.',
  partnerRoleMeaning:
    'An Kunden verkaufst du, von Lieferanten kaufst du ein. Ein Geschäftspartner kann beide Rollen haben.',
  partnerRoleExample:
    'Beispiel: Ein Unternehmen kann Ersatzteile bei dir kaufen und dir Verpackungen liefern.',
  paymentDaysMeaning:
    'Die im Geschäftspartnerprofil hinterlegte Zahlungsfrist in Tagen.',
  paymentDaysExample:
    'Beispiel: Der Wert 30 steht für eine Zahlungsfrist von 30 Tagen. Prüfe das konkrete Fälligkeitsdatum auf der Rechnung.',
  partnerProfileMissing:
    'Es sind keine Zahlungsbedingungen hinterlegt. Sobald eine Anschrift hinterlegt ist, ergänzt du sie über „Geschäftspartnerdaten bearbeiten“.',
  partnerAddressesMissing:
    'Es ist keine Rechnungs- oder Lieferanschrift hinterlegt.',
  partnerNotFound:
    'In der ausgewählten Organisation wurde kein Geschäftspartner mit dieser ID gefunden.',
  signIn: 'Mit Keycloak anmelden',
  signOut: 'Abmelden',
  signInFailed: 'Anmeldung fehlgeschlagen. Starte erneut auf der Zugangsseite.',
  signInNoRole:
    'Dein Konto hat noch keine Rolle, deshalb darfst du noch nichts öffnen. Bitte die Administration um eine Rolle und melde dich dann erneut an.',
  workspaceAccess: 'Anmeldung',
  workspaceSignInHint:
    'Verwende das Konto deiner Organisation. Prüfe nach der Anmeldung Firma und Bereich. Melde dich vor einem Kontowechsel ab.',
  signInUnavailable:
    'Die Anmeldung ist nicht verfügbar. Wende dich an deine Administration.',
  signInUnreachable:
    'Die Anmeldung ist gerade nicht erreichbar. Versuche es gleich noch einmal; bleibt es so, wende dich an deine Administration.',
  signInRetry: 'Erneut versuchen',
  selectScope: 'Firma und Bereich',
  shellScopeCompany: 'Firma',
  manufacturing: 'Fertigung',
  planningProduct: 'Artikel und Version',
  salesArticleVersion: 'Artikel und Version',
  planningPieces: 'Stück',
  structure: 'Stückliste',
  grossMaterials: 'Kaufteile',
  skip: 'Zum Inhalt',
  scope: 'Kein Mandant ausgewählt',
  returnToRequestedView: 'Zur angeforderten Ansicht zurückkehren',
  recordScopeSelect:
    'Dieser Link gehört zu einer anderen Firma. Wähle sie oben aus, um ihn zu öffnen.',
  recordScopeDenied:
    'Dieser Link gehört zu einer Firma, in der du das nicht öffnen darfst.',
  shellSettings: 'Persönliche Einstellungen',
  accountAccess: 'Dein Zugriff hier',
  termExplain: 'Begriff erklären',
  insightAvailable: 'Verfügbar',
  insightWarehousesShort: 'Lager',
  articleFacts: 'Kennzahlen',
  articleSections: 'Artikelbereiche',
  articleOverview: 'Übersicht',
  articleVersionsHistoryTab: 'Versionen und Verlauf',
  articleHistory: 'Verlauf',
  articleHistoryIntro:
    'Jede Änderung von Lebenszyklus und Richtlinie behält Vorher- und Nachher-Stand, Zeitpunkt und Grund. Namensänderungen erhöhen die Revision.',
  articleHistoryEmpty:
    'Es wurden noch keine Änderungen an Lebenszyklus oder Richtlinie erfasst.',
  articleHistoryWhen: 'Wann',
  articleHistoryChange: 'Änderung',
  articleHistoryReason: 'Grund',
  articleHistoryMore: 'Ältere Änderungen anzeigen',
  articleHistoryPolicy: 'Normverweise geändert',
  catalogColumns: 'Spalten',
  catalogColumnsReset: 'Standardansicht',
  columnsLocal:
    'Deine Spalten konnten nicht gespeichert werden. Öffne die Liste erneut, um es noch einmal zu versuchen.',
  columnsConflict:
    'Die Spalten wurden auf einem anderen Gerät geändert. Die aktuelle Ansicht ist geladen. Bitte wiederhole deine Änderung.',
  catalogAssemblyFilter: 'Baugruppe oder Teil',
  catalogAssemblies: 'Baugruppen',
  catalogParts: 'Einzelteile',
  catalogAssembliesUnread:
    'Die Baugruppen konnten nicht gelesen werden. Versuch es noch einmal.',
  catalogStatus: 'Status',
  catalogCategory: 'Kategorie',
  stockAges: 'Lagerdauer',
  stockAgesReadRequired:
    'Deine Rolle umfasst in dieser Organisation keine Bestände und Lagerbuchungen.',
  stockAgesUnavailable:
    'Die Lagerdauer ist gerade nicht abrufbar. Bitte versuche es noch einmal.',
  stockAgesView: 'Ansicht',
  stockAgesSlow: 'Ladenhüter',
  stockAgesOld: 'Am längsten im Lager',
  stockAgesPeriod: 'Zeitraum',
  stockAgesAll: 'Alle',
  stockAgesFrom: 'ab {days} Tagen',
  stockAgesOnHand: 'Im Lager',
  stockAgesIdle: 'Ohne Abgang seit',
  stockAgesLastIssue: 'Letzter Abgang',
  stockAgesNever: 'noch nie',
  stockAgesSince: 'Im Lager seit',
  stockAgesAtLeast: '{date} oder früher',
  stockAgesUsed: 'Verbrauch in 12 Monaten',
  stockAgesRecorded: 'erfasst seit {date}',
  stockAgesRange: 'Reicht noch',
  stockAgesBelowMonth: 'unter 1 Monat',
  stockAgesMonth: 'etwa 1 Monat',
  stockAgesMonths: 'etwa {months} Monate',
  stockAgesDay: '{days} Tag',
  stockAgesDays: '{days} Tagen',
  stockAgesUnknown: 'nicht erfasst',
  stockAgesMore: 'Es werden nur die ersten {count} Artikel gezeigt.',
  stockAgesEmpty: 'Nichts dabei: Kein Artikel im Lager liegt so lange.',
  articleUsedIn: 'Verwendet in',
  articleUsedInNone: 'keiner Stückliste',
  articleUsedInOne: '1 Stückliste',
  articleUsedInMany: '{count} Stücklisten',
  catalogue: 'Produktkatalog',
  catalogueLeave: 'Zurück zur Liste',
  catalogueClasses: 'Kategorien',
  catalogueEmpty:
    'Noch kein Artikel hat eine Kategorie. Du ordnest sie auf der Seite eines Artikels zu.',
  catalogueArticle: '{count} Artikel',
  catalogueArticles: '{count} Artikel',
  catalogueNextBy: 'Eingrenzen nach',
  catalogueOrder: 'Reihenfolge der Merkmale',
  catalogueOrderHelp:
    'Die ersten Merkmale stehen in der Artikelliste und kommen bei den Filtern zuerst. Ohne eigene Reihenfolge stehen die vorn, die Artikel am besten unterscheiden.',
  catalogueUp: 'Nach oben',
  catalogueDown: 'Nach unten',
  catalogueOrderSave: 'Reihenfolge speichern',
  catalogueOrderReset: 'Automatisch ordnen',
  catalogueOrderDenied:
    'Deine Rolle erlaubt in dieser Organisation nicht, Merkmale zu ändern.',
  catalogueOrderFailed:
    'Die Reihenfolge wurde nicht gespeichert. Bitte versuche es noch einmal.',
  catalogMoreCategories: 'Weitere Kategorien laden…',
  catalogCategoriesUnavailable:
    'Die Kategorien konnten nicht vollständig geladen werden. Lade die Seite erneut.',
  catalogImages: 'Bilder',
  insightOrdered: 'Noch unterwegs',
  articleDeliveryTime: 'Lieferung dauert',
  articleDeliveryRange: '{from} bis {to}',
  daysOne: '1 Tag',
  daysMany: '{days} Tage',
  insightLastPrice: 'Letzter Einkaufspreis',
  insightOrder: 'offene Bestellung',
  insightOrders: 'offene Bestellungen',
  termBom: 'Stückliste (BOM)',
  termBomMeaning:
    'Die Liste der Komponenten und Mengen, die für eine Baugruppe benötigt werden.',
  termBomExample:
    'Beispiel: Eine Hubsäule braucht 1 Motor, 2 Führungsschienen und 8 Schrauben.',
  termEffectivityMeaning:
    'Der Zeitraum, in dem eine Stücklisten-Revision für die Planung gilt.',
  termEffectivityExample:
    'Beispiel: Revision B gilt ab 1. März; frühere Termine nutzen noch Revision A.',
  termGross: 'Bruttobedarf',
  termGrossMeaning:
    'Alle Komponenten für eine Menge, bevor Bestand und offene Bestellungen berücksichtigt werden.',
  termGrossExample:
    'Beispiel: 10 Hubsäulen brauchen 80 Schrauben, auch wenn 50 auf Lager sind.',
  termReservation: 'Reservierung',
  termReservationMeaning:
    'Bestand, den das Lager für eine bestätigte Auftragsposition zurückhält.',
  termReservationExample:
    'Beispiel: 4 von 6 Stück sind reserviert; 2 Stück fehlen noch.',
  termKanban: 'Kanban',
  termKanbanMeaning:
    'Nachfüllen eines Lagerplatzes, sobald ein Behälter leer ist, statt jede Bewegung zu planen.',
  termKanbanExample:
    'Beispiel: Die leere Schraubenkiste an der Linie löst den Transport einer vollen Kiste aus dem Lager aus.',
  termLocation: 'Lagerplatz',
  termLocationMeaning: 'Ein Ort im Lager, an dem Bestand liegt.',
  termLocationExample: 'Beispiel: Regal A-03 im Zentrallager.',
  termIssuedOrder: 'Erteilte Bestellung',
  termIssuedOrderMeaning:
    'Eine an den Lieferanten gesendete Bestellung; Entwürfe sind keine erteilten Bestellungen.',
  termIssuedOrderExample:
    'Beispiel: PO-00000012 über 500 Schrauben, Lieferung bestätigt zum 20. März.',
  termShortage: 'Fehlmenge',
  termShortageMeaning:
    'Der Teil eines Bedarfs, den Bestand und Reservierungen nicht decken konnten.',
  termShortageExample:
    'Beispiel: 80 Schrauben benötigt, 50 reserviert, 30 fehlen.',
  warehouseGuidePurpose:
    'Lager zeigen, wo Bestand liegt und was für Aufträge reserviert ist.',
  warehouseGuideWork:
    'Öffne ein Lager für Lagerplätze, Bestand und Bewegungen. Änderungen werden nur angeboten, wo dein Zugriff sie erlaubt.',
  kanbanGuidePurpose:
    'Kanban meldet einen leeren Behälter und bewegt einen vollen Behälter zum verwalteten Lagerplatz.',
  kanbanGuideWork:
    'Ein Nachfüllen bewegt Bestand zwischen Lagerplätzen; es bucht keinen Verbrauch.',
  bomGuidePurpose:
    'Der Stücklisten-Explorer zeigt, woraus eine Baugruppe besteht und wo eine Komponente verwendet wird.',
  bomGuideWork:
    'Suche über die zentrale Suche nach Artikelnummer oder Name. Öffne eine Revision für ihre Struktur oder nutze den Verwendungsnachweis für betroffene Baugruppen.',
  purchaseDirectoryGuidePurpose:
    'Hier prüfst du erteilte Bestellungen dieser Organisation. Eine überfällige Bestellung kann gleichzeitig auf die Lieferantenbestätigung warten.',
  purchaseDirectoryGuideWork:
    'Suche oben nach Bestellnummer, Lieferant oder Artikelnummer. Entferne den aktiven Filter über den Ergebnissen, um wieder die ganze Liste zu sehen.',
  salesListGuidePurpose:
    'Hier prüfst du gespeicherte Entwürfe und bestätigte Aufträge. Wähle „Neuer Auftrag“, um einen zu erfassen.',
  salesListGuideWork:
    'Suche oben nach Kunde, Auftragsnummer oder Artikelnummer. Öffne einen bestätigten Auftrag, um die Reservierungen je Position zu prüfen.',
  warehouseGuide: 'Über Lager',
  kanbanGuide: 'Über Kanban',
  bomGuide: 'Über Stücklisten',
  purchaseDirectoryGuide: 'Über Bestellungen',
  salesListGuide: 'Über Kundenaufträge',
  accountAccessView: 'Ansehen',
  accountAccessChange: 'Ansehen und ändern',
  shellMenu: 'Menü',
  shellModuleEntries: 'Unterbereiche von {module}',
  simulationBadge: 'Simulation',
  shellSimulation: 'Simulation · Szenarien (neuer Tab)',
  shellSignedIn: 'Angemeldet',
  shellAccessExpiring: 'Der Zugang muss bald erneuert werden.',
  shellAccessExpired: 'Melde dich erneut an, um fortzufahren.',
  shellAccessRenewalRequired: 'Erneuere deinen Zugang, um fortzufahren.',
  shellRenewAccess: 'Zugang erneuern',
  shellWorkspaceGoal: 'Arbeitsbereichsziel',
  searchShortcut: 'Strg K',
  shellCollapseRail: 'Modulbeschriftungen einklappen',
  shellExpandRail: 'Modulbeschriftungen ausklappen',
  buildDetails: 'Build-Details',
  buildCommit: 'Build',
  buildTime: 'Gebaut am',
  buildUnknown: 'Unbekannt',
  versionRelease: 'Release',
  versionReload: 'Neu laden',
  versionReloadHint:
    'Aktualisiert. Lade die Seite neu, um die neue Version zu nutzen.',
  versionComponent: 'Komponente',
  versionDiffers: 'weicht vom Release ab',
  versionUpdateAvailable: 'Update verfügbar:',
  versionOpenSystem: 'Administration → System',
  versionWhatsNew: 'Neu',
  versionNoChanges: 'Keine sichtbaren Änderungen.',
  versionBuildsNotReported:
    'Die Builds der Dienste werden gerade nicht gemeldet.',
  versionBuildsHostAgent:
    'Die Builds der Dienste erscheinen, sobald der Host-Agent (nabsctl agent) antwortet.',
  versionWorkspaceUi: 'Workspace-UI',
  versionDiagnostics: 'Diagnostics',
  versionRegistry: 'Registry',
  versionDocuments: 'Dokumente',
  versionSales: 'Verkauf',
  versionProcurement: 'Einkauf',
  versionInventory: 'Lager',
  versionBackend: 'Backend',
  shellHealthRestricted:
    'Systemstatus: Zugriff bei der Administration erfragen',
  shellHealthLoading: 'Anwendungsprüfungen: werden geladen',
  shellHealthDenied: 'Anwendungsprüfungen: Zugriff verweigert',
  shellHealthUnavailable: 'Anwendungsprüfungen: nicht verfügbar',
  shellHealthUnknown: 'Anwendungsprüfungen: keine Prüfergebnisse',
  shellHealthStale: 'Anwendungsprüfungen: veraltet',
  shellHealthReady: 'Anwendungsprüfungen: bereit',
  shellHealthWarning: 'Anwendungsprüfungen: Warnung',
  shellRelayWarning: 'Artikeländerungen erreichen andere Bereiche verspätet',
  shellStatusDetails: 'Statusdetails',
  shellNotifications: 'Benachrichtigungen',
  shellClose: 'Schließen',
  language: 'Sprache',
  theme: 'Farbschema',
  density: 'Anzeigedichte',
  systemTheme: 'Systemeinstellung',
  lightTheme: 'Helles Design',
  darkTheme: 'Dunkles Design',
  comfortable: 'Komfortabel',
  compact: 'Kompakt',
  modules: 'Module',
  navigation: 'Modulnavigation',
  help: 'Hilfe zum Bereich',
  pageSettings: 'Seiteneinstellungen',
  pageTools: 'Einstellungen und Hilfe',
  hidePageTools: 'Einstellungen und Hilfe ausblenden',
  showPageTools: 'Einstellungen und Hilfe einblenden',
  close: 'Bereich schließen',
  breadcrumbs: 'Brotkrumennavigation',
  catalog: 'Katalog',
  workspace: 'Arbeitsbereich',
  workspaceGoalLabel: 'Was möchtest du tun?',
  workspaceGoalPlaceholder: 'Suchen oder Ziel eingeben',
  searchBack: 'Zurück',
  searchLeaveScope: 'Stattdessen überall suchen',
  searchFollowUp: 'Frag den Assistenten …',
  assistantTitle: 'Assistent',
  assistantSend: 'Senden',
  assistantYou: 'Du',
  searchPagePlaceholder: 'Diese Seite durchsuchen oder etwas fragen',
  searchFilterPage: 'Diese Seite filtern nach',
  searchMore: 'weitere',
  searchAllArticles: 'Alle Artikel zu „{text}“ anzeigen',
  searchAllPartners: 'Alle Partner zu „{text}“ anzeigen',
  searchOnThisPage: 'Auf dieser Seite',
  searchPageFor: 'Suchen nach',
  searchActions: 'Aktionen',
  searchAsk: 'Fragen',
  searchAskAssistant: 'Assistent fragen: „{text}“',
  searchArticle: 'Artikel',
  searchOpen: 'Öffnen',
  searchKeysSelect: 'auswählen',
  searchKeysOpen: 'öffnen',
  searchKeysAsk: 'Assistent fragen',
  searchVerifiedScope: 'Nur Datensätze deiner Firma',
  searchHomeTitle: 'Was brauchst du?',
  greetingMorning: 'Guten Morgen',
  greetingAfternoon: 'Guten Tag',
  greetingEvening: 'Guten Abend',
  attentionToday: 'Auf einen Blick',
  attentionUnconfirmed: 'Bestellungen ohne Lieferantenbestätigung',
  attentionQuotations: 'Angebote, die in 7 Tagen ablaufen',
  attentionReorder: 'Artikel zum Nachbestellen',
  attentionRelease: 'Update verfügbar',
  attentionServiceUpdates: 'Dienste mit Update',
  attentionChecks: 'Anwendungsprüfungen nicht bereit',
  attentionNothing: 'Gerade braucht nichts deine Aufmerksamkeit.',
  attentionFailed: 'Einige Zahlen konnten nicht geladen werden.',
  attentionRetry: 'Erneut versuchen',
  recentRecords: 'Zuletzt geöffnet',
  frequentSearch: 'Häufig genutzt',
  resetFrequentSearch: 'Häufig genutzte Vorschläge zurücksetzen',
  reuseSearch: 'Erneut suchen',
  rankingCadence: 'Suchvorschläge mit KI sortieren',
  rankingOff: 'Aus',
  rankingDaily: 'Täglich',
  rankingWeekly: 'Wöchentlich',
  rankingFailed: 'Zeitplan nicht bestätigt. Lade ihn erneut.',
  rankingDenied:
    'Prüfe deinen Zugriff auf die Sucheinstellungen dieser Organisation.',
  rankingConflict:
    'Der Zeitplan wurde geändert. Lade ihn vor dem Speichern erneut.',
  pinRecord: 'Für diese Sitzung als Favorit merken',
  unpinRecord: 'Aus Favoriten entfernen',
  searchHomeRecent: 'Zuletzt gesucht',
  workspaceConversation: 'Arbeitsbereich-Konversation',
  workspaceHistoryOpened: 'Im Arbeitsbereich geöffnet.',
  workspaceHistoryAssistAnswered: 'Die Assistenz hat ein Ergebnis geliefert.',
  articleIdentityMismatch: 'Es kam ein anderer Artikel zurück.',
  workspaceAiUnavailable:
    'Der Assistent ist hier nicht verfügbar. Suche und Navigation funktionieren weiterhin.',
  assistantCancel: 'Frage abbrechen',
  assistantCancelled: 'Frage abgebrochen.',
  assistantClear: 'Konversation leeren',
  assistantRecentGoals: 'Letzte Suchen und Ziele',
  assistantCleared: 'Konversation geleert.',
  assistantLoading: 'Antwort wird gesucht …',
  assistantWorking: 'Deine Frage wird bearbeitet',
  assistantSlow: 'Dauert etwas länger …',
  assistantStepSearchArticles: 'Artikel werden gesucht',
  assistantStepSearchArticlesDone: 'Artikel gesucht',
  assistantStepSearchPartners: 'Geschäftspartner werden gesucht',
  assistantStepSearchPartnersDone: 'Geschäftspartner gesucht',
  assistantStepReadDocuments: 'Dokumente werden gelesen',
  assistantStepReadDocumentsDone: 'Dokumente gelesen',
  assistantStepReadOrders: 'Aufträge werden gelesen',
  assistantStepReadOrdersDone: 'Aufträge gelesen',
  assistantStepReadStock: 'Bestand wird geprüft',
  assistantStepReadStockDone: 'Bestand geprüft',
  assistantStepReadPurchases: 'Bestellungen werden gelesen',
  assistantStepReadPurchasesDone: 'Bestellungen gelesen',
  assistantStepPrepareProposal: 'Vorschlag wird vorbereitet',
  assistantStepPrepareProposalDone: 'Vorschlag vorbereitet',
  assistantStepOther: 'Weitere Daten werden geprüft',
  assistantStepOtherDone: 'Weitere Daten geprüft',
  assistantStepCount: '{count} gefunden',
  assistantStepsTaken: 'Ausgeführte Schritte ({count})',
  assistantTableCaption: 'Ergebnis mit {count} Zeilen',
  assistantTableSingle: 'Ergebnis mit einer Zeile',
  assistantTableShown: '{shown} von {total} angezeigt.',
  assistantTableYes: 'ja',
  assistantTableNo: 'nein',
  assistantTableMore: '{count} weitere anzeigen',
  assistantCopyCustomerText: 'Kundentext kopieren',
  assistantCopied: 'Kopiert.',
  assistantCopyFailed:
    'Das Kopieren hat nicht geklappt. Markiere den Text stattdessen.',
  assistantExamples: 'Das kannst du stattdessen fragen oder sagen:',
  assistantInputInvalid: 'Bitte frag mit höchstens etwa 500 Zeichen.',
  assistantUnsupported:
    'Damit kann ich noch nicht helfen. Frag es anders oder nutze die Suche.',
  assistantArticleFilter: 'Bitte nenne die genaue Artikelnummer.',
  assistantDenied:
    'Der Zugriff wurde abgelehnt. Melde dich neu an oder bitte die Administration um die Berechtigung.',
  assistantMissing:
    'Der Assistent ist hier nicht eingerichtet. Die Administration kann ihn einrichten.',
  assistantModelOff:
    'Hier ist kein KI-Modell eingeschaltet. Die Administration kann eines einschalten.',
  assistantUnavailable:
    'Der Assistent ist gerade nicht erreichbar. Bitte frag später noch einmal.',
  assistantTimeout:
    'Die Antwort hat zu lange gedauert. Bitte frag noch einmal.',
  assistantLimit:
    'Das ist zu viel für eine Antwort. Bitte frag nach weniger auf einmal.',
  assistantBudget:
    'Das KI-Budget für diesen Monat ist aufgebraucht. Fragen zu einem einzelnen Beleg gehen weiterhin.',
  assistantBusy:
    'Gerade kommen viele Fragen auf einmal. Bitte frag in einer Minute noch einmal.',
  assistantInvalid:
    'Der Assistent hat keine brauchbare Antwort gegeben. Bitte frag noch einmal.',
  streamInterrupted: 'Die Antwort wurde unterbrochen. Bitte frag noch einmal.',
  assistantWithheld:
    'Aus den Daten ließ sich keine Antwort bestätigen. Prüfe unten die Quellen.',
  assistantEvidenceMissing:
    'Die Stammdaten haben für diese Abfrage nichts geliefert.',
  assistantEvidenceRejected: 'Diese Abfrage wurde abgelehnt.',
  assistantEvidenceLimited: 'Die Ergebnisse werden nur teilweise angezeigt.',
  assistantNoMatch: 'Keine passenden Einträge gefunden.',
  articleCatalog: 'Artikelkatalog',
  articleEdit: 'Bearbeiten',
  articleRenameInvalid: 'Gib eine Bezeichnung mit 1–120 Zeichen ein.',
  articleRenameConflict:
    'Der Artikel wurde inzwischen geändert. Lade ihn neu, bevor du ihn bearbeitest.',
  articleRenameUnverified:
    'Es ist nicht sicher, ob die Änderung gespeichert wurde. Lade den Artikel neu, bevor du ihn bearbeitest.',
  catalogQuery: 'Nach Artikelnummer oder Name suchen',
  catalogClear: 'Filter löschen',
  applyFilters: 'Filter anwenden',
  additionalFilters: 'Weitere Filter',
  activeFilters: 'Aktive Filter',
  removeFilter: 'Filter entfernen',
  extendedSearch: 'Erweiterte Suche',
  requiredField: 'Pflichtangabe',
  requiredMissingOne: 'Noch 1 Angabe fehlt',
  requiredMissingMany: 'Noch {count} Angaben fehlen',
  requiredMissingFocus: 'Zur ersten fehlenden Angabe springen',
  searchAllTypes: 'Alle Objekttypen',
  searchArticles: 'Artikel',
  searchPartners: 'Geschäftspartner',
  searchResultsFor: 'Ergebnisse für',
  searchMails: 'E-Mails',
  searchObjectType: 'Nach Objekttyp filtern',
  searchStartInHeader:
    'Gib oben in der Arbeitsbereichssuche einen Suchbegriff oder eine Geschäftsreferenz ein.',
  searchInvalidLink:
    'Dieser Suchlink ist ungültig. Starte oben eine neue Suche.',
  searchLocalOnly:
    'Dieser Suchtext bleibt in der aktuellen Ansicht und kann über den Link nicht erneut geöffnet werden.',
  catalogInvalid:
    'Diese Suche geht mit diesen Filtern nicht. Ändere oder lösche sie.',
  catalogTruncated:
    'Das Ergebnis ist begrenzt. Die Suche verfeinern, um weitere Treffer zu sehen.',
  catalogEmpty: 'Keine passenden Artikel in dieser Firma.',
  catalogSignIn: 'Melde dich an, um die Artikel zu sehen.',
  catalogDenied: 'Du darfst die Artikel dieser Firma nicht sehen.',
  catalogUnavailable:
    'Die Artikel konnten nicht geladen werden. Versuch es erneut.',
  catalogSort: 'Sortieren nach',
  columnSort: 'Spaltensortierung',
  moreActions: 'Weitere Aktionen',
  salesKeepOrder: 'Auftrag behalten',
  sortPageOnly: 'Sortierung gilt für diese Seite.',
  sortAscending: 'Aufsteigend',
  csvColumn: 'Spalte',
  sortDescending: 'Absteigend',
  catalogRelevance: 'Relevanz',
  catalogLegacyOrder: 'Reihenfolge des Dienstes',
  catalogPageEmpty:
    'Auf dieser Seite sind keine Treffer mehr. Gehe zurück oder starte eine neue Suche.',
  catalogPrevious: 'Vorherige Seite',
  catalogNext: 'Nächste Seite',
  catalogPage: 'Seite',
  pageOf: 'von',
  perPage: 'Pro Seite',
  workspaceWorkflowLinks: 'Abläufe im Arbeitsbereich',
  workspaceGoalEmpty: 'Gib ein Ziel ein.',
  workspaceGoalMissingSku: 'Ergänze die genaue Artikelnummer.',
  workspaceGoalMissingName: 'Ergänze die genaue Artikelbezeichnung.',
  stockUnit: 'Einheit',
  stockRevision: 'Materialrevision',
  stockNoRevision: 'Ohne Revision',
  stockPhysical: 'Physisch',
  stockHeld: 'Gebunden',
  stockNotEvidenced: 'Unbekannt',
  stockDenied:
    'Die Bestandsführung hat den Zugriff auf das gewählte Lager in dieser Organisation verweigert.',
  stockOwnerUnavailable:
    'Die Bestandsführung konnte keinen aktuellen, konsistenten Stand bestätigen. Versuch es später erneut.',
  stockLoading: 'Bestand wird geprüft…',
  workspaceGoalClarify:
    'Diese Eingabe entspricht keinem unterstützten Ziel. Beachte den Hinweis unten oder nutze die Navigation.',
  workspaceGoalDenied: 'Dafür fehlt dir in dieser Firma die Berechtigung.',
  workspaceGoalNotOpened:
    'Der Arbeitsbereich konnte dieses Ziel nicht öffnen. Versuche es erneut.',
  masterData: 'Stammdaten',
  products: 'Artikel',
  productIntro:
    'Durchstöbere hier die Artikel oder suche oben im Arbeitsbereich nach Artikelnummer oder Bezeichnung.',
  favorites: 'Favoriten',
  productGuide: 'Artikelhilfe',
  scopeMeaning:
    'Du siehst die Datensätze der Firma und Organisation, die oben links gewählt sind. Gehört ein gespeicherter Link zu einer anderen Firma, wechsle dort zu ihr.',
  guideLookup:
    'Gib eine Artikelnummer oder einen Teil der Bezeichnung in die zentrale Suche ein (Strg K). Auf dieser Seite filtert sie den Katalog, sonst zeigt sie passende Artikel mit Vorschau.',
  guideCatalogColumns:
    'Wähle eine Kategorie, um nach ihren Merkmalen zu filtern. In den Listeneinstellungen legst du fest, welche Merkmale für diese Kategorie als Spalten erscheinen.',
  guideArticleSearchLimit:
    'Die Suche nach der genauen Bezeichnung zeigt bis zu 5 Treffer und hat keine Folgeseite. Gibt es weitere Treffer, suche mit der genauen Artikelnummer nach dem Artikel.',
  guideRegister:
    'Gib eine interne Artikelnummer und eine verständliche Bezeichnung ein. „Artikel speichern“ legt den Artikel in den Stammdaten an. Dabei werden keine Einheiten festgelegt und keine Bestände gebucht.',
  glossary: 'Glossar',
  skuMeaning: 'Deine interne Nummer für diesen Artikel.',
  skuExample: 'Beispiel: BOLT-08.',
  stockUnitMeaning:
    'Die Bestandseinheit ist die Basiseinheit für Bestandsmengen. Wenn die Artikeleinheiten aktiviert sind, legst du dort die Einheit und Schrittweite fest. Das Speichern dieser Einstellungen bucht keinen Bestand.',
  stockUnitExample: 'Beispiel: EA für einzelne Stücke.',
  purchaseUnitMeaning:
    'Die Einkaufseinheit gibt an, in welcher Einheit du eine Menge einkaufst. In den Artikeleinheiten gilt standardmäßig die Bestandseinheit, sofern keine Einkaufspackung konfiguriert ist.',
  purchaseUnitExample:
    'Beispiel: Bei 12 Stück (EA) pro Karton (CASE) sind 2 CASE genau 24 EA.',
  revisionMeaning:
    'Eine Revision kennzeichnet eine Version eines Datensatzes oder einer Konfiguration.',
  revisionExample:
    'Beispiel: Revision 2 kennzeichnet Version 2 desselben Datensatzes.',
  access: 'Anmeldung',
  token: 'Demo-Token',
  hint: 'Verwende das kurzlebige Token aus der lokalen Identitäts-Testumgebung. Der Zugang bleibt bis zum Neuladen im Arbeitsspeicher.',
  useCredential: 'Für diese Sitzung verwenden',
  clearCredential: 'Sitzungszugang löschen',
  credentialReady:
    'Zugang für diese Sitzung hinterlegt. Der Dienst prüft ihn bei einer Anfrage.',
  credentialCleared: 'Sitzungszugang gelöscht.',
  register: 'Artikel anlegen',
  lookup: 'Über Artikel-ID finden',
  sku: 'Artikelnr.',
  name: 'Bezeichnung',
  id: 'Artikel-ID',
  skuHint: '1–32 Zeichen: A–Z, Ziffern oder Bindestrich.',
  skuNoSpaces: 'Keine Leerzeichen – nutze Bindestriche.',
  articleNameHint:
    'Gib eine verständliche Bezeichnung mit bis zu 120 Zeichen ein, zum Beispiel Schraube M8.',
  save: 'Speichern',
  cancel: 'Abbrechen',
  discard: 'Nicht gespeicherte Änderungen verwerfen?',
  details: 'Artikeldetails',
  revision: 'Revision',
  backToProducts: 'Zurück zu Artikeln',
  saved: 'Artikel angelegt.',
  loaded: 'Artikel abgerufen.',
  pimHeading: 'Lebenszyklus, Normteil und Nachfolger',
  pimPolicy: 'Lebenszyklus und Unternehmensvorgaben',
  pimLifecycle: 'Lebenszyklus',
  pimDraft: 'Entwurf',
  pimActive: 'Aktiv',
  pimPhaseOut: 'Auslaufend',
  pimObsolete: 'Veraltet',
  pimBlocked: 'Gesperrt',
  pimPreferred: 'Vorzugsteil',
  pimPreferredYes: 'Bevorzugt',
  pimPreferredNo: 'Nicht bevorzugt',
  pimStandardKind: 'Art der Normung',
  pimRegular: 'Reguläres Teil',
  pimStandard: 'Normteil',
  pimCompanyStandard: 'Unternehmensnormteil',
  pimDocumentUse: 'Verwendung in neuen Belegen',
  pimUseAllowed: 'Zulässig',
  pimUseDiscouraged: 'Nicht empfohlen',
  pimUseDenied: 'Nicht zulässig',
  pimRevisionChanged: 'Der Artikel wurde inzwischen geändert. Lade ihn neu.',
  pimPolicyDenied: 'Du darfst diese Angaben zum Artikel nicht sehen.',
  pimPolicyUnavailable:
    'Diese Angaben zum Artikel konnten nicht geladen werden.',
  pimPrimaryImage: 'Hauptbild',
  pimImageDenied: 'Zugriff auf Artikelbilder verweigert.',
  pimImageUnavailable: 'Das Artikelbild konnte nicht gelesen werden.',
  pimImageStorageUnavailable:
    'Der Speicher für Artikelbilder ist nicht verfügbar.',
  pimNoImage: 'Kein Hauptbild hinterlegt.',
  busy: 'Anfrage läuft …',
  lookupShowHits: 'Treffer zeigen',
  tokenMissing: 'Melde dich an, um fortzufahren.',
  invalid: 'Bitte Artikelnummer und Bezeichnung prüfen.',
  invalidId:
    'Dieser Link führt zu keinem Datensatz. Öffne den Datensatz aus seiner Liste.',
  duplicate:
    'Diese Artikelnummer ist bereits vergeben. Bitte ändere die Artikelnummer.',
  denied: 'Dafür fehlt dir in dieser Firma die Berechtigung.',
  missing: 'Kein Artikel mit dieser ID gefunden.',
  unavailable: 'Die Anfrage ist fehlgeschlagen. Versuche es erneut.',
  retryArticle: 'Artikel erneut abrufen',
  articleContextChanged:
    'Der Zugriffskontext hat sich geändert. Rufe den Artikel im gewählten Kontext erneut ab.',
};
export const messages = { en, de };
export type Message = keyof typeof en;
