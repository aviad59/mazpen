import * as React from "react";
import { Compass, CheckCircle2, Loader2, UserPlus, X, Pencil } from "lucide-react";
import { Input, Textarea, Label } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";
import { submitDiscussionRequest } from "@/store/useRequestStore";
import { listParticipantsPublic, getRequestForEdit, updateRequestByToken, type EditableRequest } from "@/lib/requestsDb";
import { loadMyRequests, rememberMyRequest, forgetMyRequests, type MyRequestRef } from "@/lib/myRequests";
import { APP_NAME } from "@/lib/he";

interface PublicParticipant {
  id: string;
  name: string;
  role: string | null;
  unit: string | null;
}

function StatusBadge({ status }: { status: EditableRequest["status"] }) {
  if (status === "approved") return <Badge tone="accent">אושר</Badge>;
  if (status === "rejected") return <Badge tone="danger">נדחה</Badge>;
  return <Badge tone="warning">ממתין</Badge>;
}

const NOT_EDITABLE_MSG = "הבקשה כבר טופלה ולא ניתן לערוך אותה.";

export function RequestPage() {
  const [title, setTitle] = React.useState("");
  const [requesterName, setRequesterName] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [durationMinutes, setDurationMinutes] = React.useState("");
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [extraNames, setExtraNames] = React.useState<string[]>([]);
  const [participants, setParticipants] = React.useState<PublicParticipant[]>([]);
  const [participantsLoading, setParticipantsLoading] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [submitted, setSubmitted] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");
  /** The request being edited (null = creating a new one). */
  const [editing, setEditing] = React.useState<MyRequestRef | null>(null);
  /** Last request submitted/saved, for the success screen's "edit" button. */
  const [lastRef, setLastRef] = React.useState<MyRequestRef | null>(null);
  const [wasEdit, setWasEdit] = React.useState(false);
  const [myRequests, setMyRequests] = React.useState<(EditableRequest & { token: string })[]>([]);
  const [loadingEdit, setLoadingEdit] = React.useState<string | null>(null);

  const refreshMyRequests = React.useCallback(async () => {
    const refs = loadMyRequests();
    if (!refs.length) {
      setMyRequests([]);
      return;
    }
    const results = await Promise.all(
      refs.map((ref) =>
        getRequestForEdit(ref.id, ref.token)
          .then((r) => ({ ref, r }))
          // Network/migration error: keep the ref, just don't show it now.
          .catch(() => ({ ref, r: undefined }))
      )
    );
    // null = the request no longer exists (deleted by the team): forget it.
    forgetMyRequests(results.filter((x) => x.r === null).map((x) => x.ref.id));
    setMyRequests(
      results
        .filter((x): x is { ref: MyRequestRef; r: EditableRequest } => !!x.r)
        .map((x) => ({ ...x.r, token: x.ref.token }))
    );
  }, []);

  React.useEffect(() => {
    void refreshMyRequests();
  }, [refreshMyRequests]);

  React.useEffect(() => {
    listParticipantsPublic()
      .then(setParticipants)
      .catch(() => {})
      .finally(() => setParticipantsLoading(false));
  }, []);

  const filtered = search.trim()
    ? participants.filter(
        (p) =>
          p.name.includes(search) ||
          (p.role ?? "").includes(search) ||
          (p.unit ?? "").includes(search)
      )
    : participants;

  function toggleParticipant(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  const trimmedSearch = search.trim();
  // Offer a temporary participant when the typed name isn't an exact match.
  const canAddTemp =
    trimmedSearch.length > 0 &&
    !participants.some((p) => p.name === trimmedSearch) &&
    !extraNames.includes(trimmedSearch);

  function addTemp() {
    if (!canAddTemp) return;
    setExtraNames((prev) => [...prev, trimmedSearch]);
    setSearch("");
  }

  /** Enter: pick the first match, or add the text as a temporary participant. */
  function handleSearchEnter() {
    if (!trimmedSearch) return;
    const first = filtered[0];
    if (first) {
      setSelectedIds((prev) => (prev.includes(first.id) ? prev : [...prev, first.id]));
    } else if (!extraNames.includes(trimmedSearch)) {
      setExtraNames((prev) => [...prev, trimmedSearch]);
    }
    setSearch("");
  }

  function removeTemp(name: string) {
    setExtraNames((prev) => prev.filter((n) => n !== name));
  }

  const selectedCount = selectedIds.length + extraNames.length;

  const canSubmit = title.trim().length > 0 && requesterName.trim().length > 0 && !submitting;

  function resetForm() {
    setTitle("");
    setRequesterName("");
    setNotes("");
    setDurationMinutes("");
    setSelectedIds([]);
    setExtraNames([]);
    setSearch("");
    setError(null);
  }

  /** Loads one of my requests into the form for editing. */
  async function startEdit(ref: MyRequestRef) {
    setLoadingEdit(ref.id);
    setError(null);
    try {
      const r = await getRequestForEdit(ref.id, ref.token);
      if (!r) {
        forgetMyRequests([ref.id]);
        await refreshMyRequests();
        setSubmitted(false);
        setError("הבקשה לא נמצאה.");
        return;
      }
      if (r.status !== "pending") {
        await refreshMyRequests();
        setSubmitted(false);
        setError(NOT_EDITABLE_MSG);
        return;
      }
      setTitle(r.title);
      setRequesterName(r.requesterName);
      setNotes(r.notes ?? "");
      setDurationMinutes(r.durationMinutes?.toString() ?? "");
      setSelectedIds(r.participantIds);
      setExtraNames(r.extraParticipants);
      setSearch("");
      setEditing(ref);
      setSubmitted(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "אירעה שגיאה, נסה שוב");
    } finally {
      setLoadingEdit(null);
    }
  }

  function cancelEdit() {
    setEditing(null);
    resetForm();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const parsed = durationMinutes.trim() ? parseInt(durationMinutes, 10) : undefined;
      const fields = {
        title: title.trim(),
        requesterName: requesterName.trim(),
        notes: notes.trim() || undefined,
        participantIds: selectedIds,
        extraParticipants: [...new Set(extraNames.map((n) => n.trim()).filter(Boolean))],
        durationMinutes: parsed && !isNaN(parsed) ? parsed : undefined,
      };
      if (editing) {
        await updateRequestByToken(editing.id, editing.token, fields);
        setLastRef(editing);
        setWasEdit(true);
        setEditing(null);
      } else {
        const { id, editToken } = await submitDiscussionRequest({ ...fields, withEditToken: true });
        if (editToken) {
          const ref = { id, token: editToken };
          rememberMyRequest(ref);
          setLastRef(ref);
        } else {
          setLastRef(null);
        }
        setWasEdit(false);
      }
      setSubmitted(true);
      void refreshMyRequests();
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (editing && code === "P0002") {
        setError(NOT_EDITABLE_MSG);
        void refreshMyRequests();
      } else {
        setError(err instanceof Error ? err.message : (err as { message?: string })?.message ?? "אירעה שגיאה, נסה שוב");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col" dir="rtl">
      {/* Header */}
      <header className="sticky top-0 z-10 bg-background/80 backdrop-blur border-b border-border px-4 py-3 flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm shrink-0">
          <Compass size={18} />
        </div>
        <div>
          <h1 className="text-[15px] font-bold tracking-tight">{APP_NAME}</h1>
          <p className="text-[11px] text-muted-foreground">בקשת הוספת דיון</p>
        </div>
      </header>

      <main className="flex-1 max-w-lg w-full mx-auto px-4 py-8">
        {submitted ? (
          <div className="flex flex-col items-center justify-center gap-4 py-16 text-center">
            <CheckCircle2 size={56} className="text-green-500" />
            <h2 className="text-xl font-bold">{wasEdit ? "השינויים נשמרו!" : "הבקשה נשלחה בהצלחה!"}</h2>
            <p className="text-muted-foreground text-sm max-w-xs">
              הבקשה שלך התקבלה ותיבדק בקרוב. לאחר האישור הדיון יתווסף למערכת.
              {lastRef && " עד שהבקשה תטופל אפשר לערוך אותה מהדפדפן הזה."}
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {lastRef && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void startEdit(lastRef)}
                  disabled={loadingEdit === lastRef.id}
                  className="gap-1.5"
                >
                  {loadingEdit === lastRef.id ? <Loader2 size={14} className="animate-spin" /> : <Pencil size={14} />}
                  עריכת הבקשה
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  resetForm();
                  setSubmitted(false);
                }}
              >
                שליחת בקשה נוספת
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            {!editing && myRequests.length > 0 && (
              <Card className="p-3 space-y-2">
                <h3 className="text-sm font-semibold">הבקשות שלי</h3>
                <div className="divide-y divide-border">
                  {myRequests.map((r) => (
                    <div key={r.id} className="flex items-center gap-2 py-2">
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium truncate">{r.title}</div>
                        <div className="text-xs text-muted-foreground">
                          {new Date(r.createdAt).toLocaleDateString("he-IL")}
                        </div>
                      </div>
                      <StatusBadge status={r.status} />
                      {r.status === "pending" && (
                        <button
                          type="button"
                          onClick={() => void startEdit({ id: r.id, token: r.token })}
                          disabled={loadingEdit === r.id}
                          className="p-1.5 rounded hover:bg-muted transition-colors text-muted-foreground"
                          title="עריכה"
                          aria-label={`ערוך את ${r.title}`}
                        >
                          {loadingEdit === r.id ? <Loader2 size={14} className="animate-spin" /> : <Pencil size={14} />}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </Card>
            )}

            <div>
              <h2 className="text-lg font-bold mb-1">{editing ? "עריכת בקשה" : "בקשת הוספת דיון"}</h2>
              <p className="text-sm text-muted-foreground">
                {editing
                  ? "ניתן לערוך את הבקשה כל עוד היא ממתינה לטיפול."
                  : "מלא את הפרטים ואנחנו נבדוק את הבקשה בהקדם."}
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <Label htmlFor="req-title">שם הדיון *</Label>
                <Input
                  id="req-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="לדוגמה: דיון מבצעי שבועי"
                  autoFocus
                />
              </div>

              <div>
                <Label htmlFor="req-name">שם מבקש *</Label>
                <Input
                  id="req-name"
                  value={requesterName}
                  onChange={(e) => setRequesterName(e.target.value)}
                  placeholder="שמך המלא"
                />
              </div>

              <div>
                <Label htmlFor="req-notes">הערות / סיבה לבקשה</Label>
                <Textarea
                  id="req-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="מדוע נדרש הדיון? נושא, רקע..."
                  rows={3}
                />
              </div>

              <div>
                <Label htmlFor="req-duration">משך הדיון המבוקש (דקות)</Label>
                <Input
                  id="req-duration"
                  type="number"
                  min={1}
                  max={480}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(e.target.value)}
                  placeholder="לדוגמה: 60"
                />
              </div>

              <div>
                <Label>משתתפים מוצעים</Label>
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      // Don't submit the form.
                      e.preventDefault();
                      handleSearchEnter();
                    }
                  }}
                  placeholder="חיפוש לפי שם, תפקיד..."
                  className="mb-2"
                />
                {extraNames.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {extraNames.map((name) => (
                      <span
                        key={name}
                        className="flex items-center gap-1 text-xs bg-muted rounded-full ps-2 pe-1 py-1"
                      >
                        {name}
                        <span className="text-[10px] opacity-60">זמני</span>
                        <button
                          type="button"
                          onClick={() => removeTemp(name)}
                          className="p-0.5 rounded-full hover:bg-background/60 text-muted-foreground"
                          aria-label={`הסר את ${name}`}
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                {canAddTemp && (
                  <button
                    type="button"
                    onClick={addTemp}
                    className="w-full flex items-center gap-2 text-sm text-accent rounded-lg border border-dashed border-accent/40 px-3 py-2 mb-2 hover:bg-accent/5 transition-colors"
                  >
                    <UserPlus size={15} />
                    הוסף &quot;{trimmedSearch}&quot; כמשתתף זמני
                  </button>
                )}
                {participantsLoading ? (
                  <div className="flex items-center justify-center py-6 text-muted-foreground gap-2 text-sm">
                    <Loader2 size={16} className="animate-spin" />
                    טוען משתתפים...
                  </div>
                ) : (
                  <Card className="p-0 overflow-hidden max-h-64 overflow-y-auto">
                    {filtered.length === 0 ? (
                      <p className="text-sm text-muted-foreground text-center py-4">לא נמצאו משתתפים</p>
                    ) : (
                      <div className="divide-y divide-border">
                        {filtered.map((p) => {
                          const checked = selectedIds.includes(p.id);
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => toggleParticipant(p.id)}
                              className={cn(
                                "w-full flex items-center gap-3 px-3 py-2.5 text-right transition-colors",
                                checked ? "bg-accent/10" : "hover:bg-muted/50"
                              )}
                            >
                              <Avatar name={p.name} size="xs" />
                              <div className="flex-1 min-w-0">
                                <div className="text-sm font-medium truncate">{p.name}</div>
                                {p.role && (
                                  <div className="text-xs text-muted-foreground truncate">{p.role}</div>
                                )}
                              </div>
                              <div
                                className={cn(
                                  "h-4 w-4 rounded border-2 shrink-0 transition-colors",
                                  checked
                                    ? "bg-accent border-accent"
                                    : "border-muted-foreground/40"
                                )}
                              />
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </Card>
                )}
                {selectedCount > 0 && (
                  <p className="text-xs text-muted-foreground mt-1.5">
                    {selectedCount} משתתפים נבחרו
                  </p>
                )}
                <p className="text-xs text-muted-foreground mt-1">
                  לא מצאת משתתף? הקלד את שמו בחיפוש והוסף אותו כמשתתף זמני.
                </p>
              </div>
            </div>

            {error && (
              <p className="text-sm text-destructive bg-destructive/10 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <div className="flex gap-2">
              {editing && (
                <Button type="button" variant="ghost" onClick={cancelEdit} className="flex-1">
                  ביטול
                </Button>
              )}
              <Button type="submit" disabled={!canSubmit} className="flex-[2] w-full">
                {submitting ? (
                  <span className="flex items-center gap-2">
                    <Loader2 size={16} className="animate-spin" />
                    {editing ? "שומר..." : "שולח..."}
                  </span>
                ) : editing ? (
                  "שמור שינויים"
                ) : (
                  "שלח בקשה"
                )}
              </Button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
