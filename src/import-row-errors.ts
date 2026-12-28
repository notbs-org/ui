import type { ImportKind } from './master-data-import-api';
import type { Message } from './messages';

// Master Data and Inventory explain a rejected row in English and name
// spreadsheet columns by their template names (`code: 1-32 letters…`). The
// page says the same in the person's language with the business name of the
// column; an explanation not listed here is shown as the owner wrote it.

const columns: Record<string, Message> = {
  code: 'importColumnCode',
  name: 'importColumnName',
  roles: 'importColumnRoles',
  contact: 'importColumnContact',
  street: 'importColumnStreet',
  postal_code: 'importColumnPostalCode',
  city: 'importColumnCity',
  country: 'importColumnCountry',
  payment_days: 'importColumnPaymentDays',
  currency: 'importColumnCurrency',
  language: 'importColumnLanguage',
  sku: 'sku',
  kind: 'importColumnKind',
  unit: 'importColumnUnit',
  stock_unit: 'importColumnStockUnit',
  sales_price: 'importColumnSalesPrice',
  purchase_price: 'importColumnPurchasePrice',
  price_per: 'importColumnPricePer',
  supplier_code: 'importColumnSupplier',
  lead_time_days: 'importColumnLeadTime',
};

type Translate = (message: Message) => string;
type Rule = [RegExp, (match: RegExpMatchArray, t: Translate) => string];

const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (all, name: string) => values[name] ?? all);
const column = (name: string, t: Translate) =>
  columns[name] ? t(columns[name]) : name;
const say =
  (
    message: Message,
    values: (match: RegExpMatchArray) => object = () => ({}),
  ) =>
  (match: RegExpMatchArray, t: Translate) =>
    fill(t(message), values(match) as Record<string, string>);

