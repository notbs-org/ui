import { provideHlmSidebarConfig } from '@spartan-ng/helm/sidebar';
import {
  administrationRedirect,
  apiAccessRoute,
  companiesRoute,
  rolesRoute,
  setupRoute,
  systemRoute,
  usersRoute,
} from './administration-routes';
import { usersManageGrant } from './access-api';
import { aiProgramsRoute, mcpManageGrant } from './mcp-api';
import {
  companyProfileRead,
  companyProfileRoute,
  companyProfileWrite,
} from './company-profile-api';
import {
  importGrants,
  importRoute,
  stockCorrectionGrants,
  stockImportRoute,
} from './master-data-import-api';
import { stockCorrectionRoute } from './stock-correction-api';
import { bootstrapApplication } from '@angular/platform-browser';
import { provideBrnButtonConfig } from '@spartan-ng/helm/button';
import {
  provideRouter,
  Router,
  TitleStrategy,
  type Routes,
  withNavigationErrorHandler,
} from '@angular/router';
import { calculationGrants } from './calculation-api';
import { calculationsRoute } from './calculation-list-api';
import { Calculations, CalculationsGuide } from './calculations';
import { PageTitleStrategy } from './document-title';
import { inject } from '@angular/core';
import {
  LucideActivity,
  LucideDatabase,
  LucideClipboardList,
  LucideFactory,
  LucideKanban,
  LucideLayoutDashboard,
  LucideShoppingCart,
  LucideWallet,
  LucideFiles,
  LucideWarehouse,
  LucideTimer,
  LucideWrench,
} from '@lucide/angular';
import { Shell } from './shell';
import { Workspace, WorkspaceAccess } from './workspace';
import { ArticleSearch } from './article-search';
import { ManualPurchase } from './manual-purchase';
import { bomExplorerRoute } from './bom-explorer-api';
import {
  measuredMaterialsRoute,
  measuredReadGrant,
} from './measured-definition-api';
import { stockRunGrants, stockRunsRoute } from './stock-run-api';
import { purchaseDirectoryRoute } from './purchase-directory-api';
import { inboundMailRoute, mailGrants, mailRoute } from './mail-api';
import {
  assistantMailGrant,
  assistantMailRoute,
  assistantRequestRoute,
  duplicateGrants,
  duplicatesRoute,
  storageGrant,
  storageRoute,
} from './assistant-package-api';
import {
  orderPurchasingGrants,
  reorderRoute,
  stockOrderRoute,
} from './order-purchasing-api';
import {
  documentGrants,
  documentsInboxRoute,
  documentsRoute,
} from './documents-api';
import {
  classificationRead,
  isLoopback,
  platformDiagnosticsPermissions,
  purchaseOrderRead,
  salesOrderRead,
} from './article-api';
import {
  classificationAttributePath,
  classificationAttributesRoute,
  classificationRevisionPath,
  classificationRoute,
  createAttributeRoute,
  classTemplatesRoute,
  createClassRoute,
} from './article-classification-api';
import { authCallbackPath, supportsBrowserSignIn } from './browser-identity';
import {
  Products,
  ProductDetail,
  ClassifiedProductGuide,
  ProductGuide,
} from './products';
import { confirmLeave, ProductRegistration } from './article-new';
import { SHELL_REGISTRATION, type ShellRegistration } from './navigation';
import { assemblyGrants, assemblyOrdersRoute } from './assembly-order-api';
import { SignInCallback } from './sign-in-callback';
import { Partners } from './partners';
import { partnersRoute, partnerRead } from './partner-api';
import { PartnerDetail } from './partner-detail';
import { PartnerGuide } from './master-data-glossary';
import { ClassificationGuide } from './classification-guide';
import { ManualPurchaseGuide } from './purchasing-guide';
import { SalesOrders } from './sales-orders';
import { SalesQuotationGuide, SalesQuotations } from './sales-quotations';
import { SalesInvoiceGuide, SalesInvoices } from './sales-invoices';
import { OpenItems, OpenItemsGuide } from './open-items';
import {
  exportGrants,
  bankStatementRoute,
  openItemGrants,
  openItemsRoute,
  taxAdvisorExportRoute,
} from './open-items-api';
import { TaxAdvisorExport, TaxAdvisorExportGuide } from './tax-advisor-export';
import { recurringInvoicesRoute } from './service-invoice-api';
import { SalesInvoiceDetail } from './sales-invoice-detail';
import { invoiceGrants, salesInvoicesRoute } from './sales-invoice-api';
import {
  supplierInvoiceGrants,
  supplierInvoicesRoute,
} from './supplier-invoice-api';
import { SupplierInvoiceGuide, SupplierInvoices } from './supplier-invoices';
import { SupplierInvoiceDetail } from './supplier-invoice-detail';
import {
  InboundMail,
  InboundMailDetail,
  InboundMailGuide,
} from './inbound-mail';
import { SalesQuotationDetail } from './sales-quotation-detail';
import { quotationGrants, salesQuotationsRoute } from './sales-quotation-api';
import { salesOrdersRoute } from './sales-api';
import { SalesOrderDetail, SalesOrderGuide } from './sales-order-detail';
import {
  salesOrderBoardRoute,
  salesOrderFileSegment,
} from './sales-order-flow';
import {
  AdministrationGuide,
  RolesGuide,
  ServiceGuide,
  ModelsGuide,
  SystemGuide,
  BomGuide,
  DocumentsGuide,
  ImportGuide,
  KanbanGuide,
  PurchaseDirectoryGuide,
  ReorderGuide,
  SalesListGuide,
  WarehouseGuide,
} from './workspace-guides';
import { OrderReservation } from './order-reservation';
import { DeliveredUnitGuide } from './delivered-unit-guide';
import {
  deliveredUnitRead,
  deliveredUnitsRoute,
  toolsRoute,
} from './delivered-unit-api';
import { serviceCasesRoute } from './service-case-api';
import { workingTimeGrants, workingTimeRoute } from './working-time-api';
import {
  workloadGrants,
  workloadRoute,
  workloadTryRoute,
} from './workload-api';
import { functionsManageGrant } from './company-functions';
import { articleSearchRoute } from './workspace-goal-navigation';
import { extendedSearchRoute } from './workspace-search-state';
import { warehouseReaders, warehouseRoute } from './warehouse-api';
import { shelfGrants } from './shelf-api';
import { stockAgeGrants, stockAgeRoute } from './stock-age-api';
import { shelfOverviewRoute } from './shelf-overview-route';
import { goodsReceiptGrants, goodsReceiptRoute } from './goods-receipt-route';
import { flowsRoute } from './flows';
import { ReceiptGuide, receiptHelp } from './handbook';
import { kanbanGrants, kanbanRoute } from './kanban-api';
import {
  workspaceModelsGrant,
  workspaceModelsRoute,
} from './workspace-models-api';

