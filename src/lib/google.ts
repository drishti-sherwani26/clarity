import type { Item } from "./data";
import { offset } from "./work";
type Auth = {
  accounts: {
    oauth2: {
      initTokenClient: (options: {
        client_id: string;
        scope: string;
        callback: (r: { access_token?: string }) => void;
        error_callback: () => void;
      }) => { requestAccessToken: () => void };
    };
  };
};
export async function sendEvent(x: Item, zone: string, today: string) {
  const id = import.meta.env.VITE_GOOGLE_CALENDAR_CLIENT_ID;
  if (
    !id ||
    x.page !== 3 ||
    !confirm(
      "Authorize Google Calendar and add “" +
        x.title +
        "” to your primary calendar?",
    )
  )
    return;
  const win = window as Window & { google?: Auth };
  if (!win.google)
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.onload = () => resolve();
      script.onerror = () => reject(Error("Google unavailable"));
      document.head.append(script);
    });
  const token = await new Promise<string>((resolve, reject) =>
    win
      .google!.accounts.oauth2.initTokenClient({
        client_id: id,
        scope: "https://www.googleapis.com/auth/calendar.events.owned",
        callback: (r) =>
          r.access_token
            ? resolve(r.access_token)
            : reject(Error("Authorization denied")),
        error_callback: () => reject(Error("Authorization cancelled")),
      })
      .requestAccessToken(),
  );
  const date = x.date || offset(today, x.day);
  const times = x.time.match(/^(\d{1,2}):(\d\d)\s*(am|pm)?$/i);
  const hour = times
    ? times[3]
      ? (+times[1] % 12) + (times[3].toLowerCase() === "pm" ? 12 : 0)
      : +times[1]
    : 0;
  const start = times
    ? {
        dateTime:
          date + "T" + String(hour).padStart(2, "0") + ":" + times[2] + ":00",
        timeZone: zone,
      }
    : { date };
  const end = times
    ? {
        dateTime:
          (hour === 23 && !x.fields?.["End time"] ? offset(date, 1) : date) +
          "T" +
          (x.fields?.["End time"] ||
            String((hour + 1) % 24).padStart(2, "0") + ":" + times[2]) +
          ":00",
        timeZone: zone,
      }
    : { date: offset(date, 1) };
  const result = await fetch(
    "https://www.googleapis.com/calendar/v3/calendars/primary/events",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ summary: x.title, start, end }),
    },
  );
  if (!result.ok) throw Error("Calendar export failed");
  alert("Added to Google Calendar.");
}
