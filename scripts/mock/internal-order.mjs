import { customer } from './novamotion.mjs';

const nothing = { amount: '0.00', currency: 'EUR' };
const flat = { value: '1', unit: 'LS' };

/** An order of the company for itself (sales-v1.yaml, createInternalOrder). */
export function internalOrder({ command_id: id, title }, number) {
  const line = crypto.randomUUID();
  return {
    order_number: number,
    order: {
      id,
      internal: true,
      customer: {
        ...customer,
        id: '00000000-0000-4000-8000-000000000002',
        code: 'INTERN',
        name: 'NovaMotion Systems GmbH',
      },
      status: 'confirmed',
      revision: 2,
      currency: 'EUR',
      lines: [
        {
          id: line,
          name: title,
          quantity: flat,
          unit_price: { amount: '0', currency: 'EUR', per: flat },
          net: nothing,
        },
      ],
      subtotal: nothing,
      total: nothing,
      fulfillment: {
        status: 'not_shipped',
        lines: [],
        services: [{ line_id: line, ordered: flat, status: 'open' }],
        shipments: [],
      },
    },
  };
}
