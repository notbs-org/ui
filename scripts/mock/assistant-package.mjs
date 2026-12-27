import { randomUUID } from 'node:crypto';

// Likely duplicates (master-data-v1), the assistant mailbox (documents-v1)
// and proposals for new records (registry-v1), all synthetic (core#881).
// Master Data leaves `facts` out when a record has none.
const article = (id, code, name, facts) => ({
  id,
  code,
  name,
  ...(facts ? { facts } : {}),
});
const articleDuplicates = [
  {
    id: 'a1b2c3d4-0000-4000-8000-000000000101',
    kind: 'article',
    reasons: ['similar_name', 'same_supplier_article_number'],
    records: [
      article(
        'a1b2c3d4-0000-4000-8000-000000000001',
        'MV-24-2',
        'Magnetventil 24 V DC',
        [{ key: 'supplier_article_number', value: 'MV 24/2' }],
      ),
      article(
        'a1b2c3d4-0000-4000-8000-000000000002',
        'NM-VALVE-24',
        'Ventil Magnet 24V DC',
        [{ key: 'supplier_article_number', value: 'MV 24/2' }],
      ),
    ],
  },
  {
    id: 'a1b2c3d4-0000-4000-8000-000000000102',
    kind: 'article',
    reasons: ['similar_name'],
    records: [
      article(
        'a1b2c3d4-0000-4000-8000-000000000003',
        'NM-SERVO-5K',
        'Servoantrieb 5 kW',
      ),
      article(
        'a1b2c3d4-0000-4000-8000-000000000004',
        'NM-SERVO-1K5',
        'Servoantrieb 1,5 kW',
      ),
    ],
  },
];
const partnerDuplicates = [
  {
    id: 'a1b2c3d4-0000-4000-8000-000000000201',
    kind: 'partner',
    reasons: ['similar_name', 'same_mail_domain'],
    records: [
      article(
        'a1b2c3d4-0000-4000-8000-000000000011',
        'L-30003',
        'Kalquarn Antriebe GmbH',
        [{ key: 'contact', value: 'vertrieb@kalquarn.example' }],
      ),
      article(
        'a1b2c3d4-0000-4000-8000-000000000012',
        'L-30017',
        'Kalquarn Antriebe',
        [{ key: 'contact', value: 'vertrieb@kalquarn.example' }],
      ),
    ],
  },
];

const boss = '5f0e1d2c-3b4a-4958-8a7b-6c5d4e3f2a10';
const requests = [
  {
    id: 'b2c3d4e5-0000-4000-8000-000000000001',
    received_at: '2026-12-21T07:42:00Z',
    from: 'chefin@musterwerk.example',
    subject: 'Angebot wie SQ-12 für Zarwenko',
    state: 'accepted',
    reason: null,
    user_id: boss,
    user_name: 'Synthetische Chefin',
    reply: 'sent',
    attachments: [],
    done_at: null,
    text: 'Angebot wie SQ-12 für Zarwenko\n\nBitte wie letztes Mal, Liefertermin Mitte Februar.',
    attachments_text: [],
  },
  {
    id: 'b2c3d4e5-0000-4000-8000-000000000002',
    received_at: '2026-12-21T07:15:00Z',
    from: 'chefin@musterwerk.example',
    subject: 'Neuer Artikel aus Angebot',
    state: 'rejected',
    reason: 'the sender check failed (SPF, DKIM or DMARC)',
    user_id: boss,
    user_name: 'Synthetische Chefin',
    reply: null,
    attachments: ['Angebot 4711.pdf'],
    done_at: null,
    text: '',
    attachments_text: [],
  },
  {
    id: 'b2c3d4e5-0000-4000-8000-000000000003',
    received_at: '2026-12-20T18:03:00Z',
    from: 'newsletter@werbung.example',
    subject: 'Sonderangebot',
    state: 'ignored',
    reason: "the sender is not on the assistant's list",
    user_id: null,
    user_name: null,
    reply: null,
    attachments: [],
    done_at: null,
    text: '',
    attachments_text: [],
  },
];