const registration: ShellRegistration = {
  modules: [
    {
      schemaVersion: 1,
      id: 'workspace',
      section: 'workspace',
      label: 'workspace',
      icon: LucideLayoutDashboard,
      route: '/',
      groups: [],
    },
    {
      // The whole order: sales, purchasing, shipping, billing and payment.
      schemaVersion: 1,
      id: 'order-flow',
      section: 'workspace',
      label: 'salesOrderBoard',
      icon: LucideKanban,
      route: salesOrderBoardRoute,
      groups: [],
      anyPermission: [salesOrderRead],
    },
    {
      schemaVersion: 1,
      id: 'working-time',
      section: 'workspace',
      label: 'workingTime',
      icon: LucideTimer,
      route: workingTimeRoute,
      groups: [],
      permissions: [workingTimeGrants.record],
      feature: 'working-time',
    },
    {
      schemaVersion: 1,
      id: 'master-data',
      section: 'workspace',
      label: 'masterData',
      icon: LucideDatabase,
      route: '/products',
      groups: [
        {
          id: 'catalog',
          label: 'catalog',
          entries: [
            { id: 'products', label: 'products', route: '/products' },
            {
              id: 'article-classifications',
              label: 'articleClasses',
              route: classificationRoute,
              permissions: [classificationRead],
            },
            {
              id: 'partners',
              label: 'partners',
              route: partnersRoute,
              permissions: [partnerRead],
            },
            {
              id: 'master-data-import',
              label: 'importTitle',
              route: importRoute,
              anyPermission: [importGrants.check, stockCorrectionGrants.write],
            },
            {
              id: 'master-data-duplicates',
              label: 'duplicatesTitle',
              route: duplicatesRoute,
              anyPermission: [
                duplicateGrants.articles,
                duplicateGrants.partners,
              ],
            },
          ],
        },
      ],
    },
    {
      schemaVersion: 1,
      id: 'sales',
      section: 'operations',
      label: 'salesModule',
      icon: LucideShoppingCart,
      route: salesOrdersRoute,
      groups: [
        {
          id: 'sales-documents',
          label: 'salesArea',
          entries: [
            {
              id: 'sales-calculations',
              label: 'calculations',
              route: calculationsRoute,
              permissions: [calculationGrants.read],
            },
            {
              id: 'sales-quotations',
              label: 'salesQuotationList',
              route: salesQuotationsRoute,
              permissions: [quotationGrants.read],
            },
            {
              id: 'sales-orders',
              label: 'salesOrderList',
              route: salesOrdersRoute,
              permissions: [salesOrderRead],
            },
            {
              id: 'sales-invoices',
              label: 'salesInvoiceList',
              route: salesInvoicesRoute,
              permissions: [invoiceGrants.read],
            },
            {
              id: 'sales-recurring-invoices',
              label: 'recurringInvoices',
              route: recurringInvoicesRoute,
              permissions: [invoiceGrants.read],
            },
          ],
        },
      ],
      anyPermission: [
        salesOrderRead,
        quotationGrants.read,
        invoiceGrants.read,
        calculationGrants.read,
      ],
    },
    {
      schemaVersion: 1,
      id: 'manufacturing',
      section: 'operations',
      label: 'manufacturing',
      // Hidden only for a company that switched own assembly off.
      feature: 'manufacturing',
      icon: LucideFactory,
      route: bomExplorerRoute,
      groups: [
        {
          id: 'manufacturing-structure',
          label: 'manufacturing',
          entries: [
            {
              id: 'bom-explorer',
              label: 'bomExplorer',
              route: bomExplorerRoute,
              permissions: ['manufacturing.plan.read'],
            },
            {
              id: 'workload',
              label: 'workload',
              route: workloadRoute,
              permissions: [workloadGrants.read],
              feature: 'workload',
            },
            {
              id: 'assembly-orders',
              label: 'assemblyOrders',
              route: assemblyOrdersRoute,
              permissions: [assemblyGrants.read],
              feature: 'assembly',
            },
            {
              id: 'stock-runs',
              label: 'stockRuns',
              route: stockRunsRoute,
              anyPermission: [stockRunGrants.read, stockRunGrants.posting],
            },
          ],
        },
      ],
      anyPermission: [
        'manufacturing.plan.read',
        measuredReadGrant,
        assemblyGrants.read,
        workloadGrants.read,
        stockRunGrants.read,
        stockRunGrants.posting,
      ],
    },
    {
      schemaVersion: 1,
      id: 'procurement',
      section: 'operations',
      label: 'purchaseDirectory',
      icon: LucideClipboardList,
      route: purchaseDirectoryRoute,
      groups: [
        {
          id: 'purchasing',
          label: 'purchasingArea',
          entries: [
            {
              id: 'purchase-orders',
              label: 'purchaseDirectoryNav',
              route: purchaseDirectoryRoute,
              permissions: [purchaseOrderRead],
            },
            {
              id: 'supplier-invoices',
              label: 'supplierInvoiceList',
              route: supplierInvoicesRoute,
              permissions: [supplierInvoiceGrants.read],
            },
            {
              id: 'reorder',
              label: 'reorder',
              route: reorderRoute,
              permissions: [
                orderPurchasingGrants.read,
                orderPurchasingGrants.reservation,
                orderPurchasingGrants.article,
                orderPurchasingGrants.partner,
              ],
            },
            {
              id: 'stock-order',
              label: 'stockOrderMenu',
              route: stockOrderRoute,
              permissions: [
                orderPurchasingGrants.draft,
                orderPurchasingGrants.article,
                orderPurchasingGrants.partner,
              ],
            },
          ],
        },
      ],
      permissions: [purchaseOrderRead],
    },
    // No ledger (ROADMAP #804): receivables and payables from the invoices,
    // and the export for the tax advisor.
    {
      schemaVersion: 1,
      id: 'finance',
      section: 'operations',
      label: 'financeModule',
      icon: LucideWallet,
      route: openItemsRoute,
      groups: [
        {
          id: 'finance-area',
          label: 'financeArea',
          entries: [
            {
              id: 'open-items',
              label: 'openItemsTitle',
              route: openItemsRoute,
              anyPermission: [
                openItemGrants.receivable,
                openItemGrants.payable,
              ],
            },
            {
              id: 'bank-statement',
              label: 'bankStatementTitle',
              route: bankStatementRoute,
              permissions: [invoiceGrants.read, invoiceGrants.payment],
              feature: 'bank-statement',
            },
            {
              id: 'tax-advisor-export',
              label: 'taxExportTitle',
              route: taxAdvisorExportRoute,
              anyPermission: [exportGrants.receivable, exportGrants.payable],
            },
          ],
        },
      ],
      anyPermission: [openItemGrants.receivable, openItemGrants.payable],
    },
    {
      schemaVersion: 1,
      id: 'inventory',
      section: 'operations',
      label: 'warehouseWorkspace',
      feature: 'warehouse',
      icon: LucideWarehouse,
      route: warehouseRoute,
      groups: [
        {
          id: 'inventory-stock',
          label: 'stockGroup',
          entries: [
            {
              id: 'warehouse',
              label: 'warehouseOverview',
              route: warehouseRoute,
              anyPermission: [...warehouseReaders, kanbanGrants.read],
            },
            {
              id: 'shelves',
              label: 'shelfOverview',
              route: shelfOverviewRoute,
              permissions: [shelfGrants.shelves],
            },
            {
              id: 'stock-ages',
              label: 'stockAges',
              route: stockAgeRoute,
              permissions: [...stockAgeGrants],
            },
            {
              id: 'goods-receipts',
              label: 'goodsReceipts',
              route: goodsReceiptRoute,
              permissions: [...goodsReceiptGrants],
            },
            {
              id: 'kanban',
              label: 'kanbanTitle',
              route: kanbanRoute,
              permissions: [kanbanGrants.read],
            },
            {
              id: 'stock-correction',
              label: 'stockCorrectionTitle',
              route: stockCorrectionRoute,
              permissions: [
                stockCorrectionGrants.read,
                stockCorrectionGrants.write,
              ],
            },
          ],
        },
      ],
      anyPermission: [
        ...warehouseReaders,
        kanbanGrants.read,
        stockCorrectionGrants.write,
      ],
    },
    {
      schemaVersion: 1,
      id: 'service',
      section: 'operations',
      label: 'serviceModule',
      icon: LucideWrench,
      route: serviceCasesRoute,
      groups: [
        {
          id: 'service-area',
          label: 'serviceModule',
          entries: [
            {
              id: 'service-cases',
              label: 'serviceCases',
              route: serviceCasesRoute,
              permissions: [deliveredUnitRead],
            },
            {
              id: 'delivered-units',
              label: 'deliveredUnits',
              route: deliveredUnitsRoute,
              permissions: [deliveredUnitRead],
            },
            {
              id: 'tools',
              label: 'tools',
              route: toolsRoute,
              permissions: [deliveredUnitRead],
            },
          ],
        },
      ],
      permissions: [deliveredUnitRead],
    },
    {
      schemaVersion: 1,
      id: 'documents',
      section: 'support',
      label: 'documentsDirectory',
      icon: LucideFiles,
      route: documentsRoute,
      groups: [
        {
          id: 'documents-area',
          label: 'documentsDirectory',
          entries: [
            {
              id: 'documents-directory',
              label: 'documentsDirectoryAll',
              route: documentsRoute,
              permissions: [documentGrants.read, documentGrants.directory],
            },
            {
              id: 'documents-inbox',
              label: 'docInbox',
              route: documentsInboxRoute,
              permissions: [documentGrants.read],
            },
            {
              id: 'inbound-mail',
              label: 'inboundMail',
              route: inboundMailRoute,
              permissions: [mailGrants.read],
            },
          ],
        },
      ],
      permissions: [documentGrants.read, documentGrants.directory],
    },
    {
      schemaVersion: 1,
      id: 'administration',
      section: 'support',
      label: 'administration',
      icon: LucideActivity,
      route: systemRoute,
      groups: [
        {
          id: 'administration-tools',
          label: 'administration',
          entries: [
            {
              id: 'company-setup',
              label: 'setupArea',
              route: setupRoute,
              permissions: [companyProfileWrite],
            },
            {
              id: 'admin-users',
              label: 'adminUsers',
              route: usersRoute,
              permissions: [usersManageGrant],
            },
            {
              id: 'admin-roles',
              label: 'adminRoles',
              route: rolesRoute,
              permissions: [usersManageGrant],
            },
            {
              id: 'admin-api-access',
              label: 'outsideAccess',
              route: apiAccessRoute,
              anyPermission: [usersManageGrant, mcpManageGrant],
            },
            {
              id: 'admin-companies',
              label: 'adminOrganizations',
              route: companiesRoute,
              // The company's own settings are here, too.
              anyPermission: [assemblyGrants.settings, functionsManageGrant],
            },
            {
              id: 'company-profile',
              label: 'adminLetterhead',
              route: companyProfileRoute,
              permissions: [companyProfileRead],
            },
            {
              id: 'mail',
              label: 'mailSettings',
              route: mailRoute,
              anyPermission: [
                mailGrants.read,
                mailGrants.manage,
                mailGrants.configure,
              ],
            },
            {
              id: 'assistant-mail',
              label: 'assistantRequestsTitle',
              route: assistantMailRoute,
              permissions: [assistantMailGrant],
            },
            {
              id: 'documents-storage',
              label: 'storageTitle',
              route: storageRoute,
              permissions: [storageGrant],
            },
            {
              id: 'ai-models',
              label: 'adminModels',
              route: workspaceModelsRoute,
              anyPermission: [workspaceModelsGrant, 'platform.health.read'],
            },
            {
              id: 'admin-system',
              label: 'adminSystem',
              route: systemRoute,
              anyPermission: [...platformDiagnosticsPermissions],
            },
          ],
        },
      ],
      anyPermission: [
        ...platformDiagnosticsPermissions,
        workspaceModelsGrant,
        usersManageGrant,
        companyProfileRead,
        assemblyGrants.settings,
        mcpManageGrant,
        functionsManageGrant,
        mailGrants.read,
        mailGrants.manage,
        assistantMailGrant,
        storageGrant,
      ],
    },
  ],
  panels: [
    { id: 'import-guide', title: 'importGuide', component: ImportGuide },
    { id: 'reorder-guide', title: 'reorderGuide', component: ReorderGuide },
    {
      id: 'documents-guide',
      title: 'documentsGuide',
      component: DocumentsGuide,
    },
    {
      id: 'administration-guide',
      title: 'administrationGuide',
      component: AdministrationGuide,
    },
    { id: 'models-guide', title: 'adminModels', component: ModelsGuide },
    { id: 'roles-guide', title: 'adminRoles', component: RolesGuide },
    { id: 'service-guide', title: 'svcLifecycle', component: ServiceGuide },
    { id: 'system-guide', title: 'adminSystem', component: SystemGuide },
    {
      id: 'warehouse-guide',
      title: 'warehouseGuide',
      component: WarehouseGuide,
    },
    { id: 'kanban-guide', title: 'kanbanGuide', component: KanbanGuide },
    {
      id: receiptHelp,
      title: 'goodsReceipts',
      component: ReceiptGuide,
      permissions: goodsReceiptGrants,
    },
    { id: 'bom-guide', title: 'bomGuide', component: BomGuide },
    {
      id: 'purchase-directory-guide',
      title: 'purchaseDirectoryGuide',
      component: PurchaseDirectoryGuide,
    },
    {
      id: 'sales-list-guide',
      title: 'salesListGuide',
      component: SalesListGuide,
    },
    {
      id: 'calculations-guide',
      title: 'calculations',
      component: CalculationsGuide,
    },
    {
      id: 'sales-quotation-guide',
      title: 'salesQuotationGuide',
      component: SalesQuotationGuide,
    },
    {
      id: 'sales-order-guide',
      title: 'salesOrderGuide',
      component: SalesOrderGuide,
    },
    {
      id: 'sales-invoice-guide',
      title: 'salesInvoiceGuide',
      component: SalesInvoiceGuide,
    },
    {
      id: 'open-items-guide',
      title: 'openItemsGuide',
      component: OpenItemsGuide,
    },
    {
      id: 'tax-advisor-export-guide',
      title: 'taxExportGuide',
      component: TaxAdvisorExportGuide,
    },
    {
      id: 'supplier-invoice-guide',
      title: 'supplierInvoiceGuide',
      component: SupplierInvoiceGuide,
    },
    {
      id: 'inbound-mail-guide',
      title: 'inboundMailGuide',
      component: InboundMailGuide,
    },
    { id: 'product-guide', title: 'productGuide', component: ProductGuide },
    {
      id: 'classified-product-guide',
      title: 'productGuide',
      component: ClassifiedProductGuide,
    },
    {
      id: 'classification-guide',
      title: 'classificationGuide',
      component: ClassificationGuide,
    },
    { id: 'partner-guide', title: 'partnerGuide', component: PartnerGuide },
    {
      id: 'manual-purchase-guide',
      title: 'manualPurchaseGuide',
      component: ManualPurchaseGuide,
    },
    {
      id: 'delivered-unit-guide',
      title: 'deliveredUnit',
      component: DeliveredUnitGuide,
    },
  ],
  access: {
    installed: new Set([
      'workspace',
      'order-flow',
      'working-time',
      'master-data',
      'inventory',
      'procurement',
      'manufacturing',
      'administration',
      'sales',
      'finance',
      'service',
      'documents',
    ]),
    enabled: new Set([
      'workspace',
      'order-flow',
      'working-time',
      'master-data',
      'inventory',
      'procurement',
      'manufacturing',
      'administration',
      'sales',
      'finance',
      'service',
      'documents',
    ]),
    permissions: new Set(),
  },
  localSetup: isLoopback(),
};

