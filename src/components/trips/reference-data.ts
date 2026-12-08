// Synthetic data for the Phase 1 visual reference only.
export const referenceTrip = {
  id: "konkan-coast",
  title: "The Konkan Coast",
  routeLabel: "Mumbai → Alibaug → Ratnagiri",
  dates: "7–10 Dec 2026",
  todayLabel: "Monday, 7 December",
  dateTime: "2026-12-07T13:00",
  members: [
    { id: "asha", name: "Asha", initials: "AS", color: "lavender" },
    { id: "dev", name: "Dev", initials: "DK", color: "mint" },
    { id: "mira", name: "Mira", initials: "MP", color: "warm" },
    { id: "neel", name: "Neel", initials: "NR", color: "rose" },
  ],
  actual: 842000,
  estimate: 1240000,
  budget: 1600000,
  balance: 68000,
  today: [
    { time: "09:30", title: "Drive to Alibaug", detail: "Mumbai → Alibaug · Cab", kind: "travel" },
    { time: "13:00", title: "Lunch by the beach", detail: "Alibaug · Group lunch", kind: "food" },
    { time: "17:15", title: "Sunset at Varsoli", detail: "Alibaug · Beach walk", kind: "activity" },
  ],
  stops: [
    { name: "Mumbai", date: "7 Dec", estimate: 180000, actual: 154000 },
    { name: "Alibaug", date: "7–8 Dec", estimate: 640000, actual: 688000 },
    { name: "Ratnagiri", date: "9–10 Dec", estimate: 420000, actual: null },
  ],
  legs: ["Cab", "Car"],
} as const;

export const referenceUrl = `/trips/${referenceTrip.id}/overview`;
