import {
  ownerRead,
  ownerRequest,
  ownerWrite,
  type OwnerCall,
} from './owner-client';

// Notes on a customer or supplier: what was said on the phone and when to
// come back to it. A due reminder is one of its author's tasks.
export interface PartnerNote {
  readonly id: string;
  readonly text: string;
  readonly at: string;
  /** `YYYY-MM-DD`; null without a reminder or once it is done. */
  readonly remindOn: string | null;
  readonly person: { readonly id: string; readonly name: string | null };
}

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function decode(value: unknown): PartnerNote | null {
  if (!object(value) || !object(value['person'])) return null;
  const { id, text, at, remind_on: remindOn, person } = value;
  const { id: author, name } = person as Record<string, unknown>;
  return typeof id === 'string' &&
    typeof text === 'string' &&
    typeof at === 'string' &&
    !Number.isNaN(Date.parse(at)) &&
    typeof author === 'string' &&
    (remindOn === null ||
      (typeof remindOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(remindOn)))
    ? {
        id,
        text,
        at,
        remindOn,
        person: { id: author, name: typeof name === 'string' ? name : null },
      }
    : null;
}

const of = (partner: string) =>
  `/v1/workspace/partners/${encodeURIComponent(partner)}/notes`;
const one = (id: string) => `/v1/workspace/notes/${encodeURIComponent(id)}`;

export const readNotes = (partner: string, call: OwnerCall) =>
  ownerRead(of(partner), call, (body) => {
    if (!object(body) || !Array.isArray(body['items'])) return null;
    const items = body['items'].map(decode);
    return items.every((item) => item !== null) ? items : null;
  });

export const addNote = (
  partner: string,
  id: string,
  text: string,
  remindOn: string | null,
  call: OwnerCall,
) => ownerWrite(of(partner), { id, text, remind_on: remindOn }, call, decode);

export const changeNote = (
  id: string,
  text: string,
  remindOn: string | null,
  call: OwnerCall,
) =>
  ownerWrite(
    one(id),
    { text, remind_on: remindOn },
    { ...call, method: 'PUT' },
    decode,
  );

export const finishNote = (id: string, call: OwnerCall) =>
  ownerWrite(`${one(id)}/done`, {}, call, decode);

/** Whether the note is gone; one that was not there any more is, too. */
export async function removeNote(id: string, call: OwnerCall) {
  try {
    const { status } = await ownerRequest(one(id), {
      ...call,
      method: 'DELETE',
    });
    return status === 204 || status === 404;
  } catch {
    return false;
  }
}
