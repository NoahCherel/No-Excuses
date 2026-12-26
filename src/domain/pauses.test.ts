import { describe, expect, it } from "vitest";
import { mk } from "./__fixtures__/session";
import { plannedPauses, replacedBy, resumeDay, runningPause, startingPause, stoppedBy } from "./pauses";
import type { PausePeriod } from "./types";

const past: PausePeriod = { from: "2026-08-01", to: "2026-08-14", motive: "Vacances" };
const planned: PausePeriod = { from: "2026-11-20", to: "2026-11-30", motive: "Vacances", planned: true };

describe("pauses prévues", () => {
  it("attendent leur jour, puis commencent", () => {
    expect(plannedPauses([past, planned], "2026-11-09")).toEqual([planned]);
    expect(startingPause([planned], "2026-11-19")).toBeNull();
    expect(startingPause([planned], "2026-11-20")).toBe(planned);
    // Encore « prévue », elle ne compte pas comme en cours : c'est l'app ou le serveur qui la lance.
    expect(runningPause([planned], "2026-11-21")).toBeNull();
    expect(runningPause([{ ...planned, planned: undefined }], "2026-11-21")).toMatchObject({ from: "2026-11-20" });
  });

  it("la reprise est le lendemain du dernier jour", () => expect(resumeDay(planned)).toBe("2026-12-01"));

  it("mettent de côté les séances à venir de leurs dates, pas les autres", () => {
    const x = (p: Parameters<typeof mk>[0]) => stoppedBy(mk(p), planned.from, planned.to, "2026-11-20T18:00");
    expect(x({ date: "2026-11-20", time: "19:30" })).toBe(true);
    expect(x({ date: "2026-11-20", time: "12:00" })).toBe(false);
    expect(x({ date: "2026-12-01" })).toBe(false);
    expect(x({ date: "2026-11-25", status: "terminee" })).toBe(false);
  });

  it("une nouvelle pause remplace celles qu'elle chevauche", () => {
    expect(replacedBy([past, planned], { from: "2026-11-30", to: "2026-12-05" })).toEqual([planned]);
    expect(replacedBy([planned], { from: "2026-12-01", to: "2026-12-05" })).toEqual([]);
  });
});
