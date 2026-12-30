/** Requests this browser submitted through the public form, with their edit tokens. */
export interface MyRequestRef {
  id: string;
  token: string;
}

const KEY = "mazpen.myRequests";

export function loadMyRequests(): MyRequestRef[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw)
      ? raw.filter((r): r is MyRequestRef => typeof r?.id === "string" && typeof r?.token === "string")
      : [];
  } catch {
    return [];
  }
}

function save(list: MyRequestRef[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage full / disabled: editing just won't be offered later */
  }
}

export function rememberMyRequest(ref: MyRequestRef) {
  save([ref, ...loadMyRequests().filter((r) => r.id !== ref.id)].slice(0, 50));
}

export function forgetMyRequests(ids: string[]) {
  if (!ids.length) return;
  save(loadMyRequests().filter((r) => !ids.includes(r.id)));
}