export function newAssistantPackage() {
  return {
    dismissed: new Set(),
    senders: [
      {
        address: 'chefin@musterwerk.example',
        user_id: boss,
        name: 'Synthetische Chefin',
      },
    ],
    requests: structuredClone(requests),
  };
}

const summary = ({ text, attachments_text, ...rest }) => rest;
const detail = (request) => request;

/** The permissions a call needs, or null for another endpoint. */
export function assistantPackagePermission(method, path) {
  if (path === '/v1/articles:gaps' && method === 'GET')
    return ['master-data.article.read'];
  if (path === '/v1/articles:duplicates' && method === 'GET')
    return ['master-data.article.read'];
  if (path === '/v1/partners:duplicates' && method === 'GET')
    return ['master-data.partner.read'];
  if (path === '/v1/articles:dismiss-duplicate' && method === 'POST')
    return ['master-data.article.register'];
  if (path === '/v1/partners:dismiss-duplicate' && method === 'POST')
    return ['master-data.partner.register'];
  if (path === '/v1/articles:merge' && method === 'POST')
    return ['master-data.article.merge'];
  if (path === '/v1/partners:merge' && method === 'POST')
    return ['master-data.partner.merge'];
  if (path === '/v1/documents/assistant/senders')
    return ['documents.mail.configure'];
  if (path.startsWith('/v1/documents/assistant/requests'))
    return ['documents.document.read'];
  return null;
}

/** `{ status, json }` for one call of `assistantPackagePermission`. */
export function simulateAssistantPackage(state, method, path, query, body) {
  if (path === '/v1/articles:gaps') {
    // The compared articles stand in for the incomplete ones.
    const articles = articleDuplicates
      .flatMap(({ records }) => records)
      .map(({ id, code, name }) => ({ id, sku: code, name }))
      .sort((a, b) => a.sku.localeCompare(b.sku));
    const gap = (missing, items) => ({
      missing,
      count: items.length,
      articles: items,
    });
    return {
      status: 200,
      json: {
        items: [
          gap('class', articles),
          gap('sales_price', articles.slice(0, 1)),
          gap('supplier', []),
        ],
      },
    };
  }
  if (path.endsWith(':duplicates')) {
    const all = path.startsWith('/v1/articles')
      ? articleDuplicates
      : partnerDuplicates;
    return {
      status: 200,
      json: {
        items: all.filter(({ id }) => !state.dismissed.has(id)),
        checked: path.startsWith('/v1/articles') ? 184 : 61,
        complete: true,
      },
    };
  }
  if (path.endsWith(':merge')) {
    const all = path.startsWith('/v1/articles')
      ? articleDuplicates
      : partnerDuplicates;
    const found = all.find(
      ({ records }) =>
        records.some(({ id }) => id === body?.duplicate_id) &&
        records.some(({ id }) => id === body?.kept_id) &&
        body.duplicate_id !== body.kept_id,
    );
    if (!found) return { status: 404, json: { title: 'Not found' } };
    const side = (wanted) => {
      const { id, code, name } = found.records.find(({ id }) => id === wanted);
      return { id, code, name };
    };
    const replayed = state.dismissed.has(found.id);
    state.dismissed.add(found.id);
    return {
      status: 200,
      json: {
        kept: side(body.kept_id),
        merged: side(body.duplicate_id),
        moved_tags: replayed ? 0 : 1,
        moved_images: 0,
        replayed,
      },
    };
  }
  if (path.endsWith(':dismiss-duplicate')) {
    const all = [...articleDuplicates, ...partnerDuplicates];
    const found = all.find(
      ({ records }) =>
        records.some(({ id }) => id === body?.left_id) &&
        records.some(({ id }) => id === body?.right_id),
    );
    if (found) state.dismissed.add(found.id);
    return { status: 204 };
  }
  if (path === '/v1/documents/assistant/senders') {
    if (method === 'PUT') {
      if (!Array.isArray(body?.items)) return { status: 422 };
      state.senders = body.items.map((item) => ({
        ...item,
        address: String(item.address).toLowerCase(),
      }));
    }
    return {
      status: 200,
      json: { items: state.senders, updated_at: '2026-12-21T08:00:00Z' },
    };
  }
  if (path === '/v1/documents/assistant/requests')
    return {
      status: 200,
      json: {
        items: state.requests
          .filter(
            (request) =>
              query.get('open') !== 'true' ||
              (request.state === 'accepted' && !request.done_at),
          )
          .map(summary),
      },
    };
  const one = /^\/v1\/documents\/assistant\/requests\/([\w-]+)(\/done)?$/.exec(
    path,
  );
  const request = one && state.requests.find(({ id }) => id === one[1]);
  if (!request) return { status: 404, json: { error: 'not_found' } };
  if (!one[2] && method === 'DELETE') {
    state.requests = state.requests.filter(({ id }) => id !== one[1]);
    return { status: 204 };
  }
  if (one[2] && method === 'POST') {
    request.done_at ??= new Date().toISOString();
    return { status: 204 };
  }
  return { status: 200, json: detail(request) };
}