const rules: Rule[] = [
  [
    /^Repeats (.+) of row (\d+)$/,
    say('importErrorRepeat', ([, key, row]) => ({ key, row })),
  ],
  [
    /^Merged into (.+); change that partner$/,
    say('importErrorMerged', ([, partner]) => ({ partner })),
  ],
  [/^code: /, say('importErrorCode')],
  [/^sku: /, say('importErrorSku')],
  [/^name: /, say('importErrorName')],
  [/^roles: /, say('importErrorRoles')],
  [/^kind: /, say('importErrorKind')],
  [/^price_per and unit: /, say('importErrorPricePer')],
  [/^purchase_price: you may not see/, say('importErrorPurchasePriceDenied')],
  [
    /^(sales_price|purchase_price): /,
    (match, t) =>
      fill(t('importErrorPrice'), { column: column(match[1] ?? '', t) }),
  ],
  [
    /^supplier_code: (.+) is not a supplier of this company$/,
    say('importErrorSupplier', ([, code]) => ({ code })),
  ],
  [
    /^(payment_days|lead_time_days): whole days/,
    (match, t) =>
      fill(t('importErrorDays'), { column: column(match[1] ?? '', t) }),
  ],
  [/^supplier_article_number: /, say('importErrorSupplierNumber')],
  [
    /^A supplier article number needs a preferred supplier$/,
    say('importErrorNumberNeedsSupplier'),
  ],
  [
    /^minimum_stock: up to 1000000 (\S+) with/,
    say('importErrorMinimumMeasure', ([, unit]) => ({ unit })),
  ],
  [/^stock_unit: a known unit/, say('importErrorStockUnit')],
  [
    /^stock_unit: the article is counted in (\S+);/,
    say('importErrorStockUnitKept', ([, unit]) => ({ unit })),
  ],
  [/^stock_unit: a service is/, say('importErrorStockUnitService')],
  [/^stock_unit: you may not/, say('importErrorStockUnitDenied')],
  [/^minimum_stock: /, say('importErrorMinimumStock')],
  [/^A service is priced per hour/, say('importErrorServicePrice')],
  [/^A service is not bought/, say('importErrorServiceSupplier')],
  [/^A service is not stocked/, say('importErrorServiceStock')],
  [
    /^Give supplier_code and lead_time_days together/,
    say('importErrorSupplierPair'),
  ],
  [
    /^Fill in all of .+; missing (.+)$/,
    (match, t) =>
      fill(t('importErrorProfile'), {
        columns: (match[1] ?? '')
          .split(', ')
          .map((name) => column(name, t))
          .join(', '),
      }),
  ],
  [/^Address: /, say('importErrorAddress')],
  [/^contact up to 120 characters/, say('importErrorContact')],
  [/changed meanwhile; import the file again$/, say('importErrorMeanwhile')],
  [
    /registered meanwhile; import the file again$/,
    say('importErrorRegistered'),
  ],
  [
    /^The preferred supplier is no longer a supplier$/,
    say('importErrorNoSupplier'),
  ],
  [/^Set the kind to import prices/, say('importErrorNeedsKind')],
  [/^Master Data (could not save|refused)/, say('importErrorNotSaved')],
  [/^vat_percent: /, say('importErrorVat')],
  [
    /^class: (.+) is not a class; there are: (.*)$/,
    say('importErrorClass', ([, name, names]) => ({ class: name, names })),
  ],
  [
    /^class: name the class these attributes belong to; there are: (.*)$/,
    say('importErrorClassMissing', ([, names]) => ({ names })),
  ],
  [/^class: the Article already has another/, say('importErrorClassStays')],
  [/^class: there are no classes yet/, say('importErrorNoClasses')],
  [/^class: you may not assign/, say('importErrorClassDenied')],
  [
    /^attributes: (.+) is not an attribute of (.+?); it has: (.*)$/,
    say('importErrorAttribute', ([, name, group, names]) => ({
      name,
      class: group,
      names,
    })),
  ],
  [
    /^attributes: (.+) does not fit (.+)$/,
    say('importErrorAttributeValue', ([, value, name]) => ({ value, name })),
  ],
  [
    /^attributes: (.+) needs a value for (.+)$/,
    say('importErrorAttributeMissing', ([, group, name]) => ({
      class: group,
      name,
    })),
  ],
  [/^tags: you may not/, say('importErrorTagsDenied')],
  [/^tags: /, say('importErrorTags')],
  // Inventory stock rows.
  [/^A service has no stock$/, say('stockErrorService')],
  [/ cannot be a storage location$/, say('stockErrorLocation')],
  [/^The SKU is missing$/, say('stockErrorSkuMissing')],
  [/^(.+) is not a valid SKU$/, say('stockErrorSku', ([, sku]) => ({ sku }))],
  [/^No article has the number/, say('stockErrorUnknownArticle')],
  [/^The product revision is not valid$/, say('stockErrorRevision')],
  [/^The quantity is missing$/, say('stockErrorQuantityMissing')],
  [
    /^The quantity (.*) is not a whole number/,
    say('stockErrorQuantity', ([, value]) => ({ value })),
  ],
  [
    /^The quantity (.*) is not a number of (\S+) from 0/,
    say('stockErrorMeasure', ([, value, unit]) => ({ value, unit })),
  ],
  [
    /^(.*) is not a unit such as /,
    say('stockErrorUnit', ([, unit]) => ({ unit })),
  ],
  [
    /^(\S+) is kept in (\S+), not in (\S+)\. /,
    say('stockErrorOtherUnit', ([, sku, kept, unit]) => ({ sku, kept, unit })),
  ],
  [/^The reason is longer than/, say('stockErrorReason')],
  [/^Reserved pieces held by warehouse work/, say('stockErrorHeld')],
  [/^Count each article version separately/, say('stockErrorVersions')],
  [/^The stock changed since the check/, say('stockErrorChanged')],
];

/** The row's explanation in the person's words. A missing customer/supplier
 * number or SKU (the row has no key) gets its own sentence. */
export function rowError(
  error: string,
  key: string,
  kind: ImportKind,
  t: Translate,
): string {
  if (!key && /^(code|sku): /.test(error))
    return t(
      kind === 'partners' ? 'importErrorCodeMissing' : 'stockErrorSkuMissing',
    );
  for (const [pattern, text] of rules) {
    const match = error.match(pattern);
    if (match) return text(match, t);
  }
  return error;
}

const files: Record<string, Message> = {
  'The header row must name the columns sku and quantity': 'stockErrorHeader',
  'The header row must name the template columns: code, name, roles, … for partners or sku, name, kind, … for Articles':
    'importErrorHeader',
  'The file has no header row': 'importErrorEmpty',
  'The file has no rows below the header': 'importErrorEmpty',
  'No row has a quantity': 'importErrorNoQuantity',
};

/** Why the owner could not read the file at all, in the person's words. */
export function fileError(error: string, t: Translate): string {
  return Object.hasOwn(files, error) ? t(files[error]) : error;
}
