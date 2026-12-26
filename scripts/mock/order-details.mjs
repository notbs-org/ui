import { contractedOrder } from './contracted.mjs';

// Corrects what an order says, also after shipping (sales-v1
// amendSalesOrder): the customer's order number, the place of delivery and
// prices no valid invoice bills. Mirrors the rules of Sales.
const cents = (value) => Math.round(value * 100) / 100;
const eur = (value) => ({ amount: value.toFixed(2), currency: 'EUR' });
const saved = new Map();

const billedLines = (order) =>
  new Set([
    ...(order.billed_service_ids ?? []),
    ...(order.fulfillment?.shipments ?? [])
      .filter((item) => order.billed_shipment_ids?.includes(item.shipment_id))
      .flatMap((item) => item.lines.map((line) => line.line_id)),
  ]);

export function amendOrder(order, body) {
  const key = JSON.stringify(body);
  if (saved.has(body?.command_id))
    return saved.get(body.command_id) === key
      ? { status: 200, json: contractedOrder(order) }
      : { status: 409, json: { code: 'command_reused' } };
  if (body?.expected_revision !== order.revision)
    return { status: 409, json: { code: 'stale_revision' } };
  const billed = billedLines(order);
  const { customer_reference: reference, delivery_address: place } = body;
  const prices = body.prices ?? [];
  const hours = body.hours ?? [];
  const open = new Set(
    (order.fulfillment?.services ?? [])
      .filter(({ status }) => status === 'open')
      .map(({ line_id }) => line_id),
  );
  if (
    order.status === 'cancelled' ||
    (order.internal && prices.length) ||
    hours.some(
      ({ id }) =>
        !open.has(id) ||
        order.lines.find((line) => line.id === id)?.quantity.unit !== 'H',
    ) ||
    prices.some(
      (price) =>
        billed.has(price.id) || !order.lines.some(({ id }) => id === price.id),
    )
  )
    return { status: 422, json: { code: 'details_invalid' } };
  if (reference === '') delete order.customer_reference;
  else if (reference !== undefined) order.customer_reference = reference;
  if (place) {
    const { name, ...address } = place;
    const { delivery_name: _before, ...customer } =
      contractedOrder(order).customer;
    order.customer = {
      ...customer,
      ...(name ? { delivery_name: name } : {}),
      profile: { ...customer.profile, delivery_address: address },
    };
  }
  for (const { id, quantity } of hours)
    order.fulfillment.services.find(({ line_id }) => line_id === id).ordered =
      quantity;
  if (prices.length || hours.length) {
    order.lines = order.lines.map((line) => {
      const own = hours.find(({ id }) => id === line.id);
      if (own)
        return {
          ...line,
          quantity: own.quantity,
          net: eur(
            cents(
              ((Number(own.quantity.value) * Number(line.unit_price.amount)) /
                Number(line.unit_price.per.value)) *
                (1 - Number(line.discount_percent ?? 0) / 100),
            ),
          ),
        };
      const price = prices.find(({ id }) => id === line.id);
      if (!price) return line;
      const { discount_percent: _discount, ...kept } = line;
      const net = cents(
        ((Number(line.quantity.value) * Number(price.unit_price.amount)) /
          Number(price.unit_price.per.value)) *
          (1 - Number(price.discount_percent ?? 0) / 100),
      );
      return {
        ...kept,
        unit_price: price.unit_price,
        ...(price.discount_percent
          ? { discount_percent: price.discount_percent }
          : {}),
        manual_price: true,
        net: eur(net),
      };
    });
    const subtotal = order.lines.reduce(
      (sum, line) => sum + Number(line.net.amount),
      0,
    );
    order.subtotal = eur(subtotal);
    order.total = order.subtotal;
    if (order.discount) {
      const amount = cents((subtotal * Number(order.discount.percent)) / 100);
      order.discount = { ...order.discount, amount: eur(amount) };
      order.total = eur(subtotal - amount);
    }
  }
  order.revision += 1;
  saved.set(body.command_id, key);
  return { status: 200, json: contractedOrder(order) };
}