const loadClassification = () =>
  import('./article-classification').then((page) => page.ArticleClassification);
const loadClassComposer = () =>
  import('./compose-article-class').then((page) => page.ComposeArticleClass);
const loadWarehouse = () =>
  import('./warehouse-workspace').then((page) => page.WarehouseWorkspace);
const loadGoodsReceipt = () =>
  import('./goods-receipt').then((page) => page.GoodsReceipt);
const loadKanban = () =>
  import('./kanban-workspace').then((page) => page.KanbanWorkspace);
const loadPurchaseDirectory = () =>
  import('./purchase-directory').then((page) => page.PurchaseDirectory);
const loadDocuments = () =>
  import('./documents-directory').then((page) => page.DocumentsDirectory);
const loadBomAnalysis = () =>
  import('./bom-analysis').then((page) => page.BomAnalysis);

const routes: Routes = [
  { path: '', component: Workspace, data: { module: 'workspace' } },
  {
    path: purchaseDirectoryRoute.slice(1),
    loadComponent: loadPurchaseDirectory,
    data: { module: 'procurement', panel: 'purchase-directory-guide' },
  },
  {
    path: `${purchaseDirectoryRoute.slice(1)}/:reference`,
    loadComponent: loadPurchaseDirectory,
    data: { module: 'procurement', panel: 'purchase-directory-guide' },
  },
  {
    path: reorderRoute.slice(1),
    loadComponent: () => import('./reorder').then((page) => page.Reorder),
    data: { module: 'procurement', panel: 'reorder-guide' },
  },
  {
    path: stockOrderRoute.slice(1),
    loadComponent: () =>
      import('./stock-order').then((page) => page.StockOrder),
    canDeactivate: [confirmLeave],
    data: { module: 'procurement' },
  },
  {
    path: supplierInvoicesRoute.slice(1),
    component: SupplierInvoices,
    data: { module: 'procurement', panel: 'supplier-invoice-guide' },
  },
  {
    path: `${supplierInvoicesRoute.slice(1)}/:invoiceId`,
    component: SupplierInvoiceDetail,
    data: { module: 'procurement', panel: 'supplier-invoice-guide' },
  },
  {
    path: inboundMailRoute.slice(1),
    component: InboundMail,
    data: { module: 'documents', panel: 'inbound-mail-guide' },
  },
  {
    path: `${inboundMailRoute.slice(1)}/:mailId`,
    component: InboundMailDetail,
    data: { module: 'documents', panel: 'inbound-mail-guide' },
  },
  {
    path: documentsRoute.slice(1),
    loadComponent: loadDocuments,
    data: { module: 'documents', panel: 'documents-guide' },
  },
  {
    path: documentsInboxRoute.slice(1),
    loadComponent: () =>
      import('./documents-inbox').then((module) => module.DocumentsInbox),
    data: { module: 'documents', panel: 'documents-guide' },
  },
  {
    path: `${documentsRoute.slice(1)}/:id`,
    loadComponent: loadDocuments,
    data: { module: 'documents', panel: 'documents-guide' },
  },
  {
    path: warehouseRoute.slice(1),
    loadComponent: loadWarehouse,
    data: { module: 'inventory', panel: 'warehouse-guide' },
  },
  {
    path: stockAgeRoute.slice(1),
    loadComponent: () => import('./stock-ages').then((p) => p.StockAgesPage),
    data: { module: 'inventory', panel: 'warehouse-guide' },
  },
  {
    path: goodsReceiptRoute.slice(1),
    loadComponent: loadGoodsReceipt,
    data: { module: 'inventory', panel: receiptHelp },
  },
  {
    path: `${goodsReceiptRoute.slice(1)}/:id`,
    loadComponent: loadGoodsReceipt,
    data: { module: 'inventory', panel: receiptHelp },
  },
  {
    path: `${goodsReceiptRoute.slice(1)}/:id/new`,
    loadComponent: () =>
      import('./goods-receipt-new').then((page) => page.GoodsReceiptNew),
    canDeactivate: [confirmLeave],
    data: { module: 'inventory', panel: receiptHelp },
  },
  {
    path: `${goodsReceiptRoute.slice(1)}/:id/:receipt`,
    loadComponent: loadGoodsReceipt,
    data: { module: 'inventory', panel: receiptHelp },
  },
  {
    path: workingTimeRoute.slice(1),
    loadComponent: () =>
      import('./working-time-page').then((page) => page.WorkingTimePage),
    data: { module: 'working-time' },
  },
  {
    path: deliveredUnitsRoute.slice(1),
    loadComponent: () =>
      import('./delivered-units').then((page) => page.DeliveredUnits),
    data: { module: 'service', panel: 'delivered-unit-guide' },
  },
  {
    path: toolsRoute.slice(1),
    loadComponent: () => import('./tools').then((page) => page.Tools),
    data: { module: 'service' },
  },
  {
    path: serviceCasesRoute.slice(1),
    loadComponent: () =>
      import('./service-cases').then((page) => page.ServiceCases),
    data: { module: 'service', panel: 'delivered-unit-guide' },
  },
  {
    path: `${serviceCasesRoute.slice(1)}/:id`,
    loadComponent: () =>
      import('./service-case-link').then((page) => page.ServiceCaseLink),
    data: { module: 'service', panel: 'delivered-unit-guide' },
  },
  {
    path: `${deliveredUnitsRoute.slice(1)}/:serial`,
    loadComponent: () =>
      import('./delivered-unit').then((page) => page.DeliveredUnitPage),
    data: { module: 'service', panel: 'delivered-unit-guide' },
  },
  {
    path: kanbanRoute.slice(1),
    loadComponent: loadKanban,
    data: { module: 'inventory', panel: 'kanban-guide' },
  },
  {
    path: `${kanbanRoute.slice(1)}/new`,
    loadComponent: loadKanban,
    data: { module: 'inventory', create: true },
  },
  {
    path: `${kanbanRoute.slice(1)}/points/:point`,
    loadComponent: loadKanban,
    data: { module: 'inventory', panel: 'kanban-guide' },
  },
  {
    path: `${kanbanRoute.slice(1)}/requests/:request`,
    loadComponent: loadKanban,
    data: { module: 'inventory', panel: 'kanban-guide' },
  },
  {
    path: shelfOverviewRoute.slice(1),
    loadComponent: () =>
      import('./shelf-overview').then((page) => page.ShelfOverview),
    data: { module: 'inventory', panel: 'warehouse-guide' },
  },
  {
    path: `${warehouseRoute.slice(1)}/:id`,
    loadComponent: loadWarehouse,
    data: { module: 'inventory', panel: 'warehouse-guide' },
  },
  {
    path: `${warehouseRoute.slice(1)}/:id/reservations/:reservation`,
    loadComponent: loadWarehouse,
    data: { module: 'inventory', panel: 'warehouse-guide' },
  },
  {
    path: articleSearchRoute.slice(1),
    component: ArticleSearch,
    data: { module: 'workspace', panel: 'product-guide' },
  },
  {
    path: extendedSearchRoute.slice(1),
    loadComponent: () =>
      import('./extended-search').then((page) => page.ExtendedSearch),
    data: { module: 'workspace' },
  },
  {
    path: 'purchase-drafts',
    component: ManualPurchase,
    data: { module: 'workspace', panel: 'manual-purchase-guide' },
  },
  {
    path: 'purchase-drafts/:id',
    component: ManualPurchase,
    data: { module: 'workspace', panel: 'manual-purchase-guide' },
  },
  {
    path: 'products',
    data: { module: 'master-data' },
    children: [
      { path: '', component: Products, data: { panel: 'product-guide' } },
      {
        path: classificationRoute.slice('/products/'.length),
        loadComponent: loadClassification,
        data: { panel: 'classification-guide' },
      },
      {
        path: classificationAttributesRoute.slice('/products/'.length),
        loadComponent: loadClassification,
        data: { attributes: true, panel: 'classification-guide' },
      },
      {
        path: classTemplatesRoute.slice('/products/'.length),
        loadComponent: () =>
          import('./class-templates').then((page) => page.ClassTemplates),
        data: { panel: 'classification-guide' },
      },
      {
        path: createClassRoute.slice('/products/'.length),
        loadComponent: loadClassComposer,
        data: { panel: 'classification-guide' },
      },
      {
        path: `${classificationRevisionPath}/new`,
        loadComponent: loadClassComposer,
        data: { successor: true, panel: 'classification-guide' },
      },
      {
        path: classificationRevisionPath,
        loadComponent: loadClassification,
        data: { exact: true, panel: 'classification-guide' },
      },
      {
        path: classificationAttributePath,
        loadComponent: loadClassification,
        data: { exact: true, attributes: true, panel: 'classification-guide' },
      },
      {
        path: createAttributeRoute.slice('/products/'.length),
        loadComponent: () =>
          import('./create-article-attribute').then(
            ({ CreateArticleAttribute }) => CreateArticleAttribute,
          ),
        data: { panel: 'classification-guide' },
      },
      {
        path: 'sku/:sku',
        loadComponent: () =>
          import('./article-by-sku').then((page) => page.ArticleBySku),
      },
      {
        path: 'search-by-name',
        component: ArticleSearch,
        data: { exactName: true, panel: 'product-guide' },
      },
      {
        path: 'new',
        component: ProductRegistration,
        canDeactivate: [confirmLeave],
        data: { panel: 'product-guide' },
      },
      {
        path: ':id',
        component: ProductDetail,
        data: { panel: 'classified-product-guide', sectionTabs: true },
      },
    ],
  },
  {
    path: aiProgramsRoute.slice(1),
    loadComponent: () =>
      import('./ai-programs').then((page) => page.AiPrograms),
    data: { module: 'workspace' },
  },
  {
    path: 'local-access',
    component: WorkspaceAccess,
    canMatch: [supportsBrowserSignIn],
  },
  {
    path: authCallbackPath.slice(1),
    component: SignInCallback,
    canMatch: [supportsBrowserSignIn],
  },
  {
    path: partnersRoute.slice(1),
    component: Partners,
    data: { module: 'master-data', panel: 'partner-guide' },
  },
  {
    path: `${partnersRoute.slice(1)}/new`,
    loadComponent: () =>
      import('./partner-new').then((page) => page.PartnerNew),
    canDeactivate: [confirmLeave],
    data: { module: 'master-data', panel: 'partner-guide' },
  },
  {
    path: `${partnersRoute.slice(1)}/:id/file`,
    loadComponent: () =>
      import('./partner-file').then((page) => page.PartnerFile),
    data: { module: 'master-data', panel: 'partner-guide' },
  },
  {
    path: `${partnersRoute.slice(1)}/:id`,
    component: PartnerDetail,
    data: { module: 'master-data', panel: 'partner-guide' },
  },
  {
    path: measuredMaterialsRoute.slice(1),
    loadComponent: () =>
      import('./measured-materials').then((page) => page.MeasuredMaterials),
    data: { module: 'manufacturing' },
  },
  {
    path: workloadTryRoute.slice(1),
    loadComponent: () =>
      import('./workload-try').then((page) => page.WorkloadTry),
    data: { module: 'manufacturing', entry: workloadRoute },
  },
  {
    path: workloadRoute.slice(1),
    loadComponent: () => import('./workload').then((page) => page.WorkloadPage),
    data: { module: 'manufacturing' },
  },
  {
    path: assemblyOrdersRoute.slice(1),
    loadComponent: () =>
      import('./assembly-orders').then((page) => page.AssemblyOrders),
    data: { module: 'manufacturing' },
  },
  {
    path: `${assemblyOrdersRoute.slice(1)}/:id`,
    loadComponent: () =>
      import('./assembly-order-detail').then(
        (page) => page.AssemblyOrderDetail,
      ),
    data: { module: 'manufacturing' },
  },
  {
    path: stockRunsRoute.slice(1),
    loadComponent: () =>
      import('./stock-run-workspace').then((page) => page.StockRunWorkspace),
    data: { module: 'manufacturing' },
  },
  {
    path: `${stockRunsRoute.slice(1)}/new/:sku/:revision`,
    loadComponent: () =>
      import('./stock-run-workspace').then((page) => page.StockRunWorkspace),
    data: { module: 'manufacturing', record: true },
  },
  {
    path: `${stockRunsRoute.slice(1)}/:id`,
    loadComponent: () =>
      import('./stock-run-workspace').then((page) => page.StockRunWorkspace),
    data: { module: 'manufacturing' },
  },
  {
    path: bomExplorerRoute.slice(1),
    loadComponent: () =>
      import('./bom-directory').then((page) => page.BomDirectory),
    data: { module: 'manufacturing', panel: 'bom-guide' },
  },
  {
    path: `${bomExplorerRoute.slice(1)}/article/:sku`,
    loadComponent: () =>
      import('./article-by-sku').then((page) => page.ArticleBySku),
    data: { module: 'manufacturing' },
  },
  {
    path: `${bomExplorerRoute.slice(1)}/explosion/:sku`,
    loadComponent: loadBomAnalysis,
    data: { module: 'manufacturing', panel: 'bom-guide' },
  },
  {
    path: `${bomExplorerRoute.slice(1)}/where-used/:sku`,
    loadComponent: loadBomAnalysis,
    data: { module: 'manufacturing', analysis: 'usage' },
  },
  {
    path: `${bomExplorerRoute.slice(1)}/where-used/:sku/:revision`,
    loadComponent: loadBomAnalysis,
    data: { module: 'manufacturing', analysis: 'usage' },
  },
  {
    path: `${bomExplorerRoute.slice(1)}/:sku/:revision/structure`,
    loadComponent: loadBomAnalysis,
    data: { module: 'manufacturing', panel: 'bom-guide' },
  },
  {
    path: `${bomExplorerRoute.slice(1)}/:sku/:revision`,
    loadComponent: () => import('./bom-detail').then((page) => page.BomDetail),
    data: { module: 'manufacturing', panel: 'bom-guide' },
  },
  {
    path: salesOrdersRoute.slice(1),
    component: SalesOrders,
    data: { module: 'sales', panel: 'sales-list-guide' },
  },
  {
    path: calculationsRoute.slice(1),
    component: Calculations,
    data: { module: 'sales', panel: 'calculations-guide' },
  },
  {
    path: `${calculationsRoute.slice(1)}/:quotationId`,
    component: SalesQuotationDetail,
    data: { module: 'sales', panel: 'calculations-guide' },
  },
  {
    path: salesQuotationsRoute.slice(1),
    component: SalesQuotations,
    data: { module: 'sales', panel: 'sales-quotation-guide' },
  },
  {
    path: openItemsRoute.slice(1),
    component: OpenItems,
    data: { module: 'finance', panel: 'open-items-guide' },
  },
  {
    path: bankStatementRoute.slice(1),
    loadComponent: () =>
      import('./bank-statement').then((page) => page.BankStatement),
    data: { module: 'finance' },
  },
  {
    path: taxAdvisorExportRoute.slice(1),
    component: TaxAdvisorExport,
    data: { module: 'finance', panel: 'tax-advisor-export-guide' },
  },
  {
    path: salesInvoicesRoute.slice(1),
    component: SalesInvoices,
    data: { module: 'sales', panel: 'sales-invoice-guide' },
  },
  {
    path: `${salesInvoicesRoute.slice(1)}/new`,
    loadComponent: () =>
      import('./sales-invoice-new').then((page) => page.SalesInvoiceNew),
    canDeactivate: [
      (page: import('./sales-invoice-new').SalesInvoiceNew) =>
        !page.saving() &&
        (!page.dirty() || window.confirm(page.t()('invoiceNewLeave'))),
    ],
    data: { module: 'sales', panel: 'sales-invoice-guide' },
  },
  {
    path: recurringInvoicesRoute.slice(1),
    loadComponent: () =>
      import('./recurring-invoices').then((page) => page.RecurringInvoices),
    data: { module: 'sales', panel: 'sales-invoice-guide' },
  },
  ...['new', ':recurringId/edit'].map((path) => ({
    path: `${recurringInvoicesRoute.slice(1)}/${path}`,
    loadComponent: () =>
      import('./recurring-invoice-edit').then(
        (page) => page.RecurringInvoiceEdit,
      ),
    canDeactivate: [
      (page: import('./recurring-invoice-edit').RecurringInvoiceEdit) =>
        !page.saving() &&
        (!page.dirty() || window.confirm(page.t()('discard'))),
    ],
    data: { module: 'sales', panel: 'sales-invoice-guide' },
  })),
  {
    path: `${recurringInvoicesRoute.slice(1)}/:recurringId`,
    loadComponent: () =>
      import('./recurring-invoice-detail').then(
        (page) => page.RecurringInvoiceDetail,
      ),
    data: { module: 'sales', panel: 'sales-invoice-guide' },
  },
  {
    path: `${salesInvoicesRoute.slice(1)}/:invoiceId`,
    component: SalesInvoiceDetail,
    data: { module: 'sales', panel: 'sales-invoice-guide' },
  },
  {
    path: `${salesQuotationsRoute.slice(1)}/new`,
    loadComponent: () =>
      import('./quotation-new').then((page) => page.QuotationNew),
    canDeactivate: [
      (page: import('./quotation-new').QuotationNew) =>
        !page.saving() &&
        (!page.dirty() || window.confirm(page.t()('discard'))),
    ],
    data: { module: 'sales', panel: 'sales-quotation-guide' },
  },
  {
    path: `${salesQuotationsRoute.slice(1)}/:quotationId`,
    component: SalesQuotationDetail,
    data: { module: 'sales', panel: 'sales-quotation-guide' },
  },
  {
    path: 'sales/orders/:orderId/reservations/:lineId',
    component: OrderReservation,
    data: { module: 'sales' },
  },
  {
    path: salesOrderBoardRoute.slice(1),
    loadComponent: () =>
      import('./sales-order-board').then((page) => page.SalesOrderBoard),
    data: { module: 'order-flow', panel: 'sales-list-guide' },
  },
  {
    path: `${salesOrdersRoute.slice(1)}/new`,
    loadComponent: () =>
      import('./sales-order-new').then((page) => page.SalesOrderNew),
    canDeactivate: [confirmLeave],
    data: { module: 'sales', panel: 'sales-list-guide' },
  },
  {
    path: `${salesOrdersRoute.slice(1)}/:orderId/${salesOrderFileSegment}`,
    loadComponent: () =>
      import('./sales-order-file').then((page) => page.SalesOrderFile),
    data: { module: 'sales', panel: 'sales-order-guide' },
  },
  {
    path: `${salesOrdersRoute.slice(1)}/:orderId`,
    component: SalesOrderDetail,
    data: { module: 'sales', panel: 'sales-order-guide' },
  },
  {
    // The assistant links an applied import by its ID.
    path: `${importRoute.slice(1)}/:importId`,
    redirectTo: ({ params }) =>
      inject(Router).createUrlTree([importRoute], {
        queryParams: { import: params['importId'] },
      }),
  },
  {
    path: importRoute.slice(1),
    loadComponent: () =>
      import('./master-data-import').then((page) => page.MasterDataImportPage),
    data: { module: 'master-data', panel: 'import-guide' },
  },
  {
    path: `${stockImportRoute.slice(1)}/:importId`,
    redirectTo: ({ params }) =>
      inject(Router).createUrlTree([stockImportRoute], {
        queryParams: { import: params['importId'] },
      }),
  },
  {
    path: stockImportRoute.slice(1),
    loadComponent: () =>
      import('./master-data-import').then((page) => page.MasterDataImportPage),
    data: {
      module: 'master-data',
      source: 'stock',
      entry: importRoute,
      panel: 'import-guide',
    },
  },
  {
    // The assistant links a booked correction by its article.
    path: `${stockCorrectionRoute.slice(1)}/:sku`,
    redirectTo: ({ params }) =>
      inject(Router).createUrlTree([stockCorrectionRoute], {
        queryParams: { sku: params['sku'] },
      }),
  },
  {
    path: stockCorrectionRoute.slice(1),
    loadComponent: () =>
      import('./stock-correction').then((page) => page.StockCorrectionPage),
    data: { module: 'inventory', panel: 'warehouse-guide' },
  },
  {
    path: flowsRoute.slice(1),
    loadComponent: () => import('./flows-page').then((page) => page.FlowsPage),
    data: { module: 'workspace' },
  },
  {
    path: setupRoute.slice(1),
    loadComponent: () =>
      import('./company-setup').then((page) => page.CompanySetupPage),
    data: { module: 'administration', panel: 'administration-guide' },
  },
  {
    path: companyProfileRoute.slice(1),
    loadComponent: () =>
      import('./company-profile').then((page) => page.CompanyProfilePage),
    data: { module: 'administration', panel: 'administration-guide' },
  },
  {
    path: mailRoute.slice(1),
    loadComponent: () =>
      import('./mail-settings').then((page) => page.MailSettings),
    data: { module: 'administration', panel: 'administration-guide' },
  },
  {
    path: assistantMailRoute.slice(1),
    loadComponent: () =>
      import('./assistant-package').then((page) => page.AssistantMailPage),
    data: { module: 'administration', panel: 'administration-guide' },
  },
  {
    path: storageRoute.slice(1),
    loadComponent: () =>
      import('./assistant-package').then((page) => page.StoragePage),
    data: { module: 'administration', panel: 'administration-guide' },
  },
  {
    path: duplicatesRoute.slice(1),
    loadComponent: () =>
      import('./assistant-package').then((page) => page.DuplicatesPage),
    data: { module: 'master-data' },
  },
  {
    path: `${assistantRequestRoute.slice(1)}/:id`,
    loadComponent: () =>
      import('./assistant-package').then((page) => page.AssistantRequestPage),
    data: { module: 'workspace' },
  },
  {
    path: workspaceModelsRoute.slice(1),
    loadComponent: () =>
      import('./workspace-models').then((page) => page.WorkspaceModels),
    data: { module: 'administration', panel: 'models-guide' },
  },
  {
    path: 'administration',
    pathMatch: 'full',
    redirectTo: administrationRedirect,
  },
  {
    path: systemRoute.slice(1),
    loadComponent: () =>
      import('./administration').then((page) => page.AdministrationSystem),
    data: { module: 'administration', panel: 'system-guide' },
  },
  {
    path: `${usersRoute.slice(1)}/new`,
    loadComponent: () =>
      import('./administration-new').then((page) => page.UserNew),
    canDeactivate: [confirmLeave],
    data: { module: 'administration', panel: 'administration-guide' },
  },
  {
    path: `${rolesRoute.slice(1)}/new`,
    loadComponent: () =>
      import('./administration-new').then((page) => page.RoleNew),
    canDeactivate: [confirmLeave],
    data: { module: 'administration', panel: 'roles-guide' },
  },
  {
    path: `${usersRoute.slice(1)}/:id`,
    loadComponent: () =>
      import('./administration-edit').then((page) => page.UserEdit),
    canDeactivate: [confirmLeave],
    data: { module: 'administration', panel: 'administration-guide' },
  },
  {
    path: `${rolesRoute.slice(1)}/:id`,
    loadComponent: () =>
      import('./administration-edit').then((page) => page.RoleEdit),
    canDeactivate: [confirmLeave],
    data: { module: 'administration', panel: 'roles-guide' },
  },
  {
    path: `${apiAccessRoute.slice(1)}/new`,
    loadComponent: () =>
      import('./administration-new').then((page) => page.ApiAccessNew),
    canDeactivate: [confirmLeave],
    data: { module: 'administration', panel: 'roles-guide' },
  },
  {
    path: usersRoute.slice(1),
    loadComponent: () =>
      import('./administration').then((page) => page.AdministrationUsersPage),
    data: { module: 'administration', panel: 'administration-guide' },
  },
  {
    path: rolesRoute.slice(1),
    loadComponent: () =>
      import('./administration').then((page) => page.AdministrationRolesPage),
    data: { module: 'administration', panel: 'roles-guide' },
  },
  {
    path: apiAccessRoute.slice(1),
    loadComponent: () =>
      import('./administration').then(
        (page) => page.AdministrationApiAccessPage,
      ),
    data: { module: 'administration', panel: 'roles-guide' },
  },
  {
    path: companiesRoute.slice(1),
    loadComponent: () =>
      import('./administration').then(
        (page) => page.AdministrationCompaniesPage,
      ),
    data: { module: 'administration', panel: 'administration-guide' },
  },
  {
    path: 'administration/services/:id',
    loadComponent: () =>
      import('./admin-services').then((page) => page.AdminServiceDetail),
    data: { module: 'administration', panel: 'service-guide' },
  },
  { path: '**', redirectTo: '' },
];

// How Chromium, Firefox and Safari name a script file that is gone.
const missingPageFile =
  /dynamically imported module|importing a module script failed/i;

const startupFailed = () => console.error('Workspace startup failed.');

// An invited person has no sign-in yet: the page stands without the Shell.
if (location.pathname === '/invitation')
  import('./invitation')
    .then((page) => bootstrapApplication(page.InvitationPage))
    .catch(startupFailed);
else
  bootstrapApplication(Shell, {
    providers: [
      provideRouter(
        routes,
        // After an update an open tab asks for page files of the earlier release:
        // open the page from the new one.
        withNavigationErrorHandler(({ error, url }) => {
          if (inject(Router).navigated && missingPageFile.test(String(error)))
            location.assign(url);
        }),
      ),
      provideBrnButtonConfig({ size: 'sm' }),
      // The phone breakpoint of the shell (760px) opens the sidebar as a sheet.
      provideHlmSidebarConfig({ mobileBreakpoint: '760px' }),
      { provide: TitleStrategy, useClass: PageTitleStrategy },
      { provide: SHELL_REGISTRATION, useValue: registration },
    ],
  }).catch(startupFailed);