/** A goal about a stored file or a mailed request: the proposal the
 * assistant prepares from it, without a model. */
export function prepareFromSource(body) {
  const id = randomUUID();
  const base = {
    id,
    status: 'pending',
    expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    confirm: `/v1/workspace/proposals/${id}/confirmation`,
  };
  const supplier = /lieferant|supplier/i.test(body.text ?? '');
  if (body.document_id && supplier) {
    const partner = {
      code: 'L-30018',
      name: 'Beispielwerk Ventile GmbH',
      roles: ['supplier'],
      profile: {
        address: {
          street: 'Werkstraße 5',
          postal_code: '12345',
          city: 'Beispielstadt',
          country: 'DE',
        },
        contact: 'vertrieb@beispielwerk.example',
      },
    };
    const summary =
      'Aus Angebot 4711 (Angebot-4711.pdf): Lieferant „Beispielwerk Ventile GmbH“ mit der Nummer L-30018 anlegen, Werkstraße 5, 12345 Beispielstadt.';
    return {
      summary,
      proposal: {
        ...base,
        command: 'partner_registration',
        summary,
        permission: 'master-data.partner.register',
        details: {
          partner,
          similar: [],
          source: {
            kind: 'document',
            id: body.document_id,
            label: 'Angebot 4711',
          },
        },
      },
      result: {
        service: 'master-data',
        status: 201,
        body: { id: randomUUID(), code: 'L-30018' },
      },
    };
  }
  if (body.document_id) {
    const summary =
      'Aus Angebot 4711 (Angebot-4711.pdf): Artikel MV-24-2 „Magnetventil 24 V DC“ als Entwurf anlegen. Nach dem Bestätigen bekommt der Artikel auch den Einkaufspreis 1.234,50 € je Stück und den Lieferanten L-30018 (Beispielwerk Ventile GmbH) mit 21 Tagen Lieferzeit.';
    return {
      summary,
      proposal: {
        ...base,
        command: 'article_registration',
        summary,
        permission: 'master-data.article.register',
        details: {
          article: {
            sku: 'MV-24-2',
            name: 'Magnetventil 24 V DC',
            lifecycle: 'draft',
          },
          facts: [
            { key: 'supplier_article_number', value: 'MV 24/2' },
            { key: 'price', value: { amount: '1234.50', currency: 'EUR' } },
            { key: 'manufacturer', value: 'Beispielwerk' },
            { key: 'lead_time_days', value: '21' },
            { key: 'supplier', value: 'L-30018 (Beispielwerk Ventile GmbH)' },
          ],
          attributes: [
            { name: 'Nennspannung', value: '24 V DC' },
            { name: 'Anschluss', value: 'G 1/4' },
          ],
          tags: ['Ersatzteil'],
          similar: ['NM-VALVE-24 (Ventil Magnet 24V DC)'],
          source: {
            kind: 'document',
            id: body.document_id,
            label: 'Angebot 4711',
          },
        },
      },
      result: {
        service: 'master-data',
        status: 201,
        body: { id: randomUUID(), sku: 'MV-24-2' },
      },
    };
  }
  const summary =
    'Angebotsentwurf für Zarwenko Maschinenbau (K-10001) wie SQ-00000012: 2 Positionen zu heutigen Preisen, gesamt EUR 4980.00.';
  return {
    summary,
    proposal: {
      ...base,
      command: 'sales_quotation',
      summary,
      permission: 'sales.quotation.draft.write',
      details: {
        customer: {
          id: randomUUID(),
          code: 'K-10001',
          name: 'Zarwenko Maschinenbau',
        },
        lines: [
          {
            sku: 'NM-MOTOR-24',
            name: 'Normmotor 24 V',
            quantity: { value: '2', unit: 'EA' },
            unit_price: { amount: '1990.00', currency: 'EUR' },
            net: { amount: '3980.00', currency: 'EUR' },
          },
          {
            sku: 'SRV-5002',
            name: 'Inbetriebnahme',
            quantity: { value: '8', unit: 'H' },
            unit_price: { amount: '125.00', currency: 'EUR' },
            net: { amount: '1000.00', currency: 'EUR' },
          },
        ],
        total: { amount: '4980.00', currency: 'EUR' },
        source: {
          kind: 'assistant-request',
          id: body.request_id,
          label: 'Angebot wie SQ-12 für Zarwenko',
        },
      },
    },
    result: {
      service: 'sales',
      status: 201,
      body: { id: randomUUID(), quotation_number: 'SQ-00000031' },
    },
  };
}

