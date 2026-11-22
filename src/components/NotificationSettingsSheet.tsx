import { Bell, CalendarPlus, RefreshCw, Sparkles, Users } from "lucide-react";
import { Sheet } from "./ui/Sheet";
import { Switch } from "./ui/Switch";
import { useNotificationSettings } from "@/lib/notificationSettings";
import { useWhatsNewSettings } from "@/lib/whatsNew";

interface Props {
  open: boolean;
  onClose: () => void;
  onShowWhatsNew: () => void;
}

export function NotificationSettingsSheet({ open, onClose, onShowWhatsNew }: Props) {
  const whatsNew = useWhatsNewSettings();
  const {
    notifyNewDiscussion,
    notifyStatusChange,
    notifyParticipantsChange,
    setNotifyNewDiscussion,
    setNotifyStatusChange,
    setNotifyParticipantsChange,
  } = useNotificationSettings();

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          <Bell size={18} className="text-accent" />
          הגדרות התראות
        </span>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
          <Switch
            id="notify-new-discussion"
            checked={notifyNewDiscussion}
            onChange={setNotifyNewDiscussion}
            label={
              <span className="flex items-center gap-1.5">
                <CalendarPlus size={15} className="text-muted-foreground" />
                התראה על דיון חדש
              </span>
            }
          />
        </div>
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
          <Switch
            id="notify-status-change"
            checked={notifyStatusChange}
            onChange={setNotifyStatusChange}
            label={
              <span className="flex items-center gap-1.5">
                <RefreshCw size={15} className="text-muted-foreground" />
                התראה על שינוי סטטוס
              </span>
            }
          />
        </div>
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
          <Switch
            id="notify-participants-change"
            checked={notifyParticipantsChange}
            onChange={setNotifyParticipantsChange}
            label={
              <span className="flex items-center gap-1.5">
                <Users size={15} className="text-muted-foreground" />
                התראה על שינוי משתתפים
              </span>
            }
          />
        </div>
        <div className="rounded-lg border border-border p-3 space-y-2">
          <Switch
            id="whats-new-popup"
            checked={whatsNew.enabled}
            onChange={whatsNew.setEnabled}
            label={
              <span className="flex items-center gap-1.5">
                <Sparkles size={15} className="text-muted-foreground" />
                הצג "מה חדש" בכניסה לאפליקציה
              </span>
            }
          />
          <button
            type="button"
            onClick={() => {
              onClose();
              onShowWhatsNew();
            }}
            disabled={!whatsNew.canShowAgain}
            className="text-sm text-accent underline underline-offset-2 disabled:text-muted-foreground disabled:no-underline"
          >
            {whatsNew.canShowAgain ? "הצג שוב את העדכונים האחרונים" : "עדיין אין עדכונים להצגה"}
          </button>
        </div>
        <p className="text-[11px] text-muted-foreground">
          ההגדרות נשמרות במכשיר זה בלבד.
        </p>
      </div>
    </Sheet>
  );
}
