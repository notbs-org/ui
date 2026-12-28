// Article versions (Master Data 0.13, core#753) in the NovaMotion
// simulation: every article starts at a released v1.0; a draft is released
// with the one question "Can the new part replace the old one everywhere?"
// (yes: next minor, no: next major). Synthetic only.
const uuid = '[a-f0-9-]{36}';
export const articleVersionPath = new RegExp(
  `^/v1/articles/(${uuid})/versions(?:/(${uuid})/(files|release))?$`,
);
export const articleVersionWrite = 'master-data.article-lifecycle.write';
const id = (number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;

/** `drawingOf(articleId)` gives the article's first Drawing document as
 * `{ id, version }`, or null. `draft` seeds an open draft on NM-ENDPLATE. */
export function createArticleVersionScenario(
  articles,
  drawingOf,
  actor,
  draft,
) {
  const versions = new Map();
  const label = (entry) =>
    entry.line === null ? null : `v${entry.line}.${entry.order}`;
  const view = (entry) => ({
    id: entry.id,
    article_id: entry.article_id,
    line: entry.line,
    order: entry.order,
    label: label(entry),
    state: entry.state,
    reason: entry.reason,
    files: entry.files,
    revision: entry.revision,
    created_by: actor.actor_id,
    created_at: entry.created_at,
    released_at: entry.released_at,
    released_by: entry.released_by,
    released_by_name: entry.released_by_name,
  });
  articles.forEach((article, index) => {
    const drawing = drawingOf(article.id);
    const first = {
      id: id(7530 + index),
      article_id: article.id,
      line: 1,
      order: 0,
      state: 'released',
      reason: null,
      files: drawing
        ? [{ document_id: drawing.id, document_version: drawing.version }]
        : [],
      revision: 1,
      created_at: '2026-10-01T08:00:00Z',
      released_at: '2026-10-01T08:00:00Z',
      released_by: null,
      released_by_name: null,
    };
    const list = [first];
    if (draft && article.sku === 'NM-PACKER')
      list.push({
        ...first,
        id: id(7561),
        order: 1,
        reason: 'Improved access to the service panel.',
        created_at: '2026-12-02T08:00:00Z',
        released_at: '2026-12-03T08:00:00Z',
        released_by: actor.actor_id,
        released_by_name: actor.display_name,
      });
    if (draft && article.sku === 'NM-ENDPLATE')
      list.push({
        id: id(7560),
        article_id: article.id,
        line: null,
        order: null,
        state: 'draft',
        reason: 'Plate 2 mm thicker; the four holes moved 1 mm outwards.',
        files: first.files,
        revision: 1,
        created_at: '2026-12-14T10:15:00Z',
        released_at: null,
        released_by: null,
        released_by_name: null,
      });
    versions.set(article.id, list);
  });
  const current = (articleId) =>
    (versions.get(articleId) ?? [])
      .filter((entry) => entry.state === 'released')
      .sort((a, b) => b.line - a.line || b.order - a.order)[0];
  const problem = (status, title) => ({
    status,
    json: { type: 'about:blank', title, status },
  });
  const validFiles = (files) =>
    Array.isArray(files) &&
    files.length <= 5 &&
    files.every(
      (file) =>
        typeof file?.document_id === 'string' &&
        Number.isSafeInteger(file.document_version) &&
        file.document_version >= 1,
    );
  let sequence = 7600;

  return {
    /** One piece of each release in the packaging station shipment. */
    shippedReleases(articleId) {
      return versions
        .get(articleId)
        .filter((entry) => entry.state === 'released')
        .map((entry) => ({
          article_id: articleId,
          version_id: entry.id,
          label: label(entry),
        }));
    },
    /** The article's current version as Master Data embeds it. */
    currentVersion(articleId) {
      const entry = current(articleId);
      return entry
        ? {
            id: entry.id,
            line: entry.line,
            order: entry.order,
            label: label(entry),
          }
        : null;
    },
    /** `article_version` of a purchase order line ordering the current one. */
    ordered(articleId) {
      const entry = current(articleId);
      return entry
        ? { article_id: articleId, version_id: entry.id, label: label(entry) }
        : null;
    },
    handle(method, match, body, conflict) {
      const [, articleId, versionId, action] = match;
      const list = versions.get(articleId);
      if (!list) return problem(404, 'Not Found');
      if (method === 'GET' && !versionId)
        return {
          status: 200,
          json: {
            article_id: articleId,
            current_version_id: current(articleId)?.id ?? null,
            stock: { unit: 'EA', increment: '1' },
            items: [...list]
              .sort(
                (a, b) =>
                  (b.line ?? 1e9) - (a.line ?? 1e9) ||
                  (b.order ?? 0) - (a.order ?? 0),
              )
              .map(view),
          },
        };
      if (method !== 'POST') return problem(405, 'Method Not Allowed');
      if (!versionId) {
        const reason = body?.reason?.trim?.();
        if (!reason || reason.length > 500 || !validFiles(body.files ?? []))
          return problem(400, 'Bad Request');
        if (list.some((entry) => entry.state === 'draft'))
          return problem(409, 'Conflict');
        const entry = {
          id: id(sequence++),
          article_id: articleId,
          line: null,
          order: null,
          state: 'draft',
          reason,
          files: body.files ?? [],
          revision: 1,
          created_at: new Date().toISOString(),
          released_at: null,
          released_by: null,
          released_by_name: null,
        };
        list.push(entry);
        return { status: 201, json: view(entry) };
      }
      const entry = list.find((item) => item.id === versionId);
      if (!entry) return problem(404, 'Not Found');
      if (
        !Number.isSafeInteger(body?.expected_revision) ||
        (action === 'files' && !validFiles(body.files)) ||
        (action === 'release' && typeof body.replaces_previous !== 'boolean')
      )
        return problem(400, 'Bad Request');
      if (conflict || entry.revision !== body.expected_revision)
        return problem(409, 'Conflict');
      if (action === 'files') {
        entry.files = body.files;
      } else {
        if (entry.state !== 'draft') return problem(409, 'Conflict');
        const latest = current(articleId);
        Object.assign(entry, {
          line: body.replaces_previous ? latest.line : latest.line + 1,
          order: body.replaces_previous ? latest.order + 1 : 0,
          state: 'released',
          released_at: new Date().toISOString(),
          released_by: actor.actor_id,
          released_by_name: actor.display_name ?? null,
        });
      }
      entry.revision += 1;
      return { status: 200, json: view(entry) };
    },
  };
}