/** The extended search status of Documents (documents-v1 1.17). */
export function storageStatus() {
  return {
    documents: [
      { category: 'data-sheet', count: 42 },
      { category: 'supplier-quote', count: 17 },
      { category: null, count: 9 },
    ],
    indexing: {
      pending: 3,
      failed: 1,
      errors: [
        {
          document_id: 'c3d4e5f6-0000-4000-8000-000000000001',
          version: 2,
          at: '2026-12-20T16:40:00Z',
        },
      ],
    },
    storage: { reachable: true, objects: 214, bytes: 187_302_144 },
  };
}

/** "tagge die Motoren mit #Antrieb": the records found by words, tagged
 * only after confirmation (registry-v1 record_tagging). */
export function prepareTagging(text, articles, vocabulary) {
  const asked =
    /^(?:tagge|markiere|tag)\s+(?:die\s+|den\s+|das\s+|alle\s+|the\s+|all\s+)?(.+?)\s+(?:mit|als|with|as)\s+#(\S+)$/i.exec(
      text.trim(),
    );
  if (!asked) return null;
  const word = asked[1].toLowerCase().replace(/(?:en|n|s|e)$/, '');
  const records = articles
    .filter(({ name, sku }) => `${name} ${sku}`.toLowerCase().includes(word))
    .slice(0, 20)
    .map(({ id, sku, name }) => ({ id, code: sku, name }));
  if (!records.length) return null;
  const known = [...vocabulary.values()].find(
    ({ name }) => name.toLowerCase() === asked[2].toLowerCase(),
  );
  const tag = known?.name ?? asked[2];
  const id = randomUUID();
  const list = records.map(({ code, name }) => `${code} (${name})`).join(', ');
  const summary = `${records.length} Artikel mit #${tag} taggen: ${list}.${
    known
      ? ''
      : ` #${tag} ist ein neuer Tag; er kommt mit dem Bestätigen in den Wortschatz.`
  }`;
  return {
    summary,
    proposal: {
      id,
      status: 'pending',
      expires_at: new Date(Date.now() + 86_400_000).toISOString(),
      confirm: `/v1/workspace/proposals/${id}/confirmation`,
      command: 'record_tagging',
      summary,
      permission: 'master-data.tag.assign',
      details: {
        tag,
        new_tag: !known,
        resource: 'article',
        records,
      },
    },
    request: {
      path: '/v1/articles:tag',
      body: { ids: records.map(({ id }) => id), add: [tag] },
    },
  };
}
